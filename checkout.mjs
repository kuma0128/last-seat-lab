// Example of bringing your own SQL to a downloaded last-seat.mjs fixture.
// Save this file next to the export, then run:
//   node last-seat.mjs --adapter checkout.mjs
// The harness serializes each turn, starts a transaction for the last step
// and records a receipt only when you return true.
export function checkout(db, {op}) {
  if (op === 'read') return db.prepare('SELECT stock FROM inventory').get().stock;
  if (op === 'cancel') return false;
  // Re-express a sale as a single, conditional statement. RETURNING yields
  // a row even when the new stock is zero. An empty result means no sale.
  const row = db.prepare(
    'UPDATE inventory SET stock = stock - 1 WHERE stock > 0 RETURNING stock'
  ).get();
  return row !== undefined;
}\n
