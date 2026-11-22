/* ═══════════════════════════════════════════════════════════════════════════
   The page. Everything below reads a finished run R and its steps; nothing
   here computes protocol values except to show their derivation, and where
   it re-derives one (a product, a sum, an interpolation) it console.errors
   if the result disagrees with the engine, which the click-driven probe
   fails on.
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
  "use strict";
  const A = AKITA, Q = A.Q, md = A.md;
  const $ = (id) => document.getElementById(id);
  const DEFAULT_W = [0x41, 0x4b, 0x49, 0x54, 0x41, 0x57, 0x49, 0x00], DEFAULT_P = [0x50, 0x4f, 0x49, 0x4e, 0x54, 0, 0, 0];
  const SPEEDS = [300, 450, 650, 900, 1300, 1900, 2800, 4200];
  let wseed = DEFAULT_W.slice(), pseed = DEFAULT_P.slice(), mode = "honest";
  let R = null, S = [], cur = 0, gran = "step", timer = null, speedIx = 3, trayTab = null, viewAll = false;
  const pick = {};
  const pk = (k, d) => (pick[k] === undefined ? d : pick[k]);

  /* ── small renderers ── */
  const sym = (s) => '<span class="sym">' + s + "</span>";
  const sg = (x) => mi(x);
  const fq = (x) => String(md(x));
  const rt = (a, f) => "(" + a.map(f || fq).join(", ") + ")";
  const SUB = subn, SUP = supn;
  function check(ok, what) { if (!ok) console.error("derivation mismatch: " + what); return ok; }
  /* Uppercase labels rename symbols (σ → Σ, w → W): wrap every run of a
     title that is not a plain English word in .sym, which opts out. */
  function symwrap(t) {
    if (t.indexOf("<") >= 0) return t;
    const plain = (w) => /^[A-Za-z][A-Za-z'’-]+[,:;.]?$/.test(w) || w === "a";
    const wrap = (run) => run.replace(/^([\s\S]*?)(\s*)$/, '<span class="sym">$1</span>$2');
    let out = "", run = "";
    t.split(/(\s+)/).forEach((tok) => {
      if (!tok) return;
      if (/^\s+$/.test(tok)) { if (run) run += tok; else out += tok; return; }
      if (plain(tok)) { if (run) { out += wrap(run); run = ""; } out += tok; } else run += tok;
    });
    return out + (run ? wrap(run) : "");
  }
  function sec(title, right, body, tcls) {
    return '<div class="wsec"><div class="wh"><span class="wt ' + (tcls || "") + '">' + symwrap(title) + "</span>" + (right ? '<span class="wr">' + right + "</span>" : "") + "</div>" + body + "</div>";
  }
  const wn = (t) => '<p class="wnote">' + t + "</p>";
  const eqn = (t) => '<div class="eqn">' + t + "</div>";
  /* Grouping notes. A vector's layout is two rules: the order of its ring
     elements (chips, outer index first) and what one ring element holds (its
     4 coefficients j = 0 … 3, which always change fastest: Appendix L.2). */
  const chain = (ks) => ks.map((k) => '<span class="gchip">' + k + "</span>").join('<span class="garrow">›</span>');
  function grp(order, list, inside) {
    return '<div class="grpnote"><span class="gl">ring elements, in order</span><span class="gv">' + chain(order) + (list ? '<span class="gx">' + list + "</span>" : "") + "</span>" +
      '<span class="gl">inside each one</span><span class="gv">' + chain(["coefficient j"]) + '<span class="gx">' + inside + "</span></span></div>";
  }
  function tbl(head, rows, opts) {
    opts = opts || {};
    let h = '<div class="' + (opts.max ? "tmax" : "tscroll") + '"><table class="tbl"><tr>' + head.map((x, i) => "<th" + ((opts.left || []).indexOf(i) >= 0 ? ' class="l"' : "") + ">" + x + "</th>").join("") + "</tr>";
    rows.forEach((r) => {
      const cells = r.cells || r, cls = r.cls || "", attrs = r.attrs || "";
      const L = opts.left || [];
      h += '<tr class="' + cls + '"' + attrs + ">" + cells.map((c, ix) => (typeof c === "object" && c !== null ? '<td class="' + (c.c || "") + (L.indexOf(ix) >= 0 ? " l" : "") + '">' + c.v + "</td>" : "<td" + (L.indexOf(ix) >= 0 ? ' class="l"' : "") + ">" + c + "</td>")).join("") + "</tr>";
    });
    return h + "</table></div>";
  }
  function chips(a, cls, fmt) { return '<span class="vals">' + a.map((v) => '<span class="vchip ' + (cls || "") + '">' + (fmt || fq)(v) + "</span>").join("") + "</span>"; }
  function picker(label, key, n, names, cur0) {
    let h = '<div class="picker"><span class="pl">' + label + "</span>";
    for (let i = 0; i < n; i++) h += '<button data-pick="' + key + '" data-v="' + i + '"' + (i === cur0 ? ' class="on"' : "") + ">" + (names ? names[i] : i) + "</button>";
    return h + "</div>";
  }
  /* a ring element as 4 small cells */
  function dring(label, a, cls, opts) {
    opts = opts || {};
    return '<span class="dring">' + (label ? '<span class="dl">' + label + "</span>" : "") + a.map((v, j) => {
      let c = "dc " + (cls || "") + (opts.wide ? " w" : "");
      /* an altered or failing value always shows as such: neither picked nor dimmed */
      if (opts.bad && opts.bad.indexOf(j) >= 0) c += " bad";
      else {
        if (opts.hot && opts.hot.indexOf(j) >= 0) c += " hot";
        if (opts.signed && v === 0) c += " z0";
      }
      return '<span class="' + c + '">' + (opts.signed ? sg(v) : fq(v)) + "</span>";
    }).join("") + "</span>";
  }
  function nbar(v, max, bound, cls, label, right) {
    const w = Math.min(100, (100 * v) / max), m = Math.min(100, (100 * bound) / max);
    return '<div class="nbar-wrap"><div class="nbar-l"><span>' + label + "</span><span>" + right + '</span></div><div class="nbar"><div class="fill ' + cls + '" style="width:' + w.toFixed(2) + '%"></div><div class="mark" style="left:' + m.toFixed(2) + '%"></div></div></div>';
  }
  const okm = (b) => (b ? '<span class="ok">✓</span>' : '<span class="no">✗</span>');
  /* the 4 terms of coefficient k of a·b mod X⁴ + 1, with the wrap sign */
  function terms(a, b, k) {
    const out = [];
    for (let i = 0; i < 4; i++) { let j = k - i, s = 1; if (j < 0) { j += 4; s = -1; } out.push({ i: i, j: j, s: s }); }
    return out;
  }
  function termsLine(a, b, k, fa, fb) {
    fa = fa || fq; fb = fb || sg;
    const pf = (f, v) => { const s = f(v); return s[0] === MINUS ? "(" + s + ")" : s; };
    return terms(a, b, k).map((t, ix) => (ix === 0 ? (t.s < 0 ? MINUS : "") : t.s < 0 ? " − " : " + ") + pf(fa, a[t.i]) + "·" + pf(fb, b[t.j]) + (t.s < 0 ? "↺" : "")).join("");
  }
  const rawProd = (a, b, k) => terms(a, b, k).reduce((s, t) => s + t.s * a[t.i] * b[t.j], 0);
  /* eq(r, u) as a product with numbers */
  function eqLine(r, u, names) {
    const fs = r.map((rk, k) => ((u >> k) & 1 ? names[k] : "(1 − " + names[k] + ")"));
    const vs = r.map((rk, k) => ((u >> k) & 1 ? rk : md(1 - rk)));
    return fs.join("·") + " = " + vs.join("·") + " = " + A.eq(r, u);
  }
  const bitsStr = (u, n) => { let s = ""; for (let k = n - 1; k >= 0; k--) s += (u >> k) & 1; return s; };
  const ROWN = ["fold evaluation", "inner A", "outer B", "opening D", "scalar"];

  /* ── state ── */
  function compute() { R = A.run(wseed, pseed, mode); S = buildSteps(R); }
  function rebuild(keep) {
    const id = S[cur] ? S[cur].id : null;
    compute();
    let i = keep && id ? S.findIndex((s) => s.id === id) : 0;
    if (i < 0) i = Math.min(cur, S.length - 1);
    cur = i;
    render();
  }
  function resetPicks() { Object.keys(pick).forEach((k) => delete pick[k]); }
  function go(i) { const j = Math.max(0, Math.min(S.length - 1, i)); if (j !== cur) resetPicks(); cur = j; render(); }
  function groupStart(i) { const g = S[i].group; let j = i; while (j > 0 && S[j - 1].group === g) j--; return j; }
  function next() {
    if (cur >= S.length - 1) return false;
    if (gran === "phase") { const g = S[cur].group; let j = cur; while (j < S.length - 1 && S[j].group === g) j++; go(j); }
    else go(cur + 1);
    return true;
  }
  function prev() {
    if (cur <= 0) return;
    if (gran === "phase") { const s = groupStart(cur); go(s === cur ? groupStart(cur - 1) : s); }
    else go(cur - 1);
  }
  function stop() { if (timer) { clearInterval(timer); timer = null; } renderTop(); }
  function run() {
    if (timer) { stop(); return; }
    if (cur >= S.length - 1) go(0);
    timer = setInterval(() => { if (!next()) stop(); }, SPEEDS[speedIx]);
    renderTop();
  }
  function randSeed() { const b = new Uint8Array(8); crypto.getRandomValues(b); return Array.from(b); }
  const stepIx = (id) => S.findIndex((s) => s.id === id);
  const reached = (id) => { const i = stepIx(id); return i >= 0 && i <= cur; };

  /* ── rendering ── */
  function render() {
    const st = S[cur];
    renderTop(); renderList(st); renderTx(st); renderLanes(st); renderNarr(st); renderWork(st); renderSide(st);
    if (trayTab) renderTray();
  }
  const STATE = { setup: "setup", witness: "committing", commit: "committing", claim: "opening", fold: "folding", next: "folding", rel: "relation", range: "range check", fused: "sum-check", term: "terminal" };
  function renderTop() {
    const st = S[cur], last = cur === S.length - 1;
    $("posTxt").textContent = cur + 1 + " / " + S.length;
    $("btnBack").disabled = cur === 0;
    $("btnStep").disabled = last;
    $("btnRun").innerHTML = (timer ? "Pause" : "Run") + ' <span class="k">&#9166;</span>';
    let cls = "ready", txt = "ready";
    if (timer) { cls = "running"; txt = "running"; }
    else if (st && st.id === "verdict") { cls = st.verdict ? "accepted" : "rejected"; txt = st.verdict ? "accepted" : "rejected"; }
    else if (cur > 0) { cls = ""; txt = STATE[st.group] || st.group; }
    $("state").className = "statechip " + cls;
    $("stateTxt").textContent = txt;
    $("modeSel").value = mode;
    $("modeSel").classList.toggle("cheat", mode !== "honest");
    document.querySelectorAll("#granSeg button").forEach((b) => b.classList.toggle("on", b.dataset.gran === gran));
  }
  const WHO = { set: "set", prv: "P", msg: "P→V", fs: "FS", ver: "V" };
  function renderList(st) {
    let h = "", g = null;
    S.forEach((s, i) => {
      if (s.group !== g) {
        g = s.group;
        if (BIG[g]) h += '<div class="psec big">' + BIG[g] + "</div>";
        h += '<div class="psec">' + GROUPS[g][0] + (GROUPS[g][1] ? '<span class="d">' + GROUPS[g][1] + "</span>" : "") + "</div>";
      }
      const cls = i === cur ? "cur" : i < cur ? "done" : "pending";
      h += '<div class="prow ' + cls + (s.kind === "bad" ? " bad" : "") + '" data-i="' + i + '"><span class="n">' + (i + 1) + '</span><span class="who ' + s.who + '">' + WHO[s.who] + '</span><span class="ttl">' + s.title + (s.key.length ? '<span class="ksm" title="establishes a cornerstone">◆</span>' : "") + "<i>" + s.sub + "</i></span></div>";
    });
    const pl = $("plist");
    pl.innerHTML = h;
    $("plistSub").textContent = st.index + 1 + " of " + S.length;
    const row = pl.querySelector(".prow.cur"), box = $("plistBody");
    if (row && box) {
      const top = row.offsetTop, bot = top + row.offsetHeight;
      if (top < box.scrollTop + 30 || bot > box.scrollTop + box.clientHeight - 30) box.scrollTop = Math.max(0, top - box.clientHeight / 3);
    }
  }

  /* ── the transcript panel ── */
  function txStep(label) {
    if (label === "u" || label === "r" || label === "v") return "claim";
    if (label === "vD") return "bindp";
    if (/^tT/.test(label)) return "tstate";
    if (label === "alpha" || label === "tau0" || label === "tau1") return "alpha";
    let m = /^(range|fused)\/[gr](\d)$/.exec(label);
    if (m) return m[1] + m[2];
    if (label === "s_claim") return "rangefin";
    if (label === "gamma") return "fusedclaim";
    if (label === "vW") return "fusedfin";
    if (/^eT/.test(label)) return "tpart";
    if (label === "nonceT" || label === "cT") return "tchal";
    if (label === "zT") return "tresp";
    return null;
  }
  const TXN = { u: "u", r: "r", v: "v", vD: "v_D", nonce: "nonce n", c: "c₀, c₁ (indices into C)", alpha: "α", tau0: "τ₀", tau1: "τ₁", s_claim: "s_claim", gamma: "γ", vW: "v_W", nonceT: "nonce n′", cT: "c′₀ … c′₃ (indices)", zT: "z′" };
  function txName(l) {
    if (TXN[l]) return TXN[l];
    let m = /^tT(\d)$/.exec(l); if (m) return "t′" + SUB(m[1]);
    m = /^eT(\d)$/.exec(l); if (m) return "e′" + SUB(m[1]);
    m = /^(range|fused)\/g(\d)$/.exec(l); if (m) return (m[1] === "range" ? "range" : "relation") + " g" + SUB(m[2]) + "(0, 1, 2, 3)";
    m = /^(range|fused)\/r(\d)$/.exec(l); if (m) return (m[1] === "range" ? "range" : "relation") + " r" + SUB(m[2]);
    return l;
  }
  function renderTx(st) {
    const P = R.P, rows = [];
    const add = (e, sid, note) => {
      const i = stepIx(sid);
      if (i < 0) return;
      const fresh = i === cur, off = i > cur;
      const sq = e.kind === "squeeze";
      const v = e.vals.length > 8 ? e.vals.length + " values" : e.vals.map((x) => (e.label === "zT" ? sg(x) : fq(x))).join(", ");
      rows.push('<div class="txr' + (fresh ? " fresh" : "") + (off ? " off" : "") + '"><span class="t">' + (sq ? "squeeze " : "absorb ") + txName(e.label) + (note ? " · " + note : "") + "<i>" + (e.vals.length > 8 ? e.vals.map((x) => (e.label === "zT" ? sg(x) : fq(x))).join(", ") : "") + '</i></span><span class="v">' + v + "</span></div>");
    };
    const base = P.log.length - (P.log.length - 0);
    let trIx = 0;
    P.log.forEach((e) => {
      if (e.label === "nonce" || e.label === "c") return;
      if (e.label === "tT0") {
        P.tries.forEach((t, ti) => {
          const sid = ti < P.tries.length - 1 ? "try" + ti : "cdraw";
          t.log.forEach((x) => add(x, sid, ti < P.tries.length - 1 ? "discarded" : ""));
        });
      }
      add(e, txStep(e.label) || "claim");
      trIx++;
    });
    $("tx").innerHTML = rows.join("") || '<div class="txr"><span class="t">nothing absorbed yet<i>the transcript starts when the opening does</i></span><span class="v"></span></div>';
    const fr = $("tx").querySelector(".txr.fresh");
    if (fr) { const box = $("tx"); if (fr.offsetTop < box.scrollTop || fr.offsetTop + fr.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = Math.max(0, fr.offsetTop - 30); }
    $("txSub").textContent = base >= 0 ? "Fiat–Shamir, SHAKE-256" : "";
  }

  /* ── the values panel: lanes ── */
  const SECS = [
    { id: "setup", h: "Setup", d: "S: every matrix reads these 32 numbers", cls: "pub" },
    { id: "poly", h: "Polynomial", d: "f: 16 values, 4 ring elements, 2 blocks", cls: "prv" },
    { id: "commit", h: "Commitment", d: "digits and images of each block; u is sent", cls: "prv" },
    { id: "claim", h: "Claim", d: "the point and the claimed value", cls: "clm" },
    { id: "fold", h: "Fold, level 0", d: "partials, challenges, the response", cls: "prv" },
    { id: "next", h: "Next witness w", d: "128 digits in 4 terminal blocks, bound by t′", cls: "prv" },
    { id: "fs", h: "Challenges and points", d: "drawn from the transcript after w is bound", cls: "fs" },
    { id: "term", h: "Terminal", d: "partials, challenges, response: all sent", cls: "msg" },
  ];
  const flat = (a) => [].concat.apply([], a);
  function curTry(st) { return st.view && st.view.type === "try" ? R.P.tries[st.view.t] : null; }
  /* S's lanes are named after the matrix the step reads (they all read the same entries) */
  const matRl = (st, a, b) => { const M = { outer: "B", bindp: "D" }[st.id] || "A"; return M + SUB(a) + "…" + M + SUB(b); };
  /* w's lanes are captioned by terminal position x, except at the step that
     makes ẑ: there each group is named by the entry of z and the digit it holds */
  const XCAPS = [0, 1, 2, 3, 4, 5, 6, 7].map((x) => "x=" + x);
  const ZCAPS = [0, 1].map((h) => XCAPS.map((_, n) => "z" + SUB(4 * h + (n >> 1)) + (n & 1 ? " hi" : " lo")));
  const wCaps = (i) => (st) => (st.id === "zdig" && i < 2 ? ZCAPS[i] : XCAPS);
  const LANES = [
    { id: "S0", sec: "setup", nm: "S[0…15]", rl: (st) => matRl(st, 0, 3), cls: "pub", k: "fq", g: 4, get: () => R.pp.S.slice(0, 16) },
    { id: "S1", sec: "setup", nm: "S[16…31]", rl: (st) => matRl(st, 4, 7), cls: "pub", k: "fq", g: 4, get: () => R.pp.S.slice(16) },
    { id: "f", sec: "poly", nm: "f", rl: "F₀ F₁ | F₂ F₃", cls: "prv", k: "fq", g: 4, sg: 8, caps: ["F₀", "F₁", "F₂", "F₃"], get: () => R.f },
    { id: "s0", sec: "commit", nm: "s₀", rl: "= G⁻¹(f₀)", cls: "prv", k: "dg", g: 4, sg: 16, signed: true, caps: ["x=0 4⁰", "x=0 4¹", "x=0 4²", "x=0 4³", "x=1 4⁰", "x=1 4¹", "x=1 4²", "x=1 4³"], get: () => flat(R.st.s[0]) },
    { id: "s1", sec: "commit", nm: "s₁", rl: "= G⁻¹(f₁)", cls: "prv", k: "dg", g: 4, sg: 16, signed: true, get: () => flat(R.st.s[1]) },
    { id: "t", sec: "commit", nm: "t₀ | t₁", rl: "A·sᵢ", cls: "prv", k: "fq", g: 4, sg: 4, get: () => flat(R.st.t) },
    { id: "th", sec: "commit", nm: "t̂₀ | t̂₁", rl: "G⁻¹(tᵢ)", cls: "prv", k: "dg", g: 4, sg: 16, signed: true, caps: ["t̂₀,₀", "t̂₀,₁", "t̂₀,₂", "t̂₀,₃", "t̂₁,₀", "t̂₁,₁", "t̂₁,₂", "t̂₁,₃"], get: () => flat(R.st.that[0].concat(R.st.that[1])) },
    { id: "u", sec: "commit", nm: "u", rl: "= B·t̂, sent", cls: "msg", k: "fq", g: 4, get: () => R.st.u, note: () => "4 values" },
    { id: "r", sec: "claim", nm: "r", rl: "r₀ r₁ | r₂ | r₃", cls: "clm", k: "fq", g: 1, cut: [2, 3], get: () => R.r },
    { id: "v", sec: "claim", nm: "v", rl: "claimed", cls: "clm", k: "fq", g: 1, get: () => (R.mode === "claim" ? [R.P.v, R.P.vclaim] : [R.P.v]), bad: () => (R.mode === "claim" ? [1] : []), note: () => (R.mode === "claim" ? "true | claimed" : "= f̃(r)") },
    { id: "e", sec: "fold", nm: "e₀ | e₁", rl: "partials", cls: "prv", k: "fq", g: 4, sg: 4, get: () => flat(R.P.e) },
    { id: "eh", sec: "fold", nm: "ê₀ | ê₁", rl: "G⁻¹(eᵢ)", cls: "prv", k: "dg", g: 4, sg: 16, signed: true, caps: ["ê₀,₀", "ê₀,₁", "ê₀,₂", "ê₀,₃", "ê₁,₀", "ê₁,₁", "ê₁,₂", "ê₁,₃"], get: () => flat(R.P.ehat[0].concat(R.P.ehat[1])) },
    { id: "vD", sec: "fold", nm: "v_D", rl: "= D·ê, sent", cls: "msg", k: "fq", g: 4, get: () => R.P.proof.vD, note: () => "4 values" },
    { id: "c", sec: "fold", nm: "c₀ | c₁", rl: "challenges", cls: "fs", k: "sm", g: 4, sg: 4, signed: true, get: (st) => flat((curTry(st) || R.P).ch.map((k) => A.CHAL[k])) },
    { id: "z", sec: "fold", nm: "z", rl: "z₀ … z₇", cls: "prv", k: "dg", g: 4, sg: 16, signed: true, caps: ["z₀", "z₁", "z₂", "z₃", "z₄", "z₅", "z₆", "z₇"], get: (st) => flat((curTry(st) || R.P).z),
      bad: (st) => { const t = curTry(st); return t ? t.bad.map((b) => 4 * b[0] + b[1]) : []; }, note: (st) => { const z = flat((curTry(st) || R.P).z); return "in " + mi(Math.min.apply(null, z)) + " … " + mi(Math.max.apply(null, z)); } },
    { id: "w0", sec: "next", nm: "s′₀ = ẑ₀…₇", rl: "", cls: "prv", k: "dg", g: 4, sg: 16, signed: true, caps: wCaps(0), get: (st) => wBlock(st, 0), bad: (st) => wBad(st, 0) },
    { id: "w1", sec: "next", nm: "s′₁ = ẑ₈…₁₅", rl: "", cls: "prv", k: "dg", g: 4, sg: 16, signed: true, caps: wCaps(1), get: (st) => wBlock(st, 1), bad: (st) => wBad(st, 1) },
    { id: "w2", sec: "next", nm: "s′₂ = ê", rl: "", cls: "prv", k: "dg", g: 4, sg: 16, signed: true, caps: wCaps(2), get: (st) => wBlock(st, 2), bad: (st) => wBad(st, 2) },
    { id: "w3", sec: "next", nm: "s′₃ = t̂", rl: "", cls: "prv", k: "dg", g: 4, sg: 16, signed: true, caps: wCaps(3), get: (st) => wBlock(st, 3), bad: (st) => wBad(st, 3) },
    { id: "tT", sec: "next", nm: "t′₀ … t′₃", rl: "= A_T·s′ᵢ, sent", cls: "msg", k: "fq", g: 4, sg: 8, get: () => flat(R.P.proof.tT), note: () => "16 values" },
    { id: "alpha", sec: "fs", nm: "α", rl: "ring rows", cls: "fs", k: "fq", g: 1, get: () => [R.P.alpha] },
    { id: "tau0", sec: "fs", nm: "τ₀", rl: "range point", cls: "fs", k: "fq", g: 1, cut: [2, 5], get: () => R.P.tau0 },
    { id: "tau1", sec: "fs", nm: "τ₁", rl: "row batching", cls: "fs", k: "fq", g: 1, get: () => R.P.tau1 },
    { id: "rvirt", sec: "fs", nm: "r_virt", rl: "range sum-check", cls: "clm", k: "fq", g: 1, cut: [2, 5], get: () => R.P.rvirt },
    { id: "gamma", sec: "fs", nm: "γ", rl: "fuses s_claim", cls: "fs", k: "fq", g: 1, get: () => [R.P.gamma] },
    { id: "r2", sec: "fs", nm: "r₂", rl: "relation sum-check", cls: "clm", k: "fq", g: 1, cut: [2, 5], get: () => R.P.r2 },
    { id: "eT", sec: "term", nm: "e′₀ … e′₃", rl: "partials", cls: "msg", k: "fq", g: 4, sg: 8, get: () => flat(R.P.proof.eT) },
    { id: "cT", sec: "term", nm: "c′₀ … c′₃", rl: "challenges", cls: "fs", k: "sm", g: 4, sg: 8, signed: true, get: () => flat(R.P.chT.map((k) => A.CHAL[k])) },
    { id: "zT", sec: "term", nm: "z′₀ … z′₃", rl: "revealed", cls: "msg", k: "sm", g: 4, sg: 8, signed: true, get: () => flat(R.P.proof.zT.slice(0, 4)), note: () => "‖z′‖∞ = " + Math.max.apply(null, flat(R.P.proof.zT).map(Math.abs)) },
    { id: "zT2", sec: "term", nm: "z′₄ … z′₇", rl: "revealed", cls: "msg", k: "sm", g: 4, sg: 8, signed: true, get: () => flat(R.P.proof.zT.slice(4)) },
  ];
  const termPhase = (st) => st.group === "term" || st.id === "verdict";
  function wBlock(st, i) { const w = R.mode === "swap" && termPhase(st) ? R.P.wt : R.P.w; return w.slice(32 * i, 32 * i + 32); }
  function wBad(st, i) {
    const out = [];
    if (R.P.cheat && Math.floor(R.P.cheat.addr / 32) === i) out.push(R.P.cheat.addr % 32);
    if (R.P.swap && termPhase(st) && Math.floor(R.P.swap.addr / 32) === i) out.push(R.P.swap.addr % 32);
    return out;
  }
  /* the step at which each lane first has values */
  function bornIx() { const b = {}; S.forEach((s, i) => s.out.forEach((id) => { if (b[id] === undefined) b[id] = i; })); return b; }
  const CW = { fq: 29, sm: 18, dg: 14 }, GP = { fq: 2, sm: 2, dg: 1 };
  function laneCells(L, vals, st, state) {
    const bad = L.bad ? L.bad(st) : [], n = vals ? vals.length : L.n || 4;
    let h = "";
    for (let x = 0; x < n; x++) {
      if (x > 0 && ((L.sg && x % L.sg === 0) || (L.cut && L.cut.indexOf(x) >= 0))) h += '<span class="gp2"></span>';
      else if (x > 0 && L.g > 1 && x % L.g === 0) h += '<span class="gp"></span>';
      if (!vals) { h += '<span class="cell k-' + L.k + ' empty">·</span>'; continue; }
      const v = vals[x];
      let c = "cell k-" + L.k + " " + L.cls;
      if (bad.indexOf(x) >= 0) c += " bad";
      else if (state) c += " " + state;
      if (L.signed && v === 0 && !state) c += " z0";
      h += '<span class="' + c + '">' + (L.signed ? sg(v) : fq(v)) + "</span>";
    }
    return h;
  }
  function capRow(L) {
    const gw = L.g * CW[L.k] + (L.g - 1) * GP[L.k];
    let h = "";
    L.caps.forEach((c, i) => {
      if (i > 0) h += L.sg && (i * L.g) % L.sg === 0 ? '<span class="gp2" style="visibility:hidden"></span>' : '<span class="gp"></span>';
      h += '<span class="cap" style="width:' + gw + 'px">' + c + "</span>";
    });
    return '<div class="lane ruler"><span class="ln"></span><span class="cells' + (L.k === "dg" ? " tight" : "") + '">' + h + "</span><span></span></div>";
  }
  function renderLanes(st) {
    const born = bornIx();
    const used = new Set(st.out.concat(st.in));
    if (used.has("zT")) used.add("zT2");
    let h = '<div class="lgrid">', states = new Set(), rest = [];
    SECS.forEach((sc) => {
      const lanes = LANES.filter((L) => L.sec === sc.id && (viewAll || used.has(L.id)));
      if (!lanes.length) { rest.push(sc); return; }
      h += '<div class="pg-h ' + sc.cls + '">' + symwrap(sc.h) + '<span class="d">' + sc.d + "</span></div>";
      let lastCap = null;
      lanes.forEach((L) => {
        const known = born[L.id] !== undefined && born[L.id] <= cur || (L.id === "zT2" && born.zT !== undefined && born.zT <= cur);
        const vals = known ? L.get(st) : null;
        const state = st.out.indexOf(L.id) >= 0 || (L.id === "zT2" && st.out.indexOf("zT") >= 0) ? "out" : st.in.indexOf(L.id) >= 0 || (L.id === "zT2" && st.in.indexOf("zT") >= 0) ? "in" : "";
        if (state) states.add(state);
        if (known && L.bad && L.bad(st).length) states.add("bad");
        if (!known) states.add("empty");
        const capOf = typeof L.caps === "function" ? L.caps(st) : L.caps || (L.id === "s1" ? LANES.find((x) => x.id === "s0").caps : null);
        if (capOf && capOf !== lastCap) h += capRow(Object.assign({}, L, { caps: capOf }));
        lastCap = capOf;
        const note = known && L.note ? L.note(st) : "", rl = typeof L.rl === "function" ? L.rl(st) : L.rl;
        h += '<div class="lane" data-lane="' + L.id + '"><span class="ln"><span class="nm ' + L.cls + '">' + L.nm + "</span>" + (rl ? '<span class="rl">' + rl + "</span>" : "") + '</span><span class="cells' + (L.k === "dg" ? " tight" : "") + '">' + laneCells(L, vals, st, state) + '</span><span class="note">' + note + "</span></div>";
      });
    });
    if (rest.length) h += '<div class="lrest">' + (rest.length === SECS.length ? "This step uses no stored values. Lanes:" : "Not used in this step:") + rest.map((sc) => '<button data-unfold="1" class="' + sc.cls + '">' + sc.h.replace(/ w$/, "") + "</button>").join("") + (viewAll ? "" : '<button class="all" data-unfold="1">show all lanes</button>') + "</div>";
    $("polys").innerHTML = h + "</div>";
    const key = [];
    const ks = (cls, t, txt) => key.push('<span class="ck-s"><span class="cell k-sm ' + cls + '">' + t + "</span>" + txt + "</span>");
    if (states.has("out")) ks("prv out", "5", "computed in this step");
    if (states.has("in")) ks("prv in", "5", "read in this step");
    if (states.has("bad")) ks("bad", "5", "altered or failing");
    if (states.has("empty")) ks("empty", "·", "not computed yet");
    $("ckey").innerHTML = key.join("") + '<button class="ck-more" data-tray="key">Legend</button>';
  }
  function syncView() { document.querySelectorAll("#viewSeg button").forEach((b) => b.classList.toggle("on", (b.dataset.v === "all") === viewAll)); }
  const KIND = { set: "setup", prv: "prover", msg: "message", fs: "transcript", ver: "verifier", bad: "reject", acc: "accept" };
  function renderNarr(st) {
    $("narrIx").textContent = "step " + (st.index + 1) + " / " + S.length;
    const kn = $("narrKind");
    kn.className = "narr-kind k-" + (st.kind === "ver" ? "check" : st.kind);
    kn.textContent = KIND[st.kind];
    $("narrH").textContent = st.title;
    $("narrTxt").innerHTML = st.narr;
  }
  function ksBoxes(st) {
    return st.key.map((id) => {
      const k = KEYSTONES.find((x) => x.id === id);
      return '<div class="ks-box"><div class="ks-cap"><span class="gem">◆</span>cornerstone · ' + k.name + '</div><div class="ks-f">' + k.f + '</div><div class="ks-w">' + k.why + "</div></div>";
    }).join("");
  }
  function fullBox(title, body) { return '<div class="full-box"><div class="fc">' + title + '</div><div class="fw">' + body + "</div></div>"; }

  /* ═════════════════════ the working views ═════════════════════ */
  const VIEWS = {};
  VIEWS.ring = function () {
    const a = [3, 0, 0, 1], b = [2, 1, 0, 0], p = A.rmul(a, b);
    check(p.join() === [5, 3, 0, 2].join(), "ring example");
    let h = sec("Multiplying with " + sym("X⁴ = −1"), "negacyclic product",
      eqn("(3 + X³)·(2 + X) = 6 + 3X + 2X³ + <b>X⁴</b> = 6 + 3X + 2X³ <b>− 1</b> = <b>5 + 3X + 2X³</b>") +
      wn("X³·X = X⁴ leaves the four slots and comes back as −1 at X⁰. As coefficient lists: (3, 0, 0, 1)·(2, 1, 0, 0) = " + rt(p) + ". Coefficient k of a product collects the four terms aᵢ·bⱼ with i + j = k, and those with i + j = k + 4, which wrap, with a minus sign (marked ↺ in later steps)."), "prv");
    const sq = 122 * 122;
    check(sq % Q === Q - 1, "122² = −1");
    h += sec("Why q = 229", "X⁴ + 1 splits in two",
      eqn("229 = 8·28 + 5, so q ≡ 5 (mod 8)<br>122² = " + sq + " = 65·229 − 1 ≡ <b>−1</b> (mod 229)<br>X⁴ + 1 = X⁴ − 122² = <b>(X² − 122)(X² + 122)</b> (mod 229)") +
      wn("Neither quadratic has a root mod 229 (±122 are not squares), so R_q is a product of two fields with 229² elements each. Lyubashevsky and Seiler's bound for this splitting says every nonzero element with all coefficients below √(q/2) ≈ 10.7 in size is a unit. Challenge differences have coefficients at most 2, so they are always invertible: the self-test inverts all 552 of them."), "pub");
    return h;
  };
  VIEWS.digits = function () {
    const ex = [194, 85, 86, 228, 0], ix = pk("dg", 0), x = ex[ix], xl = A.lift(x);
    let rows = [], y = xl;
    for (let k = 0; k < 4; k++) { const d = (((y + 2) % 4) + 4) % 4 - 2, ny = (y - d) / 4; rows.push([k, sg(y), "(" + sg(y) + " + 2) mod 4 − 2", { v: sg(d), c: "prv" }, "(" + sg(y) + " − " + (d < 0 ? "(" + sg(d) + ")" : sg(d)) + ")/4 = " + sg(ny)]); y = ny; }
    const ds = A.digitsInt(xl, 4);
    check(md(ds.reduce((s, d, k) => s + d * Math.pow(4, k), 0)) === x, "digit recomposition");
    let h = sec("Writing a residue in balanced base 4", "G⁻¹",
      picker("value", "dg", ex.length, ex.map(String), ix) +
      eqn("x = " + x + (xl === x ? " ≤ 85, so x̃ = " + x : " > 85, so x̃ = " + x + " − 229 = <b>" + sg(xl) + "</b>")) +
      tbl(["level k", "x", "digit rule", "dₖ", "next x"], rows, { left: [2, 4] }) +
      eqn("G·(d₀, d₁, d₂, d₃) = " + ds.map((d, k) => (d < 0 ? "(" + sg(d) + ")" : sg(d)) + "·" + Math.pow(4, k)).join(" + ") + " = " + sg(xl) + " ≡ <b>" + x + "</b> (mod 229)"), "prv");
    const iv = [1, 2, 3, 4].map((k) => A.interval(k));
    h += sec("What k digits can write", "balanced alphabet {−2, −1, 0, 1}",
      tbl(["digits k", "smallest", "largest", "count", "used for"], iv.map((v, i) => [i + 1, sg(v[0]), sg(v[1]), v[1] - v[0] + 1, i === 3 ? "residues of F₂₂₉: f, t, e (256 ≥ 229)" : i === 1 ? "the response z: [−10, 5]" : ""]), { left: [4] }) +
      wn("The alphabet is lopsided (two negative digits, one positive), so the range is too: −170 … 85 for 4 digits. Residues 86 … 228 are read as 86 − 229 … −1 = −143 … −1, which fits. The same rule decomposes every full-size value on this page."), "pub");
    return h;
  };
  VIEWS.setup = function () {
    const Sv = R.pp.S;
    let h = sec("The 32 numbers of S", "SHAKE-256 of the setup seed",
      '<div class="dgrid">' + [0, 1, 2, 3, 4, 5, 6, 7].map((m) => dring("A" + SUB(m), Sv.slice(4 * m, 4 * m + 4), "pub", { wide: true })).join("") + "</div>" +
      wn("Seed “" + A.SETUP_SEED + "”, expanded with SHAKE-256: two bytes per draw, read big-endian, kept if below 229·286 = 65 494, then reduced mod 229. Entry m of a one-row matrix is the ring element (S[4m], S[4m+1], S[4m+2], S[4m+3]) (Section 4.3, (35))."), "pub");
    h += sec("Matrix views", "every matrix is a prefix of S",
      tbl(["matrix", "role", "shape", "reads", "multiplies"], [
        [{ v: "A", c: "pub l" }, { v: "inner commitment", c: "f" }, "1 × 8 over R_q", "S[0…31]", { v: "each block's 8 digit ring elements sᵢ; later z", c: "f" }],
        [{ v: "B", c: "pub l" }, { v: "outer commitment", c: "f" }, "1 × 8 over R_q", "S[0…31]", { v: "the 8 digit ring elements of t̂", c: "f" }],
        [{ v: "D", c: "pub l" }, { v: "opening commitment", c: "f" }, "1 × 8 over R_q", "S[0…31]", { v: "the 8 digit ring elements of ê", c: "f" }],
        [{ v: "A_T", c: "pub l" }, { v: "terminal inner map", c: "f" }, "1 × 8 over R_q", "S[0…31]", { v: "each terminal block s′ᵢ of w", c: "f" }],
      ], { left: [0, 1, 4] }) +
      wn("At full size the matrices have different shapes and read prefixes of different lengths. Here they coincide, so A = B = D = A_T. The commitments stay binding with shared entries (the paper's Lemma 10.20 reduces this to ordinary Module-SIS)."), "pub");
    return h;
  };
  VIEWS.chal = function () {
    let g = '<div class="tscroll"><table class="tbl"><tr><th class="l">index</th><th class="l">c</th><th class="l">index</th><th class="l">c</th><th class="l">index</th><th class="l">c</th><th class="l">index</th><th class="l">c</th></tr>';
    for (let r0 = 0; r0 < 6; r0++) { g += "<tr>"; for (let c0 = 0; c0 < 4; c0++) { const k = r0 * 4 + c0; g += '<td class="l dimc">C[' + k + ']</td><td class="l fs">' + rpoly(A.CHAL[k]) + "</td>"; } g += "</tr>"; }
    g += "</table></div>";
    let h = sec("The 24 challenges", "two coefficients ±1", g + wn("Order: the two positions (0,1), (0,2), (0,3), (1,2), (1,3), (2,3), then the signs (+,+), (+,−), (−,+), (−,−). Every member has ‖c‖₁ = 2 and ‖c‖∞ = 1 (Section 3.2)."), "fs");
    const i0 = pk("ca", 0), i1 = pk("cb", 5);
    const d = A.CHAL[i0].map((x, j) => x - A.CHAL[i1][j]);
    let body = picker("c", "ca", 24, null, i0) + picker("c′", "cb", 24, null, i1);
    if (i0 === i1) body += wn("Pick two different challenges.");
    else {
      const dv = A.rinv(d.map(md)), pr = A.rmul(d.map(md), dv);
      check(pr.join() === "1,0,0,0", "challenge difference inverse");
      body += eqn("c − c′ = (" + rpoly(A.CHAL[i0]) + ") − (" + rpoly(A.CHAL[i1]) + ") = <b>" + rpoly(d) + "</b>") +
        eqn("(c − c′)⁻¹ = " + rt(dv) + "<br>(c − c′)·(c − c′)⁻¹ = " + rt(pr) + " = <b>1</b> " + okm(true)) +
        wn("Why it matters: two accepting answers z, z′ to challenge tuples that differ only in block i give (cᵢ − c′ᵢ)·sᵢ = z − z′, so sᵢ = (cᵢ − c′ᵢ)⁻¹·(z − z′). The inverse need not be short, which is why Akita's binding argument works with these “weak openings” (Section 2.1).");
    }
    h += sec("Differences are invertible", "pick any two", body, "pub");
    return h;
  };
  VIEWS.values = function () {
    const f = R.f;
    let g = '<div class="tscroll"><table class="tbl"><tr><th class="l">x₃x₂ \\ x₁x₀</th><th>00</th><th>01</th><th>10</th><th>11</th></tr>';
    for (let hi = 0; hi < 4; hi++) { g += '<tr><td class="l dimc">' + bitsStr(hi, 2) + "</td>"; for (let lo = 0; lo < 4; lo++) { const u = hi * 4 + lo; g += '<td class="prv">' + f[u] + '<span style="color:var(--dim);font-size:9px"> u=' + u + "</span></td>"; } g += "</tr>"; }
    g += "</table></div>";
    let h = sec("f on {0, 1}⁴", "u = x₀ + 2x₁ + 4x₂ + 8x₃", g + wn("Witness seed " + hexs(R.wseed) + ", expanded with SHAKE-256 like S. Row x₃x₂, column x₁x₀."), "prv");
    h += sec("The multilinear extension", "f̃(r) = Σᵤ eq(r, u)·f(u)",
      eqn("eq(r, u) = Πₖ (rₖ if uₖ = 1, else 1 − rₖ)") +
      wn("At a point of the cube, say r = (1, 0, 1, 0), every factor is 0 or 1 and only u = 5 survives: f̃(1, 0, 1, 0) = f(5) = " + f[5] + ". Between the cube's points f̃ interpolates linearly in each coordinate. A polynomial commitment lets the prover prove the value of f̃ at any point, of its committed f."), "clm");
    return h;
  };
  VIEWS.pack = function () {
    const F = R.st.F;
    let h = sec("Three index fields", "u = j + 4x + 8i",
      '<div class="bsplit"><div class="bs i"><b>x₃</b><i>block i</i></div><div class="bs x"><b>x₂</b><i>position x</i></div><div class="bs c"><b>x₁ x₀</b><i>coefficient j</i></div></div>' +
      wn("Packing 4 consecutive values per ring element makes the two low bits the coefficient index. With M = 2 ring elements per block, the next bit is the position and the top bit the block (Section 4.5, (41))."), "prv");
    h += sec("The four ring elements", "", tbl(["", "block i", "position x", "values f(u)", "as a ring element"], F.map((a, m) => [{ v: "F" + SUB(m), c: "l prv" }, m >> 1, m & 1, "u = " + 4 * m + " … " + (4 * m + 3), { v: dring("", a, "", { wide: true }), c: "l" }]), { left: [0, 4] }) +
      wn("Block f₀ = (F₀, F₁), block f₁ = (F₂, F₃). Each block is committed separately and then all blocks are bound together."), "prv");
    return h;
  };
  VIEWS.decomp = function () {
    const m = pk("dm", 0), j = pk("dj", 0), i = m >> 1, x = m & 1, val = R.st.F[m][j], xl = A.lift(val), ds = A.digitsInt(xl, 4);
    let h = sec("One coefficient", "F" + SUB(m) + "[" + j + "] = " + val,
      picker("ring element", "dm", 4, ["F₀", "F₁", "F₂", "F₃"], m) + picker("coefficient", "dj", 4, null, j) +
      eqn("x̃ = " + (xl === val ? val : val + " − 229 = " + sg(xl)) + " = " + ds.map((d, k) => (d < 0 ? "(" + sg(d) + ")" : sg(d)) + "·4" + SUP(k)).join(" + ")) +
      wn("Its digits land in block " + i + ", position " + x + ": digit k goes to coefficient " + j + " of the digit ring element s" + SUB(i) + "," + SUB(4 * x) + "₊ₖ, i.e. s" + SUB(i) + "[" + (4 * x) + " + k]."), "prv");
    const s = R.st.s[i];
    h += sec("Block " + i + " as 8 digit ring elements", "s" + SUB(i) + " = G⁻¹(F" + SUB(2 * i) + ", F" + SUB(2 * i + 1) + ")",
      '<div class="dgrid">' + s.map((a, p) => dring("x=" + (p >> 2) + " 4" + SUP(p & 3), a, "", { signed: true, hot: p === 4 * x + 0 || p === 4 * x + 1 || p === 4 * x + 2 || p === 4 * x + 3 ? [j] : [] })).join("") + "</div>" +
      grp(["block i", "position x", "digit level k"], "s" + SUB(i) + ",ₚ with p = 4x + k: each position's 4 digit levels in turn", "digit k of F_{i,x}[j]") +
      wn("Magenta: the four digits of F" + SUB(m) + "[" + j + "]. Reading a column of the four “x = " + x + "” ring elements with weights 1, 4, 16, 64 rebuilds F" + SUB(2 * i + x) + ": G = I₂ ⊗ (1, 4, 16, 64)."), "prv");
    return h;
  };
  VIEWS.inner = function () {
    const i = pk("bi", 0), p = pk("bp", 0), s = R.st.s[i], Ar = R.pp.A;
    const prods = s.map((sp, q) => A.rmul(Ar[q], sp.map(md)));
    const sum = prods.reduce((acc, x) => A.radd(acc, x), [0, 0, 0, 0]);
    check(sum.join() === R.st.t[i].join(), "t_i = A·s_i");
    let h = sec("t" + SUB(i) + " = Σₚ Aₚ·s" + SUB(i) + ",ₚ", "8 products, added mod 229",
      picker("block", "bi", 2, null, i) +
      tbl(["p", "Aₚ", "s" + SUB(i) + ",ₚ", "Aₚ·s" + SUB(i) + ",ₚ mod 229"], prods.map((pr, q) => ({ cells: [q, { v: dring("", Ar[q], "pub", { wide: true }), c: "l" }, { v: dring("", s[q], "", { signed: true }), c: "l" }, { v: dring("", pr, "ink", { wide: true }), c: "l" }], cls: "pick" + (q === p ? " on" : ""), attrs: ' data-pick="bp" data-v="' + q + '"' })).concat([{ cells: ["", "", "sum", { v: dring("", sum, "prv", { wide: true }), c: "l" }], cls: "sum" }]), { left: [1, 2, 3] }), "prv");
    const raw = [0, 1, 2, 3].map((k) => rawProd(Ar[p], s[p], k));
    h += sec("One product, coefficient by coefficient", "A" + SUB(p) + "·s" + SUB(i) + "," + SUB(p) + ", click a row above",
      eqn([0, 1, 2, 3].map((k) => "[" + k + "] " + termsLine(Ar[p], s[p], k) + " = " + raw[k] + " ≡ <b>" + fq(raw[k]) + "</b>").join("<br>")) +
      wn("↺ marks a term that wrapped past X³ and came back with its sign flipped."), "pub");
    return h;
  };
  /* entry m of t̂ (or ê) is block i = m >> 2, digit level k = m & 3 */
  const thName = (m, hat) => (hat || "t̂") + SUB(m >> 2) + "," + SUB(m & 3);
  /* The digit table of a G⁻¹ step: a row per coefficient aᵢ[j] (click to pick
     it), a column per digit level. Column k of block i's rows becomes the digit
     ring element âᵢ,ₖ, so each header names it. */
  function digitTable(vecs, nm, hat, key, p0) {
    const rows = [];
    vecs.forEach((a, i) => a.forEach((c, j) => {
      const xl = A.lift(c), r = 4 * i + j;
      rows.push({ cells: [{ v: nm + SUB(i) + "[" + j + "]", c: "l prv" }, c, sg(xl)].concat(A.digitsInt(xl, 4).map((d) => ({ v: sg(d), c: "prv" }))),
        cls: "pick" + (r === p0 ? " on" : "") + (i > 0 && j === 0 ? " blk" : ""), attrs: ' data-pick="' + key + '" data-v="' + r + '"' });
    }));
    return tbl(["", nm + "ᵢ[j]", "x̃"].concat([0, 1, 2, 3].map((k) => "4" + SUP(k) + '<i class="thb">' + hat + "ᵢ," + SUB(k) + "</i>")), rows, { left: [0] });
  }
  /* the digit ring elements of a G⁻¹ step, a row per block; magenta marks the picked coefficient's digits */
  function planeGrid(planes, hat, p0) {
    return planes.map((blk, i) => '<div class="dgrid">' + blk.map((a, k) => dring(thName(4 * i + k, hat), a, "", { signed: true, hot: i === (p0 >> 2) ? [p0 & 3] : [] })).join("") + "</div>").join("");
  }
  /* 128 values over w's digits, a row per segment of w */
  function wGrid(cell) {
    return [["ẑ", 0, 16], ["ê", 16, 24], ["t̂", 24, 32]].map((s) => {
      let g = '<div class="kp-cap"><span class="sym">' + s[0] + "</span> · ring elements " + s[1] + "–" + (s[2] - 1) + '</div><div class="dgrid">';
      for (let m = s[1]; m < s[2]; m++) g += cell(m);
      return g + "</div>";
    }).join("");
  }
  VIEWS.innerdig = function () {
    const th = R.st.that, p0 = pk("tj", 1), pi = p0 >> 2, pj = p0 & 3;
    th.forEach((ti, i) => check([0, 1, 2, 3].map((j) => md(ti.reduce((acc, a, k) => acc + Math.pow(4, k) * a[j], 0))).join() === R.st.t[i].join(), "t_i = Σ_k 4^k·t^_i,k"));
    let h = sec("Each coefficient in 4 digits", "t̂ᵢ,ₖ[j] = digit k of tᵢ[j]", digitTable(R.st.t, "t", "t̂", "tj", p0) +
      wn("Column k of block i's rows becomes the digit ring element t̂ᵢ,ₖ named in its header."), "prv");
    h += sec("t̂ as 8 digit ring elements", "click a row above",
      planeGrid(th, "t̂", p0) +
      grp(["block i", "digit level k"], "t̂₀,₀ … t̂₀,₃, then t̂₁,₀ … t̂₁,₃ (entry 4i + k): the order B reads", "digit k of tᵢ[j]") +
      wn("Magenta: the four digits of t" + SUB(pi) + "[" + pj + "] = " + R.st.t[pi][pj] + ", at coefficient " + pj + " of t̂" + SUB(pi) + ",₀ … t̂" + SUB(pi) + ",₃. Each image recomposes from its four: tᵢ = Σₖ 4ᵏ·t̂ᵢ,ₖ (Section 4.5; (346) in Appendix L.2)."), "prv");
    return h;
  };
  VIEWS.outer = function () {
    const th = R.st.that[0].concat(R.st.that[1]), Br = R.pp.B;
    const prods = th.map((x, m) => A.rmul(Br[m], x.map(md)));
    const sum = prods.reduce((acc, x) => A.radd(acc, x), [0, 0, 0, 0]);
    check(sum.join() === R.st.u.join(), "u = B·t̂");
    return sec("u = B₀·t̂₀,₀ + B₁·t̂₀,₁ + … + B₇·t̂₁,₃", "8 products, added mod 229",
      tbl(["term", "B₀ … B₇", "t̂₀,₀ … t̂₁,₃", "product mod 229"], prods.map((pr, m) => [{ v: "B" + SUB(m) + "·" + thName(m), c: "l ink" }, { v: dring("", Br[m], "pub", { wide: true }), c: "l" }, { v: dring("", th[m], "", { signed: true }), c: "l" }, { v: dring("", pr, "ink", { wide: true }), c: "l" }]).concat([{ cells: ["", "", "u", { v: dring("", sum, "msg", { wide: true }), c: "l" }], cls: "sum" }]), { left: [0, 1, 2, 3] }) +
      wn("B is one row of 8 ring elements read from S: B₀ = (S[0], …, S[3]), …, B₇ = (S[28], …, S[31]). Its entries meet t̂'s in order, so B₀ … B₃ take t̂₀'s four digit levels and B₄ … B₇ take t̂₁'s.") +
      wn("The verifier receives these 4 numbers and nothing else about f. Changing any value of f changes its digits, hence some tᵢ (or finds an A-collision), hence t̂, hence u (or finds a B-collision)."), "msg");
  };
  VIEWS.claim = function () {
    const r = R.r, f = R.f, u0 = pk("cu", 5);
    let rows = [], tot = 0;
    for (let u = 0; u < 16; u++) { const e = A.eq(r, u), p = md(e * f[u]); tot += p; rows.push({ cells: [u, bitsStr(u, 4), { v: e, c: "clm" }, { v: f[u], c: "prv" }, p], cls: "pick" + (u === u0 ? " on" : ""), attrs: ' data-pick="cu" data-v="' + u + '"' }); }
    check(md(tot) === R.P.v, "v = f~(r)");
    rows.push({ cells: ["", "", "", "sum", { v: md(tot), c: "clm" }], cls: "sum" });
    let h = sec("v = Σᵤ eq(r, u)·f(u)", "r = " + rt(r), tbl(["u", "x₃x₂x₁x₀", "eq(r, u)", "f(u)", "product mod 229"], rows, { max: true }) +
      wn("Sum of the 16 products: " + md(tot) + " = f̃(r)." + (R.mode === "claim" ? " The dishonest prover claims <em>" + R.P.vclaim + "</em> instead." : "")), "clm");
    h += sec("eq(r, " + u0 + ")", "click a row", eqn("u = " + u0 + " = " + bitsStr(u0, 4) + "₂ (x₃x₂x₁x₀)<br>eq(r, " + u0 + ") = " + eqLine(r, u0, ["r₀", "r₁", "r₂", "r₃"].map((n, k) => n))) + wn("Point seed " + hexs(R.pseed) + "."), "clm");
    return h;
  };
  VIEWS.split = function () {
    const r = R.r, rc = r.slice(0, 2);
    let h = sec("The three factors", "",
      tbl(["coefficient j", "eq((r₀, r₁), j)", "value"], [0, 1, 2, 3].map((j) => [j + " = " + bitsStr(j, 2) + "₂", eqLine(rc, j, ["r₀", "r₁"]).split(" = ")[0], { v: A.eq(rc, j), c: "clm" }]), { left: [1] }) +
      tbl(["position x", "eq(r₂, x)", "value"], [[0, "1 − r₂", { v: md(1 - r[2]), c: "clm" }], [1, "r₂", { v: r[2], c: "clm" }]], { left: [1] }) +
      tbl(["block i", "eq(r₃, i)", "value"], [[0, "1 − r₃", { v: md(1 - r[3]), c: "clm" }], [1, "r₃", { v: r[3], c: "clm" }]], { left: [1] }), "clm");
    const u = 13, j = u & 3, x = (u >> 2) & 1, i = u >> 3;
    const prod = md(A.eq(rc, j) * (x ? r[2] : md(1 - r[2])) * (i ? r[3] : md(1 - r[3])));
    check(prod === A.eq(r, u), "eq split");
    h += sec("Check one", "u = 13 = j 1, x 1, i 1", eqn("eq((r₀, r₁), " + j + ")·eq(r₂, " + x + ")·eq(r₃, " + i + ") = " + A.eq(rc, j) + "·" + (x ? r[2] : md(1 - r[2])) + "·" + (i ? r[3] : md(1 - r[3])) + " = <b>" + prod + "</b> = eq(r, 13) " + okm(true)), "clm");
    return h;
  };
  VIEWS.partials = function () {
    const r = R.r, F = R.st.F, a0 = md(1 - r[2]), a1 = r[2];
    let h = "";
    [0, 1].forEach((i) => {
      const e = R.P.e[i];
      const lines = [0, 1, 2, 3].map((j) => { const val = md(a0 * F[2 * i][j] + a1 * F[2 * i + 1][j]); check(val === e[j], "partial"); return "e" + SUB(i) + "[" + j + "] = " + a0 + "·" + F[2 * i][j] + " + " + a1 + "·" + F[2 * i + 1][j] + " = <b>" + val + "</b>"; });
      h += sec("e" + SUB(i) + " = (1 − r₂)·F" + SUB(2 * i) + " + r₂·F" + SUB(2 * i + 1), "1 − r₂ = " + a0 + ", r₂ = " + a1, eqn(lines.join("<br>")), "prv");
    });
    const rows = [];
    let tot = 0;
    [0, 1].forEach((i) => [0, 1, 2, 3].forEach((j) => { const wb = i ? r[3] : md(1 - r[3]), wc = A.eq(r.slice(0, 2), j), p = md(wb * wc * R.P.e[i][j]); tot += p; rows.push(["e" + SUB(i) + "[" + j + "]", { v: wb, c: "clm" }, { v: wc, c: "clm" }, { v: R.P.e[i][j], c: "prv" }, p]); }));
    check(md(tot) === R.P.v, "scalar row on partials");
    rows.push({ cells: ["", "", "", "sum", { v: md(tot), c: "clm" }], cls: "sum" });
    h += sec("The scalar row", "Σᵢ eq(r₃, i)·Σⱼ eq((r₀, r₁), j)·eᵢ[j]", tbl(["", "eq(r₃, i)", "eq(r₀r₁, j)", "eᵢ[j]", "product"], rows) +
      wn("8 terms instead of 16: the partials already hold the position part. The sum is f̃(r) = " + R.P.v + "."), "clm");
    return h;
  };
  VIEWS.bindp = function () {
    const p0 = pk("ej", 0), pi = p0 >> 2, pj = p0 & 3;
    let h = sec("ê = G⁻¹(e₀, e₁)", "êᵢ,ₖ[j] = digit k of eᵢ[j]", digitTable(R.P.e, "e", "ê", "ej", p0) +
      wn("Column k of block i's rows becomes the digit ring element êᵢ,ₖ named in its header."), "prv");
    h += sec("ê as 8 digit ring elements", "click a row above",
      planeGrid(R.P.ehat, "ê", p0) +
      grp(["block i", "digit level k"], "ê₀,₀ … ê₀,₃, then ê₁,₀ … ê₁,₃ (entry 4i + k): the order D reads", "digit k of eᵢ[j]") +
      wn("Magenta: the four digits of e" + SUB(pi) + "[" + pj + "] = " + R.P.e[pi][pj] + ", at coefficient " + pj + " of ê" + SUB(pi) + ",₀ … ê" + SUB(pi) + ",₃. The same two rules as t̂ at step " + (stepIx("innerdig") + 1) + "."), "prv");
    const eh = R.P.ehat[0].concat(R.P.ehat[1]), Dr = R.pp.D;
    const prods = eh.map((x, m) => A.rmul(Dr[m], x.map(md)));
    const sum = prods.reduce((acc, x) => A.radd(acc, x), [0, 0, 0, 0]);
    check(sum.join() === R.P.proof.vD.join(), "v_D = D·ê");
    h += sec("v_D = D₀·ê₀,₀ + D₁·ê₀,₁ + … + D₇·ê₁,₃", "sent", tbl(["term", "D₀ … D₇", "ê₀,₀ … ê₁,₃", "product mod 229"], prods.map((pr, m) => [{ v: "D" + SUB(m) + "·" + thName(m, "ê"), c: "l ink" }, { v: dring("", Dr[m], "pub", { wide: true }), c: "l" }, { v: dring("", eh[m], "", { signed: true }), c: "l" }, { v: dring("", pr, "ink", { wide: true }), c: "l" }]).concat([{ cells: ["", "", "v_D", { v: dring("", sum, "msg", { wide: true }), c: "l" }], cls: "sum" }]), { left: [0, 1, 2, 3] }) +
      wn("D is the same row of 8 ring elements of S as B: D₀ … D₃ take ê₀'s four digit levels, D₄ … D₇ take ê₁'s."), "msg");
    return h;
  };
  function chalDraw(log, label) {
    const e = log.find((x) => x.label === label);
    if (!e) return "";
    const rows = e.raw.map((b, ix) => [ix, "0x" + hx(b) + " = " + b, b < 240 ? "kept" : { v: "≥ 240: rejected", c: "no" }, b < 240 ? b % 24 : "", b < 240 ? { v: rpoly(A.CHAL[b % 24]), c: "fs l" } : ""]);
    return tbl(["byte", "value", "", "mod 24", "challenge"], rows, { left: [4] });
  }
  function zTable(z, c, s, bad, pkey) {
    const p0 = pk(pkey, 0);
    const rows = z.map((zp, p) => {
      const a = A.rmul(c[0], s[0][p], true), b = A.rmul(c[1], s[1][p], true);
      return { cells: [p, { v: dring("", a, "", { signed: true }), c: "l" }, { v: dring("", b, "", { signed: true }), c: "l" }, { v: dring("", zp, "", { signed: true, bad: bad.filter((x) => x[0] === p).map((x) => x[1]) }), c: "l" }], cls: "pick" + (p === p0 ? " on" : ""), attrs: ' data-pick="' + pkey + '" data-v="' + p + '"' };
    });
    return tbl(["p", "c₀·s₀,ₚ", "c₁·s₁,ₚ", "zₚ"], rows, { left: [1, 2, 3] });
  }
  /* (c·a)[k] for a sparse challenge c: only its nonzero coefficients, as ±a[j] */
  function sparseTerms(c, a, k) {
    const out = [];
    c.forEach((ci, i) => { if (!ci) return; let j = k - i, sg0 = ci; if (j < 0) { j += 4; sg0 = -ci; } out.push({ j: j, s: sg0, w: k - i < 0 }); });
    return out;
  }
  function sparseExpr(c, a, k, nm) {
    const T = sparseTerms(c, a, k), pv = (v) => (v < 0 ? "(" + sg(v) + ")" : sg(v));
    const ex = T.map((t, ix) => (t.s < 0 ? (ix ? " − " : "−") : ix ? " + " : "") + nm + "[" + t.j + "]" + (t.w ? "↺" : "")).join("");
    const nv = T.map((t, ix) => (t.s < 0 ? (ix ? " − " : "−") : ix ? " + " : "") + pv(a[t.j])).join("");
    const val = T.reduce((acc, t) => acc + t.s * a[t.j], 0);
    return { ex: ex, nv: nv, v: val };
  }
  function zTerms(c, s, p) {
    const rows = [0, 1, 2, 3].map((k) => {
      const a = sparseExpr(c[0], s[0][p], k, "s₀,ₚ"), b = sparseExpr(c[1], s[1][p], k, "s₁,ₚ");
      check(a.v === rawProd(c[0], s[0][p], k) && b.v === rawProd(c[1], s[1][p], k), "sparse product");
      return [k, { v: a.ex + " = " + a.nv + " = <b>" + sg(a.v) + "</b>", c: "l" }, { v: b.ex + " = " + b.nv + " = <b>" + sg(b.v) + "</b>", c: "l" }, { v: sg(a.v + b.v), c: "prv" }];
    });
    return tbl(["k", "(c₀·s₀,ₚ)[k]", "(c₁·s₁,ₚ)[k]", "zₚ[k]"].map((x) => x.replace(/ₚ/g, SUB(p))), rows.map((r0) => r0.map((x) => (typeof x === "object" ? { v: x.v.replace(/ₚ/g, SUB(p)), c: x.c } : x))), { left: [1, 2] }) +
      wn("Only the challenges' two nonzero coefficients contribute. Multiplying by Xⁱ shifts a ring element up by i places; ↺ marks an entry that wrapped past X³ and came back with its sign flipped.");
  }
  VIEWS.try = function (st) {
    const t = R.P.tries[st.view.t], c = t.ch.map((k) => A.CHAL[k]);
    let h = sec("Challenges for nonce " + t.nonce, "c₀ = C[" + t.ch[0] + "] = " + rpoly(c[0]) + ", c₁ = C[" + t.ch[1] + "] = " + rpoly(c[1]), chalDraw(t.log, "c"), "fs");
    h += sec("The response it gives", "rose: outside [−10, 5]", zTable(t.z, c, R.st.s, t.bad, "tp") + zTerms(c, R.st.s, pk("tp", t.bad[0][0])), "prv");
    const zz = flat(t.z);
    h += sec("Against the certificate", "", nbar(Math.max.apply(null, zz), 8, 5, "no", "largest coefficient " + Math.max.apply(null, zz), "limit 5 (magenta); no z can exceed 8") + wn("Two balanced digits write −10 … 5. The smallest possible coefficient is −8, so only the top of the range can fail."), "no");
    return h;
  };
  VIEWS.cdraw = function () {
    const t = R.P.tries[R.P.tries.length - 1];
    return sec("Squeezed bytes", "nonce n = " + t.nonce, chalDraw(t.log, "c") + wn("Each challenge is drawn from SHAKE-256 of the whole transcript so far (u, r, v, v_D, nonce) and the label “c”. Bytes from 240 to 255 would bias the choice and are skipped."), "fs");
  };
  VIEWS.resp = function () {
    const c = R.P.ch.map((k) => A.CHAL[k]), p = pk("rp", 0);
    let h = sec("z = c₀·s₀ + c₁·s₁", "c₀ = " + rpoly(c[0]) + ", c₁ = " + rpoly(c[1]) + "; computed over the integers", zTable(R.P.z, c, R.st.s, [], "rp") +
      grp(["position x", "digit level k"], "z₀ … z₇: zₚ combines s₀,ₚ and s₁,ₚ (p = 4x + k), so the block index is gone", "(c₀·s₀,ₚ + c₁·s₁,ₚ)[j], an integer"), "prv");
    h += sec("One ring element, term by term", "z" + SUB(p) + ", click a row above", zTerms(c, R.st.s, p) + wn("With digits in {−2, …, 1}, a coefficient of z has at most 2 blocks × 2 terms × 2 = 8 in size."), "fs");
    const zz = flat(R.P.z), mx = Math.max.apply(null, zz), mn = Math.min.apply(null, zz);
    h += sec("Against the certificate", "2 digits write −10 … 5", nbar(Math.max(0, mx), 8, 5, "ok", "largest " + sg(mx) + ", smallest " + sg(mn), "limit 5 (magenta); no z can exceed 8") + wn("A response is kept only if every coefficient is at most 5; the smallest possible is −8, inside −10."), "ok");
    const t0 = A.matvec(R.pp.A, R.P.z.map((a) => a.map(md))), t1 = A.radd(A.rmul(c[0], R.st.t[0]), A.rmul(c[1], R.st.t[1]));
    check(t0.join() === t1.join(), "A z = sum c t");
    h += sec("Why one response suffices", "A·z = c₀·t₀ + c₁·t₁", eqn("A·z = " + rt(t0) + "<br>c₀·t₀ + c₁·t₁ = " + rt(t1) + " " + okm(true)) + wn("A·z = A·(c₀·s₀ + c₁·s₁) = c₀·A·s₀ + c₁·A·s₁: ring multiplication commutes, so the response satisfies the combined inner-commitment equation. The verifier will check this on digits, not on z."), "pub");
    return h;
  };
  VIEWS.zdig = function () {
    const dg = R.P.cheat, zh = R.P.zhat, p0 = pk("zj", 0), pp = p0 >> 2, pj = p0 & 3, rows = [];
    R.P.z.forEach((zp, p) => zp.forEach((v, j) => {
      const d0 = zh[2 * p][j], d1 = zh[2 * p + 1][j], bad = dg && dg.p === p && dg.j === j, r = 4 * p + j;
      check(d0 + 4 * d1 === v, "z digits recompose");
      rows.push({ cells: ["z" + SUB(p) + "[" + j + "]", sg(v), { v: sg(d0), c: bad ? "badc" : "prv" }, { v: sg(d1), c: bad ? "badc" : "prv" }, sg(d0) + " + 4·" + (d1 < 0 ? "(" + sg(d1) + ")" : sg(d1))],
        cls: (bad ? "bad " : "") + "pick" + (r === p0 ? " on" : "") + (p > 0 && j === 0 ? " blk" : ""), attrs: ' data-pick="zj" data-v="' + r + '"' });
    }));
    let h = sec("Each coefficient in 2 digits", "click a row", tbl(["", "z", 'low d₀<i class="thb">ẑ₂ₚ</i>', 'high d₁<i class="thb">ẑ₂ₚ₊₁</i>', "d₀ + 4·d₁"], rows, { max: true }) +
      wn(dg ? "The rose row is the cheat: " + sg(dg.was[0]) + " + 4·" + sg(dg.was[1]) + " rewritten as " + sg(dg.now[0]) + " + 4·(" + sg(dg.now[1]) + "). Every equation over the digits still holds." : "The digits of every z coefficient are in {−2, −1, 0, 1}, as the next level will check."), "prv");
    let g = "";
    for (let q = 0; q < 4; q++) g += '<div class="dgrid">' + [0, 1, 2, 3].map((n) => { const m = 4 * q + n; return dring("ẑ" + SUB(m) + " z" + SUB(m >> 1) + (m & 1 ? " hi" : " lo"), zh[m], "", { signed: true, hot: (m >> 1) === pp ? [pj] : [], bad: dg && (m >> 1) === dg.p ? [dg.j] : [] }); }).join("") + "</div>";
    h += sec("ẑ as 16 digit ring elements", "ẑ₂ₚ low, ẑ₂ₚ₊₁ high", g +
      grp(["zₚ, p = 0 … 7", "low, high"], "ẑ₀ = z₀ low, ẑ₁ = z₀ high, ẑ₂ = z₁ low, …, ẑ₁₅ = z₇ high", "the low or the high digit of zₚ[j]") +
      wn((dg && dg.p === pp && dg.j === pj ? "Rose: the cheat's two digits for z" : "Magenta: the two digits of z") + SUB(pp) + "[" + pj + "] = " + sg(R.P.z[pp][pj]) + ", at coefficient " + pj + " of ẑ" + SUB(2 * pp) + " and ẑ" + SUB(2 * pp + 1) + ". As in t̂ and ê, the new digit index changes fastest, but here it follows the entry index p rather than a block: zₚ = ẑ₂ₚ + 4·ẑ₂ₚ₊₁ ((347) in Appendix L.2)."), "prv");
    return h;
  };
  VIEWS.nextw = function () {
    let h = sec("Layout of w", "128 digits, 7 index bits",
      '<div class="layout"><div class="lz" style="flex:64">ẑ · 64 digits · ring elements 0–15</div><div class="le lb" style="flex:32">ê · 32 · 16–23</div><div class="lt lb" style="flex:32">t̂ · 32 · 24–31</div></div>' +
      tbl(["segment", "ring elements", "w indices", "holds, in order", "terminal block"], [
        [{ v: "ẑ", c: "l prv" }, "0 – 15", "0 – 63", { v: "z₀ low, z₀ high, z₁ low, …, z₇ high: the response, 2 digits", c: "f" }, "s′₀ (0–7), s′₁ (8–15)"],
        [{ v: "ê", c: "l prv" }, "16 – 23", "64 – 95", { v: "ê₀,₀ … ê₀,₃, ê₁,₀ … ê₁,₃: the partials, 4 digits", c: "f" }, "s′₂"],
        [{ v: "t̂", c: "l prv" }, "24 – 31", "96 – 127", { v: "t̂₀,₀ … t̂₀,₃, t̂₁,₀ … t̂₁,₃: the inner images, 4 digits", c: "f" }, "s′₃"],
      ], { left: [0, 3] }) +
      grp(["ẑ", "ê", "t̂"], "the three segments end to end; each keeps the order it was made in", "digit j + 4·(ring element) of w") +
      wn("Index u of w = coefficient j + 4·(ring element). For the terminal, ring element = position x + 8·block i, so u = j + 4x + 32i: 2 coefficient bits, 3 position bits, 2 block bits. w̃ is the multilinear extension over these 7 bits."), "prv");
    h += fullBox("Akita at full size", "The witness of the next level also carries the digits of the quotient polynomials (on the quotient-lift route) and of the compression chains, and the whole vector is committed with the next level's two-tier commitment. In the paper's running example a polynomial of 2³⁰ values becomes a level-1 witness of 56 149 ring elements (Table 2).");
    return h;
  };
  VIEWS.tstate = function () {
    const i = pk("ti", 0), b = R.P.tblocks[i], Ar = R.pp.AT;
    const prods = b.map((x, q) => A.rmul(Ar[q], x.map(md)));
    const sum = prods.reduce((acc, x) => A.radd(acc, x), [0, 0, 0, 0]);
    check(sum.join() === R.P.proof.tT[i].join(), "t' = A_T s'");
    return sec("t′" + SUB(i) + " = Σₓ A_T,ₓ·s′" + SUB(i) + ",ₓ", "pick a block",
      picker("block", "ti", 4, ["s′₀ (ẑ₀…₇)", "s′₁ (ẑ₈…₁₅)", "s′₂ (ê)", "s′₃ (t̂)"], i) +
      tbl(["x", "A_T,ₓ", "s′" + SUB(i) + ",ₓ", "product mod 229"], prods.map((pr, x) => [x, { v: dring("", Ar[x], "pub", { wide: true }), c: "l" }, { v: dring("", b[x], "", { signed: true }), c: "l" }, { v: dring("", pr, "ink", { wide: true }), c: "l" }]).concat([{ cells: ["", "", "t′" + SUB(i), { v: dring("", sum, "msg", { wide: true }), c: "l" }], cls: "sum" }]), { left: [1, 2, 3] }) +
      grp(["block i", "position x"], "s′ᵢ,ₓ = ring element 8i + x of w: s′₀ = ẑ₀ … ẑ₇, s′₁ = ẑ₈ … ẑ₁₅, s′₂ = ê, s′₃ = t̂", "w's digits as they are: the terminal applies no G⁻¹") +
      wn("All four sent: " + R.P.proof.tT.map((t, k) => "t′" + SUB(k) + " = " + rt(t)).join(", ") + ". A non-final fold would instead commit to w with a two-tier commitment like u (Fig. 4, step 3)."), "msg");
  };
  /* the five rows as ring equations, from the digits of w */
  function rowSides() {
    const P = R.P, c = P.ch.map((k) => A.CHAL[k]), r = R.r;
    const e = [0, 1].map((i) => A.gcomp(P.ehat[i])[0]);
    const z = []; for (let p = 0; p < 8; p++) z.push(P.zhat[2 * p].map((d0, j) => d0 + 4 * P.zhat[2 * p + 1][j]));
    const Gz = A.gcomp(z.map((a) => a.map(md)));
    const tt = [0, 1].map((i) => A.gcomp(R.st.that[i])[0]);
    const L0 = A.radd(A.rmul(c[0], e[0]), A.rmul(c[1], e[1])), R0 = A.radd(A.rscale(Gz[0], md(1 - r[2])), A.rscale(Gz[1], r[2]));
    const L1 = A.radd(A.rmul(c[0], tt[0]), A.rmul(c[1], tt[1])), R1 = A.matvec(R.pp.A, z.map((a) => a.map(md)));
    const L2 = A.matvec(R.pp.B, R.st.that[0].concat(R.st.that[1]).map((a) => a.map(md))), R2 = R.st.u;
    const L3 = A.matvec(R.pp.D, P.ehat[0].concat(P.ehat[1]).map((a) => a.map(md))), R3 = P.proof.vD;
    let L4 = 0; [0, 1].forEach((i) => [0, 1, 2, 3].forEach((j) => { L4 += (i ? r[3] : md(1 - r[3])) * A.eq(r.slice(0, 2), j) * e[i][j]; }));
    return { c: c, e: e, z: z, Gz: Gz, tt: tt, L: [L0, L1, L2, L3, md(L4)], Rr: [R0, R1, R2, R3, P.vclaim] };
  }
  VIEWS.rows = function () {
    const X = rowSides();
    const okr = (k) => (k < 4 ? X.L[k].join() === X.Rr[k].join() : X.L[k] === X.Rr[k]);
    const rows = [
      ["0", "fold evaluation", "Σᵢ cᵢ·eᵢ", "Σₓ eq(r₂, x)·(G z)ₓ"], ["1", "inner A", "Σᵢ cᵢ·tᵢ", "A·z"], ["2", "outer B", "B·t̂", "u"], ["3", "opening D", "D·ê", "v_D"], ["4", "scalar", "Σᵢ eq(r₃, i) Σⱼ eq(r₀r₁, j)·eᵢ[j]", "v"],
    ].map((x, k) => ({ cells: [x[0], { v: x[1], c: "l" }, { v: x[2] + " = " + (k < 4 ? rt(X.L[k]) : X.L[k]), c: "l prv" }, { v: x[3] + " = " + (k < 4 ? rt(X.Rr[k]) : X.Rr[k]), c: "l" + (k === 2 ? " msg" : k === 3 ? " msg" : k === 4 ? " clm" : " prv") }, { v: okr(k) ? "✓" : "✗", c: okr(k) ? "ok" : "no" }], cls: okr(k) ? "" : "bad" }));
    let h = sec("The rows of Figure 5, evaluated", "left side from w's digits", tbl(["row", "", "left side", "right side", ""], rows, { left: [1, 2, 3] }), "prv");
    h += sec("Where the digits enter", "every side is linear in w",
      tbl(["rebuilds", "from", "its grouping, read back"], [
        [{ v: "eᵢ = Σₖ 4ᵏ·êᵢ,ₖ", c: "l prv" }, { v: "ê", c: "l" }, { v: chain(["block i", "digit level k"]), c: "l" }],
        [{ v: "tᵢ = Σₖ 4ᵏ·t̂ᵢ,ₖ", c: "l prv" }, { v: "t̂", c: "l" }, { v: chain(["block i", "digit level k"]), c: "l" }],
        [{ v: "zₚ = ẑ₂ₚ + 4·ẑ₂ₚ₊₁", c: "l prv" }, { v: "ẑ", c: "l" }, { v: chain(["zₚ", "low, high"]), c: "l" }],
        [{ v: "(G z)ₓ = Σₖ 4ᵏ·z₄ₓ₊ₖ", c: "l prv" }, { v: "z", c: "l" }, { v: chain(["position x", "digit level k"]), c: "l" }],
      ], { left: [0, 1, 2] }) +
      wn("(G z)ₓ rebuilds position x of the folded blocks: (G z)₀ = " + rt(X.Gz[0]) + " = c₀·F₀ + c₁·F₂, (G z)₁ = " + rt(X.Gz[1]) + " = c₀·F₁ + c₁·F₃. Row 0 says that evaluating the folded blocks equals folding the partials; row 1 says z is the fold of what t₀, t₁ commit to. Every multiplier is public: challenges, gadget powers, eq weights, entries of S."), "pub");
    const g0 = A.radd(A.rmul(X.c[0], R.st.F[0]), A.rmul(X.c[1], R.st.F[2]));
    check(g0.join() === X.Gz[0].join() || R.mode === "digit", "G z_0 = c0 F0 + c1 F2");
    return h;
  };
  function drawRows(label, n) {
    const e = R.P.log.find((x) => x.label === label);
    return e.raw.map((x, ix) => [label + (n > 1 ? "" : ""), ix, x, x < 65494 ? "kept" : { v: "≥ 65 494: rejected", c: "no" }, x < 65494 ? { v: x % Q, c: "fs" } : ""]);
  }
  VIEWS.alpha = function () {
    const rows = drawRows("alpha", 1).concat(drawRows("tau0", 7), drawRows("tau1", 3));
    return sec("Squeezed after t′", "2 bytes per draw", tbl(["label", "draw", "value", "", "mod 229"], rows.map((r0) => [{ v: { alpha: "α", tau0: "τ₀", tau1: "τ₁" }[r0[0]], c: "l fs" }].concat(r0.slice(1))), { left: [0] }) +
      wn("α = " + R.P.alpha + ", τ₀ = " + rt(R.P.tau0) + ", τ₁ = " + rt(R.P.tau1) + ". The order matters (Fig. 6): w is bound, then α, τ₀ and τ₁ are drawn, so neither the quotient-free weights nor the range point can be anticipated."), "fs");
  };
  VIEWS.kappa = function () {
    const al = R.P.alpha, c0 = R.P.ch.map((k) => A.CHAL[k])[0], kc = A.kappa(c0, al);
    const pw = [0, 1, 2, 3].map((j) => A.powm(al, j));
    const lines = [0, 1, 2, 3].map((j) => {
      const parts = [];
      c0.forEach((a, s) => { if (!a) return; const wrap = s + j >= 4, e = wrap ? s + j - 4 : s + j; parts.push((wrap ? (a > 0 ? "−" : "+") : a > 0 ? "+" : "−") + " α" + SUP(e) + (wrap ? "↺" : "")); });
      let s = parts.join(" ").replace(/^\+ /, "").replace(/^− /, "−");
      return "κ(" + j + ") = " + s + " = <b>" + kc[j] + "</b>";
    });
    let h = sec("κ for c₀ = " + rpoly(c0), "α = " + al + "; α⁰…α³ = " + pw.join(", "), eqn(lines.join("<br>")) +
      wn("c₀·Xʲ has the terms of c₀ shifted up by j; a term pushed past X³ wraps with a minus sign (↺). Evaluating the reduced polynomial at α gives κ(j)."), "pub");
    const e0 = R.P.e[0], lhs = A.reval(A.rmul(c0, e0), al), rhs = md(kc.reduce((s, k, j) => s + k * e0[j], 0));
    check(lhs === rhs, "Lemma 7.3");
    const bad = A.reval(c0, al) * A.reval(e0, al) % Q;
    h += sec("Check it on c₀·e₀", "Lemma 7.3", eqn("(c₀·e₀ mod X⁴ + 1)(α) = " + rt(A.rmul(c0, e0)) + " at α = <b>" + lhs + "</b><br>Σⱼ κ(j)·e₀[j] = " + kc.map((k, j) => k + "·" + e0[j]).join(" + ") + " = <b>" + rhs + "</b> " + okm(lhs === rhs) + "<br>c₀(α)·e₀(α) = " + A.reval(c0, al) + "·" + A.reval(e0, al) + " = " + bad + (bad !== lhs ? " ≠ " + lhs + ": evaluating without reducing is wrong" : "")), "pub");
    const W = R.P.rel.W, Y = R.P.rel.Y, w = R.P.w;
    const rows = W.map((Wr, row) => { const s = md(Wr.reduce((acc, x, u) => acc + x * md(w[u]), 0)); return { cells: [row, { v: ROWN[row], c: "l" }, s, Y[row], { v: s === Y[row] ? "✓" : "✗", c: s === Y[row] ? "ok" : "no" }], cls: s === Y[row] ? "" : "bad" }; });
    h += sec("Every row as a field row", "Σᵤ W_row(u)·w(u) = Y_row(α)", tbl(["row", "", "Σ W·w", "Y(α)", ""], rows, { left: [1] }) +
      wn("Y = 0 for rows 0 and 1, u(α) for row 2, v_D(α) for row 3 and v for the scalar row (no α there). A false ring row passes at a random α with probability at most 3/229 (the reduced residual has degree below 4)."), "pub");
    return h;
  };
  VIEWS.batch = function () {
    const rel = R.P.rel, t1 = R.P.tau1;
    const rows = rel.eps.map((e, row) => [row, bitsStr(row, 3), { v: ROWN[row], c: "l" }, eqLine(t1, row, ["τ₁[0]", "τ₁[1]", "τ₁[2]"]).replace(/ = (\d+)$/, ""), { v: e, c: "fs" }, rel.Y[row], md(e * rel.Y[row])]);
    rows.push({ cells: ["", "", "", "", "", "V", { v: rel.V, c: "pub" }], cls: "sum" });
    let h = sec("ε_row = eq(τ₁, row)", "τ₁ = " + rt(t1), tbl(["row", "bits", "", "eq(τ₁, row)", "ε", "Y", "ε·Y"], rows, { left: [2, 3] }), "fs");
    const w = R.P.w, tot = md(w.reduce((s, x, u) => s + md(x) * rel.m[u], 0));
    check(tot === rel.V || R.mode === "claim", "sum w m = V");
    const g = wGrid((m) => dring("", rel.m.slice(4 * m, 4 * m + 4), "pub", { wide: true }));
    h += sec("m: one public weight per digit", "m(u) = Σ ε_row·W_row(u)", g + eqn("Σᵤ w(u)·m(u) = <b>" + tot + "</b> " + (tot === rel.V ? "= V " + okm(true) : "≠ V = " + rel.V + " " + okm(false))) +
      wn("128 weights, grouped by ring element of w. The prover never sends this sum; the relation sum-check proves it, with the range claim fused in." + (R.mode === "claim" ? " With the false v the two sides differ by ε₄·1 = " + rel.eps[4] + "." : "")), "pub");
    return h;
  };
  VIEWS.rangeid = function () {
    const rows = [-3, -2, -1, 0, 1, 2].map((w) => { const s = w * (w + 1), q = A.qsq(s); return [sg(w), w >= -2 && w <= 1 ? "yes" : { v: "no", c: "no" }, s, s + "·(" + s + " − 2) = " + (s * (s - 2)), { v: q, c: q ? "no" : "ok" }]; });
    let h = sec("Pairing the digits", "Q(w) = Q_sq(w·(w + 1))", tbl(["w", "in alphabet", "s = w(w + 1)", "s·(s − 2)", "mod 229"], rows) +
      eqn("(w − j)(w + j + 1) = w(w + 1) − j(j + 1): j = 0 pairs 0 with −1 (s = 0), j = 1 pairs 1 with −2 (s = 2)"), "pub");
    const sv = R.P.svals, ca = R.P.cheat ? R.P.cheat.addr : -1;
    const g = wGrid((m) => dring("", sv.slice(4 * m, 4 * m + 4), "", { bad: ca >= 0 && (ca >> 2) === m ? [ca & 3] : [] }));
    h += sec("s(x) for the 128 digits of w", "never committed", g + wn("Every s is 0 or 2 for an honest w." + (ca >= 0 ? " The altered digit gives s = " + sv[ca] + ", and Q_sq(" + sv[ca] + ") = " + A.qsq(sv[ca]) + " ≠ 0." : "") + " The sum-check below proves Σₓ eq(τ₀, x)·Q_sq(s(x)) = 0. One nonzero term makes the sum nonzero unless τ₀ happens to give it weight 0."), "prv");
    h += fullBox("Akita at full size", "Digit bases up to 64 make Q_sq degree up to 32, so the range check runs as a shallow product tree of degree-2 and degree-4 sum-checks; for b⋆ ≤ 8 one sum-check suffices, as here (Section 6.1).");
    return h;
  };
  /* w's address bits, lowest first: round k + 1 of a sum-check over w binds bit k */
  const ADDR_BIT = ["coefficient bit 0", "coefficient bit 1", "ring-element bit 0", "ring-element bit 1", "ring-element bit 2", "ring-element bit 3", "ring-element bit 4"];
  VIEWS.round = function (st) {
    const sc = st.view.sc, k = st.view.k, RS = sc === "range" ? R.P.range : R.P.fused, rd = RS.rounds[k];
    const half = rd.tables[0].length / 2, up0 = Math.min(pk("up", 0), half - 1);
    const gs = md(rd.g[0] + rd.g[1]), ok = gs === rd.claimIn;
    const names = sc === "range" ? ["eq(τ₀, ·)", "s"] : ["w", "m", "eq(r_virt, ·)"];
    const nm2 = sc === "range" ? ["E", "S"] : ["W", "M", "E"];
    const rows = [];
    for (let up = 0; up < half; up++) {
      const cells = [{ v: up, c: "dimc" }];
      rd.tables.forEach((t) => cells.push(t[2 * up] + " | " + t[2 * up + 1]));
      rd.contrib[up].forEach((h) => cells.push(h));
      rows.push({ cells: cells, cls: "pick" + (up === up0 ? " on" : ""), attrs: ' data-pick="up" data-v="' + up + '"' });
    }
    rows.push({ cells: [{ v: "g(t)", c: "l" }].concat(names.map(() => ""), rd.g.map((g) => ({ v: g, c: "msg" }))), cls: "sum" });
    const sumf = sc === "range" ? "eq(τ₀, ·)·Q_sq(s)" : "w·m + γ·eq(r_virt, ·)·w·(w + 1)";
    let h = sec("g" + SUB(k + 1) + "(t), pair by pair", half + " pair" + (half > 1 ? "s" : "") + " (x" + SUB(k) + " = 0 | 1, " + ADDR_BIT[k] + " of w); summand " + sumf,
      tbl(["pair"].concat(names.map((n) => n + " at 0 | 1"), ["t = 0", "t = 1", "t = 2", "t = 3"]), rows, { max: true }), "prv");
    /* the picked pair at t = 2, derived */
    const tv = 2, vals = rd.tables.map((t) => md((1 - tv) * t[2 * up0] + tv * t[2 * up0 + 1]));
    const lin = rd.tables.map((t, ix) => nm2[ix] + "(2) = −" + t[2 * up0] + " + 2·" + t[2 * up0 + 1] + " = " + vals[ix]).join("<br>");
    let hv;
    if (sc === "range") hv = "h(2) = E(2)·Q_sq(S(2)) = " + vals[0] + "·" + vals[1] + "·(" + vals[1] + " − 2) = <b>" + md(vals[0] * A.qsq(vals[1])) + "</b>";
    else hv = "h(2) = W·M + γ·E·W·(W + 1) = " + vals[0] + "·" + vals[1] + " + " + R.P.gamma + "·" + vals[2] + "·" + vals[0] + "·" + md(vals[0] + 1) + " = <b>" + md(vals[0] * vals[1] + R.P.gamma * vals[2] * md(vals[0] * (vals[0] + 1))) + "</b>";
    check(md(sc === "range" ? vals[0] * A.qsq(vals[1]) : vals[0] * vals[1] + R.P.gamma * vals[2] * md(vals[0] * (vals[0] + 1))) === rd.contrib[up0][2], "pair contribution");
    h += sec("Pair " + up0 + " at t = 2", "click a row; each table is a line in t", eqn(lin + "<br>" + hv) +
      wn("Each table entry pair (a, b) is the line (1 − t)·a + t·b; t = 0 and 1 give the table itself, t = 2 and 3 extend the line. That is why one round needs only the table values."), "pub");
    const L = A.lagBasis(rd.r), co = md(rd.g[0] * L[0] + rd.g[1] * L[1] + rd.g[2] * L[2] + rd.g[3] * L[3]);
    check(co === rd.claimOut, "Lagrange");
    h += sec("The verifier", ok ? "round " + (k + 1) + " passes" : "round " + (k + 1) + " fails",
      eqn("g(0) + g(1) = " + rd.g[0] + " + " + rd.g[1] + " = <b>" + gs + "</b> " + (ok ? "= " : "≠ ") + (k === 0 ? (sc === "range" ? "0, the claimed sum " : "V + γ·s_claim = " + rd.claimIn + " ") : "g" + SUB(k) + "(r" + SUB(k) + ") = " + rd.claimIn + " ") + okm(ok)) +
      (ok ? eqn("r" + SUB(k + 1) + " = " + rd.r + " (squeezed after absorbing g" + SUB(k + 1) + ")<br>L(r) = (" + L.join(", ") + ") for t = 0, 1, 2, 3<br>g(r" + SUB(k + 1) + ") = " + rd.g.map((g, ix) => g + "·" + L[ix]).join(" + ") + " = <b>" + co + "</b>: the claim for round " + (k + 2 <= 7 ? k + 2 : "the final check")) : wn("The verifier stops here.")), ok ? "ok" : "no");
    if (ok && half > 1) {
      const nt = rd.tables.map((t) => { const o = []; for (let up = 0; up < half; up++) o.push(md((1 - rd.r) * t[2 * up] + rd.r * t[2 * up + 1])); return o; });
      h += sec("The prover folds its tables at r" + SUB(k + 1), "T′[i] = (1 − r)·T[2i] + r·T[2i + 1]", nt.map((t, ix) => '<div class="kp-cap">' + names[ix] + ", " + t.length + " values</div>" + chips(t, ix === 0 && sc === "fused" ? "prv" : "pub")).join(""), "prv");
    }
    return h;
  };
  VIEWS.rangefin = function () {
    const P = R.P, rd = P.range.rounds[6], ev = A.eqpt(P.tau0, P.rvirt), rhs = md(ev * A.qsq(P.sclaim));
    check(rhs === rd.claimOut, "range final");
    check(A.mle(P.svals, P.rvirt) === P.sclaim, "s_claim");
    const fs = P.tau0.map((t, k) => "(" + t + "·" + P.rvirt[k] + " + " + md(1 - t) + "·" + md(1 - P.rvirt[k]) + ")");
    return sec("g₇(r₇) = eq(τ₀, r_virt)·Q_sq(s_claim)", "r_virt = " + rt(P.rvirt),
      eqn("eq(τ₀, r_virt) = Πₖ (τ₀[k]·rₖ + (1 − τ₀[k])(1 − rₖ))<br>= " + fs.join("·") + " = <b>" + ev + "</b>") +
      eqn("Q_sq(s_claim) = " + P.sclaim + "·(" + P.sclaim + " − 2) = " + A.qsq(P.sclaim) + "<br>eq·Q_sq = " + ev + "·" + A.qsq(P.sclaim) + " = <b>" + rhs + "</b> = g₇(r₇) = " + rd.claimOut + " " + okm(rhs === rd.claimOut)) +
      wn("The prover's folded s-table ends on s_claim = " + P.sclaim + ", the multilinear extension of the 128 values s(x) at r_virt; it is sent, and the next sum-check must show it is consistent with w."), "ok");
  };
  VIEWS.fusedclaim = function () {
    const P = R.P;
    return sec("The claimed sum", "", eqn("V + γ·s_claim = " + P.rel.V + " + " + P.gamma + "·" + P.sclaim + " = <b>" + md(P.rel.V + P.gamma * P.sclaim) + "</b>") +
      eqn("Σₓ w(x)·m(x) = V &nbsp;(the batched rows)<br>Σₓ eq(r_virt, x)·w(x)(w(x) + 1) = Σₓ eq(r_virt, x)·s(x) = s̃(r_virt) = s_claim") +
      wn("Three tables enter: w (the witness), m (public weights) and eq(r_virt, ·) (public). The summand w·m + γ·eq·w·(w + 1) has degree 3 in each variable, so each round sends g(0), …, g(3). No compression digits here, so the binariness term of (125) is absent."), "pub");
  };
  VIEWS.fusedfin = function () {
    const P = R.P, Vd = R.V.data, rd = P.fused.rounds[6], vW = P.vW;
    const rhs = md(vW * Vd.mr2 + P.gamma * Vd.eqrr * md(vW * (vW + 1)));
    check(rhs === rd.claimOut, "fused final");
    let h = sec("The check", "r₂ = " + rt(P.r2), eqn("v_W·m̃(r₂) + γ·eq(r_virt, r₂)·v_W·(v_W + 1)<br>= " + vW + "·" + Vd.mr2 + " + " + P.gamma + "·" + Vd.eqrr + "·" + vW + "·" + md(vW + 1) + " = <b>" + rhs + "</b> = g₇(r₇) " + okm(rhs === rd.claimOut)), "ok");
    const rows = Vd.rows.map((x, row) => [row, { v: ROWN[row], c: "l" }, { v: Vd.rel.eps[row], c: "fs" }, x, md(Vd.rel.eps[row] * x)]);
    rows.push({ cells: ["", "", "", "m̃(r₂)", { v: Vd.mr2, c: "pub" }], cls: "sum" });
    h += sec("m̃(r₂), row by row", "m̃(r₂) = Σ ε_row·W̃_row(r₂)", tbl(["row", "", "ε", "W̃_row(r₂)", "product"], rows, { left: [1] }), "pub");
    const om = Vd.omega, Sv = R.pp.S;
    const srows = om.map((o, p) => ["S[" + p + "]", { v: Sv[p], c: "pub" }, o, md(o * Sv[p])]);
    srows.push({ cells: ["", "", "σ_S", { v: Vd.sigmaS, c: "pub" }], cls: "sum" });
    check(md(Vd.mlocal + Vd.sigmaS) === Vd.mr2, "sigma split");
    h += sec("σ_S = Σₚ S[p]·ω̄(p)", "the setup's share of m̃(r₂)", tbl(["", "S[p]", "ω̄(p)", "product"], srows, { max: true }) +
      eqn("m̃(r₂) = local part + σ_S = " + Vd.mlocal + " + " + Vd.sigmaS + " = <b>" + Vd.mr2 + "</b> " + okm(true)) +
      wn("ω̄(p) adds up every use of S[p] in rows 1–3 (as entries of A, B and D), weighted by ε and by eq(r₂, ·) at the digits it multiplies. The local part is what remains: challenges, gadget powers, eq(r₂, x) and the scalar row."), "pub");
    h += fullBox("Akita at full size: setup offloading", "σ_S is the only part of the check that scans the setup. Akita precommits every setup prefix a fold may offload; the prover supplies σ_S, a setup-product sum-check reduces it to one opening of that precommitted S, and the next fold checks that opening beside its witness (Section 2.2, (6)–(7)). With a constant number of such folds the verifier runs in Õ(N^(1/K)) time.");
    return h;
  };
  VIEWS.newclaim = function () {
    const P = R.P;
    return sec("Before and after the fold", "the same kind of claim", tbl(["", "the opening claim", "the claim passed down"], [
      [{ v: "polynomial", c: "l" }, { v: "f: 16 values in F₂₂₉", c: "l prv" }, { v: "w: 128 digits in {−2, …, 1}", c: "l prv" }],
      [{ v: "bound by", c: "l" }, { v: "u = " + rt(R.st.u) + " (two tiers)", c: "l msg" }, { v: "t′₀ … t′₃ (terminal state)", c: "l msg" }],
      [{ v: "point", c: "l" }, { v: "r = " + rt(R.r), c: "l clm" }, { v: "r₂ = " + rt(P.r2), c: "l clm" }],
      [{ v: "value", c: "l" }, { v: "v = " + P.vclaim, c: "l clm" }, { v: "v_W = " + P.vW, c: "l clm" }],
      [{ v: "known small", c: "l" }, { v: "no: any residues", c: "l" }, { v: "yes: the range check", c: "l ok" }],
    ], { left: [0, 1, 2] }) + wn("Checked: v_W = w̃(r₂) = " + A.mle(P.w.map(md), P.r2) + " by direct evaluation of the 128 digits " + okm(A.mle(P.w.map(md), P.r2) === P.vW) + ". The verifier cannot do that; the terminal level proves it."), "clm");
  };
  VIEWS.tsplit = function () {
    const r2 = R.P.r2, a = R.P.a;
    let h = sec("ρ from r₂", "r₂ = " + rt(r2),
      '<div class="bsplit"><div class="bs i"><b>r₂[5], r₂[6]</b><i>block i of 4</i></div><div class="bs x"><b>r₂[2], r₂[3], r₂[4]</b><i>position x of 8</i></div><div class="bs c"><b>r₂[0], r₂[1]</b><i>coefficient j</i></div></div>' +
      tbl(["x", "bits", "aₓ = eq(ρ_pos, x)"], a.map((v, x) => [x, bitsStr(x, 3), { v: v, c: "clm" }])) +
      tbl(["j", "eq(ρ_coef, j)"], [0, 1, 2, 3].map((j) => [j, { v: A.eq(r2.slice(0, 2), j), c: "clm" }])) +
      tbl(["i", "eq(ρ_blk, i)"], [0, 1, 2, 3].map((i) => [i, { v: A.eq(r2.slice(5, 7), i), c: "clm" }])), "clm");
    if (R.P.swap) h += sec("The swap", "", eqn("w[" + R.P.swap.addr + "]: " + sg(R.P.swap.was) + " → <span class=\"no\">" + sg(R.P.swap.now) + "</span>, still a valid digit") + wn("t′ was computed from the original w. Everything from here uses the altered block s′₀."), "no");
    return h;
  };
  VIEWS.tpart = function () {
    const i = pk("ei", 0), b = R.P.sblk[i], a = R.P.a, e = R.P.eT[i];
    const rows = b.map((s, x) => [x, { v: a[x], c: "clm" }, { v: dring("", s, "", { signed: true }), c: "l" }, { v: dring("", s.map((v) => md(a[x] * v)), "ink", { wide: true }), c: "l" }]);
    rows.push({ cells: ["", "", "e′" + SUB(i), { v: dring("", e, "msg", { wide: true }), c: "l" }], cls: "sum" });
    const chk = [0, 1, 2, 3].map((j) => md(b.reduce((s, sx, x) => s + a[x] * sx[j], 0)));
    check(chk.join() === e.join(), "terminal partial");
    return sec("e′" + SUB(i) + " = Σₓ aₓ·s′" + SUB(i) + ",ₓ", "pick a block", picker("block", "ei", 4, ["s′₀", "s′₁", "s′₂", "s′₃"], i) + tbl(["x", "aₓ", "s′" + SUB(i) + ",ₓ", "aₓ·s′" + SUB(i) + ",ₓ"], rows, { left: [2, 3] }) +
      wn("All four sent: " + R.P.eT.map((t, k) => "e′" + SUB(k) + " = " + rt(t)).join(", ") + ". The paper sends three of them and a 32-byte digest of the last, which the verifier recomputes (Section 8.2)."), "msg");
  };
  VIEWS.tchal = function () { return sec("Squeezed bytes", "after e′₀ … e′₃ and the nonce 0", chalDraw(R.P.log, "cT"), "fs"); };
  VIEWS.tresp = function () {
    const x = pk("zx", 0), cT = R.P.cT, b = R.P.sblk;
    const rows = R.P.zT.map((z, xx) => ({ cells: [xx, { v: dring("", z, "msg", { signed: true }), c: "l" }], cls: "pick" + (xx === x ? " on" : ""), attrs: ' data-pick="zx" data-v="' + xx + '"' }));
    let h = sec("z′ₓ = Σᵢ c′ᵢ·s′ᵢ,ₓ", "8 ring elements, revealed", tbl(["x", "z′ₓ"], rows, { left: [1] }), "msg");
    const lines = [0, 1, 2, 3].map((k) => { const parts = cT.map((c, i) => rawProd(c, b[i][x], k)); return "z′" + SUB(x) + "[" + k + "] = " + parts.map((p) => (p < 0 ? "(" + sg(p) + ")" : sg(p))).join(" + ") + " = <b>" + sg(parts.reduce((s, p) => s + p, 0)) + "</b>"; });
    h += sec("z′" + SUB(x) + ", block by block", "c′ᵢ·s′ᵢ," + SUB(x) + " for i = 0 … 3, click a row", eqn(lines.join("<br>")) + wn("c′ = " + cT.map((c, i) => "c′" + SUB(i) + " = " + rpoly(c)).join(", ") + "."), "fs");
    const mx = Math.max.apply(null, flat(R.P.zT).map(Math.abs));
    h += sec("The size check", "‖z′‖∞ ≤ 16", nbar(mx, 20, 16, "ok", "largest |coefficient| " + mx, "bound 16 = 4 · 2 · 2") + wn("Four blocks, two nonzero challenge coefficients, digits of size at most 2: no honest z′ can exceed 16. A cheater whose blocks were not short would overshoot."), "ok");
    return h;
  };
  VIEWS.tcheck = function (st) {
    const P = R.P, c = st.check, cT = P.cT, pf = P.proof;
    let h = "";
    if (st.view.which === "commit") {
      const lhs = A.matvec(R.pp.AT, pf.zT.map((a) => a.map(md)));
      let rhs = [0, 0, 0, 0]; cT.forEach((cc, i) => { rhs = A.radd(rhs, A.rmul(cc, pf.tT[i])); });
      h = sec("A_T·z′ = Σᵢ c′ᵢ·t′ᵢ", "(128)", eqn("A_T·z′ = Σₓ A_T,ₓ·z′ₓ = <b>" + rt(lhs) + "</b>") +
        eqn(cT.map((cc, i) => "c′" + SUB(i) + "·t′" + SUB(i) + " = (" + rpoly(cc) + ")·" + rt(pf.tT[i]) + " = " + rt(A.rmul(cc, pf.tT[i]))).join("<br>") + "<br>Σ = <b>" + rt(rhs) + "</b> " + okm(c.ok)) +
        (c.ok ? wn("Both sides agree: the revealed response is the fold of the blocks t′ bound.") : swapWhy(lhs, rhs)), c.ok ? "ok" : "no");
    } else if (st.view.which === "fold") {
      let lhs = [0, 0, 0, 0]; cT.forEach((cc, i) => { lhs = A.radd(lhs, A.rmul(cc, pf.eT[i])); });
      let rhs = [0, 0, 0, 0]; pf.zT.forEach((z, x) => { rhs = A.radd(rhs, A.rscale(z.map(md), P.a[x])); });
      h = sec("Σᵢ c′ᵢ·e′ᵢ = Σₓ aₓ·z′ₓ", "(129)", eqn("Σᵢ c′ᵢ·e′ᵢ = " + cT.map((cc, i) => rt(A.rmul(cc, pf.eT[i]))).join(" + ") + " = <b>" + rt(lhs) + "</b>") +
        eqn("Σₓ aₓ·z′ₓ = " + pf.zT.map((z, x) => P.a[x] + "·" + rt(z, sg)).join(" + ") + "<br>= <b>" + rt(rhs) + "</b> " + okm(c.ok)), c.ok ? "ok" : "no");
    } else {
      const r2 = P.r2, rows = [];
      let tot = 0;
      pf.eT.forEach((e, i) => { const T = md(e.reduce((s, x, j) => s + A.eq(r2.slice(0, 2), j) * x, 0)), wb = A.eq(r2.slice(5, 7), i); tot += wb * T; rows.push(["e′" + SUB(i), { v: dring("", e, "msg", { wide: true }), c: "l" }, T, { v: wb, c: "clm" }, md(wb * T)]); });
      rows.push({ cells: ["", "", "", "sum", { v: md(tot), c: "clm" }], cls: "sum" });
      h = sec("Σᵢ eq(ρ_blk, i)·T(e′ᵢ) = v_W", "(130), T(e) = Σⱼ eq(ρ_coef, j)·e[j]", tbl(["", "e′ᵢ", "T(e′ᵢ)", "eq(ρ_blk, i)", "product"], rows, { left: [1] }) +
        eqn("sum = <b>" + md(tot) + "</b> " + (c.ok ? "= v_W " : "≠ v_W = " + P.vW + " ") + okm(c.ok)), c.ok ? "ok" : "no");
    }
    return h;
  };
  function swapWhy(lhs, rhs) {
    const P = R.P, sw = P.swap;
    if (!sw) return wn("The two sides differ by " + rt(A.rsub(lhs, rhs)) + ".");
    const dlt = sw.now - sw.was, x = (sw.addr >> 2) % 8, j = sw.addr & 3, blk = sw.addr >> 5;
    const e = [0, 0, 0, 0]; e[j] = md(dlt);
    const ad = A.rmul(R.pp.AT[x], e), cad = A.rmul(P.cT[blk], ad), diff = A.rsub(lhs, rhs);
    check(cad.join() === diff.join(), "swap difference");
    return eqn("Δ = w′ − w = " + sg(dlt) + " at s′" + SUB(blk) + "," + SUB(x) + "[" + j + "], so A_T·Δ = " + sg(dlt) + "·X" + SUP(j) + "·A_T," + SUB(x) + " = " + rt(ad) + "<br>c′" + SUB(blk) + "·A_T·Δ = (" + rpoly(P.cT[blk]) + ")·" + rt(ad) + " = <b>" + rt(cad) + "</b> = left − right " + okm(true)) +
      wn("The two sides differ by exactly the swap's image. To make them agree the prover would need a short Δ ≠ 0 with A_T·Δ = 0: a Module-SIS solution for A_T.");
  }
  VIEWS.verdict = function (st) {
    const rows = R.V.checks.map((c) => ({ cells: [{ v: checkLabel(c.name), c: "l" }, { v: c.ok ? "✓" : "✗", c: c.ok ? "ok" : "no" }], cls: c.ok ? "" : "bad" }));
    let h = sec(st.verdict ? "Accepted" : "Rejected", R.V.checks.length + " checks run", tbl(["check", ""], rows, { left: [0] }), st.verdict ? "ok" : "no");
    h += sec("What the proof contained", "", tbl(["item", "values"], PROOF.map((p) => [{ v: p.nm, c: "l msg" }, p.n]).concat([{ cells: [{ v: "total", c: "l" }, PROOF.reduce((s, p) => s + p.n, 0) + " (+ 2 nonces)"], cls: "sum" }]), { left: [0] }) +
      wn("Plus the commitment u (4 values) and the claim (r, v), which the verifier had before the proof. Akita's benchmarks: 58–68 KB at 2³⁰ values."), "msg");
    return h;
  };
  function renderWork(st) {
    $("wSub").textContent = st.sub.replace(/<[^>]+>/g, "");
    let h = ksBoxes(st);
    try { h += VIEWS[st.view.type](st); }
    catch (err) { console.error(err); h += sec("Error", "", "<pre>" + String(err && err.stack) + "</pre>", "no"); }
    $("wbody").innerHTML = h;
  }

  /* ── side panels ── */
  const PROOF = [
    { nm: "v_D", n: 4, at: "bindp" }, { nm: "t′₀ … t′₃", n: 16, at: "tstate" }, { nm: "range rounds g₁ … g₇", n: 28, at: "range1" }, { nm: "s_claim", n: 1, at: "rangefin" },
    { nm: "relation rounds g₁ … g₇", n: 28, at: "fused1" }, { nm: "v_W", n: 1, at: "fusedfin" }, { nm: "e′₀ … e′₃", n: 16, at: "tpart" }, { nm: "z′", n: 32, at: "tresp" },
  ];
  function kRow(nm, a, cls, opts) {
    opts = opts || {};
    return '<div class="kr ' + cls + (a && a.length === 1 ? " k1" : "") + '"><span class="kn">' + nm + "</span>" + (a ? a.map((v, j) => '<span class="kc' + (opts.bad && opts.bad.indexOf(j) >= 0 ? " bad" : "") + '">' + (opts.signed ? sg(v) : fq(v)) + "</span>").join("") : new Array(4).fill('<span class="kc empty">·</span>').join("")) + "</div>";
  }
  function renderSide(st) {
    const P = R.P;
    let h = '<div class="kl"><span>R<sub>q</sub> = Z₂₂₉[X]/(X⁴ + 1)</span><b>d = 4</b></div><div class="kp-cap">S, as A₀ … A₇ (= B, D, A_T)</div>';
    for (let m = 0; m < 8; m++) h += kRow("A" + SUB(m), reached("setupvec") ? R.pp.S.slice(4 * m, 4 * m + 4) : null, "pub");
    h += '<div class="kl"><span>digits</span><b>{−2, −1, 0, 1}</b></div><div class="kl"><span>challenges C</span><b>24, ±1 at two places</b></div>';
    $("sup").innerHTML = h;
    const cm = reached("outer"), cl = reached("claim");
    h = kRow("u", cm ? R.st.u : null, "msg") + kRow("r", cl ? R.r : null, "clm");
    h += cl ? kRow("v", R.mode === "claim" ? [P.v, P.vclaim] : [P.vclaim], "clm", { bad: R.mode === "claim" ? [1] : [] }) : kRow("v", null, "clm");
    if (R.mode === "claim" && cl) h += '<div class="kl"><span>true f̃(r) | claimed</span><b class="no">' + P.v + " | " + P.vclaim + "</b></div>";
    h += '<div class="kl"><span>u binds f</span>' + (cm ? "<b>4 values for 16</b>" : '<span class="fut">pending</span>') + "</div>";
    $("cmp").innerHTML = h;
    $("cmSub").textContent = cl ? "v = " + P.vclaim : cm ? "u sent" : "—";
    let tot = 0;
    h = PROOF.map((p) => {
      const i = stepIx(p.at);
      let n = i >= 0 && i <= cur ? p.n : 0, now = i === cur;
      const m = /^(range|fused)1$/.exec(p.at);
      if (m) { let k = 0; for (let j = 1; j <= 7; j++) { const ix = stepIx(m[1] + j); if (ix >= 0 && ix <= cur) k = j; if (ix === cur) now = true; } n = 4 * k; }
      tot += n;
      const full = n === p.n;
      return '<div class="pfr' + (n ? "" : " fut") + (now ? " now" : "") + '"><span class="l">' + p.nm + "</span><span class=\"n\">" + (n ? (full ? n : n + " of " + p.n) : i < 0 ? "unread" : "·") + "</span></div>";
    }).join("");
    h += '<div class="pfr"><span class="l">nonces n, n′<i>small integers</i></span><span class="n">' + (reached("cdraw") ? P.proof.nonce : "·") + ", " + (reached("tchal") ? 0 : "·") + "</span></div>";
    h += '<div class="pfr tot"><span class="l">field elements so far</span><span class="n">' + tot + "</span></div>";
    $("pfp").innerHTML = h;
    $("pfSub").textContent = tot ? tot + " values" : "nothing sent yet";
    const done = st.ck, C = R.V.checks;
    const grp = [["Range sum-check", (n) => /^range/.test(n)], ["Relation sum-check", (n) => /^fused/.test(n)], ["Terminal", (n) => /^terminal/.test(n)]];
    const ALL = ["range round 1", "range round 2", "range round 3", "range round 4", "range round 5", "range round 6", "range round 7", "range final", "fused round 1", "fused round 2", "fused round 3", "fused round 4", "fused round 5", "fused round 6", "fused round 7", "fused final", "terminal bound", "terminal commitment", "terminal fold", "terminal evaluation"];
    const LBL = checkLabel;
    const _unused = (n) => n.replace("fused", "relation").replace("terminal bound", "‖z′‖∞ ≤ 16").replace("terminal commitment", "A_T·z′ = Σ c′ᵢ·t′ᵢ").replace("terminal fold", "Σ c′ᵢ·e′ᵢ = Σ aₓ·z′ₓ").replace("terminal evaluation", "partials give v_W").replace(/round (\d)/, "round $1: g(0) + g(1)").replace("range final", "range: last value").replace("relation final", "relation: last value");
    h = "";
    grp.forEach((g) => {
      h += '<div class="ckg">' + g[0] + "</div>";
      ALL.filter(g[1]).forEach((n) => {
        const ix = C.findIndex((c) => c.name === n), c = ix >= 0 && ix < done ? C[ix] : null, now = st.check && st.check.name === n;
        const stopped = ix < 0 && C.length && !C[C.length - 1].ok;
        h += '<div class="ckr ' + (c ? (c.ok ? "ok" : "no") : "fut") + (now ? " now" : "") + '"><span class="m">' + (c ? (c.ok ? "✓" : "✗") : stopped ? "–" : "·") + '</span><span class="l">' + LBL(n) + "</span></div>";
      });
    });
    $("ck").innerHTML = h;
    const nok = C.slice(0, done).filter((c) => c.ok).length;
    $("ckSub").textContent = done ? nok + " of " + done + " passed" + (done < C.length || !R.accept ? "" : "") : "waiting for the proof";
  }

  function checkLabel(n) {
    return n.replace("fused", "relation").replace("terminal bound", "‖z′‖∞ ≤ 16").replace("terminal commitment", "A_T·z′ = Σ c′ᵢ·t′ᵢ").replace("terminal fold", "Σ c′ᵢ·e′ᵢ = Σ aₓ·z′ₓ").replace("terminal evaluation", "partials give v_W").replace(/round (\d)/, "round $1: g(0) + g(1)").replace("range final", "range: last value").replace("relation final", "relation: last value");
  }

  /* ═════════════════════ trays ═════════════════════ */
  const firstStepWith = (id) => S.findIndex((s) => s.key.indexOf(id) >= 0);
  const MAP = [
    ["Setup", [
      { ids: ["ring"], cls: "pub", f: "R_q = Z₂₂₉[X]/(X⁴ + 1)", w: "the ring: 4 coefficients, X⁴ = −1" },
      { ids: ["digits"], cls: "pub", f: "G⁻¹: 4 digits in {−2, −1, 0, 1}", w: "makes any value short; G = (1, 4, 16, 64) rebuilds it" },
      { ids: ["S"], cls: "pub", f: "S → A, B, D, A_T", w: "one seeded vector; every matrix reads its prefix", lanes: ["S0", "S1"] },
      { ids: ["C"], cls: "pub", f: "C: 24 challenges", w: "two coefficients ±1; differences invertible" }]],
    ["Commit (prover)", [
      { ids: ["f"], cls: "prv", f: "f: 16 values", w: "the polynomial, f̃ its multilinear extension", lanes: ["f"], a: "pack 4 values per ring element" },
      { ids: ["F"], cls: "prv", f: "f₀ = (F₀, F₁), f₁ = (F₂, F₃)", w: "2 blocks of 2 ring elements", a: "G⁻¹" },
      { ids: ["s"], cls: "prv", f: "sᵢ = G⁻¹(fᵢ)", w: "8 digit ring elements per block", lanes: ["s0", "s1"], a: "A· (Ajtai, inner)" },
      { ids: ["t"], cls: "prv", f: "tᵢ = A·sᵢ", w: "one image per block", lanes: ["t"], a: "G⁻¹" },
      { ids: ["that"], cls: "prv", f: "t̂ = G⁻¹(t₀, t₁)", w: "8 digit ring elements", lanes: ["th"], a: "B· (outer)" },
      { ids: ["u"], cls: "msg", f: "u = B·t̂ ⇒ verifier", w: "the commitment, 4 values", lanes: ["u"] }]],
    ["Claim", [{ ids: ["claim"], cls: "clm", f: "f̃(r) = v ⇒ transcript", w: "u, r, v are absorbed first", lanes: ["r", "v"] }]],
    ["Fold, level 0", [
      { ids: ["e"], cls: "prv", f: "eᵢ = (1 − r₂)·F_{i,0} + r₂·F_{i,1}", w: "partials: from F and r", lanes: ["e"], a: "G⁻¹, then D·" },
      { ids: ["ehat", "vD"], cls: "msg", f: "v_D = D·ê ⇒ verifier", w: "binds the partials; ê stays private", lanes: ["eh", "vD"], a: "transcript: hash of u, r, v, v_D, nonce" },
      { ids: ["c"], cls: "fs", f: "c₀, c₁ ∈ C", w: "the fold challenges", lanes: ["c"], a: "fold: needs s and c" },
      { ids: ["z"], cls: "prv", f: "z = c₀·s₀ + c₁·s₁", w: "one short response, coefficients in [−10, 5]", lanes: ["z"], a: "G⁻¹, 2 digits: the norm reset" },
      { ids: ["zhat"], cls: "prv", f: "ẑ = G⁻¹(z)", w: "16 digit ring elements", lanes: ["w0", "w1"] }]],
    ["Next witness", [
      { ids: ["w"], cls: "prv", f: "w = (ẑ | ê | t̂)", w: "128 digits: from z, e and t", lanes: ["w0", "w1", "w2", "w3"], a: "4 blocks, A_T·" },
      { ids: ["tT"], cls: "msg", f: "t′ᵢ = A_T·s′ᵢ ⇒ verifier", w: "binds w before any later challenge", lanes: ["tT"] }]],
    ["Relation", [
      { ids: ["rows"], cls: "pub", f: "5 rows: fold, A, B, D, scalar", w: "what an honest fold satisfies", a: "α (after t′)" },
      { ids: ["alpha"], cls: "fs", f: "α, τ₀, τ₁", w: "drawn after w is bound", lanes: ["alpha", "tau0", "tau1"], a: "κ at α: ring → field" },
      { ids: ["kappa"], cls: "pub", f: "Σᵤ W_row(u)·w(u) = Y_row(α)", w: "quotient-free field rows", a: "ε = eq(τ₁, row)" },
      { ids: ["batch"], cls: "pub", f: "Σᵤ w(u)·m(u) = V", w: "one batched row; m, V public" }]],
    ["Range check", [
      { ids: ["range", "rangesc"], cls: "ver", f: "Σₓ eq(τ₀, x)·Q_sq(s(x)) = 0", w: "s = w(w + 1); 7 sum-check rounds", a: "the last point r_virt" },
      { ids: ["sclaim"], cls: "clm", f: "s_claim = s̃(r_virt) ⇒ verifier", w: "a claim about w, checked next", lanes: ["rvirt"] }]],
    ["Relation sum-check", [
      { ids: ["fusedsc"], cls: "ver", f: "V + γ·s_claim = Σ w·m + γ·eq·w(w + 1)", w: "rows and range claim together; 7 rounds", lanes: ["gamma"], a: "the last point r₂" },
      { ids: ["vW", "sigma"], cls: "clm", f: "v_W = w̃(r₂) ⇒ verifier", w: "last check: m̃(r₂) = local + σ_S", lanes: ["r2"] },
      { ids: ["newclaim"], cls: "clm", f: "w̃(r₂) = v_W", w: "the claim passed to the terminal" }]],
    ["Terminal", [
      { ids: ["tsplit"], cls: "clm", f: "ρ = (r₂[0…1] | r₂[2…4] | r₂[5…6])", w: "coefficient, position, block" },
      { ids: ["eT"], cls: "msg", f: "e′ᵢ = Σₓ aₓ·s′ᵢ,ₓ ⇒ verifier", w: "partials, in the clear", lanes: ["eT"] },
      { ids: ["cT"], cls: "fs", f: "c′₀ … c′₃ ∈ C", w: "one per block", lanes: ["cT"] },
      { ids: ["zT"], cls: "msg", f: "z′ = Σ c′ᵢ·s′ᵢ ⇒ verifier", w: "revealed; ‖z′‖∞ ≤ 16", lanes: ["zT"] },
      { ids: ["checks"], cls: "ver", f: "A_T·z′ = Σ c′ᵢ·t′ᵢ · Σ c′ᵢ·e′ᵢ = Σ aₓ·z′ₓ · partials give v_W", w: "binding, folding, evaluation" },
      { ids: ["verdict"], cls: "ver", f: "accept or reject", w: "" }]],
  ];
  function mapTray(st) {
    const objStep = {};
    S.forEach((s, i) => s.obj.forEach((o) => { if (objStep[o] === undefined) objStep[o] = i; }));
    let h = '<div class="tm-here">This step: <b>' + st.title + "</b>. Magenta: what it computes. Outlined: what it reads.</div>";
    h += '<div class="mp-key"><span><i class="now"></i>this step</span><span><i class="rd"></i>read now</span><span><i></i>done</span><span><i class="fut"></i>later</span></div>';
    MAP.forEach((sc) => {
      h += '<div class="mp-sec"><div class="mp-h">' + sc[0] + "</div>";
      sc[1].forEach((n, ix) => {
        const at = n.ids.map((o) => objStep[o]).filter((x) => x !== undefined), i = at.length ? Math.min.apply(null, at) : -1;
        const now = n.ids.some((o) => st.obj.indexOf(o) >= 0), rd = !now && (n.lanes || []).some((l) => st.in.indexOf(l) >= 0);
        const fut = i < 0 || i > cur, bad = now && st.kind === "bad";
        h += '<div class="mp-n ' + n.cls + (now ? (bad ? " badn" : " now") : rd ? " rd" : fut ? " fut" : "") + '"' + (i >= 0 ? ' data-go="' + i + '"' : "") + '><span class="f">' + n.f + '</span><span class="t">' + (i >= 0 ? "step " + (i + 1) : "not reached") + "</span>" + (n.w ? '<span class="w">' + n.w + "</span>" : "") + "</div>";
        if (n.a && ix < sc[1].length - 1) h += '<div class="mp-a">↓ <b>' + n.a + "</b></div>";
        else if (ix < sc[1].length - 1) h += '<div class="mp-a">↓</div>';
      });
      h += "</div>";
    });
    return h;
  }
  /* every vector's grouping, for the Legend: ring-element order (outer index
     first) and what one ring element holds; mk / rd: the steps that make or read it */
  const LAYOUTS = [
    { o: "F", chain: ["block i", "position x"], inside: "4 values of f: f(j + 4x + 8i)", mk: /^pack$/, rd: /^(decomp|partials|claim)$/ },
    { o: "s = G⁻¹(f)", chain: ["block i", "position x", "digit level k"], inside: "digit k of F_{i,x}[j]", mk: /^decomp$/, rd: /^(inner|try\d+|resp)$/ },
    { o: "t = A·s", chain: ["block i"], inside: "tᵢ[j]; A·sᵢ sums sᵢ's 8 entries", mk: /^inner$/, rd: /^innerdig$/ },
    { o: "t̂ = G⁻¹(t)", chain: ["block i", "digit level k"], inside: "digit k of tᵢ[j]", mk: /^innerdig$/, rd: /^(outer|nextw)$/ },
    { o: "e", chain: ["block i"], inside: "Σₓ eq(r₂, x)·F_{i,x}[j]: the position is evaluated", mk: /^partials$/, rd: /^bindp$/ },
    { o: "ê = G⁻¹(e)", chain: ["block i", "digit level k"], inside: "digit k of eᵢ[j]", mk: /^bindp$/, rd: /^nextw$/ },
    { o: "z", chain: ["position x", "digit level k"], inside: "(c₀·s₀,ₚ + c₁·s₁,ₚ)[j], p = 4x + k: the block is folded", mk: /^(try\d+|resp)$/, rd: /^zdig$/ },
    { o: "ẑ = G⁻¹(z)", chain: ["zₚ", "low, high"], inside: "the low or the high digit of zₚ[j]", mk: /^zdig$/, rd: /^nextw$/ },
    { o: "w", chain: ["ẑ", "ê", "t̂"], inside: "digit j + 4·(ring element)", mk: /^nextw$/, rd: /^(batch|rangeid|range\d|fused\d|newclaim)$/ },
    { o: "s′ (terminal)", chain: ["block i", "position x"], inside: "w's digits as they are: ring element 8i + x", mk: /^tstate$/, rd: /^(tsplit|tpart|tresp)$/ },
    { o: "e′", chain: ["block i"], inside: "Σₓ aₓ·s′ᵢ,ₓ[j]: the position is evaluated", mk: /^tpart$/, rd: /^(tchal|tfold|teval)$/ },
    { o: "z′", chain: ["position x"], inside: "Σᵢ c′ᵢ·s′ᵢ,ₓ[j]: the block is folded", mk: /^tresp$/, rd: /^(tcommit|tfold)$/ },
  ];
  const TRAYS = {
    spec: function (st) {
      let h = '<div class="tm-here">This step: <b>' + st.title + "</b>. " + (st.key.length ? "It establishes " + st.key.map((id) => KEYSTONES.find((k) => k.id === id).name.toLowerCase()).join(" and ") + "." : "It serves the cornerstones below.") + "</div>";
      h += '<div class="tr-sec"><div class="tr-h">The idea<span class="d">a lattice polynomial commitment that folds</span></div>' +
        '<p class="tr-p">A polynomial commitment lets a prover fix a polynomial f once, with a short commitment u, and later prove <b>f̃(r) = v</b> at any point r. Akita commits with <b>Ajtai commitments</b>: short digit vectors multiplied by public random ring matrices, binding under Module-SIS. To open, it <b>folds</b>: it cuts f into blocks, evaluates each block partway, and combines the blocks with short random ring challenges into one short response z. That z is correct exactly when a few linear equations hold, and the unknowns of those equations, written as digits, form a new witness w with a new claim of the same kind. One sum-check checks the equations and that every digit is small, leaving one evaluation claim on w. The last level reveals its response and is checked directly.</p></div>';
      h += '<div class="tr-sec"><div class="tr-h">Cornerstones<span class="d">click to jump to where each is established</span></div>';
      KEYSTONES.forEach((k) => {
        const i = firstStepWith(k.id);
        h += '<div class="ksl' + (st.key.indexOf(k.id) >= 0 ? " now" : "") + '"' + (i >= 0 ? ' data-go="' + i + '"' : "") + '><div class="kt"><span>◆</span>' + k.name + '<span class="go">' + (i >= 0 ? "step " + (i + 1) : "not reached: the verifier stopped") + '</span></div><div class="kf">' + k.f + '</div><div class="kw">' + k.why + "</div></div>";
      });
      h += "</div>";
      h += '<div class="tr-sec"><div class="tr-h">Key components</div><div class="lg-nt">' +
        [["u", "the commitment: B applied to the digits of the inner images"], ["r, v", "the opening point and the claimed value f̃(r)"], ["eᵢ, ê, v_D", "partial evaluations, their digits, and D·ê, the only part sent"], ["c, z", "fold challenges and the folded response Σ cᵢ·sᵢ"], ["w", "ẑ | ê | t̂: the next level's witness, 128 digits"], ["t′", "A_T applied to w's four blocks: what binds w for the terminal"], ["α, κ", "the ring-reduction point and the quotient-free weights"], ["τ₁, m, V", "row batching, public weights, batched target"], ["τ₀, s, Q_sq", "range point, s = w(w + 1), the halved range predicate"], ["r_virt, s_claim", "where the range sum-check ends, and the value it leaves"], ["γ, r₂, v_W", "fusing weight, last point, and the claim w̃(r₂) = v_W"], ["σ_S", "the setup's share of the verifier's last check, which Akita offloads"], ["e′, c′, z′", "the terminal's partials, challenges and revealed response"]]
          .map((x) => '<span class="sym">' + x[0] + "</span><span>" + x[1] + "</span>").join("") + "</div></div>";
      h += '<div class="tr-sec"><div class="tr-h">Why it is sound</div><ul class="tm-notes">' +
        "<li><b>Binding.</b> u, v_D and t′ are Ajtai images of short digits. Two openings of one image give a short kernel vector: a Module-SIS solution (Section 3.3).</li>" +
        "<li><b>Weak openings.</b> From two answers that differ in one challenge, sᵢ = (cᵢ − c′ᵢ)⁻¹·(z − z′). The inverse is not short, but Akita's binding argument (after ALS20 and Greyhound) still pins the block down (Section 2.1).</li>" +
        "<li><b>Short challenges.</b> q ≡ 5 (mod 8) makes every challenge difference invertible; the family's size sets the knowledge error.</li>" +
        "<li><b>The range check.</b> Without it, digits could be any residues and the commitments would bind nothing; it also resets the norm at every fold, so growth never accumulates.</li>" +
        "<li><b>Sum-check.</b> A false sum survives a round with probability at most degree/|E| = 3/229 here; Akita samples from a 128-bit extension field.</li>" +
        "<li>At this size none of this protects anything: the ring has dimension 4 and the field 229 elements.</li></ul></div>";
      h += '<div class="tr-sec"><div class="tr-h">What this page leaves out</div><ul class="tm-notes">' +
        "<li><b>Setup offloading</b>: σ_S is computed by the verifier, not proved by a setup-product sum-check.</li>" +
        "<li><b>More folds</b>: one committed fold, then the terminal; the paper's example has six folds.</li>" +
        "<li><b>Compression</b> of u and v_D to 128 bytes, <b>slicing</b> of the outer matrix, <b>batched</b> openings, <b>distributed</b> proving.</li>" +
        "<li><b>Extension fields</b>, the tensor reduction and the trace map (k = 1 here), and <b>subring challenges</b> (d_car = d_A here).</li>" +
        "<li><b>Quotient lifting</b> (Akita uses it at early folds), the <b>exact ℓ₂ norm</b> certificate, and per-matrix ring dimensions.</li></ul></div>";
      return h;
    },
    map: mapTray,
    key: function (st) {
      let h = '<div class="tr-sec"><div class="tr-h">Colours<span class="d">each hue means one thing</span></div><div class="lg-grid">' +
        '<span class="sw prv"></span><b>pearl</b><span>the prover\'s values: f, digits, images, partials, z, w</span>' +
        '<span class="sw pub"></span><b>ember</b><span>public setup: S and its views A, B, D, A_T; public weights</span>' +
        '<span class="sw msg"></span><b>blue</b><span>what the prover sends: u, v_D, t′, round messages, e′, z′</span>' +
        '<span class="sw fs"></span><b>violet</b><span>Fiat–Shamir challenges: c, α, τ₀, τ₁, round draws, γ, c′</span>' +
        '<span class="sw clm"></span><b>sky</b><span>claims and points: r, v, r_virt, s_claim, r₂, v_W</span>' +
        '<span class="sw gold"></span><b>magenta</b><span>a cornerstone ◆, or a value the step singles out</span>' +
        '<span class="sw ok"></span><b>lilac</b><span>a check that passed</span>' +
        '<span class="sw no"></span><b>rose</b><span>a check that failed, or an altered value</span></div></div>';
      h += '<div class="tr-sec"><div class="tr-h">Cells</div><div class="lg-cells">' +
        '<span class="cell k-fq prv out">5</span><span>computed in this step</span>' +
        '<span class="cell k-fq prv in">5</span><span>read in this step</span>' +
        '<span class="cell k-fq prv hot">5</span><span>singled out in a working view</span>' +
        '<span class="cell k-fq bad">5</span><span>altered, or failing a check</span>' +
        '<span class="cell k-fq prv z0">0</span><span>a zero digit, dimmed so the others stand out</span>' +
        '<span class="cell k-fq empty">·</span><span>not computed yet</span></div></div>';
      h += '<div class="tr-sec"><div class="tr-h">Layouts<span class="d">how each vector is grouped; magenta: made in this step, outlined: read</span></div>' +
        '<p class="tr-p">Every vector keeps each ring element\'s 4 coefficients together: the coefficient changes fastest (Appendix L.2). What differs is the order of the ring elements, read as chips from the outer index in:</p><ul class="tm-notes">' +
        "<li><b>G⁻¹</b> adds a digit index after the last one</li><li><b>a fold</b> with challenges removes the block index</li><li><b>evaluating</b> at the point removes the position index</li><li><b>a commitment row</b> (A, B, D, A_T) sums over every entry it reads</li></ul><div class=\"lay\">" +
        LAYOUTS.map((L) => '<div class="lay-r' + (L.mk.test(st.id) ? " now" : L.rd.test(st.id) ? " rd" : "") + '"><span class="lo">' + L.o + '</span><span class="lc">' + chain(L.chain) + '<span class="li">' + L.inside + "</span></span></div>").join("") + "</div>" +
        '<p class="tr-p" style="margin-top:9px">Points split the same way as the table they evaluate: r = (r₀, r₁ | r₂ | r₃) over f\'s coefficient, position and block; τ₀, r_virt and r₂ in 2 | 3 | 2 coordinates over w\'s (its lanes show the gaps).</p></div>';
      h += '<div class="tr-sec"><div class="tr-h">Who acts</div><div class="lg-nt">' +
        '<span class="sym">set</span><span>public: setup, definitions, the relation</span><span class="sym">P</span><span>the prover computes privately</span><span class="sym">P→V</span><span>the prover sends a message</span><span class="sym">FS</span><span>a challenge squeezed from the transcript</span><span class="sym">V</span><span>the verifier checks</span></div></div>';
      h += '<div class="tr-sec"><div class="tr-h">Notation</div><div class="lg-nt">' +
        [["X⁴ = −1", "the ring rule: products wrap with a sign (↺ marks a wrapped term)"], ["a[j]", "coefficient j of the ring element a"], ["G, G⁻¹", "the gadget (1, 4, 16, 64) and balanced digit decomposition"], ["F_{i,x}", "block i, position x"], ["eq(r, u)", "Πₖ (rₖ if uₖ = 1 else 1 − rₖ); for two points Πₖ (aₖbₖ + (1 − aₖ)(1 − bₖ))"], ["f̃, w̃, s̃, m̃", "multilinear extensions of tables"], ["κ_a(j)", "(a·Xʲ mod X⁴ + 1)(α)"], ["ε_row", "eq(τ₁, row), the batching weight"], ["Q_sq(s)", "s·(s − 2): zero exactly at s ∈ {0, 2}"], ["g_k(t)", "round k's polynomial, sent as g(0), g(1), g(2), g(3)"], ["‖a‖∞", "the largest absolute coefficient"], ["◆", "a cornerstone: a key object or formula"]]
          .map((x) => '<span class="sym">' + x[0] + "</span><span>" + x[1] + "</span>").join("") + "</div></div>";
      return h;
    },
  };
  function renderTray() {
    const st = S[cur];
    $("colLeft").classList.toggle("traying", !!trayTab);
    document.querySelectorAll("#launch button").forEach((b) => b.classList.toggle("on", b.dataset.t === trayTab));
    if (!trayTab) return;
    $("trayTitle").textContent = { spec: "Spec", map: "Map", key: "Legend" }[trayTab];
    $("traySub").textContent = { spec: "key components and ideas", map: "every object and its inputs", key: "colours, cells, layouts" }[trayTab];
    $("trayBody").innerHTML = TRAYS[trayTab](st);
    const now = $("trayBody").querySelector(".mp-n.now, .mp-n.badn");
    if (now && trayTab === "map") { const b = $("trayBody"); if (now.offsetTop < b.scrollTop || now.offsetTop > b.scrollTop + b.clientHeight - 60) b.scrollTop = Math.max(0, now.offsetTop - 80); }
  }
  function openTray(t) { trayTab = trayTab === t ? null : t; renderTray(); }

  /* ── the drawer: parameters, seeds, self-test ── */
  function drawer() {
    const d = $("dsheet");
    let h = '<button class="btn close" id="dClose">Close <span class="k">Esc</span></button><h3>Parameters &amp; tests</h3><p class="q">Akita (ePrint 2026/1983) run at toy size. Everything the page prints is computed in this browser from the two seeds below.</p>';
    h += "<h4>Parameters</h4><table><tr><th>name</th><th>this page</th><th>the paper's running example</th></tr>" + [
      ["field", "F₂₂₉, k = 1: challenges in F₂₂₉", "32-bit base field, challenges in its degree-4 extension"],
      ["ring", "Z₂₂₉[X]/(X⁴ + 1), one ring for every matrix", "d_A = 2048 at the root, 1024, then 128; d_D = 256 / 128"],
      ["polynomial", "2⁴ = 16 values", "2³⁰ values (4 GiB)"],
      ["root blocks", "B = 2 blocks of M = 2 ring elements", "B = 1024 blocks of M = 512"],
      ["digits", "base 4, {−2, −1, 0, 1}; 4 per residue, 2 for z", "bases chosen per level; range alphabet b⋆ ≤ 64"],
      ["challenges", "24: two coefficients ±1", "sparse families of at least 2¹²⁸, some filtered by operator norm (Appendix H)"],
      ["folds", "1 committed fold + terminal", "6 committed folds + terminal"],
      ["ring check", "quotient-free at level 0", "quotient lifting at levels 0–1, quotient-free 2–5"],
      ["commitments", "raw images: u and v_D have 4 values", "compressed to 128 bytes"],
      ["setup scan", "computed by the verifier (32 terms)", "offloaded at the root, checked at level 1"],
      ["proof", PROOF.reduce((s, p) => s + p.n, 0) + " values + 2 nonces", "58–68 KB"],
    ].map((r0) => "<tr><td>" + r0[0] + "</td><td>" + r0[1] + "</td><td>" + r0[2] + "</td></tr>").join("") + "</table>";
    h += "<h4>Departures from the paper</h4><ul>" +
      "<li><b>Size.</b> q = 229 (prime, q ≡ 5 mod 8), d = 4, k = 1. Sum-check and batching challenges come from F₂₂₉, so a cheater survives a check with probability about degree/229; the page says so when a run is that lucky.</li>" +
      "<li><b>Schedule.</b> One committed fold, the final nonterminal one, so it sends the terminal state t′ instead of a successor commitment (Fig. 4, step 3), and the terminal of Section 8.2.</li>" +
      "<li><b>Opening method.</b> At k = 1 with d_car = d_A, direct coefficient packing and evaluation trace give the same partials eᵢ = Σₓ eq(r_pos, x)·F_{i,x}; both levels use that form.</li>" +
      "<li><b>Ring check.</b> Quotient-free (transpose convolution, Section 7.3) at level 0. No compression chains, no slicing (S_B = 1), no setup offloading, the coefficient-wise norm route, one claim.</li>" +
      "<li><b>Terminal.</b> All t′ᵢ and e′ᵢ are sent; the paper sends all but the last, plus 32-byte digests, and recomputes the last block with c′⁻¹ (Section 8.2).</li>" +
      "<li><b>Messages.</b> Each sum-check round sends g(0), …, g(3); real proofs use a compressed format with one value fewer. The range check is a single sum-check, as the paper prescribes for b⋆ ≤ 8.</li>" +
      "<li><b>Randomness.</b> S, f and r come from SHAKE-256 of fixed or chosen seeds; the transcript hashes labelled values with SHAKE-256 (an encoding of this page's own).</li></ul>";
    h += '<h4>Seeds</h4><div class="seedrow"><label>witness seed</label><input id="wIn" value="' + hexs(wseed) + '" spellcheck="false"><label>point seed</label><input id="pIn" value="' + hexs(pseed) + '" spellcheck="false"><button class="btn" id="seedApply">Apply</button><button class="btn" id="seedDefault">Defaults</button></div><p class="q">16 hex digits each. The defaults give a root fold that needs ' + R.P.tries.length + " nonce" + (R.P.tries.length > 1 ? "s" : "") + ".</p>";
    h += '<h4>Keys</h4><div class="kbds"><kbd>→ Space</kbd> step <kbd>←</kbd> back <kbd>Enter</kbd> run <kbd>R</kbd> reset <kbd>K</kbd> new polynomial <kbd>N</kbd> new point <kbd>V</kbd> next prover <kbd>S</kbd> spec <kbd>M</kbd> map <kbd>L</kbd> legend <kbd>?</kbd> this sheet <kbd>Esc</kbd> close</div>';
    h += '<h4>Self-test</h4><p class="q">SHAKE-256 known answers, the ring and digit facts the page states, and fresh runs checked against the identities the walk prints.</p><div id="selftest"><button class="btn primary" id="runTest">Run the self-test</button></div>';
    h += '<h4>Source</h4><p class="q">Q. Dao, O. Bodaghi, A. Khajehpour, G. Vitto, M. Badakhshan, M. Georghiades, F. Liu, J. Zhang, J. Thaler. Akita: A High-Performance Lattice-Based Polynomial Commitment Scheme. <a href="https://eprint.iacr.org/2026/1983" target="_blank" rel="noopener">ePrint 2026/1983</a>.</p>';
    d.innerHTML = h;
    $("drawer").classList.add("open");
  }
  function closeDrawer() { $("drawer").classList.remove("open"); }
  function parseHex(s) { s = s.trim().toLowerCase(); if (!/^[0-9a-f]{16}$/.test(s)) return null; const out = []; for (let i = 0; i < 16; i += 2) out.push(parseInt(s.slice(i, i + 2), 16)); return out; }
  function selfTest() {
    const res = [], ok = (c, what) => res.push([!!c, what]);
    const toHex = (a) => Array.from(a).map(hx).join("");
    ok(toHex(new A.Stream([]).read(16)) === "46b9dd2b0ba88d13233b3feb743eeb24", "SHAKE-256(\"\") known answer");
    ok(toHex(new A.Stream([97, 98, 99]).read(16)) === "483366601360a8771c6863080cc4114d", "SHAKE-256(\"abc\") known answer");
    ok((122 * 122) % Q === Q - 1 && Q % 8 === 5, "122² ≡ −1 and q ≡ 5 (mod 8), so X⁴ + 1 = (X² − 122)(X² + 122)");
    let inv = 0;
    A.CHAL.forEach((c, i) => A.CHAL.forEach((d, j) => { if (i !== j) { const df = c.map((x, k) => md(x - d[k])), iv = A.rinv(df); if (iv && A.rmul(df, iv).join() === "1,0,0,0") inv++; } }));
    ok(inv === 552, "all 552 challenge differences are invertible (" + inv + ")");
    let dg = 0;
    for (let x = 0; x < Q; x++) { const d = A.digitsInt(A.lift(x), 4); if (d.every((v) => v >= -2 && v <= 1) && md(d[0] + 4 * d[1] + 16 * d[2] + 64 * d[3]) === x) dg++; }
    ok(dg === Q, "every residue has 4 balanced digits that rebuild it (" + dg + "/229)");
    let kp = 0;
    for (let t = 0; t < 50; t++) { const a = [0, 1, 2, 3].map(() => Math.floor(Math.random() * Q)), b = [0, 1, 2, 3].map(() => Math.floor(Math.random() * Q)), al = Math.floor(Math.random() * Q); if (A.reval(A.rmul(a, b), al) === md(A.kappa(a, al).reduce((s, k, j) => s + k * b[j], 0))) kp++; }
    ok(kp === 50, "transpose-convolution identity (Lemma 7.3) on 50 random products");
    let good = 0, ids = 0;
    for (let t = 0; t < 8; t++) {
      const X = A.run(randSeed(), randSeed(), "honest"), P = X.P;
      if (X.accept) good++;
      const rel = P.rel.W.every((Wr, row) => md(Wr.reduce((s, x, u) => s + x * md(P.w[u]), 0)) === P.rel.Y[row]);
      if (rel && A.mle(P.w.map(md), P.r2) === P.vW && A.mle(P.svals, P.rvirt) === P.sclaim && A.mle(X.f, X.r) === P.v && md(X.V.data.mlocal + X.V.data.sigmaS) === X.V.data.mr2) ids++;
    }
    ok(good === 8, "8 fresh honest runs accepted (" + good + "/8)");
    ok(ids === 8, "in each: all five rows hold, v_W = w̃(r₂), s_claim = s̃(r_virt), v = f̃(r), m̃(r₂) = local + σ_S (" + ids + "/8)");
    const exp = { claim: "fused round 1", digit: "range round 1", swap: "terminal commitment" };
    let caught = 0;
    ["claim", "digit", "swap"].forEach((m) => { const X = A.run(DEFAULT_W, DEFAULT_P, m), c = X.V.checks[X.V.checks.length - 1]; if (!X.accept && c.name === exp[m]) caught++; });
    ok(caught === 3, "the three dishonest provers are caught where the walk says (" + caught + "/3)");
    const X = A.run(DEFAULT_W, DEFAULT_P, "honest"), p2 = JSON.parse(JSON.stringify(X.P.proof));
    p2.zT[3][1] += 1;
    ok(!A.verify(X.pp, X.st.u, X.r, X.P.vclaim, p2).accept, "a proof with one coefficient of z′ changed is rejected");
    const all = res.every((r0) => r0[0]);
    $("selftest").innerHTML = '<div style="margin-bottom:8px"><span class="' + (all ? "dpass" : "dfail") + '">' + (all ? "✓ all " + res.length + " checks passed" : "✗ a check failed") + "</span></div><ul>" + res.map((r0) => "<li>" + (r0[0] ? "✓ " : "✗ ") + r0[1] + "</li>").join("") + "</ul>";
    return all;
  }

  /* ── wiring ── */
  function init() {
    compute();
    render();
    $("btnStep").onclick = () => { stop(); next(); };
    $("btnBack").onclick = () => { stop(); prev(); };
    $("btnReset").onclick = () => { stop(); go(0); };
    $("btnRun").onclick = run;
    $("btnPoly").onclick = () => { stop(); wseed = randSeed(); rebuild(true); };
    $("btnPoint").onclick = () => { stop(); pseed = randSeed(); rebuild(true); };
    $("btnHelp").onclick = drawer;
    $("modeSel").onchange = (e) => { mode = e.target.value; rebuild(true); };
    $("speed").oninput = (e) => { speedIx = +e.target.value; $("speedLbl").textContent = (SPEEDS[speedIx] / 1000).toFixed(SPEEDS[speedIx] < 1000 ? 2 : 1) + " s"; if (timer) { stop(); run(); } };
    $("granSeg").onclick = (e) => { const b = e.target.closest("button"); if (b) { gran = b.dataset.gran; renderTop(); } };
    $("plist").onclick = (e) => { const r0 = e.target.closest(".prow"); if (r0) { stop(); go(+r0.dataset.i); } };
    $("launch").onclick = (e) => { const b = e.target.closest("button"); if (b) openTray(b.dataset.t); };
    $("trayClose").onclick = () => { trayTab = null; renderTray(); };
    $("trayBody").onclick = (e) => { const k = e.target.closest("[data-go]"); if (k) { stop(); go(+k.dataset.go); } };
    $("ckey").onclick = (e) => { const b = e.target.closest("[data-tray]"); if (b) openTray(b.dataset.tray); };
    $("polys").onclick = (e) => { if (e.target.closest("[data-unfold]")) { viewAll = true; syncView(); renderLanes(S[cur]); } };
    $("viewSeg").onclick = (e) => { const b = e.target.closest("button"); if (b) { viewAll = b.dataset.v === "all"; syncView(); renderLanes(S[cur]); } };
    $("wbody").onclick = (e) => { const p = e.target.closest("[data-pick]"); if (p) { pick[p.dataset.pick] = +p.dataset.v; renderWork(S[cur]); } };
    $("drawer").onclick = (e) => {
      if (e.target.id === "drawer" || e.target.closest("#dClose")) { closeDrawer(); return; }
      if (e.target.closest("#runTest")) { $("selftest").innerHTML = '<span class="q">running…</span>'; setTimeout(selfTest, 30); return; }
      if (e.target.closest("#seedDefault")) { wseed = DEFAULT_W.slice(); pseed = DEFAULT_P.slice(); rebuild(true); drawer(); return; }
      if (e.target.closest("#seedApply")) {
        const a = parseHex($("wIn").value), b = parseHex($("pIn").value);
        $("wIn").classList.toggle("badin", !a); $("pIn").classList.toggle("badin", !b);
        if (a && b) { wseed = a; pseed = b; rebuild(true); drawer(); }
      }
    };
    document.addEventListener("keydown", (e) => {
      if (e.target.tagName === "INPUT" || e.target.tagName === "SELECT") { if (e.key === "Escape") e.target.blur(); return; }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key;
      if (k === "ArrowRight" || k === " ") { e.preventDefault(); stop(); next(); }
      else if (k === "ArrowLeft") { e.preventDefault(); stop(); prev(); }
      else if (k === "Enter") { e.preventDefault(); run(); }
      else if (k === "r" || k === "R") { stop(); go(0); }
      else if (k === "k" || k === "K") { stop(); wseed = randSeed(); rebuild(true); }
      else if (k === "n" || k === "N") { stop(); pseed = randSeed(); rebuild(true); }
      else if (k === "v" || k === "V") { mode = A.MODES[(A.MODES.indexOf(mode) + 1) % A.MODES.length]; rebuild(true); }
      else if (k === "s" || k === "S") openTray("spec");
      else if (k === "m" || k === "M") openTray("map");
      else if (k === "l" || k === "L") openTray("key");
      else if (k === "?") drawer();
      else if (k === "Escape") { if ($("drawer").classList.contains("open")) closeDrawer(); else if (trayTab) { trayTab = null; renderTray(); } }
    });
    const gs = () => { const g = $("gateSize"); if (g) g.textContent = "this screen: " + window.innerWidth + " × " + window.innerHeight; };
    window.addEventListener("resize", gs);
    gs();
    window.__AKITA_UI = { go: go, steps: () => S, cur: () => cur, run: () => R, setMode: (m) => { mode = m; rebuild(true); }, setSeeds: (w, p) => { wseed = w; pseed = p; rebuild(true); }, openTray: openTray, drawer: drawer, selfTest: selfTest, pick: pick, renderWork: () => renderWork(S[cur]), viewAll: (v) => { viewAll = v; syncView(); renderLanes(S[cur]); } };
  }
  init();
})();
