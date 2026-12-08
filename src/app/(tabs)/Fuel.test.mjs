import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { transformSync } from "@babel/core";
import React from "react";
import { normalizeFuelLog, updateFuelLogInStore } from "../../lib/db/fuelLog.js";
import { createWebStore } from "../../lib/sync/syncStores.js";

function harness(initialLog) {
  const slots = [];
  let hook = 0;
  let focus;
  const calls = { update: [], add: [], end: [], alerts: [], close: 0 };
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
    "View", "Text", "FlatList", "TouchableOpacity", "ActivityIndicator",
    "Modal", "TextInput", "ScrollView", "KeyboardAvoidingView",
  ].map((name) => [name, name]));
  native.Platform = { OS: "android" };
  native.Alert = { alert: (...args) => { calls.alerts.push(args); } };
  const modules = {
    react: { ...react, default: react },
    "react-native": native,
    "@expo/vector-icons": { Ionicons: "Ionicons" },
    "react-native-safe-area-context": { SafeAreaView: "SafeAreaView" },
    "react-native-gesture-handler/Swipeable": { default: "Swipeable" },
    "react-native-gesture-handler": { RectButton: "RectButton" },
    "expo-router": { useFocusEffect: (fn) => { focus = fn; } },
    nativewind: { useColorScheme: () => ({ colorScheme: "light" }) },
    "../../lib/db/fuelLog": { normalizeFuelLog },
    "../../lib/db/queries": {
      getFuelLogs: async () => [initialLog],
      addFuelLog: async (values) => { calls.add.push(values); },
      updateFuelLog: async (...values) => { calls.update.push(values); },
      deleteFuelLog: async () => {},
      calculateFuelAverage: () => null,
      updateFuelLogEndReading: async (...values) => { calls.end.push(values); },
    },
  };
  const context = vm.createContext({ React: react, console, window: {} });
  const code = transformSync(readFileSync(new URL("./Fuel.jsx", import.meta.url), "utf8"), {
    filename: "Fuel.jsx", babelrc: false, configFile: false,
    plugins: ["@babel/plugin-transform-react-jsx"],
  }).code;
  const main = new vm.SourceTextModule(code, { context });
  return {
    calls,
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
    render(Component) { hook = 0; return Component(); },
    async focus() { await focus(); await new Promise((resolve) => setImmediate(resolve)); },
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
  const found = elements(tree).find((node) => ["TouchableOpacity", "RectButton"].includes(node.type) && text(node).includes(label));
  assert.ok(found, `Missing button ${label}`);
  return found;
}

test("swipe edit prepopulates a completed fuel log and saves its changes", async () => {
  const item = { id: 8, startKm: 100, odometerKm: 200, litres: 2, pricePerLitre: 100, totalCost: 200, date: "03/05/2025", note: "Old" };
  const app = harness(item);
  const Fuel = await app.load();
  app.render(Fuel);
  await app.focus();
  let tree = app.render(Fuel);
  const list = elements(tree).find((node) => node.type === "FlatList");
  const swipe = list.props.renderItem({ item });
  swipe.props.ref({ close: () => { app.calls.close++; } });
  button(swipe.props.renderLeftActions(), "Edit").props.onPress();
  tree = app.render(Fuel);
  const modal = elements(tree).find((node) => node.type === "Modal" && node.props.visible);
  assert.match(text(modal), /Edit Fill-up/);
  const inputs = elements(modal).filter((node) => node.type === "TextInput");
  assert.deepEqual(inputs.map((node) => node.props.value), ["100", "200", "2", "100", "03/05/2025", "Old"]);
  inputs[2].props.onChangeText("3");
  inputs[3].props.onChangeText("120");
  inputs[4].props.onChangeText("06/06/2025");
  await button(app.render(Fuel), "Update Fill-up").props.onPress();
  assert.equal(app.calls.close, 1);
  assert.equal(app.calls.update.length, 1);
  assert.equal(app.calls.update[0][0], 8);
  assert.equal(app.calls.update[0][1].totalCost, 360);
  assert.equal(app.calls.update[0][1].month, "2025-06");
  assert.equal(app.calls.add.length, 0);
});

test("invalid edit is not saved and closing edit resets the add form", async () => {
  const item = { id: 4, startKm: 100, odometerKm: null, litres: 2, pricePerLitre: 100, totalCost: 200, date: "03/05/2025", note: "" };
  const app = harness(item);
  const Fuel = await app.load();
  app.render(Fuel);
  await app.focus();
  const list = elements(app.render(Fuel)).find((node) => node.type === "FlatList");
  button(list.props.renderItem({ item }).props.renderLeftActions(), "Edit").props.onPress();
  let tree = app.render(Fuel);
  let modal = elements(tree).find((node) => node.type === "Modal" && node.props.visible);
  let inputs = elements(modal).filter((node) => node.type === "TextInput");
  assert.equal(inputs[1].props.value, "");
  inputs[2].props.onChangeText("bad");
  await button(app.render(Fuel), "Update Fill-up").props.onPress();
  assert.equal(app.calls.update.length, 0);
  assert.match(app.calls.alerts[0][1], /Litres/);
  modal = elements(app.render(Fuel)).find((node) => node.type === "Modal" && node.props.visible);
  modal.props.onRequestClose();
  tree = app.render(Fuel);
  const currentList = elements(tree).find((node) => node.type === "FlatList");
  const header = currentList.props.ListHeaderComponent;
  elements(header).find((node) => node.type === "TouchableOpacity").props.onPress();
  tree = app.render(Fuel);
  modal = elements(tree).find((node) => node.type === "Modal" && node.props.visible);
  assert.match(text(modal), /Add Fill-up/);
  inputs = elements(modal).filter((node) => node.type === "TextInput");
  assert.equal(inputs[0].props.value, "");
  assert.equal(inputs[2].props.value, "");
});

test("direct fuel edit icon opens full form without triggering pending end-reading tap", async () => {
  const item = { id: 4, startKm: 100, odometerKm: null, litres: 2, pricePerLitre: 100, totalCost: 200, date: "03/05/2025", note: "" };
  const app = harness(item);
  const Fuel = await app.load();
  app.render(Fuel);
  await app.focus();
  const list = elements(app.render(Fuel)).find((node) => node.type === "FlatList");
  const swipe = list.props.renderItem({ item });
  let stopped = false;
  elements(swipe.props.children).find((node) => node.props?.accessibilityLabel === "Edit fuel log 4")
    .props.onPress({ stopPropagation: () => { stopped = true; } });
  const modals = elements(app.render(Fuel)).filter((node) => node.type === "Modal" && node.props.visible);
  assert.equal(stopped, true);
  assert.equal(modals.length, 1);
  assert.match(text(modals[0]), /Edit Fill-up/);
});

test("pending fuel tap still adds an end reading", async () => {
  const item = { id: 4, startKm: 100, odometerKm: null, litres: 2, pricePerLitre: 100, totalCost: 200, date: "03/05/2025", note: "" };
  const app = harness(item);
  const Fuel = await app.load();
  app.render(Fuel);
  await app.focus();
  const list = elements(app.render(Fuel)).find((node) => node.type === "FlatList");
  const card = list.props.renderItem({ item }).props.children;
  card.props.onPress();
  const tree = app.render(Fuel);
  const modal = elements(tree).find((node) => node.type === "Modal" && node.props.visible);
  assert.match(text(modal), /Add End Reading/);
  elements(modal).find((node) => node.type === "TextInput").props.onChangeText("200");
  await button(app.render(Fuel), "Save End Reading").props.onPress();
  assert.equal(app.calls.end[0][0], 4);
  assert.equal(app.calls.end[0][1], 200);
});

test("new fuel fill-ups still save with an optional end reading", async () => {
  const item = { id: 1, startKm: 100, odometerKm: null, litres: 2, pricePerLitre: 100, totalCost: 200, date: "03/05/2025" };
  const app = harness(item);
  const Fuel = await app.load();
  app.render(Fuel);
  await app.focus();
  const list = elements(app.render(Fuel)).find((node) => node.type === "FlatList");
  elements(list.props.ListHeaderComponent).find((node) => node.type === "TouchableOpacity").props.onPress();
  const modal = elements(app.render(Fuel)).find((node) => node.type === "Modal" && node.props.visible);
  const inputs = elements(modal).filter((node) => node.type === "TextInput");
  inputs[0].props.onChangeText("0");
  inputs[2].props.onChangeText("4");
  inputs[3].props.onChangeText("100");
  inputs[4].props.onChangeText("15/05/2025");
  await button(app.render(Fuel), "Save Fill-up").props.onPress();
  assert.equal(app.calls.add.length, 1);
  assert.equal(app.calls.add[0].odometerKm, null);
  assert.equal(app.calls.add[0].month, "2025-05");
  assert.equal(app.calls.update.length, 0);
});

test("fuel query updates notify sync and calculate stats from zero start readings", async () => {
  const values = new Map();
  const store = createWebStore({
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  });
  const id = store.insert("fuelLogs", {
    startKm: 10, litres: 2, pricePerLitre: 100, totalCost: 200,
    date: "01/05/2025", month: "2025-05",
  });
  let notifications = 0;
  const source = readFileSync(new URL("../../lib/db/queries.js", import.meta.url), "utf8")
    .replace(/^import[\s\S]*?from\s+["'][^"']+["'];\r?\n/gm, "")
    .replace(/export const /g, "const ");
  const { updateFuelLog, calculateFuelAverage } = new Function(
    "getLocalSyncStore", "updateFuelLogInStore", "notifyLocalChange",
    `${source}\nreturn { updateFuelLog, calculateFuelAverage };`,
  )(() => store, updateFuelLogInStore, () => { notifications++; });
  const edited = await updateFuelLog(id, {
    startKm: "0", odometerKm: "100", litres: "2", pricePerLitre: "120", date: "01/06/2025", note: "",
  });
  assert.equal(edited.totalCost, 240);
  assert.equal(notifications, 1);
  assert.equal(calculateFuelAverage(store.rows("fuelLogs")).averageKmPerLitre, 50);
  await assert.rejects(() => updateFuelLog(999, edited), /no longer exists/);
  assert.equal(notifications, 1);
});
