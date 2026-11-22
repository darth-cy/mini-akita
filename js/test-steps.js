/* Builds the walk for 60 seed pairs x 4 modes and checks its structure.
   node js/test-steps.js [page.html]  (default: app/10-core.js + app/20-steps.js) */
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
const src = process.argv[2];
let code;
if (src) { const b = fs.readFileSync(src, "utf8").split("<script>"); code = b[b.length - 1].split("</script>")[0]; }
else code = fs.readFileSync(path.join(__dirname, "../app/10-core.js"), "utf8") + "\n" + fs.readFileSync(path.join(__dirname, "../app/20-steps.js"), "utf8");
const ctx = { module: { exports: {} }, console, TextEncoder };
vm.createContext(ctx);
vm.runInContext(code + "\n;this.__X = { AKITA: AKITA, buildSteps: buildSteps, KEYSTONES: KEYSTONES };", ctx);
const { AKITA: A, buildSteps, KEYSTONES } = ctx.__X;
let bad = 0, n = 0;
const fail = (m) => { bad++; if (bad < 20) console.log("FAIL", m); };
/* the Values panel's lane ids, read from the UI source: a step naming a value
   with no lane leaves that lane out in focus mode and blank under "all lanes" */
const uiSrc = src ? code : fs.readFileSync(path.join(__dirname, "../app/30-ui.js"), "utf8");
const laneIds = new Set(Array.from(uiSrc.matchAll(/\{ id: "(\w+)", sec: "/g), (m) => m[1]));
if (laneIds.size < 25) fail("lane ids not found in the UI source (" + laneIds.size + ")");
const counts = {};
for (let t = 0; t < 60; t++) {
  const ws = t === 0 ? [0x41, 0x4b, 0x49, 0x54, 0x41, 0x57, 0x49, 0] : Array.from({ length: 8 }, (_, i) => (t * 37 + i * 11) & 255);
  const ps = t === 0 ? [0x50, 0x4f, 0x49, 0x4e, 0x54, 0, 0, 0] : Array.from({ length: 8 }, (_, i) => (t * 53 + i * 7 + 1) & 255);
  for (const mode of A.MODES) {
    const R = A.run(ws, ps, mode), S = buildSteps(R);
    n++;
    const ids = new Set(S.map((s) => s.id));
    if (ids.size !== S.length) fail("duplicate ids " + mode + " " + t);
    if (S[S.length - 1].id !== "verdict") fail("last step not verdict");
    if (S[S.length - 1].verdict !== R.accept) fail("verdict mismatch");
    const ck = S.filter((s) => s.check).map((s) => s.check.name);
    if (ck.join() !== R.V.checks.map((c) => c.name).join()) fail("checks not all walked " + mode + " " + t + ": " + ck.length + " vs " + R.V.checks.length);
    S.forEach((s, i) => { s.in.concat(s.out).forEach((id) => { if (!laneIds.has(id)) fail("step " + s.id + " names " + id + ", which has no lane"); });
      if (s.index !== i) fail("index"); s.key.forEach((k) => { if (!KEYSTONES.find((x) => x.id === k)) fail("unknown keystone " + k); }); if (/undefined|NaN/.test(s.narr + s.title + s.sub)) fail("undefined in text " + s.id + " " + mode); });
    if (mode === "honest") { const ks = new Set([].concat.apply([], S.map((s) => s.key))); KEYSTONES.forEach((k) => { if (!ks.has(k.id)) fail("keystone never established " + k.id); }); }
    const key = mode + ":" + S.length; counts[key] = (counts[key] || 0) + 1;
  }
}
console.log("walks:", n, "step counts:", JSON.stringify(counts));
console.log(bad ? bad + " failures" : "all structural checks passed");
process.exit(bad ? 1 : 0);
