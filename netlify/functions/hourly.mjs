// Every hour: reminders for unpaid orders and orders waiting on the customer (api/_lib/followup.mjs).
import { dbConfigured } from "../../api/_lib/store.mjs";
import { runFollowups } from "../../api/_lib/followup.mjs";

export default async () => {
  if (!dbConfigured()) return new Response("no database", { status: 503 });
  try { const r = await runFollowups(new Date()); console.log("hourly follow-ups", JSON.stringify(r)); return new Response("ok"); }
  catch (err) { console.error("hourly follow-ups failed", err); return new Response("failed", { status: 500 }); }
};
export const config = { schedule: "15 * * * *" };
