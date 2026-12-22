// ⭐ "What stood out?" for SIRRADDO's own review forms (/rate, the order page, the Websites page). Customers tap what
// is true for them; we never write review words for them. 4–5 stars: what they liked (shown with the review).
// 1–3 stars: what could be better (only we see it). Keep in step with assets/review-tags.js.
export const LIKES = {
  fast: "⚡ Fast delivery", design: "🎨 Beautiful design", exact: "✅ Exactly what I wanted", easy: "💬 Easy to work with",
  value: "💰 Good value", support: "🛠 Helpful support", results: "📈 More customers",
};
export const BETTER = { slow: "Took too long", expect: "Not what I expected", reach: "Hard to reach", changes: "Changes were slow", price: "Price" };

/** The keys the customer tapped that fit their stars (max 4). */
export function cleanTags(list, stars) {
  const allowed = Number(stars) >= 4 ? LIKES : BETTER;
  const raw = Array.isArray(list) ? list : String(list || "").split(",");
  return [...new Set(raw.map((x) => String(x).trim()).filter((k) => Object.hasOwn(allowed, k)))].slice(0, 4);
}
/** What the public sees: only the "liked" labels. */
export function likesOf(tags) {
  const raw = Array.isArray(tags) ? tags : String(tags || "").split(",");
  return raw.map((k) => LIKES[String(k).trim()]).filter(Boolean);
}
/** For admin and the owner email: "Liked: …" or "Could be better: …". */
export function tagsLine(tags) {
  const raw = Array.isArray(tags) ? tags : String(tags || "").split(",").filter(Boolean);
  const l = raw.map((k) => LIKES[k]).filter(Boolean), b = raw.map((k) => BETTER[k]).filter(Boolean);
  return [l.length ? "Liked: " + l.join(", ") : "", b.length ? "Could be better: " + b.join(", ") : ""].filter(Boolean).join(" · ");
}
