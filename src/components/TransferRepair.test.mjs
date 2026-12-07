import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { transformSync } from "@babel/core";
import React from "react";

function harness({ syncError = false } = {}) {
  const slots = [];
  let hook = 0;
  const calls = { repair: [], sync: 0, notify: 0, confirmations: [] };
  let broken = [{
    id: 1, fromAccountId: 99, toAccountId: 2, amount: 25,
    month: "2026-12", note: "Old cash", snapshot: "original",
  }];
  const accounts = [{ id: 2, name: "Bank" }, { id: 3, name: "Cash" }];
  const react = {
    ...React,
    useState(initial) {
      const index = hook++;
      if (!(index in slots)) slots[index] = initial;
      return [slots[index], (value) => { slots[index] = typeof value === "function" ? value(slots[index]) : value; }];
    },
  };
  const modules = {
    react: { ...react, default: react },
    "react-native": Object.fromEntries(
      ["Modal", "ScrollView", "Text", "TouchableOpacity", "View"].map((name) => [name, name]),
    ),
    "../lib/sync/localStore": {
      getLocalSyncStore: () => ({}), notifyLocalChange: () => { calls.notify++; },
    },
    "../lib/sync/transferRepair": {
      getBrokenTransfers: () => ({ accounts, transfers: broken }),
      repairTransfer: (...args) => { calls.repair.push(args); broken = []; },
    },
    "../lib/sync/syncManager": {
      syncAll: async () => {
        calls.sync++;
        if (syncError) throw new Error("Network failure");
        return calls.sync === 1
          ? { ok: false, offline: false, errors: [{ message: "old error" }] }
          : { ok: true, errors: [] };
      },
    },
  };
  modules["react-native"].Alert = { alert() { throw new Error("Unexpected native alert"); } };
  modules["react-native"].Platform = { OS: "web" };
  let confirmed = false;
  const context = vm.createContext({
    console, React: react, window: { confirm: (prompt) => { calls.confirmations.push(prompt); return confirmed; } },
  });

  const code = transformSync(readFileSync(new URL("./TransferRepair.jsx", import.meta.url), "utf8"), {
    filename: "TransferRepair.jsx", babelrc: false, configFile: false,
    plugins: ["@babel/plugin-transform-react-jsx"],
  }).code;
  const main = new vm.SourceTextModule(code, { context });
  return {
    calls,
    confirm(value) { confirmed = value; },
    async load() {
      await main.link((name) => {
        const values = modules[name];
        assert.ok(values, `Unexpected module ${name}`);
        return new vm.SyntheticModule(Object.keys(values), function () {
          for (const [key, value] of Object.entries(values)) this.setExport(key, value);
        }, { context });
      });
      await main.evaluate();
      return main.namespace.default;
    },
    render(Component) { hook = 0; return Component({ disabled: false }); },
  };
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
  const found = elements(tree).find((node) => node.type === "TouchableOpacity" && text(node).includes(label));
  assert.ok(found, `Missing button ${label}`);
  return found;
}

test("repair UI requires confirmation, preserves selection and retries an older failed sync", async () => {
  const app = harness();
  const Component = await app.load();
  button(app.render(Component), "Repair missing transfer accounts").props.onPress();
  let tree = app.render(Component);
  assert.match(text(tree), /Missing account #99/);
  assert.match(text(tree), /From/);
  button(tree, "○ Cash").props.onPress();
  tree = app.render(Component);
  await button(tree, "Review and repair").props.onPress();
  assert.equal(app.calls.repair.length, 0);
  assert.match(app.calls.confirmations[0], /Cash → Bank, amount 25/);
  app.confirm(true);
  await button(app.render(Component), "Review and repair").props.onPress();
  assert.equal(app.calls.repair.length, 1);
  assert.equal(app.calls.repair[0][1], 1);
  assert.equal(app.calls.repair[0][3].fromAccountId, 3);
  assert.equal(app.calls.notify, 1);
  assert.equal(app.calls.sync, 2);
  assert.match(text(app.render(Component)), /sync completed/);
});

test("repair UI reports a sync exception without claiming the repair failed", async () => {
  const app = harness({ syncError: true });
  const Component = await app.load();
  button(app.render(Component), "Repair missing transfer accounts").props.onPress();
  button(app.render(Component), "○ Cash").props.onPress();
  app.confirm(true);
  await button(app.render(Component), "Review and repair").props.onPress();
  assert.equal(app.calls.repair.length, 1);
  assert.match(text(app.render(Component)), /Transfer repaired locally, but sync could not complete/);
});
