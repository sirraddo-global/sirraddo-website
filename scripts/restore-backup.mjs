// Restore a backup on the server (plain steps: Admin → Settings → Order desk → Backups).
//   cd ~/sirraddo-website && node --env-file=.env scripts/restore-backup.mjs /path/to/db-2026-12-08.json.gz
// Only rows that are missing come back; nothing that exists is changed or deleted. Add --tables=customer_requests,settings
// to restore only some tables. Logins come back needing a new temporary password.
import { readFile } from "node:fs/promises";
import { restoreBackup } from "../api/_lib/backup.mjs";

const file = process.argv[2];
if (!file) { console.error("Give the backup file: node --env-file=.env scripts/restore-backup.mjs db-YYYY-MM-DD.json.gz"); process.exit(1); }
const tables = (process.argv.find((a) => a.startsWith("--tables=")) || "").slice(9).split(",").filter(Boolean);
const report = await restoreBackup(await readFile(file), { tables: tables.length ? tables : null });
for (const [t, n] of Object.entries(report)) console.log(`${t}: ${typeof n === "number" ? n + " row(s) put back" : n}`);
console.log("Done. Give anyone who logs in a new temporary password (Settings → Staff / Store logins).");
process.exit(0);
