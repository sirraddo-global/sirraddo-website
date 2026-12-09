// Every 5 minutes: carry on with any video exports still waiting (e.g. after the server restarted).
import { dbConfigured } from "../../api/_lib/store.mjs";
import { kick } from "../../api/_lib/videojobs.mjs";

export default async () => {
  if (!dbConfigured()) return new Response("no database", { status: 503 });
  kick();
  return new Response("ok");
};
export const config = { schedule: "*/5 * * * *" };
