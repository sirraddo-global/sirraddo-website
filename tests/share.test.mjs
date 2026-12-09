// 📤 Share to library: the installed Admin app is a share target; shares wait on the phone (admin-sw.js) until the
// owner is logged in, then go to the Inspiration Inbox. The server keeps nothing from a share (no login on a share).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ffmpeg from "ffmpeg-static";
import { startHarness } from "./harness.mjs";

let h;
before(async () => { h = await startHarness(); });
after(async () => { await h.close(); });

test("the Admin app is a share target for pictures and links, inside its own scope", () => {
  const m = JSON.parse(readFileSync(new URL("../assets/admin.webmanifest", import.meta.url)));
  assert.equal(m.share_target.action, "/admin-share"); assert.ok(m.share_target.action.startsWith(m.scope));
  assert.equal(m.share_target.method, "POST"); assert.equal(m.share_target.enctype, "multipart/form-data");
  assert.ok(m.share_target.params.files[0].accept.includes("image/jpeg")); assert.equal(m.share_target.params.url, "url");
  const sw = readFileSync(new URL("../admin-sw.js", import.meta.url), "utf8");
  assert.match(sw, /\/admin-share/); assert.match(sw, /caches\.open\(SHARE\)/); assert.doesNotMatch(sw, /fetch\(["'`]\/api/, "the helper never uploads by itself");
});

test("a share that reaches the server (helper not running yet) stores nothing and sends you to Admin with help", async () => {
  const fd = new FormData(); fd.append("title", "Nice flyer"); fd.append("images", new Blob([Buffer.from("x")], { type: "image/png" }), "a.png");
  const before = (await h.sql(`SELECT count(*)::int AS n FROM inspirations`).catch(() => [{ n: 0 }]))[0].n;
  const r = await fetch(h.base + "/admin-share", { method: "POST", body: fd, redirect: "manual" });
  assert.equal(r.status, 303); assert.equal(r.headers.get("location"), "/admin?share=nosw");
  assert.equal((await h.sql(`SELECT count(*)::int AS n FROM inspirations`).catch(() => [{ n: 0 }]))[0].n, before);
});

test("added from a share: lands in the Inbox (no title or category yet), owner only", async () => {
  const f = join(mkdtempSync(join(tmpdir(), "sh-")), "p.png"); execFileSync(ffmpeg, ["-loglevel", "error", "-y", "-f", "lavfi", "-i", "testsrc=s=800x1000", "-frames:v", "1", f]);
  const PNG = "data:image/png;base64," + readFileSync(f).toString("base64");
  const r = await h.action({ action: "insp_add", image: PNG, title: "", link: "https://example.com/x", my_notes: "from WhatsApp", source: "share" });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.item.status, "inbox"); assert.equal(r.json.item.source, "share");
});
