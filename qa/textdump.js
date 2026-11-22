"use strict";
const { launch } = require("./cdp");
(async () => {
  const ids = process.argv.slice(2);
  const c = await launch({ tmp: process.env.TMPDIR });
  try {
    await c.viewport(1440, 900);
    await c.nav("http://localhost:8080/utilities/akita-pcs-visualizer.html");
    const out = await c.evaluate("(function(ids){const U=window.__AKITA_UI; const o={}; ids.forEach(sp=>{const [id,m]=sp.split(':'); U.setMode(m||'honest'); const i=U.steps().findIndex(s=>s.id===id); U.go(i); o[sp]=document.getElementById('wbody').innerText;}); return o;})(" + JSON.stringify(ids) + ")");
    for (const k of Object.keys(out)) {
      const t = out[k];
      const bad = (t.match(/NaN|undefined|null|−0\b|\[object/g) || []);
      console.log("=== " + k + " (" + t.length + " chars)" + (bad.length ? " SUSPECT: " + bad.join(",") : ""));
      console.log(t.replace(/\n{2,}/g, "\n").split("\n").slice(0, +process.env.LINES || 14).join("\n"));
    }
  } finally { c.close(); }
})();
