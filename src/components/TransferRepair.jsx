import { useState } from "react";
import { Alert, Modal, Platform, ScrollView, Text, TouchableOpacity, View } from "react-native";
import { getLocalSyncStore, notifyLocalChange } from "../lib/sync/localStore";
import { getBrokenTransfers, repairTransfer } from "../lib/sync/transferRepair";
import { syncAll } from "../lib/sync/syncManager";

export default function TransferRepair({ disabled }) {
  const [data, setData] = useState(null);
  const [selections, setSelections] = useState({});
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const open = () => {
    try {
      const store = getLocalSyncStore();
      if (!store) throw new Error("Local database is not ready.");
      setData(getBrokenTransfers(store));
      setSelections({});
      setMessage("");
    } catch (error) {
      console.error("[TransferRepair] Could not inspect transfers", error);
      setMessage("Could not inspect transfers. Try again.");
    }
  };

  const close = () => {
    if (!busy) { setData(null); setMessage(""); }
  };

  const save = async (row) => {
    if (busy) return;
    const selected = selections[row.id] || {};
    const accountName = (id) => data.accounts.find((account) => account.id === id)?.name || "not selected";
    const from = accountName(selected.fromAccountId ?? row.fromAccountId);
    const to = accountName(selected.toAccountId ?? row.toAccountId);
    const prompt = `Transfer #${row.id}: ${from} → ${to}, amount ${row.amount}. This changes account balances and will upload the repaired transfer. Continue?`;
    const confirmed = Platform.OS === "web" ? window.confirm(prompt) :
      await new Promise((resolve) => Alert.alert("Confirm transfer repair", prompt, [
        { text: "Cancel", style: "cancel", onPress: () => resolve(false) },
        { text: "Repair", onPress: () => resolve(true) },
      ], { cancelable: false }));
    if (!confirmed) return;
    setBusy(true);
    let repaired = false;
    try {
      const store = getLocalSyncStore();
      if (!store) throw new Error("Local database is not ready.");
      repairTransfer(store, row.id, row.snapshot, selected);
      repaired = true;
      notifyLocalChange();
      setData(getBrokenTransfers(store));
      setSelections({});
      let result = await syncAll();
      // An earlier in-flight pass may have observed the transfer before the repair.
      if (!result.ok && !result.offline) result = await syncAll();
      if (result.ok) setMessage("Transfer repaired and sync completed. Refresh account balances.");
      else setMessage(`Transfer repaired locally, but sync is incomplete: ${result.errors[0]?.message || "Try Sync Database Now again."}`);
    } catch (error) {
      console.error("[TransferRepair] Repair failed", error);
      setMessage(repaired
        ? "Transfer repaired locally, but sync could not complete. Try Sync Database Now again."
        : error.message || "Could not repair transfer.");
    } finally {
      setBusy(false);
    }
  };

  const currentName = (id) => data.accounts.find((account) => account.id === id)?.name;
  return (
    <>
      <TouchableOpacity disabled={disabled || busy} onPress={open} className="mt-3 py-3 rounded-2xl border border-blue-500 items-center">
        <Text className="text-blue-600 dark:text-blue-400 font-bold text-sm">Repair missing transfer accounts</Text>
      </TouchableOpacity>
      {!data && message ? <Text accessibilityRole="alert" className="text-red-600 mt-2">{message}</Text> : null}
      <Modal visible={!!data} transparent animationType="fade" onRequestClose={close}>
        {data ? (
          <View className="flex-1 justify-center bg-black/60 px-5">
            <View className="max-h-[85%] bg-white dark:bg-zinc-800 rounded-3xl p-5">
              <Text className="text-lg font-bold text-gray-900 dark:text-gray-100">Repair transfers</Text>
              <Text className="text-gray-600 dark:text-gray-300 mt-2">
                Choose an account for each missing side. This changes balances; no account is selected automatically.
              </Text>
              <ScrollView className="mt-3">
                {data.transfers.length === 0 ? <Text className="text-gray-600 dark:text-gray-300">No transfers with missing accounts found.</Text> : null}
                {data.transfers.map((row) => (
                  <View key={row.id} className="border border-gray-300 dark:border-zinc-600 rounded-xl p-3 mb-3">
                    <Text className="font-bold text-gray-900 dark:text-gray-100">Transfer #{row.id} · {row.amount}</Text>
                    <Text className="text-gray-600 dark:text-gray-300">{row.date || row.month}{row.note ? ` · ${row.note}` : ""}</Text>
                    {["fromAccountId", "toAccountId"].map((field) => (
                      <View key={field} className="mt-3">
                        <Text className="font-semibold text-gray-900 dark:text-gray-100">
                          {field === "fromAccountId" ? "From" : "To"}: {currentName(row[field]) || `Missing account #${row[field]}`}
                        </Text>
                        {!currentName(row[field]) && data.accounts.map((account) => {
                          const selected = selections[row.id]?.[field] === account.id;
                          return (
                            <TouchableOpacity key={account.id} disabled={busy} onPress={() => setSelections((previous) => ({
                              ...previous, [row.id]: { ...previous[row.id], [field]: account.id },
                            }))} className="py-2">
                              <Text className="text-blue-600 dark:text-blue-400">{selected ? "● " : "○ "}{account.name}</Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    ))}
                    <TouchableOpacity disabled={busy} onPress={() => save(row)} className="bg-blue-600 rounded-xl py-3 mt-3 items-center">
                      <Text className="text-white font-bold">Review and repair</Text>
                    </TouchableOpacity>
                  </View>
                ))}
                {data.transfers.length > 0 && data.accounts.length < 2 ?
                  <Text className="text-amber-700">Create at least two accounts before repairing a transfer.</Text> : null}
                {message ? <Text accessibilityRole="alert" className="text-gray-700 dark:text-gray-200 mt-2">{message}</Text> : null}
              </ScrollView>
              <TouchableOpacity disabled={busy} onPress={close} className="py-3 mt-2 items-center">
                <Text className="text-blue-600 dark:text-blue-400 font-bold">{busy ? "Syncing..." : "Close"}</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : null}
      </Modal>
    </>
  );
}
