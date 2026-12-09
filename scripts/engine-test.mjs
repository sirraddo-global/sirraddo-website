// 🧪 The 30-brief design engine test from the command line (the same as Admin → Settings → Design engine → Run the
// 30-brief test). Needs the app's database settings (run it where the app runs). The run and its contact sheet are
// kept and show in Admin.
//   node scripts/engine-test.mjs
const { startRun, listRuns } = await import("../api/_lib/engine/testset.mjs");
const { id } = await startRun("Command line", { wait: true });
const run = (await listRuns()).find((r) => r.id === id);
const s = run.summary || {};
if (run.status !== "done") { console.error(`Test ${id} ${run.status}: ${s.error || ""}`); process.exit(1); }
console.log(`Test #${id}: ${s.designs} designs passed of ${s.built} built (${s.passRate}%), ${s.short} brief(s) short, ${s.errors} error(s), ${s.avgMs} ms per brief.`);
for (const r of s.rows) console.log(`${String(r.n).padStart(2)}. ${r.label.padEnd(34)} ${r.error ? "ERROR " + r.error : `${r.passed}/${r.built} passed · ${r.layouts} layouts · ${r.looks} looks · ${r.ms} ms${r.short ? " · SHORT" : ""}`}`);
console.log("Contact sheet: Admin → Settings → Design engine → 🧪 30-brief test.");
process.exit(0);
