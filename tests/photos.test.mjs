// 🖼 Phase 16 (c): any number of photos, labelled photos, and cut-outs one at a time.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startHarness } from "./harness.mjs";
import { buildPool } from "../api/_lib/engine/index.mjs";
import { collage, MAX_PHOTOS } from "../api/_lib/engine/compose.mjs";

let h;
before(async () => { h = await startHarness(); });
after(async () => { await h.close(); });

test("collage: every photo gets its own cell, inside the space, no overlaps, no empty holes", () => {
  const box = [100, 50, 1000, 700], area = (c) => (c[2] - c[0]) * (c[3] - c[1]);
  for (let n = 1; n <= MAX_PHOTOS; n++) {
    const cells = collage(box, n, 10);
    assert.equal(cells.length, n, `${n} photos`);
    for (const c of cells) { assert.ok(c[0] >= box[0] - 0.01 && c[1] >= box[1] - 0.01 && c[2] <= box[2] + 0.01 && c[3] <= box[3] + 0.01, `${n}: inside`); assert.ok(area(c) > 0); }
    for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) { const p = cells[a], q = cells[b]; assert.ok(p[2] <= q[0] + 0.01 || q[2] <= p[0] + 0.01 || p[3] <= q[1] + 0.01 || q[3] <= p[1] + 0.01, `${n}: cells ${a},${b} overlap`); }
    const used = cells.reduce((s, c) => s + area(c), 0); assert.ok(used > area(box) * 0.8, `${n}: fills the space (${(used / area(box)).toFixed(2)})`);
  }
  const three = collage([0, 0, 1000, 600], 3, 0); assert.ok(area(three[0]) > area(three[1]) * 1.3, "three photos: one big + two");
});

test("designs take every photo (1, 2, 3, 6, 12; more are capped at 12), each spot labelled for the animation", async () => {
  for (const n of [1, 2, 3, 6, 12, 15]) {
    const photos = Array.from({ length: n }, (_, k) => `https://www.sirraddo.com.ng/files/p${k}.jpg`), labels = Object.fromEntries(photos.map((u, k) => [u, k % 2 ? "cake" : "person"]));
    const pool = await buildPool({ business: "Ada's party", words: "Happy Birthday Ada!\nJoin us\nCall 08000000000" }, { category: "post", size: "post", count: 6, photos, labels });
    const withPhotos = pool.candidates.filter((c) => c.data.objects.some((o) => o.name && /^Photo/.test(o.name) && o.slot));
    assert.ok(withPhotos.length >= 2, `${n} photos: some designs use photos`);
    for (const c of withPhotos) {
      const spots = c.data.objects.filter((o) => o.slot && /^Photo/.test(o.name));
      assert.equal(new Set(spots.map((o) => o.slot.url)).size, Math.min(n, MAX_PHOTOS), `${n} photos: every photo once (${c.structure})`);
      assert.ok(spots.every((o) => ["person", "cake"].includes(o.slot.label)), "labels carried to the spot");
    }
  }
});

