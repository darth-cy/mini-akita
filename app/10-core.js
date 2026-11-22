/* ═══════════════════════════════════════════════════════════════════════════
   AKITA PCS VISUALIZER — the engine: Akita at toy size.

   Akita: A High-Performance Lattice-Based Polynomial Commitment Scheme,
   Dao, Bodaghi, Khajehpour, Vitto, Badakhshan, Georghiades, Liu, Zhang,
   Thaler, ePrint 2026/1983. Section and equation numbers are the paper's.

   A line-by-line twin of mini-akita/python/akita_toy.py; the Node harness
   holds this file to the Python reference value for value (every digit,
   image, transcript draw, round message and verifier check).

   The schedule is the smallest with Akita's recursive shape: one committed
   fold (level 0, the final nonterminal fold, so it binds the terminal inner
   state instead of committing to its successor; Fig. 4, step 3) and the
   terminal level T, which reveals its response and checks it directly (8.2).

     q = 229 (prime, q = 5 mod 8), d = 4, k = 1 so E = F_q
     f: 16 values = 4 ring elements = B = 2 blocks of M = 2
     every digit base is 4; digits {−2, −1, 0, 1}
     source/opening digits: 4 per coefficient; response digits: 2
     next witness w = (ẑ | ê | t̂) = 16 + 8 + 8 ring elements = 128 digits
     ring rows checked quotient-free (transpose convolution, 7.3)
     terminal: 4 blocks of 8, response revealed, ‖z′‖∞ ≤ 16
   ═══════════════════════════════════════════════════════════════════════════ */
var AKITA = (function () {
  "use strict";

  /* ── parameters ──────────────────────────────────────────────────────── */
  const Q = 229, D = 4, BASE = 4, DIGITS = [-2, -1, 0, 1];
  const DELTA = 4, DELTA_Z = 2, MU = 4, NBLK = 2, MPOS = 2, NW = 32, MU_W = 7;
  const TBLK = 4, TPOS = 8, NTRY = 16, OMEGA = 2, ZT_BOUND = TBLK * OMEGA * 2;
  const NREL = 5, SREL = 3;
  const SETUP_SEED = "akita-toy setup v1";
  const MODES = ["honest", "claim", "digit", "swap"];

  function interval(k) {
    const t = ((BASE / 2 - 1) * (Math.pow(BASE, k) - 1)) / (BASE - 1);
    const m = ((BASE / 2) * (Math.pow(BASE, k) - 1)) / (BASE - 1);
    return [-m, t];
  }
  const LIFT_T = Math.min(interval(DELTA)[1], Math.floor(Q / 2));   // 85
  const ZI = interval(DELTA_Z), Z_LO = ZI[0], Z_HI = ZI[1];         // −10, 5

  /* ── field and ring ──────────────────────────────────────────────────── */
  const md = (x) => ((x % Q) + Q) % Q;
  function powm(b, e) { let r = 1; b = md(b); while (e > 0) { if (e & 1) r = (r * b) % Q; b = (b * b) % Q; e >>= 1; } return r; }
  function inv(x) { x = md(x); if (x === 0) throw new Error("inverse of 0"); return powm(x, Q - 2); }
  const center = (x) => { x = md(x); return x > Q >> 1 ? x - Q : x; };
  /* negacyclic product in Z[X]/(X⁴ + 1); mod q unless raw */
  function rmul(a, b, raw) {
    const out = [0, 0, 0, 0];
    for (let i = 0; i < D; i++) for (let j = 0; j < D; j++) {
      const k = i + j;
      if (k < D) out[k] += a[i] * b[j]; else out[k - D] -= a[i] * b[j];
    }
    return raw ? out : out.map(md);
  }
  const radd = (a, b) => a.map((x, i) => md(x + b[i]));
  const rsub = (a, b) => a.map((x, i) => md(x - b[i]));
  const rscale = (a, s) => a.map((x) => md(x * s));
  const reval = (a, al) => md(a.reduce((s, c, j) => s + c * powm(al, j), 0));
  /* (117): κ(j) = (a(X)·Xʲ mod X⁴ + 1)(α) */
  function kappa(a, al) {
    const out = [];
    for (let j = 0; j < D; j++) {
      let acc = 0;
      for (let s = 0; s < D; s++) acc += s + j < D ? a[s] * powm(al, s + j) : -a[s] * powm(al, s + j - D);
      out.push(md(acc));
    }
    return out;
  }
  /* inverse in R_q by Gauss on the negacyclic matrix */
  function rinv(a) {
    const m = [];
    for (let i = 0; i < D; i++) m.push([0, 0, 0, 0, i === 0 ? 1 : 0]);
    for (let j = 0; j < D; j++) { const col = rmul(a, [0, 1, 2, 3].map((t) => (t === j ? 1 : 0))); for (let i = 0; i < D; i++) m[i][j] = col[i]; }
    for (let c = 0; c < D; c++) {
      let p = -1;
      for (let r = c; r < D; r++) if (md(m[r][c])) { p = r; break; }
      if (p < 0) return null;
      const t = m[c]; m[c] = m[p]; m[p] = t;
      const iv = inv(m[c][c]);
      m[c] = m[c].map((v) => md(v * iv));
      for (let r = 0; r < D; r++) if (r !== c && m[r][c]) { const f = m[r][c]; m[r] = m[r].map((x, k) => md(x - f * m[c][k])); }
    }
    return m.map((row) => row[D]);
  }

  /* ── digits (3.3) ────────────────────────────────────────────────────── */
  function digitsInt(x, k) {
    const iv = interval(k);
    if (x < iv[0] || x > iv[1]) throw new Error("not representable: " + x);
    const out = [];
    for (let i = 0; i < k; i++) { const d = (((x + 2) % 4) + 4) % 4 - 2; out.push(d); x = (x - d) / 4; }
    if (x !== 0) throw new Error("digits did not terminate");
    return out;
  }
  const lift = (x) => { x = md(x); return x <= LIFT_T ? x : x - Q; };
  /* G⁻¹: each ring element becomes k digit ring elements, level by level */
  function gdec(vec, k, full) {
    if (k === undefined) k = DELTA;
    if (full === undefined) full = true;
    const out = [];
    vec.forEach((a) => {
      const ds = a.map((c) => digitsInt(full ? lift(c) : c, k));
      for (let l = 0; l < k; l++) out.push(ds.map((d) => d[l]));
    });
    return out;
  }
  function gcomp(dvec, k) {
    if (k === undefined) k = DELTA;
    const out = [];
    for (let i = 0; i < dvec.length; i += k) {
      let acc = [0, 0, 0, 0];
      for (let l = 0; l < k; l++) acc = acc.map((a, j) => a + Math.pow(BASE, l) * dvec[i + l][j]);
      out.push(acc.map(md));
    }
    return out;
  }

  /* ── multilinear helpers ─────────────────────────────────────────────── */
  const bitsOf = (u, n) => { const o = []; for (let k = 0; k < n; k++) o.push((u >> k) & 1); return o; };
  function eq(r, u) { let acc = 1; for (let k = 0; k < r.length; k++) acc = (acc * (((u >> k) & 1) ? r[k] : md(1 - r[k]))) % Q; return acc; }
  function eqpt(a, b) { let acc = 1; for (let k = 0; k < a.length; k++) acc = (acc * md(a[k] * b[k] + (1 - a[k]) * (1 - b[k]))) % Q; return acc; }
  function mle(table, r) { let s = 0; for (let u = 0; u < table.length; u++) s = (s + eq(r, u) * md(table[u])) % Q; return s; }
  const LDEN = [-6, 2, -2, 6].map(inv);
  function lagBasis(t) {
    const out = [];
    for (let i = 0; i < 4; i++) { let num = 1; for (let j = 0; j < 4; j++) if (j !== i) num = (num * md(t - j)) % Q; out.push((num * LDEN[i]) % Q); }
    return out;
  }
  const lagrange4 = (g, t) => { const L = lagBasis(t); return md(g[0] * L[0] + g[1] * L[1] + g[2] * L[2] + g[3] * L[3]); };
  const eqTable = (r) => { const o = []; for (let u = 0; u < 1 << r.length; u++) o.push(eq(r, u)); return o; };

  /* ── SHAKE-256 (FIPS 202), BigInt lanes: slow and plain ───────────────── */
  const KRC = [0x1n, 0x8082n, 0x800000000000808an, 0x8000000080008000n, 0x808bn, 0x80000001n,
    0x8000000080008081n, 0x8000000000008009n, 0x8an, 0x88n, 0x80008009n, 0x8000000an,
    0x8000808bn, 0x800000000000008bn, 0x8000000000008089n, 0x8000000000008003n,
    0x8000000000008002n, 0x8000000000000080n, 0x800an, 0x800000008000000an,
    0x8000000080008081n, 0x8000000000008080n, 0x80000001n, 0x8000000080008008n];
  const ROTC = [1, 3, 6, 10, 15, 21, 28, 36, 45, 55, 2, 14, 27, 41, 56, 8, 25, 43, 62, 18, 39, 61, 20, 44];
  const PILN = [10, 7, 11, 17, 18, 3, 5, 16, 8, 21, 24, 4, 15, 23, 19, 13, 12, 2, 20, 14, 22, 9, 6, 1];
  const M64 = (1n << 64n) - 1n;
  function rotl(x, n) { const k = BigInt(n); return ((x << k) | (x >> (64n - k))) & M64; }
  function keccakF(st) {
    const bc = [0n, 0n, 0n, 0n, 0n];
    for (let round = 0; round < 24; round++) {
      for (let i = 0; i < 5; i++) bc[i] = st[i] ^ st[i + 5] ^ st[i + 10] ^ st[i + 15] ^ st[i + 20];
      for (let i = 0; i < 5; i++) { const t = bc[(i + 4) % 5] ^ rotl(bc[(i + 1) % 5], 1); for (let j = 0; j < 25; j += 5) st[j + i] ^= t; }
      let t = st[1];
      for (let i = 0; i < 24; i++) { const j = PILN[i], tmp = st[j]; st[j] = rotl(t, ROTC[i]); t = tmp; }
      for (let j = 0; j < 25; j += 5) {
        for (let i = 0; i < 5; i++) bc[i] = st[j + i];
        for (let i = 0; i < 5; i++) st[j + i] ^= (~bc[(i + 1) % 5] & M64) & bc[(i + 2) % 5];
      }
      st[0] ^= KRC[round];
    }
  }
  function shake256(data) {
    const RATE = 136, st = [];
    for (let i = 0; i < 25; i++) st.push(0n);
    const xorByte = (i, b) => { st[i >> 3] ^= BigInt(b) << BigInt((i & 7) * 8); };
    let i = 0;
    for (; i + RATE <= data.length; i += RATE) { for (let j = 0; j < RATE; j++) xorByte(j, data[i + j]); keccakF(st); }
    const rem = data.length - i;
    for (let j = 0; j < rem; j++) xorByte(j, data[i + j]);
    xorByte(rem, 0x1f);
    xorByte(RATE - 1, 0x80);
    keccakF(st);
    const buf = new Uint8Array(RATE);
    let pos = RATE, first = true;
    return {
      read(k) {
        const out = new Uint8Array(k);
        for (let j = 0; j < k; j++) {
          if (pos === RATE) {
            if (!first) keccakF(st);
            first = false;
            for (let b = 0; b < RATE; b++) buf[b] = Number((st[b >> 3] >> BigInt((b & 7) * 8)) & 0xffn);
            pos = 0;
          }
          out[j] = buf[pos++];
        }
        return out;
      },
    };
  }
  const utf8 = (s) => Array.from(new TextEncoder().encode(s));
  function Stream(data) { this.sq = shake256(data); this.pos = 0; }
  Stream.prototype.read = function (k) { this.pos += k; return this.sq.read(k); };
  /* uniform residues mod q from 2-byte draws, rejecting x ≥ 229·286 */
  function fieldDraws(stream, n, log) {
    const out = [];
    while (out.length < n) {
      const b = stream.read(2), x = b[0] * 256 + b[1];
      if (log) log.push(x);
      if (x < Q * Math.floor(65536 / Q)) out.push(x % Q);
    }
    return out;
  }

  /* ── the challenge family C (3.2): two coefficients ±1, 24 elements ──── */
  const CHAL = [];
  for (let i = 0; i < D; i++) for (let j = i + 1; j < D; j++) for (const si of [1, -1]) for (const sj of [1, -1]) {
    const c = [0, 0, 0, 0]; c[i] = si; c[j] = sj; CHAL.push(c);
  }

  /* ── Fiat–Shamir transcript ──────────────────────────────────────────── */
  function Transcript() { this.buf = utf8("akita-toy fs v1"); this.log = []; }
  Transcript.prototype.copy = function () { const t = new Transcript(); t.buf = this.buf.slice(); t.log = this.log.slice(); return t; };
  Transcript.prototype.absorb = function (label, vals, kind) {
    const lb = utf8(label);
    for (const b of lb) this.buf.push(b);
    this.buf.push(vals.length >> 8, vals.length & 255);
    vals.forEach((v) => { v = md(v); this.buf.push(v >> 8, v & 255); });
    this.log.push({ kind: kind || "absorb", label: label, vals: vals.slice(), at: this.buf.length });
  };
  Transcript.prototype.stream = function (label) { return new Stream(this.buf.concat(utf8("/squeeze " + label))); };
  Transcript.prototype.field = function (label, n) {
    const raw = [], out = fieldDraws(this.stream(label), n, raw);
    this.absorb(label, out, "squeeze");
    this.log[this.log.length - 1].raw = raw;
    return out;
  };
  Transcript.prototype.chal = function (label, n) {
    const st = this.stream(label), out = [], raw = [];
    while (out.length < n) { const b = st.read(1)[0]; raw.push(b); if (b < 240) out.push(b % 24); }
    this.absorb(label, out, "squeeze");
    this.log[this.log.length - 1].raw = raw;
    return out;
  };

  /* ── setup (4.3): one flat vector S; each matrix reads its prefix (35) ── */
  function setup() {
    const S = fieldDraws(new Stream(utf8("akita-toy/setup " + SETUP_SEED)), 8 * D);
    const row = []; for (let m = 0; m < 8; m++) row.push(S.slice(D * m, D * m + D));
    return { S: S, A: row, B: row, D: row, AT: row };
  }
  const witnessFromSeed = (seed) => fieldDraws(new Stream(utf8("akita-toy/witness ").concat(seed)), 1 << MU);
  const pointFromSeed = (seed) => fieldDraws(new Stream(utf8("akita-toy/point ").concat(seed)), MU);
  function matvec(row, vec, raw) {
    let acc = [0, 0, 0, 0];
    row.forEach((a, i) => { const p = rmul(a, vec[i], raw); acc = acc.map((s, j) => s + p[j]); });
    return raw ? acc : acc.map(md);
  }

  /* ── commitment (4.5) ────────────────────────────────────────────────── */
  function commit(pp, f) {
    const F = []; for (let m = 0; m < 4; m++) F.push(f.slice(D * m, D * m + D));
    const blocks = [F.slice(0, 2), F.slice(2, 4)];                       // (41)
    const s = blocks.map((b) => gdec(b));                               // s_i = G⁻¹(f_i)
    const t = s.map((si) => matvec(pp.A, si));                          // t_i = A·s_i
    const that = t.map((ti) => gdec([ti]));                             // t̂_i = G⁻¹(t_i)
    const u = matvec(pp.B, that[0].concat(that[1]));                    // u = B·t̂
    return { F: F, blocks: blocks, s: s, t: t, that: that, u: u };
  }

  /* ── witness addresses: w = [ẑ | ê | t̂] (75), coefficient index first ── */
  const zaddr = (p, l) => 4 * (2 * p + l), eaddr = (i, l) => 4 * (16 + 4 * i + l), taddr = (i, l) => 4 * (24 + 4 * i + l);
  function witnessLayout(zhat, ehat, that) {
    const rings = zhat.concat(ehat[0], ehat[1], that[0], that[1]);
    if (rings.length !== NW) throw new Error("layout");
    const w = []; rings.forEach((a) => a.forEach((c) => w.push(c)));
    return w;
  }

  /* Figure 5 rows at α, quotient-free (120). W[row][u] is the weight of w_u;
     setupW holds the part of each weight read from the setup vector S. */
  function relation(pp, u, ch, r, vclaim, vD, alpha, tau1) {
    const n = 1 << MU_W, W = [], SW = [], Y = [0, 0, 0, 0, 0];
    for (let row = 0; row < NREL; row++) { W.push(new Array(n).fill(0)); SW.push(new Array(n).fill(0)); }
    const apow = [0, 1, 2, 3].map((j) => powm(alpha, j));
    const c = ch.map((k) => CHAL[k]), eq2 = [md(1 - r[2]), r[2]];
    for (let i = 0; i < NBLK; i++) {                                    // row 0: Σ cᵢ·eᵢ − L(G z) = 0 (102)
      const kc = kappa(c[i], alpha);
      for (let l = 0; l < DELTA; l++) for (let j = 0; j < D; j++) W[0][eaddr(i, l) + j] = md(W[0][eaddr(i, l) + j] + Math.pow(BASE, l) * kc[j]);
    }
    for (let p = 0; p < 8; p++) {
      const x = Math.floor(p / DELTA), k = p % DELTA;
      for (let l = 0; l < DELTA_Z; l++) {
        const g = md(-eq2[x] * Math.pow(BASE, k) * Math.pow(BASE, l));
        for (let j = 0; j < D; j++) W[0][zaddr(p, l) + j] = md(W[0][zaddr(p, l) + j] + g * apow[j]);
      }
    }
    for (let i = 0; i < NBLK; i++) {                                    // row 1: Σ cᵢ·tᵢ − A·z = 0 (104)
      const kc = kappa(c[i], alpha);
      for (let l = 0; l < DELTA; l++) for (let j = 0; j < D; j++) W[1][taddr(i, l) + j] = md(W[1][taddr(i, l) + j] + Math.pow(BASE, l) * kc[j]);
    }
    for (let p = 0; p < 8; p++) {
      const ka = kappa(pp.A[p], alpha);
      for (let l = 0; l < DELTA_Z; l++) for (let j = 0; j < D; j++) {
        const v = md(-Math.pow(BASE, l) * ka[j]);
        W[1][zaddr(p, l) + j] = md(W[1][zaddr(p, l) + j] + v);
        SW[1][zaddr(p, l) + j] = md(SW[1][zaddr(p, l) + j] + v);
      }
    }
    for (let m = 0; m < 8; m++) {                                       // row 2: B·t̂ = u (105)
      const i = Math.floor(m / DELTA), l = m % DELTA, kb = kappa(pp.B[m], alpha);
      for (let j = 0; j < D; j++) { W[2][taddr(i, l) + j] = kb[j]; SW[2][taddr(i, l) + j] = kb[j]; }
    }
    Y[2] = reval(u, alpha);
    for (let m = 0; m < 8; m++) {                                       // row 3: D·ê = v_D (106)
      const i = Math.floor(m / DELTA), l = m % DELTA, kd = kappa(pp.D[m], alpha);
      for (let j = 0; j < D; j++) { W[3][eaddr(i, l) + j] = kd[j]; SW[3][eaddr(i, l) + j] = kd[j]; }
    }
    Y[3] = reval(vD, alpha);
    const rcoef = r.slice(0, 2);                                        // row 4: the scalar row (94)
    for (let i = 0; i < NBLK; i++) {
      const wb = i ? r[3] : md(1 - r[3]);
      for (let l = 0; l < DELTA; l++) for (let j = 0; j < D; j++) W[4][eaddr(i, l) + j] = md(wb * eq(rcoef, j) * Math.pow(BASE, l));
    }
    Y[4] = md(vclaim);
    const eps = [0, 1, 2, 3, 4].map((row) => eq(tau1, row));
    const m = [], ms = [];
    for (let x = 0; x < n; x++) {
      let a = 0, b = 0;
      for (let row = 0; row < NREL; row++) { a += eps[row] * W[row][x]; b += eps[row] * SW[row][x]; }
      m.push(md(a)); ms.push(md(b));
    }
    const V = md(eps.reduce((s, e, row) => s + e * Y[row], 0));
    return { W: W, SW: SW, Y: Y, eps: eps, m: m, msetup: ms, V: V };
  }

  /* Generic multilinear sum-check, low variable first, degree ≤ 3. Keeps
     every round's tables so the page can show each pair's contribution. */
  function sumcheckProve(tables, summand, claim, tr, tag) {
    let T = tables.map((t) => t.slice());
    const rounds = [], point = [];
    const n = Math.round(Math.log2(T[0].length));
    for (let k = 0; k < n; k++) {
      const half = T[0].length / 2, g = [], contrib = [];
      for (let up = 0; up < half; up++) contrib.push([]);
      for (let tv = 0; tv < 4; tv++) {
        let acc = 0;
        for (let up = 0; up < half; up++) {
          const vals = T.map((t) => md((1 - tv) * t[2 * up] + tv * t[2 * up + 1]));
          const h = md(summand(vals));
          contrib[up].push(h);
          acc += h;
        }
        g.push(md(acc));
      }
      tr.absorb(tag + "/g" + (k + 1), g);
      const rk = tr.field(tag + "/r" + (k + 1), 1)[0];
      const out = lagrange4(g, rk);
      rounds.push({ g: g, r: rk, claimIn: claim, claimOut: out, tables: T, contrib: contrib });
      claim = out;
      point.push(rk);
      T = T.map((t) => { const o = []; for (let up = 0; up < half; up++) o.push(md((1 - rk) * t[2 * up] + rk * t[2 * up + 1])); return o; });
    }
    return { rounds: rounds, point: point, fin: T.map((t) => t[0]) };
  }
  const qsq = (s) => md(s * (s - 2));                                   // (79) with b* = 4

  /* ── the root fold: partials, opening commitment, nonce, response ────── */
  function foldRoot(pp, st, r, tr) {
    const eq2 = [md(1 - r[2]), r[2]];
    const e = st.blocks.map((b) => radd(rscale(b[0], eq2[0]), rscale(b[1], eq2[1])));    // (57)
    const ehat = e.map((ei) => gdec([ei]));
    const vD = matvec(pp.D, ehat[0].concat(ehat[1]));                                    // (70)
    tr.absorb("vD", vD);
    const tries = [];
    for (let nonce = 0; nonce < NTRY; nonce++) {
      const t2 = tr.copy();
      t2.absorb("nonce", [nonce]);
      const ch = t2.chal("c", NBLK), c = ch.map((k) => CHAL[k]);
      const z = [];
      for (let p = 0; p < 8; p++) { const a = rmul(c[0], st.s[0][p], true), b = rmul(c[1], st.s[1][p], true); z.push(a.map((x, j) => x + b[j])); }
      const bad = [];
      for (let p = 0; p < 8; p++) for (let j = 0; j < D; j++) if (z[p][j] < Z_LO || z[p][j] > Z_HI) bad.push([p, j, z[p][j]]);
      tries.push({ nonce: nonce, ch: ch, z: z, bad: bad, log: t2.log.slice(tr.log.length) });
      if (!bad.length) return { e: e, ehat: ehat, vD: vD, ch: ch, z: z, tries: tries, tr: t2 };
    }
    throw new Error("nonce budget exhausted");
  }

  function prove(pp, st, f, r, mode) {
    let tr = new Transcript();
    const v = mle(f, r), vclaim = mode === "claim" ? md(v + 1) : v;
    tr.absorb("u", st.u);
    tr.absorb("r", r);
    tr.absorb("v", [vclaim]);
    const fr0 = foldRoot(pp, st, r, tr);
    tr = fr0.tr;
    const zhat = gdec(fr0.z, DELTA_Z, false);                                            // (74)
    let cheat = null;
    if (mode === "digit") {
      for (let p = 0; p < 8 && !cheat; p++) for (let j = 0; j < D && !cheat; j++) {
        const d0 = zhat[2 * p][j], d1 = zhat[2 * p + 1][j];
        if (d1 >= -1) { zhat[2 * p][j] = d0 + 4; zhat[2 * p + 1][j] = d1 - 1; cheat = { p: p, j: j, was: [d0, d1], now: [d0 + 4, d1 - 1], addr: 4 * (2 * p) + j }; }
      }
    }
    const w = witnessLayout(zhat, fr0.ehat, st.that);
    const blk = (vec) => { const o = []; for (let i = 0; i < TBLK; i++) { const b = []; for (let x = 0; x < TPOS; x++) b.push(vec.slice(4 * (TPOS * i + x), 4 * (TPOS * i + x) + 4)); o.push(b); } return o; };
    const tblocks = blk(w);
    const tT = tblocks.map((b) => matvec(pp.AT, b));                                      // 8.2: t′ᵢ = A_T·s′ᵢ
    tT.forEach((t, i) => tr.absorb("tT" + i, t));
    const alpha = tr.field("alpha", 1)[0], tau0 = tr.field("tau0", MU_W), tau1 = tr.field("tau1", SREL);
    const rel = relation(pp, st.u, fr0.ch, r, vclaim, fr0.vD, alpha, tau1);
    const svals = w.map((x) => md(x * (x + 1)));
    const RS = sumcheckProve([eqTable(tau0), svals], (a) => a[0] * qsq(a[1]), 0, tr, "range");
    const sclaim = RS.fin[1];
    tr.absorb("s_claim", [sclaim]);
    const gamma = tr.field("gamma", 1)[0];
    const wf = w.map(md);
    const FS = sumcheckProve([wf, rel.m, eqTable(RS.point)], (a) => md(a[0] * a[1]) + md(gamma * a[2]) * md(a[0] * (a[0] + 1)), md(rel.V + gamma * sclaim), tr, "fused");
    const vW = FS.fin[0];
    tr.absorb("vW", [vW]);
    const wt = w.slice();
    let swap = null;
    if (mode === "swap") { const old = wt[0]; wt[0] = old < 1 ? old + 1 : old - 1; swap = { addr: 0, was: old, now: wt[0] }; }
    const sblk = blk(wt), r2 = FS.point, a = [];
    for (let x = 0; x < TPOS; x++) a.push(eq(r2.slice(2, 5), x));
    const eT = sblk.map((b) => { let acc = [0, 0, 0, 0]; for (let x = 0; x < TPOS; x++) acc = acc.map((s, j) => md(s + a[x] * b[x][j])); return acc; });
    eT.forEach((e, i) => tr.absorb("eT" + i, e));
    tr.absorb("nonceT", [0]);
    const chT = tr.chal("cT", TBLK), cT = chT.map((k) => CHAL[k]);
    const zT = [];
    for (let x = 0; x < TPOS; x++) { let acc = [0, 0, 0, 0]; for (let i = 0; i < TBLK; i++) { const p = rmul(cT[i], sblk[i][x], true); acc = acc.map((s, j) => s + p[j]); } zT.push(acc); }
    tr.absorb("zT", [].concat.apply([], zT));
    const proof = { vD: fr0.vD, nonce: fr0.tries[fr0.tries.length - 1].nonce, tT: tT, range: RS.rounds.map((x) => x.g), s_claim: sclaim,
      fused: FS.rounds.map((x) => x.g), vW: vW, eT: eT, nonceT: 0, zT: zT };
    return { proof: proof, v: v, vclaim: vclaim, e: fr0.e, ehat: fr0.ehat, tries: fr0.tries, ch: fr0.ch, z: fr0.z, zhat: zhat, w: w,
      tblocks: tblocks, alpha: alpha, tau0: tau0, tau1: tau1, rel: rel, svals: svals, range: RS, rvirt: RS.point, sclaim: sclaim,
      gamma: gamma, fused: FS, r2: r2, vW: vW, wt: wt, sblk: sblk, a: a, eT: eT, chT: chT, cT: cT, zT: zT, cheat: cheat, swap: swap, log: tr.log };
  }

  /* σ_S (126): the setup part of m̃(r₂) as one inner product Σ S_p·ω̄(p).
     ω̄(p) is the setup part evaluated with S replaced by the unit vector e_p. */
  function setupWeights(ch, r, alpha, tau1, r2) {
    const om = [];
    for (let p = 0; p < 8 * D; p++) {
      const row = []; for (let m = 0; m < 8; m++) row.push([0, 0, 0, 0]);
      row[p >> 2][p & 3] = 1;
      const R1 = relation({ A: row, B: row, D: row }, [0, 0, 0, 0], ch, r, 0, [0, 0, 0, 0], alpha, tau1);
      om.push(mle(R1.msetup, r2));
    }
    return om;
  }

  /* ── the verifier: reads only u, r, the claimed v and the proof ──────── */
  function verify(pp, u, r, vclaim, proof) {
    const checks = [], data = {};
    const ok = (name, c, info) => { checks.push(Object.assign({ name: name, ok: !!c }, info || {})); return !!c; };
    const tr = new Transcript();
    tr.absorb("u", u); tr.absorb("r", r); tr.absorb("v", [vclaim]); tr.absorb("vD", proof.vD);
    if (!(proof.nonce >= 0 && proof.nonce < NTRY)) { ok("nonce", false); return { accept: false, checks: checks, data: data }; }
    tr.absorb("nonce", [proof.nonce]);
    const ch = tr.chal("c", NBLK);
    proof.tT.forEach((t, i) => tr.absorb("tT" + i, t));
    const alpha = tr.field("alpha", 1)[0], tau0 = tr.field("tau0", MU_W), tau1 = tr.field("tau1", SREL);
    Object.assign(data, { ch: ch, alpha: alpha, tau0: tau0, tau1: tau1 });
    let claim = 0;
    const rvirt = [];
    for (let k = 0; k < proof.range.length; k++) {
      const g = proof.range[k];
      if (!ok("range round " + (k + 1), md(g[0] + g[1]) === claim, { lhs: md(g[0] + g[1]), rhs: claim })) return { accept: false, checks: checks, data: data };
      tr.absorb("range/g" + (k + 1), g);
      const rk = tr.field("range/r" + (k + 1), 1)[0];
      rvirt.push(rk);
      claim = lagrange4(g, rk);
    }
    const sclaim = proof.s_claim, eqv = eqpt(tau0, rvirt);
    if (!ok("range final", claim === md(eqv * qsq(sclaim)), { lhs: claim, rhs: md(eqv * qsq(sclaim)), eq: eqv })) return { accept: false, checks: checks, data: data };
    tr.absorb("s_claim", [sclaim]);
    const gamma = tr.field("gamma", 1)[0];
    const rel = relation(pp, u, ch, r, vclaim, proof.vD, alpha, tau1);
    claim = md(rel.V + gamma * sclaim);
    const r2 = [];
    Object.assign(data, { rvirt: rvirt, gamma: gamma, V: rel.V, rel: rel });
    for (let k = 0; k < proof.fused.length; k++) {
      const g = proof.fused[k];
      if (!ok("fused round " + (k + 1), md(g[0] + g[1]) === claim, { lhs: md(g[0] + g[1]), rhs: claim })) return { accept: false, checks: checks, data: data };
      tr.absorb("fused/g" + (k + 1), g);
      const rk = tr.field("fused/r" + (k + 1), 1)[0];
      r2.push(rk);
      claim = lagrange4(g, rk);
    }
    const vW = proof.vW, mr2 = mle(rel.m, r2), msr2 = mle(rel.msetup, r2), eqrr = eqpt(rvirt, r2);
    const rows = rel.W.map((Wr) => mle(Wr, r2));
    const om = setupWeights(ch, r, alpha, tau1, r2);
    const sigmaS = md(om.reduce((s, o, p) => s + o * pp.S[p], 0));
    const rhsF = md(vW * mr2 + gamma * eqrr * md(vW * (vW + 1)));
    Object.assign(data, { r2: r2, mr2: mr2, msr2: msr2, mlocal: md(mr2 - msr2), rows: rows, omega: om, sigmaS: sigmaS, eqrr: eqrr });
    if (!ok("fused final", claim === rhsF, { lhs: claim, rhs: rhsF })) return { accept: false, checks: checks, data: data };
    tr.absorb("vW", [vW]);
    proof.eT.forEach((e, i) => tr.absorb("eT" + i, e));
    tr.absorb("nonceT", [proof.nonceT]);
    const chT = tr.chal("cT", TBLK), cT = chT.map((k) => CHAL[k]), zT = proof.zT;
    data.chT = chT;
    let mx = 0;
    zT.forEach((a) => a.forEach((c) => { mx = Math.max(mx, Math.abs(c)); }));
    if (!ok("terminal bound", mx <= ZT_BOUND, { lhs: mx, rhs: ZT_BOUND })) return { accept: false, checks: checks, data: data };
    const lhs = matvec(pp.AT, zT.map((a) => a.map(md)));
    let rhs = [0, 0, 0, 0];
    cT.forEach((c, i) => { rhs = radd(rhs, rmul(c, proof.tT[i])); });
    if (!ok("terminal commitment", lhs.join() === rhs.join(), { lhs: lhs, rhs: rhs })) return { accept: false, checks: checks, data: data };   // (128)
    const a = []; for (let x = 0; x < TPOS; x++) a.push(eq(r2.slice(2, 5), x));
    let l2 = [0, 0, 0, 0], r2s = [0, 0, 0, 0];
    cT.forEach((c, i) => { l2 = radd(l2, rmul(c, proof.eT[i])); });
    for (let x = 0; x < TPOS; x++) r2s = radd(r2s, rscale(zT[x].map(md), a[x]));
    if (!ok("terminal fold", l2.join() === r2s.join(), { lhs: l2, rhs: r2s })) return { accept: false, checks: checks, data: data };            // (129)
    let ev = 0;
    for (let i = 0; i < TBLK; i++) for (let j = 0; j < D; j++) ev += eq(r2.slice(5, 7), i) * eq(r2.slice(0, 2), j) * proof.eT[i][j];
    ev = md(ev);
    if (!ok("terminal evaluation", ev === vW, { lhs: ev, rhs: vW })) return { accept: false, checks: checks, data: data };                     // (130)
    return { accept: true, checks: checks, data: data };
  }

  function run(wseed, pseed, mode) {
    mode = mode || "honest";
    const pp = setup(), f = witnessFromSeed(wseed), r = pointFromSeed(pseed), st = commit(pp, f);
    const P = prove(pp, st, f, r, mode);
    const V = verify(pp, st.u, r, P.vclaim, P.proof);
    return { pp: pp, f: f, r: r, st: st, P: P, V: V, accept: V.accept, mode: mode, wseed: wseed.slice(), pseed: pseed.slice() };
  }

  return {
    Q: Q, D: D, BASE: BASE, DIGITS: DIGITS, DELTA: DELTA, DELTA_Z: DELTA_Z, MU: MU, NBLK: NBLK, MPOS: MPOS, NW: NW, MU_W: MU_W,
    TBLK: TBLK, TPOS: TPOS, NTRY: NTRY, OMEGA: OMEGA, ZT_BOUND: ZT_BOUND, NREL: NREL, SREL: SREL, LIFT_T: LIFT_T, Z_LO: Z_LO, Z_HI: Z_HI,
    SETUP_SEED: SETUP_SEED, MODES: MODES, CHAL: CHAL,
    md: md, powm: powm, inv: inv, center: center, rmul: rmul, radd: radd, rsub: rsub, rscale: rscale, reval: reval, kappa: kappa, rinv: rinv,
    interval: interval, digitsInt: digitsInt, lift: lift, gdec: gdec, gcomp: gcomp, bitsOf: bitsOf, eq: eq, eqpt: eqpt, mle: mle,
    lagBasis: lagBasis, lagrange4: lagrange4, eqTable: eqTable, qsq: qsq, shake256: shake256, Stream: Stream, utf8: utf8, fieldDraws: fieldDraws,
    Transcript: Transcript, setup: setup, witnessFromSeed: witnessFromSeed, pointFromSeed: pointFromSeed, matvec: matvec, commit: commit,
    zaddr: zaddr, eaddr: eaddr, taddr: taddr, relation: relation, setupWeights: setupWeights, prove: prove, verify: verify, run: run,
  };
})();
