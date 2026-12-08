export function updateAccountInStore(store, id, fields) {
  const name = typeof fields.name === "string" ? fields.name.trim() : "";
  if (!name) throw new Error("Account name is required");
  if (!["Cash", "Bank", "Card", "UPI", "Wallet"].includes(fields.type)) {
    throw new Error("Select a valid account type");
  }
  const rawBalance = fields.initialBalance;
  const initialBalance = rawBalance === "" ? 0 : Number(rawBalance);
  if (rawBalance == null || !Number.isFinite(initialBalance)) {
    throw new Error("Initial balance must be a valid number");
  }
  return store.transaction(() => {
    const accounts = store.rows("accounts");
    const existing = accounts.find((row) => row.id === id);
    if (!existing) throw new Error("Account no longer exists");
    if (accounts.some((row) => row.id !== id && row.name.trim().toLowerCase() === name.toLowerCase())) {
      throw new Error("Account already exists");
    }
    const patch = {
      name, type: fields.type, initialBalance, color: fields.color ?? existing.color,
      syncStatus: "pending",
    };
    store.update("accounts", id, patch);
    if (existing.name !== name) {
      // The server links transactions by account name; re-send those links after a rename.
      for (const entity of ["expenses", "income", "transfers"]) {
        for (const row of store.rows(entity)) {
          if (row.accountId === id || row.fromAccountId === id || row.toAccountId === id) {
            store.update(entity, row.id, { syncStatus: "pending" });
          }
        }
      }
    }
    return { ...existing, ...patch };
  });
}
