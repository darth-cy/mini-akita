"use strict";
const { launch } = require("./cdp");
(async () => {
  const [out, w] = process.argv.slice(2);
  const c = await launch({ tmp: process.env.TMPDIR, settle: 1500 });
  try {
    await c.viewport(+w, 900);
    await c.nav("http://localhost:8080/reactor.html");
    const H = await c.evaluate("document.documentElement.scrollHeight");
    await c.viewport(+w, H);
    await c.evaluate("new Promise(r => { const t = Date.now(); (function k(){ const ok = Array.from(document.images).every(i => i.complete); if (ok || Date.now() - t > 6000) setTimeout(r, 900); else setTimeout(k, 100); })(); })");
    const b = await c.evaluate("(function(){const e=document.getElementById('shelf-utilities').getBoundingClientRect(); return {y:e.top+scrollY};})()");
    await c.shot(out, { x: 0, y: b.y - 10, width: +w, height: 760, scale: 0.6 });
    console.log("w", await c.evaluate("document.documentElement.scrollWidth+'/'+document.documentElement.clientWidth"), "errors", c.errors.length, "first card:", await c.evaluate("document.querySelector('#shelf-utilities + .row h3').textContent"));
  } finally { c.close(); }
})();
