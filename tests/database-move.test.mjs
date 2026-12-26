import { test } from "node:test";
import assert from "node:assert/strict";

test("🗄️ a Neon address uses Neon's driver; the database on the server uses normal connections", async () => {
  const S = await import("../api/_lib/store.mjs");
  assert.equal(S.dbDriverFor("postgresql://u:p@ep-withered-glade-bcv21bq7-pooler.c-16.us-east-1.aws.neon.tech/neondb?sslmode=require"), "neon");
  assert.equal(S.dbDriverFor("postgresql://sirraddo:p@127.0.0.1:5432/sirraddo"), "pg");
});

test("🛟 the daily copy goes to Neon's direct address, and only when the site runs on its own database", async () => {
  const B = await import("../api/_lib/backup.mjs");
  assert.equal(B.directNeon("postgresql://u:p@ep-a-b-pooler.c-16.us-east-1.aws.neon.tech/db"), "postgresql://u:p@ep-a-b.c-16.us-east-1.aws.neon.tech/db");
  const keep = { ...process.env };
  try {
    process.env.DATABASE_URL = "postgresql://u:p@ep-a-pooler.us-east-1.aws.neon.tech/db"; process.env.BACKUP_DATABASE_URL = "postgresql://u:p@ep-b.us-east-1.aws.neon.tech/db";
    assert.equal(await B.mirrorToNeon(), null, "still on Neon: no copy");
    process.env.DATABASE_URL = "postgresql://u:p@127.0.0.1:5432/db"; delete process.env.BACKUP_DATABASE_URL;
    assert.equal(await B.mirrorToNeon(), null, "no backup address: no copy");
  } finally { process.env.DATABASE_URL = keep.DATABASE_URL; process.env.BACKUP_DATABASE_URL = keep.BACKUP_DATABASE_URL; if (keep.DATABASE_URL === undefined) delete process.env.DATABASE_URL; if (keep.BACKUP_DATABASE_URL === undefined) delete process.env.BACKUP_DATABASE_URL; }
});

test("🗄️ a restore brings back every table, including ones made on first use", async () => {
  const { startHarness } = await import("./harness.mjs");
  const h = await startHarness();
  try {
    const { q } = await import("../api/_lib/store.mjs");
    const B = await import("../api/_lib/backup.mjs");
    // Every table the code can create, made once, then backed up
    const { readdirSync, readFileSync } = await import("node:fs");
    const files = [...readdirSync("api/_lib").map((f) => "api/_lib/" + f), ...readdirSync("api/_lib/engine").map((f) => "api/_lib/engine/" + f)].filter((f) => f.endsWith(".mjs"));
    const made = new Set(); for (const f of files) for (const m of readFileSync(f, "utf8").matchAll(/CREATE TABLE IF NOT EXISTS\s+"?([a-z_]+)/g)) made.add(m[1]);
    const doc = { app: "sirraddo-website", made: new Date().toISOString(), tables: Object.fromEntries([...made].map((t) => [t, []])) };
    const { gzipSync } = await import("node:zlib");
    const report = await B.restoreBackup(gzipSync(JSON.stringify(doc)));
    const skipped = Object.entries(report).filter(([, v]) => typeof v !== "number").map(([k]) => k);
    assert.deepEqual(skipped, [], "skipped: " + skipped.join(", "));
    assert.ok((await q("SELECT count(*)::int AS n FROM doc_counters")).length);
  } finally { await h.close(); }
});


test("📦 each delivered file says where to use it", async () => {
  const { useFor } = await import("../api/_lib/desk-links.mjs");
  assert.equal(useFor({ name: "kassy-status.jpg" }).tall, true);
  assert.match(useFor({ name: "kassy-bounce-status.mp4" }).where.join(" "), /WhatsApp status/);
  assert.match(useFor({ name: "kassy-bounce-design.mp4" }).title, /video/i);
  assert.equal(useFor({ name: "kassy-bounce-design.jpg", from: "video" }).title, "Still picture from the video");
  assert.equal(useFor({ name: "kassy-flyer-final.jpg" }).title, "Your design");
});
