import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { transformSync } from "@babel/core";
import React from "react";
import { updateAccountInStore } from "../../lib/db/account.js";
import { createWebStore } from "../../lib/sync/syncStores.js";

async function harness() {
  const slots = [];
  let hook = 0, focus;
  const account = { id: 8, name: "Bank", type: "Bank", initialBalance: 500, balance: 700, color: "#2563EB" };
  const calls = { update: [], add: [], alerts: [] };
  const react = {
    ...React,
    useState(initial) {
      const index = hook++;
      if (!(index in slots)) slots[index] = typeof initial === "function" ? initial() : initial;
      return [slots[index], (value) => { slots[index] = typeof value === "function" ? value(slots[index]) : value; }];
    },
    useRef(initial) {
      const index = hook++;
      if (!(index in slots)) slots[index] = { current: initial };
      return slots[index];
    },
    useCallback(fn) { return fn; },
  };
  const native = Object.fromEntries([
    "View", "Text", "FlatList", "TouchableOpacity", "ActivityIndicator", "Modal",
    "TextInput", "ScrollView", "KeyboardAvoidingView",
  ].map((name) => [name, name]));
  Object.assign(native, { Platform: { OS: "android" }, Alert: { alert: (...args) => calls.alerts.push(args) } });
  const modules = {
    react: { ...react, default: react }, "react-native": native,
    "@expo/vector-icons": { Ionicons: "Ionicons" },
    "react-native-safe-area-context": { SafeAreaView: "SafeAreaView" },
    "expo-router": { useFocusEffect: (fn) => { focus = fn; } },
    "../../lib/db/queries": {
      getAccountsWithBalances: async () => [account], getAllIncome: async () => [],
      addAccount: async (values) => calls.add.push(values),
      updateAccount: async (...args) => calls.update.push(args),
      deleteAccount: async () => {}, addTransfer: async () => {},
      addIncome: async () => {}, updateIncome: async () => {}, deleteIncome: async () => {},
    },
  };
  const code = transformSync(readFileSync(new URL("./accounts.jsx", import.meta.url), "utf8"), {
    filename: "accounts.jsx", babelrc: false, configFile: false, plugins: ["@babel/plugin-transform-react-jsx"],
  }).code;
  const context = vm.createContext({ React: react, console });
  const main = new vm.SourceTextModule(code, { context });
  await main.link((name) => {
    const values = modules[name];
    assert.ok(values, `Unexpected module ${name}`);
    return new vm.SyntheticModule(Object.keys(values), function () {
      for (const [key, value] of Object.entries(values)) this.setExport(key, value);
    }, { context });
  });
  await main.evaluate();
  const render = () => { hook = 0; return main.namespace.default(); };
  render();
  focus();
  await new Promise((resolve) => setImmediate(resolve));
  return { render, calls, account };
}
function elements(node) {
  if (!node || typeof node !== "object") return [];
  if (Array.isArray(node)) return node.flatMap(elements);
  return [node, ...elements(node.props?.children)];
}
function text(node) {
  if (Array.isArray(node)) return node.map(text).join("");
  return node?.props ? text(node.props.children) : String(node ?? "");
}
function button(tree, label) {
  const found = elements(tree).find((node) => node.type === "TouchableOpacity" && text(node) === label);
  assert.ok(found, `Missing button ${label}`);
  return found;
}
function openEdit(app) {
  const list = elements(app.render()).find((node) => node.type === "FlatList");
  elements(list.props.renderItem({ item: app.account }))
    .find((node) => node.props?.accessibilityLabel === "Edit Bank account").props.onPress();
}
function accountModal(app) {
  return elements(app.render()).find((node) => node.type === "Modal" && node.props.visible);
}
test("account edit preloads opening balance rather than current balance and saves updates", async () => {
  const app = await harness();
  openEdit(app);
  let modal = accountModal(app);
  assert.match(text(modal), /Edit Account/);
  const inputs = elements(modal).filter((node) => node.type === "TextInput");
  assert.equal(inputs[0].props.value, "Bank");
  assert.equal(inputs[1].props.value, "500");
  inputs[0].props.onChangeText("Savings");
  inputs[1].props.onChangeText("-50");
  button(modal, "Wallet").props.onPress();
  modal = accountModal(app);
  await button(modal, "Update Account").props.onPress();
  assert.equal(app.calls.update.length, 1);
  assert.equal(app.calls.update[0][0], 8);
  assert.equal(app.calls.update[0][1].name, "Savings");
  assert.equal(app.calls.update[0][1].type, "Wallet");
  assert.equal(app.calls.update[0][1].initialBalance, -50);
  assert.equal(app.calls.add.length, 0);
});
test("invalid opening balances stay unsaved and closing edit resets add mode", async () => {
  const app = await harness();
  openEdit(app);
  const modal = accountModal(app);
  elements(modal).filter((node) => node.type === "TextInput")[1].props.onChangeText("bad");
  await button(accountModal(app), "Update Account").props.onPress();
  assert.equal(app.calls.update.length, 0);
  assert.match(app.calls.alerts[0][1], /valid number/);
  accountModal(app).props.onRequestClose();
  const list = elements(app.render()).find((node) => node.type === "FlatList");
  const header = list.props.ListHeaderComponent;
  const add = elements(header).find((node) => node.type === "TouchableOpacity" &&
    elements(node).some((child) => child.props?.name === "add"));
  add.props.onPress();
  const inputs = elements(accountModal(app)).filter((node) => node.type === "TextInput");
  assert.equal(inputs[0].props.value, "");
  assert.match(text(accountModal(app)), /Add Account/);
});
test("account query persists edit and notifies automatic sync", async () => {
  const values = new Map();
  const store = createWebStore({
    getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  });
  const id = store.insert("accounts", { name: "Cash", type: "Cash", initialBalance: 0 });
  let notifications = 0;
  const source = readFileSync(new URL("../../lib/db/queries.js", import.meta.url), "utf8")
    .replace(/^import[\s\S]*?from\s+["'][^"']+["'];\r?\n/gm, "").replace(/export const /g, "const ");
  const updateAccount = new Function("getLocalSyncStore", "updateAccountInStore", "notifyLocalChange",
    `${source}\nreturn updateAccount;`)(() => store, updateAccountInStore, () => { notifications++; });
  await updateAccount(id, { name: "Wallet", type: "Wallet", initialBalance: 25 });
  assert.equal(store.rows("accounts")[0].name, "Wallet");
  assert.equal(store.rows("accounts")[0].syncStatus, "pending");
  assert.equal(notifications, 1);
});
