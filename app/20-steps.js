/* ═══════════════════════════════════════════════════════════════════════════
   The walk: one step per thing the reader should see happen, built from a
   finished run R = AKITA.run(...). Each step names the values it computes
   (out) and reads (in) for the Values panel, the objects it touches on the
   map, the view the Working panel draws, and the cornerstones it
   establishes. Step ids are stable, so prose can change freely.
   ═══════════════════════════════════════════════════════════════════════════ */

const MINUS = "−";
function mi(x) { return (x < 0 ? MINUS : "") + Math.abs(x); }
function tup(a, f) { return "(" + a.map(f || mi).join(", ") + ")"; }
const SUBD = "₀₁₂₃₄₅₆₇₈₉", SUPD = "⁰¹²³⁴⁵⁶⁷⁸⁹";
function subn(i) { return String(i).split("").map((c) => SUBD[+c]).join(""); }
function supn(i) { return String(i).split("").map((c) => SUPD[+c]).join(""); }
/* a short ring element as a polynomial: 1 − X² */
function rpoly(a) {
  let s = "";
  a.forEach((c, j) => {
    if (!c) return;
    const mon = j === 0 ? "" : j === 1 ? "X" : "X" + supn(j);
    const mag = Math.abs(c) === 1 && j > 0 ? "" : String(Math.abs(c));
    s += (s ? (c < 0 ? " − " : " + ") : c < 0 ? MINUS : "") + mag + mon;
  });
  return s || "0";
}
const hx = (b) => (b < 16 ? "0" : "") + b.toString(16);
const hexs = (bytes) => Array.from(bytes).map(hx).join("");

/* Cornerstones: the objects and formulas everything else serves. */
const KEYSTONES = [
  { id: "ring", name: "The ring", f: "R_q = Z₂₂₉[X]/(X⁴ + 1), X⁴ = −1", why: "Everything committed is a vector of these. q ≡ 5 (mod 8) makes every short nonzero element invertible." },
  { id: "gadget", name: "Balanced digits", f: "G·G⁻¹(x) = x, digits in {−2, −1, 0, 1}", why: "Lattice commitments bind only short vectors; digits make any value short." },
  { id: "setup", name: "The setup vector", f: "A, B, D, A_T read prefixes of one seeded S", why: "Every use of a setup entry adds into one weight, so the setup's share of the check is one inner product." },
  { id: "chal", name: "Short challenges", f: "c ∈ C: two coefficients ±1, c − c′ invertible", why: "Short keeps the response short; invertible differences let the proof of soundness pull a block back out." },
  { id: "ajtai", name: "The inner commitment", f: "tᵢ = A·sᵢ", why: "Two different short digit vectors with one image would solve Module-SIS for A." },
  { id: "commit", name: "The commitment", f: "u = B·t̂, t̂ = G⁻¹(t₀, t₁)", why: "Four field elements bind all 16 values, fixed before any opening point exists." },
  { id: "claim", name: "The evaluation claim", f: "f̃(r) = v", why: "What the opening proof must establish to a verifier who holds only u, r and v." },
  { id: "partials", name: "Partial evaluations", f: "eᵢ = (1 − r₂)·F_{i,0} + r₂·F_{i,1}", why: "They carry the claim, and evaluating commutes with multiplying by a ring challenge." },
  { id: "fold", name: "The fold", f: "z = c₀·s₀ + c₁·s₁", why: "One short response stands in for both blocks in every equation." },
  { id: "next", name: "The next witness", f: "w = (ẑ | ê | t̂), 128 digits", why: "The fold's unknowns as digits: an opening problem of the same kind as the first." },
  { id: "relation", name: "The fold relation", f: "Σ cᵢ·eᵢ = L(G z), Σ cᵢ·tᵢ = A·z, B·t̂ = u, D·ê = v_D, scalar row = v", why: "w comes from an honest fold exactly when these five rows hold." },
  { id: "ringswitch", name: "Ring rows as field rows", f: "κ_a(j) = (a·Xʲ mod X⁴ + 1)(α)", why: "The reduction moves into public weights, so no quotient joins the witness." },
  { id: "range", name: "The halved range check", f: "Q_sq(w·(w + 1)) = 0, Q_sq(s) = s·(s − 2)", why: "Pairing j with −(j + 1) halves the degree; checking every fold keeps digits short." },
  { id: "sumcheck", name: "The fused sum-check", f: "V + γ·s_claim = Σₓ w·m + γ·eq(r_virt, x)·w·(w + 1)", why: "One sum-check covers every row and the range claim and leaves a single point." },
  { id: "recursion", name: "The recursive claim", f: "w̃(r₂) = v_W", why: "The same shape as f̃(r) = v, so the next level opens it the same way." },
  { id: "terminal", name: "The terminal checks", f: "A_T·z′ = Σ c′ᵢ·t′ᵢ, ‖z′‖∞ ≤ 16", why: "The last level reveals its response; binding and size are checked directly." },
];

/* Protocol list sections. BIG starts a part; each group has a title and a line. */
const GROUPS = {
  setup: ["Public parameters", "the ring, the digits, the setup vector, the challenges"],
  witness: ["The polynomial", "16 values in F₂₂₉, packed into ring elements"],
  commit: ["The commitment", "digits, an inner image per block, one outer image u"],
  claim: ["The evaluation claim", "a point r and a claimed value v"],
  fold: ["The fold", "partials, challenges, one short response"],
  next: ["The next witness", "the fold's unknowns as 128 digits, bound by t′"],
  rel: ["The relation", "five rows on w, from ring to field"],
  range: ["Range check", "every digit of w in {−2, −1, 0, 1}"],
  fused: ["Relation sum-check", "all rows and the range claim, down to one point"],
  term: ["Terminal level", "open w at r₂: reveal the response, check it directly"],
  verdict: ["Verdict", ""],
};
const BIG = { setup: "Setup", witness: "Commit", claim: "Open · level 0", term: "Open · terminal" };
const MODE_TXT = { honest: "honest prover", claim: "false value v + 1", digit: "digit out of range", swap: "swaps w after binding" };

function buildSteps(R) {
  const A = AKITA, P = R.P, V = R.V, st = R.st, pf = P.proof, steps = [];
  const failAt = V.checks.length && !V.checks[V.checks.length - 1].ok ? V.checks[V.checks.length - 1].name : null;
  let stopped = false, ck = 0;
  function push(o) {
    if (stopped) return;
    o.out = o.out || []; o.in = o.in || []; o.key = o.key || []; o.obj = o.obj || [];
    o.index = steps.length;
    o.ck = ck;
    steps.push(o);
  }
  /* a step that runs a verifier check; stops the walk when it fails */
  function check(name, o) {
    if (stopped) return;
    const c = V.checks[ck];
    if (!c || c.name !== name) throw new Error("check order: expected " + name + ", have " + (c && c.name));
    ck++;
    o.check = c;
    if (!c.ok) { o.kind = "bad"; o.title = o.badTitle || o.title; }
    push(o);
    if (!c.ok) stopped = true;
  }
  const r = R.r, v = P.v, eq2 = [A.md(1 - r[2]), r[2]];
  const tries = P.tries, last = tries[tries.length - 1];
  const zmax = Math.max.apply(null, [].concat.apply([], P.z)), zmin = Math.min.apply(null, [].concat.apply([], P.z));

  /* ── setup ── */
  push({ id: "ring", group: "setup", who: "set", kind: "set", key: ["ring"], title: "The ring R_q = Z₂₂₉[X]/(X⁴ + 1)", sub: "4 coefficients mod 229, X⁴ = −1",
    view: { type: "ring" }, obj: ["ring"],
    narr: "Akita commits to vectors of <b>ring elements</b>: polynomials with 4 coefficients mod <b>q = 229</b>, multiplied under the rule <b>X⁴ = −1</b>, so a term pushed past X³ wraps to the front with its sign flipped. q is prime and q ≡ 5 (mod 8), so X⁴ + 1 splits into just two factors mod 229, and every nonzero element whose coefficients are all at most 10 in size is <b>invertible</b>. Folding relies on that: the difference of two challenges must be invertible." });
  push({ id: "digits", group: "setup", who: "set", kind: "set", key: ["gadget"], title: "Balanced base-4 digits", sub: "G⁻¹ splits a value, G = (1, 4, 16, 64) rebuilds it",
    view: { type: "digits" }, obj: ["digits"],
    narr: "A lattice commitment binds only <b>short</b> vectors, but f's values fill all of F₂₂₉. So values are written in base 4 with digits from the balanced alphabet <b>{−2, −1, 0, 1}</b>: G⁻¹ splits a value into 4 digits and the gadget row G = (1, 4, 16, 64) adds them back. Four such digits write exactly the 256 integers from −170 to 85; a residue above 85 is first read as negative (x − 229), so every residue has exactly one decomposition." });
  push({ id: "setupvec", group: "setup", who: "set", kind: "set", key: ["setup"], title: "The setup vector S and its matrix views", sub: "A, B, D, A_T: one row of 8 ring elements each",
    view: { type: "setup" }, out: ["S0", "S1"], obj: ["S"],
    narr: "Every public matrix is read from <b>one vector S</b> of field elements expanded from a public seed (Section 4.3): a matrix with n rows and m ring-element columns uses the first 4·n·m entries. Here every matrix is <b>one row of 8 ring elements</b>, so A (the inner commitment), B (the outer commitment), D (the opening commitment) and A_T (the terminal's map) all read the same 32 numbers. Because each entry of S is reused, the verifier's work on all four matrices adds up to one inner product with S, which Akita can hand to the prover at full size." });
  push({ id: "chal", group: "setup", who: "set", kind: "set", key: ["chal"], title: "The challenge family C", sub: "24 ring elements with two coefficients ±1",
    view: { type: "chal" }, obj: ["C"],
    narr: "Folding multiplies blocks by random ring elements, which must be <b>short</b> or the folded response would be large. C holds the <b>24</b> elements with exactly two nonzero coefficients, each ±1. Any two differ by a nonzero element with coefficients at most 2, which is invertible in R_q; that is what lets the soundness proof recover a block from two answers to different challenges. A fold of 2 blocks then has knowledge error 2/24 here; Akita's certified families have at least 2¹²⁸ members (Appendix H)." });

  /* ── the polynomial ── */
  push({ id: "values", group: "witness", who: "prv", kind: "prv", title: "The 16 values of f", sub: "f(x) for x ∈ {0, 1}⁴, from the witness seed",
    view: { type: "values" }, out: ["f"], obj: ["f"],
    narr: "The prover's polynomial is given by its values on the 16 points of {0, 1}⁴, read as the number u = x₀ + 2x₁ + 4x₂ + 8x₃. Its <b>multilinear extension</b> f̃ is the unique polynomial of degree at most 1 in each variable with these values: <b>f̃(r) = Σᵤ eq(r, u)·f(u)</b>, where eq(r, u) multiplies rₖ for each bit uₖ = 1 and 1 − rₖ for each bit uₖ = 0. At a Boolean point eq is 1 there and 0 elsewhere, so f̃ agrees with f on the cube." });
  push({ id: "pack", group: "witness", who: "prv", kind: "prv", title: "Pack into ring elements and blocks", sub: "F₀ … F₃, blocks f₀ = (F₀, F₁), f₁ = (F₂, F₃)",
    view: { type: "pack" }, in: ["f"], obj: ["F"],
    narr: "Four consecutive values become the 4 coefficients of one ring element: F₀ = (f(0), …, f(3)) and so on. The four ring elements form <b>B = 2 blocks</b> of <b>M = 2</b> positions: f₀ = (F₀, F₁) and f₁ = (F₂, F₃). The index bits now split three ways: x₀ and x₁ pick the <b>coefficient</b>, x₂ the <b>position</b> inside a block, x₃ the <b>block</b>. The opening point will split the same way." });

  /* ── commit ── */
  push({ id: "decomp", group: "commit", who: "prv", kind: "prv", title: "Source digits sᵢ = G⁻¹(fᵢ)", sub: "8 digit ring elements per block",
    view: { type: "decomp" }, in: ["f"], out: ["s0", "s1"], obj: ["s"],
    narr: "Every coefficient of a block becomes 4 balanced digits, so block i becomes <b>8 digit ring elements</b> sᵢ: for each of its 2 positions, one ring element per digit level (the gadget G = I₂ ⊗ (1, 4, 16, 64) puts them back). G·sᵢ = fᵢ, and every coefficient of sᵢ lies in {−2, −1, 0, 1}." });
  push({ id: "inner", group: "commit", who: "prv", kind: "prv", key: ["ajtai"], title: "Inner commitment tᵢ = A·sᵢ", sub: "8 ring products per block",
    view: { type: "inner" }, in: ["s0", "s1", "S0", "S1"], out: ["t"], obj: ["t"],
    narr: "Each block's digits are hashed by the public row A: <b>tᵢ = A·sᵢ = Σₚ Aₚ·sᵢ,ₚ</b>, a sum of 8 ring products. This is an <b>Ajtai commitment</b>: two different short digit vectors with the same image would give a short vector that A sends to 0, a solution to Module-SIS. So tᵢ binds block i. tᵢ itself is not short." });
  push({ id: "innerdig", group: "commit", who: "prv", kind: "prv", title: "Inner-image digits t̂ᵢ = G⁻¹(tᵢ)", sub: "4 digit ring elements per image",
    view: { type: "innerdig" }, in: ["t"], out: ["th"], obj: ["that"],
    narr: "The images tᵢ have full-size coefficients, so they are decomposed in turn, 4 digits per coefficient. The ring element <b>t̂ᵢ,ₖ</b> holds digit k of every coefficient of tᵢ, so t̂ᵢ = (t̂ᵢ,₀, …, t̂ᵢ,₃) and the short vector <b>t̂ = (t̂₀, t̂₁)</b> has 8 ring elements. The outer commitment hashes these digits, and they will come back as part of the next witness." });
  push({ id: "outer", group: "commit", who: "msg", kind: "msg", key: ["commit"], title: "Outer commitment u = B·t̂", sub: "the commitment: 4 field elements, sent",
    view: { type: "outer" }, in: ["th", "S0", "S1"], out: ["u"], obj: ["u"], sends: ["u"],
    narr: "One more Ajtai hash binds both images at once: <b>u = B·t̂ = B₀·t̂₀,₀ + B₁·t̂₀,₁ + … + B₇·t̂₁,₃</b>, one ring element. B's 8 entries meet t̂'s 8 digit ring elements in order: t̂₀'s four digit levels, then t̂₁'s. <b>u is the commitment</b>: 4 field elements, sent to the verifier before any opening point is known. The two tiers keep it this small: A reads each block, and B reads only the short digits of the blocks' images (Section 4.5). Akita can compress a larger u further, to 128 bytes; here it is already 4 numbers." });

  /* ── the claim ── */
  const vtxt = R.mode === "claim" ? " The prover here is dishonest and claims <em>v = " + P.vclaim + "</em>, one more than the true <b>f̃(r) = " + v + "</b>." : " The prover computes <b>v = f̃(r) = " + v + "</b> and claims it.";
  push({ id: "claim", group: "claim", who: "prv", kind: "msg", key: ["claim"], title: "The claim f̃(r) = v", sub: "a point r ∈ F₂₂₉⁴ and a value v",
    view: { type: "claim" }, in: ["f"], out: ["r", "v"], obj: ["claim"],
    narr: "Later, the verifier asks for f̃ at a point <b>r = " + tup(r) + "</b> (from the point seed)." + vtxt + " The opening proof must convince a verifier who knows only u, r and v. Every later message and challenge is fixed by the <b>Fiat–Shamir transcript</b>, which absorbs u, r and v first; each challenge is a hash of everything sent before it." });
  push({ id: "split", group: "claim", who: "set", kind: "set", title: "Split the point: coefficient, position, block", sub: "eq(r, u) = eq(r₀r₁, j)·eq(r₂, x)·eq(r₃, i)",
    view: { type: "split" }, in: ["r"], obj: ["claim"],
    narr: "The index bits split three ways, and so does the point: r = (r₀, r₁ | r₂ | r₃), and <b>eq(r, u) = eq((r₀, r₁), j)·eq(r₂, x)·eq(r₃, i)</b> for u = j + 4x + 8i. The proof uses the parts at different moments: the position part r₂ goes into the partials now, the coefficient and block parts into the verifier's scalar row." });

  /* ── the fold ── */
  push({ id: "partials", group: "fold", who: "prv", kind: "prv", key: ["partials"], title: "Partial evaluations eᵢ", sub: "eᵢ = (1 − r₂)·F_{i,0} + r₂·F_{i,1}",
    view: { type: "partials" }, in: ["f", "r"], out: ["e"], obj: ["e"],
    narr: "The prover evaluates the position coordinate in each block: <b>eᵢ = (1 − r₂)·F_{i,0} + r₂·F_{i,1}</b>, one ring element per block. Its coefficients are partly evaluated values, and the rest of the evaluation is a short <b>scalar row</b>: Σᵢ eq(r₃, i)·Σⱼ eq((r₀, r₁), j)·eᵢ[j] = f̃(r). The partials now carry the claim. Because r₂ multiplies whole ring elements, the partial of c·F is c times the partial of F for any ring element c (at k = 1 this is Akita's direct coefficient packing with full-ring challenges)." });
  push({ id: "bindp", group: "fold", who: "msg", kind: "msg", title: "Bind the partials: v_D = D·ê", sub: "ê = G⁻¹(e₀, e₁); only v_D is sent",
    view: { type: "bindp" }, in: ["e", "S0", "S1"], out: ["eh", "vD"], obj: ["ehat", "vD"], sends: ["vD"],
    narr: "Sending e₀ and e₁ costs B ring elements, which at full size is a lot. Instead their digits <b>ê = G⁻¹(e₀, e₁)</b> are committed with the matrix D, and only <b>v_D = D·ê</b> is sent. The partials are now fixed before any folding challenge exists, so they cannot be adapted to the challenges. The verifier never sees ê; it checks the scalar row on these committed digits, inside the next witness." });
  tries.slice(0, -1).forEach((t, ti) => {
    const b = t.bad[0];
    push({ id: "try" + ti, group: "fold", who: "prv", kind: "prv", title: "Nonce " + t.nonce + ": response too large, retry", sub: "z" + subn(b[0]) + "[" + b[1] + "] = " + b[2] + " > 5",
      view: { type: "try", t: ti }, in: ["s0", "s1"], out: ["c", "z"], obj: ["c", "z"],
      narr: "The transcript absorbs v_D and the nonce n = " + t.nonce + ", and squeezes the challenges c₀ = C[" + t.ch[0] + "], c₁ = C[" + t.ch[1] + "]. The response z = c₀·s₀ + c₁·s₁ has <b>z" + subn(b[0]) + "[" + b[1] + "] = " + b[2] + "</b>" + (t.bad.length > 1 ? " (and " + (t.bad.length - 1) + " more)" : "") + ", above 5, so it cannot be written with 2 balanced digits. The prover keeps a nonce only when the response meets this certificate (Section 5.4), so it discards n = " + t.nonce + " and tries n = " + (t.nonce + 1) + ". The verifier accepts any nonce below 16." });
  });
  push({ id: "cdraw", group: "fold", who: "fs", kind: "fs", title: "Draw the fold challenges c₀, c₁", sub: "nonce n = " + last.nonce + ": C[" + last.ch[0] + "], C[" + last.ch[1] + "]",
    view: { type: "cdraw" }, out: ["c"], obj: ["c"],
    narr: "The transcript absorbs v_D" + (tries.length > 1 ? " and the nonce n = " + last.nonce : " and the nonce n = 0") + ", then squeezes one byte per challenge: a byte below 240 picks element (byte mod 24) of C. Here <b>c₀ = " + rpoly(A.CHAL[last.ch[0]]) + "</b> and <b>c₁ = " + rpoly(A.CHAL[last.ch[1]]) + "</b>." + (tries.length > 1 ? " The verifier will rebuild exactly these from the nonce in the proof." : "") });
  push({ id: "resp", group: "fold", who: "prv", kind: "prv", key: ["fold"], title: "The response z = c₀·s₀ + c₁·s₁", sub: "8 ring elements, coefficients " + mi(zmin) + " … " + mi(zmax),
    view: { type: "resp" }, in: ["s0", "s1", "c"], out: ["z"], obj: ["z"],
    narr: "One short response stands in for both blocks: <b>z = c₀·s₀ + c₁·s₁</b>, 8 ring elements whose coefficients are sums of four ±digit terms, here between " + mi(zmin) + " and " + mi(zmax) + ", inside [−10, 5]. Every linear equation the blocks satisfy holds for z with the same challenges: <b>A·z = c₀·t₀ + c₁·t₁</b>, and evaluating z's positions gives <b>c₀·e₀ + c₁·e₁</b>. That is the fold: two blocks became one." });
  const dg = P.cheat;
  push({ id: "zdig", group: "fold", who: "prv", kind: R.mode === "digit" ? "bad" : "prv", title: "Response digits ẑ = G⁻¹(z)", sub: "2 digits per coefficient: the norm is reset",
    view: { type: "zdig" }, in: ["z"], out: ["w0", "w1"], obj: ["zhat"],
    narr: "z is short but not yet a digit vector, so it is decomposed once more, <b>2 digits per coefficient</b>: ẑ has 16 digit ring elements, and <b>zₚ = ẑ₂ₚ + 4·ẑ₂ₚ₊₁</b>, with the low digit of every coefficient of zₚ in ẑ₂ₚ and the high one in ẑ₂ₚ₊₁. This <b>resets the norm</b>: whatever the fold produced, the next level again receives digits in {−2, −1, 0, 1}, so growth cannot pile up across folds." +
      (dg ? " The cheating prover instead writes z" + subn(dg.p) + "[" + dg.j + "] = " + mi(dg.was[0] + 4 * dg.was[1]) + " as <em>" + mi(dg.now[0]) + " + 4·(" + mi(dg.now[1]) + ")</em>: the same value, but the low digit " + mi(dg.now[0]) + " is outside the alphabet." : "") });
  push({ id: "nextw", group: "next", who: "prv", kind: "prv", key: ["next"], title: "The next witness w = (ẑ | ê | t̂)", sub: "32 ring elements = 128 digits",
    view: { type: "nextw" }, in: ["w0", "w1", "eh", "th"], out: ["w2", "w3"], obj: ["w"],
    narr: "The fold is right exactly when z, the partials and the inner images satisfy a few equations, and the prover must show this without sending them. Their digits are collected into one vector <b>w = (ẑ | ê | t̂)</b>: 16 + 8 + 8 = 32 ring elements, <b>128 digits</b>, the witness of the next level (Section 5.5). The claim about 16 values in F₂₂₉ has become a claim about 128 digits. Here that is longer; at full size a fold takes N values to about √N." });
  push({ id: "tstate", group: "next", who: "msg", kind: "msg", title: "Bind w: terminal state t′ᵢ = A_T·s′ᵢ", sub: "4 ring elements, sent before α",
    view: { type: "tstate" }, in: ["w0", "w1", "w2", "w3", "S0", "S1"], out: ["tT"], obj: ["tT"], sends: ["tT"],
    narr: "w must be fixed before the verifier's next challenges. A fold followed by another fold would commit to w the way f was committed. This fold is the last before the terminal level, so it sends the terminal's inner state instead (Section 8.2): w is cut into 4 blocks s′₀ … s′₃ of 8 ring elements, which are ẑ's two halves, ê and t̂, and the prover sends <b>t′ᵢ = A_T·s′ᵢ</b>. The terminal will check its revealed response against these." });

  /* ── the relation ── */
  push({ id: "rows", group: "rel", who: "set", kind: "set", key: ["relation"], title: "Five rows w must satisfy", sub: "Figure 5: fold, inner, outer, opening, scalar",
    view: { type: "rows" }, in: ["c", "u", "vD", "r", "v"], obj: ["rows"],
    narr: "Written in w's digits, the fold is right exactly when five rows hold (Figure 5): <b>(0)</b> fold evaluation Σᵢ cᵢ·eᵢ = Σₓ eq(r₂, x)·(G z)ₓ, <b>(1)</b> inner consistency Σᵢ cᵢ·tᵢ = A·z, <b>(2)</b> outer B·t̂ = u, <b>(3)</b> opening D·ê = v_D, and <b>(4)</b> the scalar row Σᵢ eq(r₃, i)·Σⱼ eq((r₀, r₁), j)·eᵢ[j] = v. Rows 0–3 are equations in R_q, row 4 one equation in F₂₂₉. Below, each side is computed from w." +
      (R.mode === "claim" ? " Row 4 <em>fails</em>: the digits give " + v + ", the claim says " + P.vclaim + "." : "") });
  push({ id: "alpha", group: "rel", who: "fs", kind: "fs", title: "Draw α, τ₀, τ₁", sub: "only after t′ is absorbed",
    view: { type: "alpha" }, out: ["alpha", "tau0", "tau1"], obj: ["alpha"],
    narr: "Only after t′ is absorbed does the transcript squeeze <b>α = " + P.alpha + "</b> (where the ring rows are evaluated), <b>τ₀</b> ∈ F₂₂₉⁷ (the range point) and <b>τ₁</b> ∈ F₂₂₉³ (which batches the five rows). w was fixed before any of them existed." });
  push({ id: "kappa", group: "rel", who: "set", kind: "set", key: ["ringswitch"], title: "From ring rows to field rows at α", sub: "κ_a(j) = (a·Xʲ mod X⁴ + 1)(α)",
    view: { type: "kappa" }, in: ["alpha", "c", "S0", "S1"], obj: ["kappa"],
    narr: "Sum-check runs over a field, and substituting X = α into a ring product forgets the rule X⁴ = −1: X³·X = −1 in R_q, but α³·α = α⁴. Akita's <b>quotient-free</b> check (Section 7.3) reduces before evaluating: for a public multiplier a, <b>κ_a(j) = (a·Xʲ mod X⁴ + 1)(α)</b>, and then (a·w)(α) = Σⱼ κ_a(j)·wⱼ exactly. Each ring row becomes one field row Σᵤ W_row(u)·w(u) = Y_row(α), and no quotient polynomial joins the witness." });
  push({ id: "batch", group: "rel", who: "set", kind: "set", title: "Batch the rows with τ₁", sub: "Σᵤ w(u)·m(u) = V",
    view: { type: "batch" }, in: ["tau1", "w0", "w1", "w2", "w3"], obj: ["batch"],
    narr: "The five field rows are combined with weights <b>ε_row = eq(τ₁, row)</b> into one: <b>Σᵤ w(u)·m(u) = V</b>, where m(u) = Σ ε_row·W_row(u) and V = Σ ε_row·Y_row(α). A false row survives a random τ₁ with probability at most 3/229 here. m and V are public: the verifier builds them from u, r, v, v_D, the challenges and S." });

  /* ── range check ── */
  push({ id: "rangeid", group: "range", who: "set", kind: "set", key: ["range"], title: "Halve the range predicate", sub: "s = w·(w + 1), Q_sq(s) = s·(s − 2)",
    view: { type: "rangeid" }, in: ["w0", "w1", "w2", "w3", "tau0"], obj: ["range"],
    narr: "The rows hold mod 229, so they do not show the digits are small. The range check proves Q(w(x)) = 0 for all 128 entries, with Q(w) = (w + 2)(w + 1)·w·(w − 1). Akita pairs each digit j with −(j + 1), which give the same <b>s = w·(w + 1)</b>: s = 2 for −2 and 1, s = 0 for −1 and 0. So Q(w) = Q_sq(s) with <b>Q_sq(s) = s·(s − 2)</b>, degree 2 instead of 4 (Section 2.3). The claim to prove: <b>Σₓ eq(τ₀, x)·Q_sq(s(x)) = 0</b>; the random τ₀ makes one nonzero term show." +
      (dg ? " The altered digit " + mi(dg.now[0]) + " gives s = " + (dg.now[0] * (dg.now[0] + 1)) + " and <em>Q_sq = " + A.qsq(dg.now[0] * (dg.now[0] + 1)) + "</em>." : "") });
  P.range.rounds.forEach((rd, k) => {
    const name = "range round " + (k + 1);
    check(name, { id: "range" + (k + 1), group: "range", who: "ver", kind: "ver", title: "Range sum-check, round " + (k + 1), badTitle: "Range round " + (k + 1) + ": the sum is not 0", sub: k === 0 ? "64 pairs, claimed sum 0" : (128 >> (k + 1)) + " pair" + (k < 6 ? "s" : "") + ", claim " + rd.claimIn,
      view: { type: "round", sc: "range", k: k }, in: k === 0 ? ["tau0", "w0", "w1", "w2", "w3"] : ["tau0"], out: [], obj: ["rangesc"], sends: k === 0 ? ["range"] : [],
      narr: k === 0
        ? "Sum-check proves a sum over 128 points in 7 rounds. In round 1 the prover sends <b>g₁(t)</b>, the sum over the 64 pairs (x₀ = 0, x₀ = 1) of eq(τ₀, ·)·Q_sq(s(·)) with x₀ replaced by t, at t = 0, 1, 2, 3 (g₁ has degree 3). The verifier checks <b>g₁(0) + g₁(1) = 0</b>, the claimed sum, then draws r₁ from the transcript; the claim becomes g₁(r₁). The prover folds its tables at r₁, and round 2 has half as many points." +
          (rd.claimIn !== A.md(rd.g[0] + rd.g[1]) ? " Here <em>g₁(0) + g₁(1) = " + A.md(rd.g[0] + rd.g[1]) + "</em>: the sum over the 128 digits is not 0, so some digit is out of range, and the verifier rejects." : "")
        : "Round " + (k + 1) + " repeats round 1 on the folded tables: " + (128 >> (k + 1)) + " pair" + (k < 6 ? "s" : "") + ". The verifier checks <b>g" + subn(k + 1) + "(0) + g" + subn(k + 1) + "(1) = g" + subn(k) + "(r" + subn(k) + ") = " + rd.claimIn + "</b> and draws r" + subn(k + 1) + " = " + rd.r + "." });
  });
  check("range final", { id: "rangefin", group: "range", who: "ver", kind: "ver", title: "Range check: the last value", badTitle: "Range check: the last value does not match", sub: "s_claim = s̃(r_virt), sent",
    view: { type: "rangefin" }, out: ["rvirt"], obj: ["sclaim"], sends: ["sclaim"],
    narr: "After 7 rounds a single point r_virt = (r₁, …, r₇) is left. The prover sends <b>s_claim = s̃(r_virt) = " + P.sclaim + "</b>, the value at r_virt of the multilinear polynomial through the 128 values s(x). The verifier checks <b>g₇(r₇) = eq(τ₀, r_virt)·Q_sq(s_claim)</b>. s is never committed, so s_claim is a claim about w that the next sum-check must back up. Note s̃(r_virt) is not w̃(r_virt)·(w̃(r_virt) + 1): s(x) = w(x)(w(x) + 1) holds only at Boolean points." });

  /* ── fused sum-check ── */
  push({ id: "fusedclaim", group: "fused", who: "fs", kind: "fs", key: ["sumcheck"], title: "One sum-check for the rows and s_claim", sub: "γ drawn; claimed sum V + γ·s_claim",
    view: { type: "fusedclaim" }, out: ["gamma"], in: ["rvirt"], obj: ["fusedsc"],
    narr: "The transcript absorbs s_claim and squeezes <b>γ = " + P.gamma + "</b>. One sum-check now proves both remaining claims at once (125): <b>V + γ·s_claim = Σₓ [ w(x)·m(x) + γ·eq(r_virt, x)·w(x)·(w(x) + 1) ]</b>. The first term is the batched relation; the second ties s_claim to the committed w, because s(x) = w(x)(w(x) + 1) at every Boolean x." });
  P.fused.rounds.forEach((rd, k) => {
    check("fused round " + (k + 1), { id: "fused" + (k + 1), group: "fused", who: "ver", kind: "ver", title: "Relation sum-check, round " + (k + 1), badTitle: "Relation round " + (k + 1) + ": the sum does not match", sub: (128 >> (k + 1)) + " pair" + (k < 6 ? "s" : "") + ", claim " + rd.claimIn,
      view: { type: "round", sc: "fused", k: k }, in: k === 0 ? ["w0", "w1", "w2", "w3", "gamma", "rvirt"] : ["gamma", "rvirt"], obj: ["fusedsc"], sends: k === 0 ? ["fused"] : [],
      narr: k === 0
        ? "The same 7-round protocol on the new summand, also of degree 3: in g₁(t) the eq·w·(w + 1) term multiplies three linear functions of t. The verifier checks <b>g₁(0) + g₁(1) = V + γ·s_claim = " + rd.claimIn + "</b>." +
          (rd.claimIn !== A.md(rd.g[0] + rd.g[1]) ? " Here <em>g₁(0) + g₁(1) = " + A.md(rd.g[0] + rd.g[1]) + "</em>. The prover's polynomials come from its committed w, whose digits satisfy every row except the scalar row, so they sum to the true value, not to the claimed one; the verifier rejects." : "")
        : "Round " + (k + 1) + ": check <b>g" + subn(k + 1) + "(0) + g" + subn(k + 1) + "(1) = " + rd.claimIn + "</b>, draw r" + subn(k + 1) + " = " + rd.r + ", fold the tables." });
  });
  check("fused final", { id: "fusedfin", group: "fused", who: "ver", kind: "ver", title: "The verifier's last check: m̃(r₂)", badTitle: "The last check fails", sub: "v_W sent; m̃(r₂) = local part + σ_S",
    view: { type: "fusedfin" }, out: ["r2"], in: ["S0", "S1"], obj: ["vW", "sigma"], sends: ["vW"],
    narr: "At r₂ the prover sends <b>v_W = w̃(r₂) = " + P.vW + "</b>. The verifier checks <b>g₇(r₇) = v_W·m̃(r₂) + γ·eq(r_virt, r₂)·v_W·(v_W + 1)</b>, so it needs m̃(r₂), the multilinear extension of the public weights. It splits into a local part (challenges, gadget powers, eq weights) and <b>σ_S = Σₚ S_p·ω̄(p)</b>, the part read from the setup vector. At full size σ_S scans millions of setup entries, and Akita's <b>setup offloading</b> lets the prover supply σ_S and prove it against a precommitted S (Section 2.2). Here the verifier computes it: 32 terms." });
  push({ id: "newclaim", group: "fused", who: "set", kind: "set", key: ["recursion"], title: "The claim passed down: w̃(r₂) = v_W", sub: "same shape as f̃(r) = v",
    view: { type: "newclaim" }, in: ["r2", "tT"], obj: ["newclaim"],
    narr: "All the verifier needed from the fold has become <b>one evaluation claim on w</b>, which t′ binds: <b>w̃(r₂) = " + P.vW + "</b>. It has the same form as the claim the proof started from (a bound multilinear polynomial, a point, a value), so it can be opened the same way. Real schedules fold five or six times before stopping; this one stops here and opens w with the terminal level." });

  /* ── terminal ── */
  push({ id: "tsplit", group: "term", who: "set", kind: "set", title: "Split r₂ and cut w into blocks", sub: "2 coefficient + 3 position + 2 block coordinates",
    view: { type: "tsplit" }, in: ["r2", "w0", "w1", "w2", "w3"], obj: ["tsplit"],
    narr: "r₂ has 7 coordinates and splits like r did: 2 for the coefficient, 3 for the position in a block of 8, 2 for the block, <b>ρ = (r₂[0], r₂[1] | r₂[2], r₂[3], r₂[4] | r₂[5], r₂[6])</b>. The blocks s′₀ … s′₃ are the ones t′ bound. They are digits already, so the terminal uses them as they are (the identity source map, no G⁻¹)." +
      (R.mode === "swap" ? " The cheating prover now opens a different witness: it changes digit w[" + P.swap.addr + "] from " + mi(P.swap.was) + " to <em>" + mi(P.swap.now) + "</em>, after t′ fixed the original." : "") });
  push({ id: "tpart", group: "term", who: "msg", kind: "msg", title: "Terminal partials e′ᵢ, sent in the clear", sub: "e′ᵢ = Σₓ aₓ·s′ᵢ,ₓ, aₓ = eq(ρ_pos, x)",
    view: { type: "tpart" }, in: ["w0", "w1", "w2", "w3", "r2"], out: ["eT"], obj: ["eT"], sends: ["eT"],
    narr: "<b>e′ᵢ = Σₓ aₓ·s′ᵢ,ₓ</b> with aₓ = eq(ρ_pos, x): one ring element per block. The terminal sends them as they are; there is no later level to hand a commitment to. They are absorbed before the challenges, so they cannot depend on them." });
  push({ id: "tchal", group: "term", who: "fs", kind: "fs", title: "Terminal challenges c′₀ … c′₃", sub: "C[" + P.chT.join("], C[") + "]",
    view: { type: "tchal" }, out: ["cT"], obj: ["cT"],
    narr: "The transcript absorbs the partials and the nonce 0 and squeezes four challenge indices, one per block: <b>c′ᵢ = C[" + P.chT.join("], C[") + "]</b>. No retry is needed: the terminal's bound below holds for every choice of challenges." });
  check("terminal bound", { id: "tresp", group: "term", who: "ver", kind: "ver", key: ["terminal"], title: "Reveal z′ = Σᵢ c′ᵢ·s′ᵢ", badTitle: "z′ is too large", sub: "32 integers, sent; ‖z′‖∞ ≤ 16",
    view: { type: "tresp" }, in: ["w0", "w1", "w2", "w3", "cT"], out: ["zT"], obj: ["zT"], sends: ["zT"],
    narr: "The terminal folds its 4 blocks into <b>z′ = Σᵢ c′ᵢ·s′ᵢ</b> and <b>reveals</b> it: 8 ring elements, 32 small integers. There are no more digits, range checks or sum-checks; the verifier checks z′ directly. First its size: every coefficient must be at most <b>16</b> in size (4 blocks × 2 nonzero challenge terms × a digit of size at most 2), and here the largest is " + Math.max.apply(null, [].concat.apply([], P.zT).map(Math.abs)) + "." });
  check("terminal commitment", { id: "tcommit", group: "term", who: "ver", kind: "ver", title: "Check A_T·z′ = Σᵢ c′ᵢ·t′ᵢ", badTitle: "A_T·z′ ≠ Σᵢ c′ᵢ·t′ᵢ: not the bound witness", sub: "the revealed response matches the bound state",
    view: { type: "tcheck", which: "commit" }, in: ["zT", "tT", "cT", "S0", "S1"], obj: ["checks"],
    narr: "The revealed z′ must hash to the same combination of the bound images (128). If the prover's blocks differ from the ones t′ bound, by Δ, then A_T·Δ = 0 with Δ short: a Module-SIS solution." +
      (R.mode === "swap" ? " The swapped digit makes the two sides differ by <em>c′₀·A_T·Δ</em>, and the verifier rejects." : "") });
  check("terminal fold", { id: "tfold", group: "term", who: "ver", kind: "ver", title: "Check Σᵢ c′ᵢ·e′ᵢ = Σₓ aₓ·z′ₓ", badTitle: "The partials do not match z′", sub: "folding commutes with evaluating",
    view: { type: "tcheck", which: "fold" }, in: ["zT", "eT", "cT"], obj: ["checks"],
    narr: "Evaluating the positions of z′ must give the same combination of the partials (129): Σᵢ c′ᵢ·e′ᵢ = Σₓ aₓ·z′ₓ. It holds for honest partials because aₓ are field elements, which commute with the ring challenges." });
  check("terminal evaluation", { id: "teval", group: "term", who: "ver", kind: "ver", title: "Check the partials give v_W", badTitle: "The partials do not give v_W", sub: "Σᵢ eq(ρ_blk, i)·T(e′ᵢ) = v_W",
    view: { type: "tcheck", which: "eval" }, in: ["eT", "r2"], obj: ["checks"],
    narr: "Finally the partials must finish the evaluation (130): <b>T(e′ᵢ) = Σⱼ eq(ρ_coef, j)·e′ᵢ[j]</b> contracts each partial's coefficients and eq(ρ_blk, i) the blocks. The result must be v_W = " + P.vW + ", the value the level-0 sum-check ended on. This closes the chain back to f̃(r) = v." });
  stopped = false;
  const acc = R.accept;
  let vn;
  if (acc && R.mode === "honest") vn = "The verifier accepts: <b>f̃(r) = " + P.vclaim + "</b> for the f committed by u. It checked 7 + 1 range rounds, 7 + 1 relation rounds and 4 terminal checks, and never saw f, its digits, the partials or the response of level 0. The proof is " + proofSize(pf) + " field elements and two nonces; at this size that is more than f itself (16 values). Sizes pay off at scale: at 2³⁰ values Akita's proofs are 58–68 KB.";
  else if (acc) vn = "The verifier accepts a <em>dishonest</em> proof. At toy size this happens: " + luckWhy(R) + " Akita draws these challenges from a field of about 2¹²⁸ elements, where the same coincidence has probability a few times 2⁻¹²⁸.";
  else vn = "The verifier rejects at the <b>" + niceCheck(failAt) + "</b>. " + rejectWhy(R, failAt);
  push({ id: "verdict", group: "verdict", who: "ver", kind: acc ? "acc" : "bad", title: acc ? (R.mode === "honest" ? "Accepted" : "Accepted, by luck") : "Rejected", sub: acc ? "f̃(r) = " + P.vclaim : "at the " + niceCheck(failAt),
    view: { type: "verdict" }, obj: ["verdict"], narr: vn, verdict: acc });
  return steps;
}
function proofSize(pf) { return 4 + 16 + 7 * 4 + 1 + 7 * 4 + 1 + 16 + 32; }
function luckWhy(R) {
  const P = R.P;
  if (R.mode === "claim") return "the batching weight of the scalar row, ε₄ = eq(τ₁, 4), came out 0, so the false value dropped out of the batched relation. That happens when τ₁[2] = 0, τ₁[0] = 1 or τ₁[1] = 1, about 3 times in 229.";
  if (R.mode === "digit") return "the range point τ₀ gave the altered digit the weight eq(τ₀, x) = 0, so its nonzero Q_sq dropped out of the range sum. That happens when one of the 7 coordinates of τ₀ hits the wrong one of 0 and 1, about 7 times in 229.";
  return "a coincidence in the transcript.";
}
function niceCheck(n) {
  let m = /^(range|fused) round (\d)$/.exec(n);
  if (m) return (m[1] === "range" ? "range" : "relation") + " sum-check, round " + m[2];
  return { "range final": "range check's last value", "fused final": "relation sum-check's last check", "terminal bound": "size check of z′", "terminal commitment": "terminal commitment check A_T·z′ = Σᵢ c′ᵢ·t′ᵢ", "terminal fold": "terminal fold check", "terminal evaluation": "terminal evaluation check", nonce: "nonce check" }[n] || n;
}
function rejectWhy(R, at) {
  if (R.mode === "claim") return "The committed digits satisfy every row except the scalar row, so the prover's round polynomials add up to V + γ·s_claim for the true value, not the claimed one. A prover who adjusted g₁ to match would carry a wrong claim into round 2 and be caught at a later round or at the final check, except with probability at most 7 rounds × degree 3 / 229 ≈ 9% here.";
  if (R.mode === "digit") return "Every row still held, because the digits recompose to the same z; only the range check sees a digit outside {−2, −1, 0, 1}. Without it, w could be long, and a long w would let a prover open the commitment two ways.";
  if (R.mode === "swap") return "The level-0 sum-checks passed on the original w, which t′ bound. The terminal revealed a response built from a different w, and A_T·z′ no longer equals Σᵢ c′ᵢ·t′ᵢ.";
  return "";
}
