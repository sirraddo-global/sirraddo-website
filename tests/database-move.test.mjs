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
