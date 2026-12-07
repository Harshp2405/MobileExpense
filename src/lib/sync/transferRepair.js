const accountFields = ["fromAccountId", "toAccountId"];
const snapshot = (row) => JSON.stringify([
  row.id, row.fromAccountId, row.toAccountId, row.amount, row.date,
  row.month, row.note, row.remoteId, row.syncStatus,
]);

export function getBrokenTransfers(store) {
  const accounts = store.rows("accounts");
  const ids = new Set(accounts.map((account) => account.id));
  const transfers = store.rows("transfers")
    .filter((row) => accountFields.some((field) => !ids.has(row[field])))
    .map((row) => ({ ...row, snapshot: snapshot(row) }));
  return { accounts, transfers };
}

export function repairTransfer(store, transferId, expectedSnapshot, replacements) {
  return store.transaction(() => {
    const accounts = store.rows("accounts");
    const ids = new Set(accounts.map((account) => account.id));
    const row = store.rows("transfers").find((transfer) => transfer.id === transferId);
    if (!row || snapshot(row) !== expectedSnapshot) {
      throw new Error("The transfer changed. Reopen repair and review it again.");
    }
    const patch = {};
    for (const field of accountFields) {
      if (ids.has(row[field])) {
        if (replacements[field] != null) throw new Error("An existing account cannot be replaced here.");
      } else {
        const selected = replacements[field];
        if (!ids.has(selected)) throw new Error("Select an existing replacement for each missing account.");
        patch[field] = selected;
      }
    }
    if (!Object.keys(patch).length) throw new Error("This transfer no longer needs repair.");
    if ((patch.fromAccountId ?? row.fromAccountId) === (patch.toAccountId ?? row.toAccountId)) {
      throw new Error("Source and destination accounts must be different.");
    }
    store.update("transfers", row.id, { ...patch, syncStatus: "pending" });
  });
}
