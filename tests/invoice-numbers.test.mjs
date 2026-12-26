import { test } from "node:test";
import assert from "node:assert/strict";

test("🧾 invoice numbers carry on after the highest one issued, even when the counter was lost", async () => {
  const { startHarness } = await import("./harness.mjs");
  const h = await startHarness();
  try {
    const A = await import("../api/_lib/accounts.mjs"); const { q } = await import("../api/_lib/store.mjs");
    await A.nextNumber("INV", 2026);
    await q("DELETE FROM doc_counters");
    await q("INSERT INTO invoice_records (number, kind, request_id, customer, total) VALUES ('SGL-INV-2026-00003', 'invoice', 1, 'Kassy', 1000)");
    assert.equal(await A.nextNumber("INV", 2026), 4);
    assert.equal(await A.nextNumber("INV", 2026), 5);
    assert.equal(await A.nextNumber("CN", 2026), 1);
  } finally { await h.close(); }
});
