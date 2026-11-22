/* Walks every step of many seed pairs in every mode, in the browser: console errors fail.
   Includes seeds whose cheats are accepted by luck and seeds with 1 and 3+ nonce tries. */
"use strict";
const { launch } = require("./cdp");
const fs = require("fs"), vm = require("vm"), path = require("path");
const URL = "http://localhost:8080/utilities/akita-pcs-visualizer.html";
const page = fs.readFileSync(path.join(__dirname, "../../nexus/g-web3-networks-2.0/public/utilities/akita-pcs-visualizer.html"), "utf8").split("<script>");
const ctx = { module: { exports: {} }, console, TextEncoder }; vm.createContext(ctx);
vm.runInContext(page[page.length - 1].split("</script>")[0] + ";this.A=AKITA;", ctx);
const A = ctx.A, pick = [];
const want = { luckyClaim: 0, luckyDigit: 0, one: 0, many: 0 };
for (let t = 0; t < 4000 && pick.length < 14; t++) {
  const ws = Array.from({ length: 8 }, (_, i) => (t * 131 + i * 17 + 3) & 255), ps = Array.from({ length: 8 }, (_, i) => (t * 71 + i * 29 + 5) & 255);
  const H = A.run(ws, ps, "honest"), n = H.P.tries.length;
  let tag = null;
  if (want.luckyClaim < 2 && A.run(ws, ps, "claim").accept) tag = "luckyClaim";
  else if (want.luckyDigit < 2 && A.run(ws, ps, "digit").accept) tag = "luckyDigit";
  else if (want.one < 4 && n === 1) tag = "one";
  else if (want.many < 4 && n >= 3) tag = "many";
  if (tag) { want[tag]++; pick.push({ ws, ps, tag, n }); }
}
console.log("picked:", JSON.stringify(want));
(async () => {
  const c = await launch({ tmp: process.env.TMPDIR });
  let steps = 0;
  try {
    await c.viewport(1440, 900);
    await c.nav(URL);
    for (const p of pick) {
      const r = await c.evaluate("(function(){const U=window.__AKITA_UI; U.setSeeds(" + JSON.stringify(p.ws) + "," + JSON.stringify(p.ps) + "); let n=0, acc=[]; for (const m of ['honest','claim','digit','swap']) { U.setMode(m); const S=U.steps(); for (let i=0;i<S.length;i++){ U.go(i); n++; if (/Error/.test(document.getElementById('wbody').textContent.slice(0,200))) acc.push(m+':'+S[i].id); } } return [n, acc];})()");
      steps += r[0];
      if (r[1].length) console.log("error panels", p.tag, r[1].slice(0, 5));
    }
  } finally { c.close(); }
  console.log(pick.length + " seed pairs, " + steps + " steps walked, " + c.errors.length + " console errors");
  c.errors.slice(0, 8).forEach((e) => console.log("  ", e));
  process.exit(c.errors.length ? 1 : 0);
})();
