"use strict";
const { launch } = require("./cdp");
(async () => {
  const c = await launch({ tmp: process.env.TMPDIR });
  try {
    await c.viewport(1440, 900);
    await c.nav("http://localhost:8080/utilities/akita-pcs-visualizer.html");
    await c.evaluate("window.__AKITA_UI.drawer(); document.querySelector('#runTest').click();");
    await c.sleep(4000);
    const h = await c.evaluate("(function(){const d=document.getElementById('dsheet'); d.style.maxHeight='none'; const b=d.getBoundingClientRect(); return {x:b.left,y:b.top,w:b.width,h:d.scrollHeight};})()");
    await c.shot(process.argv[2], { x: h.x, y: h.y, width: h.w, height: Math.min(h.h, 2000) });
    console.log("errors", c.errors.length);
  } finally { c.close(); }
})();
