/* Holds the page's engine to the Python reference, value for value.
   node js/test-core.js [page.html | app/10-core.js]
   Given an HTML page, the last <script> block is extracted and required,
   so this tests exactly what ships. */
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
const src = process.argv[2] || path.join(__dirname, "..", "app", "10-core.js");
let code = fs.readFileSync(src, "utf8");
if (src.endsWith(".html")) {
  const blocks = code.split("<script>");
  code = blocks[blocks.length - 1].split("</script>")[0];
}
const ctx = { module: { exports: {} }, console: console, TextEncoder: TextEncoder };
vm.createContext(ctx);
vm.runInContext(code + "\n;this.__A = (typeof AKITA !== 'undefined') ? AKITA : module.exports.AKITA;", ctx);
const A = ctx.__A;
const V = JSON.parse(fs.readFileSync(path.join(__dirname, "vectors.json"), "utf8"));
let n = 0, bad = 0;
const J = (x) => JSON.stringify(x);
function same(a, b, what, ix) { n++; if (J(a) !== J(b)) { bad++; if (bad < 15) console.log("MISMATCH run " + ix + " " + what + "\n  js: " + J(a).slice(0, 200) + "\n  py: " + J(b).slice(0, 200)); } }
const t0 = Date.now();
V.forEach((v, ix) => {
  const R = A.run(v.wseed, v.pseed, v.mode), P = R.P, st = R.st, pr = P.proof;
  same(R.pp.S, v.S, "S", ix); same(R.f, v.f, "f", ix); same(R.r, v.r, "r", ix);
  same(st.s, v.s, "s", ix); same(st.t, v.t, "t", ix); same(st.that, v.that, "that", ix); same(st.u, v.u, "u", ix);
  same(P.v, v.v, "v", ix); same(P.vclaim, v.vclaim, "vclaim", ix); same(P.e, v.e, "e", ix); same(P.ehat, v.ehat, "ehat", ix);
  same(P.tries.map((t) => ({ nonce: t.nonce, ch: t.ch, z: t.z, bad: t.bad })), v.tries, "tries", ix);
  same(P.zhat, v.zhat, "zhat", ix); same(P.w, v.w, "w", ix); same(pr.tT, v.tT, "tT", ix);
  same([P.alpha, P.tau0, P.tau1], [v.alpha, v.tau0, v.tau1], "alpha tau", ix);
  same(P.rel.V, v.V, "V", ix); same(P.rel.m, v.m, "m", ix); same(P.rel.msetup, v.msetup, "msetup", ix); same(P.rel.Y, v.Y, "Y", ix);
  same(P.range.rounds.map((x) => ({ g: x.g, r: x.r })), v.range, "range rounds", ix); same(pr.s_claim, v.s_claim, "s_claim", ix);
  same(P.gamma, v.gamma, "gamma", ix); same(P.fused.rounds.map((x) => ({ g: x.g, r: x.r })), v.fused, "fused rounds", ix);
  same(pr.vW, v.vW, "vW", ix); same(pr.eT, v.eT, "eT", ix); same(P.chT, v.chT, "chT", ix); same(pr.zT, v.zT, "zT", ix);
  same(R.accept, v.accept, "accept", ix); same(R.V.checks.map((c) => [c.name, c.ok]), v.checks, "checks", ix);
  /* identities the page prints but Python does not record */
  if (R.V.data.sigmaS !== undefined) { n++; if (A.md(R.V.data.mlocal + R.V.data.sigmaS) !== R.V.data.mr2) { bad++; console.log("sigma_S split fails", ix); } }
  if (R.V.data.rows) { n++; const s = A.md(R.V.data.rows.reduce((a, x, i) => a + x * R.V.data.rel.eps[i], 0)); if (s !== R.V.data.mr2) { bad++; console.log("row split fails", ix); } }
});
console.log(n + " comparisons over " + V.length + " runs, " + bad + " mismatches (" + (Date.now() - t0) + " ms)");
process.exit(bad ? 1 : 0);
