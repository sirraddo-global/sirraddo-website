// Every 5 minutes: open each live customer website (and ours) once; alert by email when one is down or back up.
import { dbConfigured } from "../../api/_lib/store.mjs";
import { runUptime } from "../../api/_lib/uptime.mjs";

export default async () => {
  if (!dbConfigured()) return new Response("no database", { status: 503 });
  try { const r = await runUptime(); if (r.down?.length || r.recovered?.length) console.log("uptime", JSON.stringify(r)); return new Response("ok"); }
  catch (err) { console.error("uptime failed", err); return new Response("failed", { status: 500 }); }
};
export const config = { schedule: "*/5 * * * *" };
