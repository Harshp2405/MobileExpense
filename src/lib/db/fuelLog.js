export function normalizeFuelLog({ startKm, odometerKm, litres, pricePerLitre, date, note }) {
  const numeric = (value, label, { optional = false, zero = false } = {}) => {
    if (value == null || String(value).trim() === "") {
      if (optional) return null;
      throw new Error(`${label} is required`);
    }
    const number = Number(value);
    if (!Number.isFinite(number) || (zero ? number < 0 : number <= 0)) {
      throw new Error(`${label} must be ${zero ? "a non-negative" : "a positive"} number`);
    }
    return number;
  };
  const start = numeric(startKm, "Start reading", { zero: true });
  const end = numeric(odometerKm, "End reading", { optional: true, zero: true });
  if (end !== null && end <= start) throw new Error("End km must be greater than Start km");
  const volume = numeric(litres, "Litres");
  const price = numeric(pricePerLitre, "Price per litre");
  const totalCost = volume * price;
  if (!Number.isFinite(totalCost)) throw new Error("Fuel total is too large");
  const dateText = typeof date === "string" ? date.trim() : "";
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(dateText);
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateText);
  if (!match && !iso) throw new Error("Date must use DD/MM/YYYY or YYYY-MM-DD");
  const [, dayText, monthText, yearText] = match || [iso[0], iso[3], iso[2], iso[1]];
  const day = Number(dayText), month = Number(monthText), year = Number(yearText);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) {
    throw new Error("Enter a valid date");
  }
  return {
    startKm: start, odometerKm: end, litres: volume, pricePerLitre: price,
    totalCost, date: dateText, month: `${yearText}-${monthText}`, note: (note || "").trim(),
  };
}

export function updateFuelLogInStore(store, id, fields) {
  const values = normalizeFuelLog(fields);
  return store.transaction(() => {
    const existing = store.rows("fuelLogs").find((row) => row.id === id);
    if (!existing) throw new Error("Fuel log no longer exists");
    const updated = { ...existing, ...values, syncStatus: "pending" };
    store.update("fuelLogs", id, { ...values, syncStatus: "pending" });
    return updated;
  });
}
