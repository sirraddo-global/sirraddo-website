// ☁️ Cloudflare R2 (S3-compatible) for stored files, so the VPS disk stays free as orders grow.
// Keys live in Admin → Settings → Keys & connections (R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET).
// Requests are signed here (AWS Signature V4, no extra packages). The files keep their addresses (/files/…): the site
// reads them from R2 and, while the move is running, from the server's disk when R2 doesn't have one yet.
import { createHash, createHmac } from "node:crypto";

const sha = (d) => createHash("sha256").update(d).digest("hex");
const hmac = (k, d) => createHmac("sha256", k).update(d).digest();
const enc = (s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());

export const r2Configured = (env = process.env) => Boolean(env.R2_ACCOUNT_ID && env.R2_ACCESS_KEY_ID && env.R2_SECRET_ACCESS_KEY && env.R2_BUCKET);
const cfg = (env = process.env) => ({ account: String(env.R2_ACCOUNT_ID || "").trim(), id: String(env.R2_ACCESS_KEY_ID || "").trim(), secret: String(env.R2_SECRET_ACCESS_KEY || "").trim(), bucket: String(env.R2_BUCKET || "").trim() });

/** One signed request to the bucket. key "" = the bucket itself. query: { name: value }. */
export async function r2Request(method, key = "", { body = null, query = {}, type = "", env = process.env } = {}) {
  const c = cfg(env);
  if (!c.account || !c.id || !c.secret || !c.bucket) throw new Error("R2 isn't set up (Settings → Keys & connections).");
  const host = `${c.account}.r2.cloudflarestorage.com`;
  const path = `/${enc(c.bucket)}${key ? "/" + String(key).split("/").map(enc).join("/") : ""}`;
  const qs = Object.keys(query).sort().map((k) => `${enc(k)}=${enc(String(query[k]))}`).join("&");
  const now = new Date(), amz = now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, ""), day = amz.slice(0, 8);
  const payload = body ? sha(body) : sha("");
  const headers = { host, "x-amz-content-sha256": payload, "x-amz-date": amz };
  const signed = Object.keys(headers).sort();
  const canonical = [method, path, qs, signed.map((h) => `${h}:${headers[h]}\n`).join(""), signed.join(";"), payload].join("\n");
  const scope = `${day}/auto/s3/aws4_request`;
  const toSign = ["AWS4-HMAC-SHA256", amz, scope, sha(canonical)].join("\n");
  const kSign = hmac(hmac(hmac(hmac("AWS4" + c.secret, day), "auto"), "s3"), "aws4_request");
  const auth = `AWS4-HMAC-SHA256 Credential=${c.id}/${scope}, SignedHeaders=${signed.join(";")}, Signature=${createHmac("sha256", kSign).update(toSign).digest("hex")}`;
  const h = { "x-amz-content-sha256": payload, "x-amz-date": amz, authorization: auth };
  if (type) h["content-type"] = type;
  return fetch(`https://${host}${path}${qs ? "?" + qs : ""}`, { method, headers: h, body: body || undefined });
}

export async function r2Put(key, data, type = "application/octet-stream") {
  const buf = Buffer.isBuffer(data) ? data : Buffer.from(data instanceof ArrayBuffer ? data : await new Response(data).arrayBuffer());
  const r = await r2Request("PUT", key, { body: buf, type });
  if (!r.ok) throw new Error(`R2 refused the upload (${r.status})`);
  return buf.length;
}
export async function r2Get(key) {
  const r = await r2Request("GET", key);
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`R2 read failed (${r.status})`);
  return { data: Buffer.from(await r.arrayBuffer()), type: r.headers.get("content-type") || "application/octet-stream" };
}
export async function r2Head(key) {
  const r = await r2Request("HEAD", key);
  return r.ok ? { size: Number(r.headers.get("content-length") || 0) } : null;
}
export async function r2Delete(key) { const r = await r2Request("DELETE", key); return r.ok || r.status === 404; }
/** Every file under prefix: [{ key, size, mtime }]. */
export async function r2List(prefix = "", { max = 200000 } = {}) {
  const out = []; let token = "";
  for (let n = 0; n < 1000 && out.length < max; n++) {
    const r = await r2Request("GET", "", { query: { "list-type": "2", prefix, "max-keys": "1000", ...(token ? { "continuation-token": token } : {}) } });
    if (!r.ok) throw new Error(`R2 list failed (${r.status})`);
    const x = await r.text();
    for (const m of x.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) {
      const k = (/<Key>([\s\S]*?)<\/Key>/.exec(m[1]) || [])[1], s = (/<Size>(\d+)<\/Size>/.exec(m[1]) || [])[1], t = (/<LastModified>([^<]+)<\/LastModified>/.exec(m[1]) || [])[1];
      if (k) out.push({ key: k.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'"), size: Number(s || 0), mtime: t ? Date.parse(t) : 0 });
    }
    if (!/<IsTruncated>true<\/IsTruncated>/.test(x)) break;
    token = (/<NextContinuationToken>([^<]+)<\/NextContinuationToken>/.exec(x) || [])[1] || "";
    if (!token) break;
  }
  return out;
}
/** For "Test" in Keys & connections. */
export async function r2Test(env = process.env) {
  if (!r2Configured(env)) return { ok: null, note: "needs all four R2 keys" };
  try {
    const r = await r2Request("GET", "", { query: { "list-type": "2", "max-keys": "1" }, env });
    if (r.ok) return { ok: true, note: `works (bucket ${cfg(env).bucket})` };
    if (r.status === 403) return { ok: false, note: "R2 refused the keys (403): check the token has Object Read & Write on this bucket" };
    if (r.status === 404) return { ok: false, note: `no bucket called "${cfg(env).bucket}" in this account` };
    return { ok: false, note: `R2 answered ${r.status}` };
  } catch (e) { return { ok: false, note: e.message }; }
}
