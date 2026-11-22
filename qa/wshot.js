/* Full-height captures of the Working panel: node qa/wshot.js outdir id[:mode] ... (1440 wide) */
"use strict";
const { launch } = require("./cdp");
const URL = "http://localhost:8080/utilities/akita-pcs-visualizer.html";
(async () => {
  const [out, ...specs] = process.argv.slice(2);
  require("fs").mkdirSync(out, { recursive: true });
  const c = await launch({ tmp: process.env.TMPDIR });
  try {
    await c.viewport(1440, 900);
    await c.nav(URL);
    for (const sp of specs) {
      const [id, mode, pk] = sp.split(":");
      const r = await c.evaluate("(function(){const U=window.__AKITA_UI; U.setMode('" + (mode || "honest") + "'); const i=U.steps().findIndex(s=>s.id==='" + id + "'); if(i<0) return null; U.go(i);" + (pk ? "const kv='" + pk + "'.split('='); U.pick[kv[0]]=+kv[1]; U.renderWork();" : "") +
        "document.body.style.overflow='visible'; document.querySelector('.app').style.height='auto'; const cc=document.getElementById('colCore'); cc.style.overflow='visible'; const wb=document.getElementById('wbody'); wb.style.overflow='visible'; wb.parentElement.style.overflow='visible'; const b=wb.getBoundingClientRect(); return {x:b.left, y:b.top+window.scrollY, w:b.width, h:wb.scrollHeight};})()");
      if (!r) { console.log("no step", id); continue; }
      await c.sleep(150);
      await c.shot(out + "/" + sp.replace(/[:=]/g, "_") + ".png", { x: r.x, y: r.y, width: r.w, height: Math.min(r.h, 2400) });
    }
    console.log("errors:", c.errors.length, c.errors.slice(0, 5));
  } finally { c.close(); }
})();
