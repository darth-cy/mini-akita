/* node qa/noteshot.js url out.png width scale — the whole article body, clipped */
"use strict";
const { launch } = require("./cdp");
(async () => {
  const [url, out, w, sc] = process.argv.slice(2);
  const c = await launch({ tmp: process.env.TMPDIR, settle: 1500 });
  try {
    await c.viewport(+w, 900);
    await c.nav(url);
    await c.evaluate("new Promise(r => { const t = Date.now(); (function k(){ const ok = Array.from(document.images).every(i => i.complete); if (ok || Date.now() - t > 6000) setTimeout(r, 900); else setTimeout(k, 100); })(); })");
    const H = await c.evaluate("document.documentElement.scrollHeight");
    await c.viewport(+w, H);
    await c.sleep(800);
    const b = await c.evaluate("(function(){const e=document.querySelector('.ms-sp--header'); const a=document.querySelector('.ms-sp--article'); const r1=e.getBoundingClientRect(), r2=a.getBoundingClientRect(); return {y:r1.top+scrollY, h:r2.bottom-r1.top}; })()");
    await c.send("Page.captureScreenshot", {}).catch(() => {});
    await c.shot(out, { x: 0, y: b.y, width: +w, height: b.h, scale: +sc });
    const ov = await c.evaluate("document.documentElement.scrollWidth + ' / ' + document.documentElement.clientWidth");
    console.log("width", ov, "errors", c.errors.length);
  } finally { c.close(); }
})();
