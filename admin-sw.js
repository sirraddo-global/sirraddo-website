// Service worker for the installable Admin app (scope /admin only).
// It always uses the network so you see live data; it only shows a short message when you're offline.
// It never caches API responses.
const OFFLINE = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>SIRRADDO Admin</title><body style="margin:0;min-height:100vh;display:grid;place-items:center;font-family:system-ui,Arial,sans-serif;background:#F5F7FB;color:#13254F;text-align:center;padding:20px">
<div><h1 style="font-size:1.3rem">You're offline</h1><p>Admin needs the internet. Check your data or Wi-Fi, then try again.</p>
<button onclick="location.reload()" style="font:inherit;font-weight:700;padding:12px 20px;border-radius:10px;border:0;background:#13254F;color:#fff">Try again</button></div>`;
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
// 📤 Share to library: pictures (or a link) shared from the phone's gallery, WhatsApp or browser land here. They wait
// on this phone (in a private cache, never sent anywhere else) until the Admin app opens and you're logged in as the
// owner; then they're added to the Inspiration Inbox and removed from this cache.
const SHARE = "sirraddo-share";
async function takeShare(request) {
  const fd = await request.formData(), id = Date.now().toString(36), cache = await caches.open(SHARE);
  const files = fd.getAll("images").filter((f) => f && typeof f === "object" && /^image\//.test(f.type || "")).slice(0, 20);
  for (let i = 0; i < files.length; i++) {
    await cache.put(`/share-inbox/${id}/${i}`, new Response(files[i], { headers: { "content-type": files[i].type, "x-name": encodeURIComponent(files[i].name || "shared") } }));
  }
  const meta = { at: Date.now(), files: files.length, title: String(fd.get("title") || "").slice(0, 200), text: String(fd.get("text") || "").slice(0, 2000), url: String(fd.get("url") || "").slice(0, 1000) };
  await cache.put(`/share-inbox/${id}/meta`, new Response(JSON.stringify(meta), { headers: { "content-type": "application/json" } }));
  return Response.redirect("/admin?share=" + id, 303);
}
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method === "POST" && u.pathname === "/admin-share") { e.respondWith(takeShare(e.request).catch(() => Response.redirect("/admin?share=failed", 303))); return; }
  if (e.request.mode !== "navigate") return; // everything else goes straight to the network
  e.respondWith(fetch(e.request).catch(() => new Response(OFFLINE, { headers: { "Content-Type": "text/html; charset=utf-8" } })));
});
