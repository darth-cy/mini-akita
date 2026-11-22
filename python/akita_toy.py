"""Akita at toy size: one committed fold and a terminal level.

Akita: A High-Performance Lattice-Based Polynomial Commitment Scheme,
Dao, Bodaghi, Khajehpour, Vitto, Badakhshan, Georghiades, Liu, Zhang, Thaler,
ePrint 2026/1983. Section and equation numbers below are the paper's.

Nothing here is secure: the ring has dimension 4 and the field has 229 elements.

Schedule: the root fold (level 0) commits nothing new except the terminal
inner state, because it is the final nonterminal fold (Fig. 4, step 3);
the terminal level T then reveals its response and checks it directly (8.2).

    q = 229 (prime, q = 5 mod 8), d = 4, k = 1 (E = F_q)
    R_q = Z_q[X]/(X^4 + 1)
    f : {0,1}^4 -> F_q, 16 values, 4 ring elements, B = 2 blocks of M = 2
    every digit base is 4: balanced digits {-2, -1, 0, 1}
    source and opening digits: 4 per coefficient; response digits: 2
    next witness w = (z^ | e^ | t^): 16 + 8 + 8 ring elements = 128 digits
    terminal: 4 blocks of 8 ring elements, response revealed, |z'| <= 16
"""
import hashlib

Q = 229
D = 4
BASE = 4
DIGITS = (-2, -1, 0, 1)
DELTA = 4            # ceil(log_4 229): digits of a full-field coefficient
DELTA_Z = 2          # response digits; certified interval [-10, 5]
MU = 4               # 16 Boolean evaluations
NBLK, MPOS = 2, 2    # root: B blocks of M ring elements
NW = 32              # next witness: ring elements
MU_W = 7             # next witness: 2^7 = 128 digits
TBLK, TPOS = 4, 8    # terminal blocks and block length
NTRY = 16            # nonce budget of the root fold
OMEGA = 2            # challenge l1 norm (two coefficients +-1)
ZT_BOUND = TBLK * OMEGA * 2   # terminal envelope: 4 blocks x 2 terms x |digit| 2 = 16
NREL = 5             # rows: fold evaluation, inner A, outer B, opening D, scalar
SREL = 3             # ceil(log2 5)
SETUP_SEED = b"akita-toy setup v1"
MODES = ("honest", "claim", "digit", "swap")


def interval(k):
    """The integers written by k balanced base-4 digits: [-M_k, T_k] (Section 3.3)."""
    t = (BASE // 2 - 1) * (BASE ** k - 1) // (BASE - 1)
    m = (BASE // 2) * (BASE ** k - 1) // (BASE - 1)
    return -m, t


LIFT_T = min(interval(DELTA)[1], Q // 2)   # 85
Z_LO, Z_HI = interval(DELTA_Z)             # -10, 5


# ── field and ring ──────────────────────────────────────────────────────────

def md(x):
    return x % Q


def inv(x):
    x %= Q
    assert x != 0
    return pow(x, Q - 2, Q)


def center(x):
    x %= Q
    return x - Q if x > Q // 2 else x


def rmul(a, b, mod=True):
    """Negacyclic product in Z[X]/(X^4 + 1); reduced mod q unless mod=False."""
    out = [0] * D
    for i in range(D):
        for j in range(D):
            k = i + j
            if k < D:
                out[k] += a[i] * b[j]
            else:
                out[k - D] -= a[i] * b[j]
    return [md(v) for v in out] if mod else out


def radd(a, b):
    return [md(x + y) for x, y in zip(a, b)]


def rsub(a, b):
    return [md(x - y) for x, y in zip(a, b)]


def rscale(a, s):
    return [md(x * s) for x in a]


def reval(a, alpha):
    return md(sum(c * pow(alpha, j, Q) for j, c in enumerate(a)))


def kappa(a, alpha):
    """Transpose-convolution weights (117): kappa(j) = (a(X) X^j mod X^4 + 1)(alpha)."""
    out = []
    for j in range(D):
        acc = 0
        for s in range(D):
            if s + j < D:
                acc += a[s] * pow(alpha, s + j, Q)
            else:
                acc -= a[s] * pow(alpha, s + j - D, Q)
        out.append(md(acc))
    return out


def rinv(a):
    """Inverse in R_q by solving the 4x4 negacyclic system (Gauss mod q)."""
    m = [[0] * D for _ in range(D)]
    for j in range(D):
        col = rmul(a, [1 if t == j else 0 for t in range(D)])
        for i in range(D):
            m[i][j] = col[i]
    aug = [m[i] + [1 if i == 0 else 0] for i in range(D)]
    for c in range(D):
        p = next((r for r in range(c, D) if aug[r][c] % Q), None)
        if p is None:
            return None
        aug[c], aug[p] = aug[p], aug[c]
        iv = inv(aug[c][c])
        aug[c] = [md(v * iv) for v in aug[c]]
        for r in range(D):
            if r != c and aug[r][c]:
                f = aug[r][c]
                aug[r] = [md(x - f * y) for x, y in zip(aug[r], aug[c])]
    return [aug[i][D] for i in range(D)]


# ── digits (Section 3.3) ────────────────────────────────────────────────────

def digits_int(x, k):
    """k balanced base-4 digits of the integer x, lowest first."""
    lo, hi = interval(k)
    assert lo <= x <= hi, (x, k)
    out = []
    for _ in range(k):
        d = (x + 2) % 4 - 2
        out.append(d)
        x = (x - d) // 4
    assert x == 0
    return out


def lift(x):
    """Canonical residue in [0, q) to the integer the digits write (Section 3.3)."""
    x %= Q
    return x if x <= LIFT_T else x - Q


def gdec(vec, k=DELTA, full=True):
    """G^{-1}: each ring element becomes k digit ring elements (I_n tensor (1,4,..))."""
    out = []
    for a in vec:
        ds = [digits_int(lift(c) if full else c, k) for c in a]
        for lvl in range(k):
            out.append([ds[j][lvl] for j in range(D)])
    return out


def gcomp(dvec, k=DELTA):
    out = []
    for i in range(0, len(dvec), k):
        acc = [0] * D
        for lvl in range(k):
            acc = [a + (BASE ** lvl) * d for a, d in zip(acc, dvec[i + lvl])]
        out.append([md(v) for v in acc])
    return out


# ── multilinear helpers ─────────────────────────────────────────────────────

def bits(u, n):
    return [(u >> k) & 1 for k in range(n)]


def eq(r, u):
    acc = 1
    for rk, uk in zip(r, bits(u, len(r))):
        acc = acc * (rk if uk else 1 - rk) % Q
    return acc


def eqpt(a, b):
    """eq(a, b) for two field points: prod a_k b_k + (1 - a_k)(1 - b_k)."""
    acc = 1
    for x, y in zip(a, b):
        acc = acc * (x * y + (1 - x) * (1 - y)) % Q
    return acc


def mle(table, r):
    return md(sum(eq(r, u) * table[u] for u in range(len(table))))


def lagrange4(g, t):
    """The cubic through (0,g0),(1,g1),(2,g2),(3,g3), at t."""
    acc = 0
    for i in range(4):
        num, den = 1, 1
        for j in range(4):
            if j != i:
                num = num * (t - j) % Q
                den = den * (i - j) % Q
        acc += g[i] * num * inv(den)
    return md(acc)


# ── SHAKE-256 streams and the transcript ────────────────────────────────────

class Stream:
    def __init__(self, data):
        self.data = bytes(data)
        self.pos = 0

    def read(self, k):
        out = hashlib.shake_256(self.data).digest(self.pos + k)[self.pos:]
        self.pos += k
        return out


def field_draws(stream, n):
    """Uniform residues mod q from 2-byte draws, rejecting x >= 229 * 286."""
    out = []
    while len(out) < n:
        b = stream.read(2)
        x = b[0] * 256 + b[1]
        if x < Q * (65536 // Q):
            out.append(x % Q)
    return out


def challenge_family():
    """C: exactly two nonzero coefficients, each +-1 (Section 3.2): 24 elements."""
    fam = []
    for i in range(D):
        for j in range(i + 1, D):
            for si in (1, -1):
                for sj in (1, -1):
                    c = [0] * D
                    c[i], c[j] = si, sj
                    fam.append(c)
    return fam


CHAL = challenge_family()


class Transcript:
    """Fiat-Shamir: absorb labelled residues; squeeze from SHAKE-256 of everything so far."""

    def __init__(self):
        self.buf = bytearray(b"akita-toy fs v1")
        self.log = []

    def copy(self):
        t = Transcript()
        t.buf = bytearray(self.buf)
        t.log = list(self.log)
        return t

    def absorb(self, label, vals, kind="absorb"):
        self.buf += label.encode() + bytes([len(vals) >> 8, len(vals) & 255])
        for v in vals:
            v %= Q
            self.buf += bytes([v >> 8, v & 255])
        self.log.append((kind, label, list(vals)))

    def squeeze_field(self, label, n):
        st = Stream(bytes(self.buf) + b"/squeeze " + label.encode())
        out = field_draws(st, n)
        self.absorb(label, out, "squeeze")
        return out

    def squeeze_chal(self, label, n):
        st = Stream(bytes(self.buf) + b"/squeeze " + label.encode())
        out = []
        while len(out) < n:
            b = st.read(1)[0]
            if b < 240:
                out.append(b % 24)
        self.absorb(label, out, "squeeze")
        return out


# ── setup (Section 4.3) ─────────────────────────────────────────────────────

def setup():
    """One flat setup vector S; every matrix reads its prefix as a 1 x 8 row (35)."""
    S = field_draws(Stream(b"akita-toy/setup " + SETUP_SEED), 8 * D)
    row = [S[D * m:D * m + D] for m in range(8)]
    return {"S": S, "A": row, "B": row, "D": row, "AT": row}


def witness_from_seed(seed):
    return field_draws(Stream(b"akita-toy/witness " + bytes(seed)), 1 << MU)


def point_from_seed(seed):
    return field_draws(Stream(b"akita-toy/point " + bytes(seed)), MU)


def matvec(row, vec, mod=True):
    acc = [0] * D
    for a, x in zip(row, vec):
        p = rmul(a, x, mod)
        acc = [s + t for s, t in zip(acc, p)]
    return [md(v) for v in acc] if mod else acc


# ── commitment (Section 4.5) ────────────────────────────────────────────────

def commit(pp, f):
    F = [f[D * m:D * m + D] for m in range(4)]                  # ring-packed f
    blocks = [F[MPOS * i:MPOS * i + MPOS] for i in range(NBLK)]  # (41)
    s = [gdec(b) for b in blocks]                               # s_i = G^{-1}(f_i)
    t = [matvec(pp["A"], si) for si in s]                       # t_i = A s_i
    that = [gdec([ti]) for ti in t]                             # t^_i = G^{-1}(t_i)
    flat_that = that[0] + that[1]
    u = matvec(pp["B"], flat_that)                              # u = B t^
    return {"F": F, "blocks": blocks, "s": s, "t": t, "that": that, "u": u}


# ── the opening proof ───────────────────────────────────────────────────────

def witness_layout(zhat, ehat, that):
    """(75): w = [z^ | e^ | t^], 32 ring elements, coefficient index changing first."""
    rings = zhat + ehat[0] + ehat[1] + that[0] + that[1]
    assert len(rings) == NW
    return [c for a in rings for c in a]


def relation(pp, st, ch, r, vclaim, vD, alpha, tau1):
    """Figure 5 rows at alpha, quotient-free (120): one weight vector per row on w."""
    n = 1 << MU_W
    W = [[0] * n for _ in range(NREL)]
    Y = [0] * NREL
    setup_w = [[0] * n for _ in range(NREL)]   # the part of each weight read from S
    zaddr = lambda p, l: 4 * (2 * p + l)
    eaddr = lambda i, l: 4 * (16 + 4 * i + l)
    taddr = lambda i, l: 4 * (24 + 4 * i + l)
    apow = [pow(alpha, j, Q) for j in range(D)]
    c = [CHAL[k] for k in ch]
    eq2 = [md(1 - r[2]), r[2]]
    # row 0: sum_i c_i e_i - L(G z) = 0   (102)
    for i in range(NBLK):
        kc = kappa(c[i], alpha)
        for l in range(DELTA):
            for j in range(D):
                W[0][eaddr(i, l) + j] = md(W[0][eaddr(i, l) + j] + BASE ** l * kc[j])
    for p in range(8):
        x, k = divmod(p, DELTA)
        for l in range(DELTA_Z):
            g = md(-eq2[x] * BASE ** k * BASE ** l)
            for j in range(D):
                W[0][zaddr(p, l) + j] = md(W[0][zaddr(p, l) + j] + g * apow[j])
    # row 1: sum_i c_i t_i - A z = 0   (104)
    for i in range(NBLK):
        kc = kappa(c[i], alpha)
        for l in range(DELTA):
            for j in range(D):
                W[1][taddr(i, l) + j] = md(W[1][taddr(i, l) + j] + BASE ** l * kc[j])
    for p in range(8):
        ka = kappa(pp["A"][p], alpha)
        for l in range(DELTA_Z):
            for j in range(D):
                v = md(-(BASE ** l) * ka[j])
                W[1][zaddr(p, l) + j] = md(W[1][zaddr(p, l) + j] + v)
                setup_w[1][zaddr(p, l) + j] = md(setup_w[1][zaddr(p, l) + j] + v)
    # row 2: B t^ = u   (105)
    for m in range(8):
        i, l = divmod(m, DELTA)
        kb = kappa(pp["B"][m], alpha)
        for j in range(D):
            W[2][taddr(i, l) + j] = kb[j]
            setup_w[2][taddr(i, l) + j] = kb[j]
    Y[2] = reval(st["u"], alpha)
    # row 3: D e^ = v_D   (106)
    for m in range(8):
        i, l = divmod(m, DELTA)
        kd = kappa(pp["D"][m], alpha)
        for j in range(D):
            W[3][eaddr(i, l) + j] = kd[j]
            setup_w[3][eaddr(i, l) + j] = kd[j]
    Y[3] = reval(vD, alpha)
    # row 4: the scalar opening row on the opening digits   (94)/(100)
    rcoef = r[0:2]
    for i in range(NBLK):
        wb = r[3] if i else md(1 - r[3])
        for l in range(DELTA):
            for j in range(D):
                W[4][eaddr(i, l) + j] = md(wb * eq(rcoef, j) * BASE ** l)
    Y[4] = md(vclaim)
    eps = [eq(tau1, row) for row in range(NREL)]
    m = [md(sum(eps[row] * W[row][u] for row in range(NREL))) for u in range(n)]
    msetup = [md(sum(eps[row] * setup_w[row][u] for row in range(NREL))) for u in range(n)]
    V = md(sum(eps[row] * Y[row] for row in range(NREL)))
    return {"W": W, "Y": Y, "eps": eps, "m": m, "msetup": msetup, "V": V}


def sumcheck_prove(tables, summand, claim, tr, tag):
    """Generic multilinear sum-check, low variable first, degree <= 3.

    tables: list of 2^n tables; summand(vals) -> field value for one point.
    Returns rounds [(g0..g3, r_k)], the point, and the final table values.
    """
    T = [list(t) for t in tables]
    rounds, point = [], []
    n = len(T[0]).bit_length() - 1
    for k in range(n):
        half = len(T[0]) // 2
        g = []
        for tv in range(4):
            acc = 0
            for up in range(half):
                vals = [md((1 - tv) * t[2 * up] + tv * t[2 * up + 1]) for t in T]
                acc += summand(vals)
            g.append(md(acc))
        tr.absorb(tag + "/g" + str(k + 1), g)
        rk = tr.squeeze_field(tag + "/r" + str(k + 1), 1)[0]
        rounds.append({"g": g, "r": rk, "claim_in": claim, "claim_out": lagrange4(g, rk)})
        claim = lagrange4(g, rk)
        point.append(rk)
        T = [[md((1 - rk) * t[2 * up] + rk * t[2 * up + 1]) for up in range(half)] for t in T]
    return rounds, point, [t[0] for t in T]


def eq_table(r):
    return [eq(r, u) for u in range(1 << len(r))]


def qsq(s):
    """(79) with b* = 4: the pairs (-2, 1) and (-1, 0) map to s = 2 and s = 0."""
    return md(s * (s - 2))


def fold_root(pp, st, r, tr):
    """Partials, opening commitment, challenges with nonce retries, response."""
    F, blocks = st["F"], st["blocks"]
    eq2 = [md(1 - r[2]), r[2]]
    e = [radd(rscale(b[0], eq2[0]), rscale(b[1], eq2[1])) for b in blocks]   # (57)
    ehat = [gdec([ei]) for ei in e]
    vD = matvec(pp["D"], ehat[0] + ehat[1])                                   # (70)
    tr.absorb("vD", vD)
    tries = []
    for nonce in range(NTRY):
        t2 = tr.copy()
        t2.absorb("nonce", [nonce])
        ch = t2.squeeze_chal("c", NBLK)
        c = [CHAL[k] for k in ch]
        z = [[a + b for a, b in zip(rmul(c[0], st["s"][0][p], False), rmul(c[1], st["s"][1][p], False))] for p in range(8)]
        bad = [(p, j, z[p][j]) for p in range(8) for j in range(D) if not (Z_LO <= z[p][j] <= Z_HI)]
        tries.append({"nonce": nonce, "ch": ch, "z": z, "bad": bad})
        if not bad:
            return e, ehat, vD, ch, z, tries, t2
    raise RuntimeError("nonce budget exhausted")


def prove(pp, st, f, r, mode="honest"):
    """The prover's side of Fig. 4 plus the terminal of Section 8.2."""
    tr = Transcript()
    v = mle(f, r)
    vclaim = md(v + 1) if mode == "claim" else v
    tr.absorb("u", st["u"])
    tr.absorb("r", r)
    tr.absorb("v", [vclaim])
    e, ehat, vD, ch, z, tries, tr = fold_root(pp, st, r, tr)
    zhat = gdec(z, DELTA_Z, full=False)                                   # (74)
    cheat = None
    if mode == "digit":
        # rewrite one response coefficient with an out-of-range low digit:
        # d0 + 4 d1 = (d0 + 4) + 4 (d1 - 1), so recomposition still holds
        for p in range(8):
            for j in range(D):
                d0, d1 = zhat[2 * p][j], zhat[2 * p + 1][j]
                if d1 >= -1 and cheat is None:
                    zhat[2 * p][j], zhat[2 * p + 1][j] = d0 + 4, d1 - 1
                    cheat = {"p": p, "j": j, "was": [d0, d1], "now": [d0 + 4, d1 - 1], "addr": 4 * (2 * p) + j}
    w = witness_layout(zhat, ehat, st["that"])
    tblocks = [[w[4 * (TPOS * i + x):4 * (TPOS * i + x) + 4] for x in range(TPOS)] for i in range(TBLK)]
    tT = [matvec(pp["AT"], b) for b in tblocks]                           # 8.2: t'_i = A_T s'_i
    for i in range(TBLK):
        tr.absorb("tT" + str(i), tT[i])
    alpha = tr.squeeze_field("alpha", 1)[0]
    tau0 = tr.squeeze_field("tau0", MU_W)
    tau1 = tr.squeeze_field("tau1", SREL)
    rel = relation(pp, st, ch, r, vclaim, vD, alpha, tau1)
    # stage 1: the range sum-check (80), claimed sum 0
    svals = [md(x * (x + 1)) for x in w]
    rr, rvirt, fin = sumcheck_prove([eq_table(tau0), svals], lambda a: a[0] * qsq(a[1]), 0, tr, "range")
    sclaim = fin[1]
    tr.absorb("s_claim", [sclaim])
    gamma = tr.squeeze_field("gamma", 1)[0]
    # stage 2: the fused sum-check (125), no compression digits so zeta_bin = 0
    wf = [md(x) for x in w]
    fr, r2, fin2 = sumcheck_prove([wf, rel["m"], eq_table(rvirt)],
                                  lambda a: a[0] * a[1] + gamma * a[2] * a[0] * (a[0] + 1),
                                  md(rel["V"] + gamma * sclaim), tr, "fused")
    vW = fin2[0]
    tr.absorb("vW", [vW])
    # terminal (8.2): partials in the clear, challenges, revealed response
    wt = list(w)
    swap = None
    if mode == "swap":
        old = wt[0]
        wt[0] = old + 1 if old < 1 else old - 1
        swap = {"addr": 0, "was": old, "now": wt[0]}
    sblk = [[wt[4 * (TPOS * i + x):4 * (TPOS * i + x) + 4] for x in range(TPOS)] for i in range(TBLK)]
    rho_pos = r2[2:5]
    a = [eq(rho_pos, x) for x in range(TPOS)]
    eT = []
    for i in range(TBLK):
        acc = [0] * D
        for x in range(TPOS):
            acc = [md(s + a[x] * c) for s, c in zip(acc, sblk[i][x])]
        eT.append(acc)
    for i in range(TBLK):
        tr.absorb("eT" + str(i), eT[i])
    tr.absorb("nonceT", [0])
    chT = tr.squeeze_chal("cT", TBLK)
    cT = [CHAL[k] for k in chT]
    zT = []
    for x in range(TPOS):
        acc = [0] * D
        for i in range(TBLK):
            acc = [s + t for s, t in zip(acc, rmul(cT[i], sblk[i][x], False))]
        zT.append(acc)
    tr.absorb("zT", [c for a_ in zT for c in a_])
    proof = {"vD": vD, "nonce": tries[-1]["nonce"], "tT": tT, "range": [x["g"] for x in rr], "s_claim": sclaim,
             "fused": [x["g"] for x in fr], "vW": vW, "eT": eT, "nonceT": 0, "zT": zT}
    prover = {"v": v, "vclaim": vclaim, "e": e, "ehat": ehat, "tries": tries, "ch": ch, "z": z, "zhat": zhat,
              "w": w, "tblocks": tblocks, "alpha": alpha, "tau0": tau0, "tau1": tau1, "rel": rel, "svals": svals,
              "range_rounds": rr, "rvirt": rvirt, "gamma": gamma, "fused_rounds": fr, "r2": r2, "wt": wt,
              "sblk": sblk, "a": a, "chT": chT, "cheat": cheat, "swap": swap, "log": tr.log}
    return proof, prover


# ── the verifier ────────────────────────────────────────────────────────────

def verify(pp, u, r, vclaim, proof):
    """Returns (accept, checks, data). Stops at the first failed check."""
    checks, data = [], {}
    ok = lambda name, c: checks.append((name, bool(c))) or bool(c)
    tr = Transcript()
    tr.absorb("u", u)
    tr.absorb("r", r)
    tr.absorb("v", [vclaim])
    tr.absorb("vD", proof["vD"])
    if not (0 <= proof["nonce"] < NTRY):
        ok("nonce", False)
        return False, checks, data
    tr.absorb("nonce", [proof["nonce"]])
    ch = tr.squeeze_chal("c", NBLK)
    for i in range(TBLK):
        tr.absorb("tT" + str(i), proof["tT"][i])
    alpha = tr.squeeze_field("alpha", 1)[0]
    tau0 = tr.squeeze_field("tau0", MU_W)
    tau1 = tr.squeeze_field("tau1", SREL)
    data.update(ch=ch, alpha=alpha, tau0=tau0, tau1=tau1)
    # range sum-check
    claim, rvirt = 0, []
    for k, g in enumerate(proof["range"]):
        if not ok("range round " + str(k + 1), md(g[0] + g[1]) == claim):
            return False, checks, data
        tr.absorb("range/g" + str(k + 1), g)
        rk = tr.squeeze_field("range/r" + str(k + 1), 1)[0]
        rvirt.append(rk)
        claim = lagrange4(g, rk)
    sclaim = proof["s_claim"]
    if not ok("range final", claim == md(eqpt(tau0, rvirt) * qsq(sclaim))):
        return False, checks, data
    tr.absorb("s_claim", [sclaim])
    gamma = tr.squeeze_field("gamma", 1)[0]
    # the relation weights are public: the verifier builds m and V itself
    st = {"u": u}
    rel = relation(pp, st, ch, r, vclaim, proof["vD"], alpha, tau1)
    claim, r2 = md(rel["V"] + gamma * sclaim), []
    for k, g in enumerate(proof["fused"]):
        if not ok("fused round " + str(k + 1), md(g[0] + g[1]) == claim):
            return False, checks, data
        tr.absorb("fused/g" + str(k + 1), g)
        rk = tr.squeeze_field("fused/r" + str(k + 1), 1)[0]
        r2.append(rk)
        claim = lagrange4(g, rk)
    vW = proof["vW"]
    mr2 = mle(rel["m"], r2)
    data.update(rvirt=rvirt, gamma=gamma, r2=r2, mr2=mr2, V=rel["V"])
    if not ok("fused final", claim == md(vW * mr2 + gamma * eqpt(rvirt, r2) * vW * (vW + 1))):
        return False, checks, data
    tr.absorb("vW", [vW])
    # terminal
    for i in range(TBLK):
        tr.absorb("eT" + str(i), proof["eT"][i])
    tr.absorb("nonceT", [proof["nonceT"]])
    chT = tr.squeeze_chal("cT", TBLK)
    cT = [CHAL[k] for k in chT]
    zT = proof["zT"]
    data.update(chT=chT)
    if not ok("terminal bound", all(abs(c) <= ZT_BOUND for a in zT for c in a)):
        return False, checks, data
    lhs = matvec(pp["AT"], [[md(c) for c in a] for a in zT])
    rhs = [0] * D
    for i in range(TBLK):
        rhs = radd(rhs, rmul(cT[i], proof["tT"][i]))
    if not ok("terminal commitment", lhs == rhs):                         # (128)
        return False, checks, data
    a = [eq(r2[2:5], x) for x in range(TPOS)]
    l2 = [0] * D
    for i in range(TBLK):
        l2 = radd(l2, rmul(cT[i], proof["eT"][i]))
    r2s = [0] * D
    for x in range(TPOS):
        r2s = radd(r2s, rscale([md(c) for c in zT[x]], a[x]))
    if not ok("terminal fold", l2 == r2s):                                # (129)
        return False, checks, data
    ev = md(sum(eq(r2[5:7], i) * eq(r2[0:2], j) * proof["eT"][i][j] for i in range(TBLK) for j in range(D)))
    if not ok("terminal evaluation", ev == vW):                           # (130)
        return False, checks, data
    return True, checks, data


def run(wseed, pseed, mode="honest"):
    pp = setup()
    f = witness_from_seed(wseed)
    r = point_from_seed(pseed)
    st = commit(pp, f)
    proof, prv = prove(pp, st, f, r, mode)
    acc, checks, vdata = verify(pp, st["u"], r, prv["vclaim"], proof)
    return {"pp": pp, "f": f, "r": r, "st": st, "proof": proof, "prv": prv, "accept": acc, "checks": checks, "vdata": vdata}


if __name__ == "__main__":
    R = run(bytes(8), bytes(8))
    print("u =", R["st"]["u"], " v =", R["prv"]["v"], " tries =", len(R["prv"]["tries"]), " accept =", R["accept"])
    for m in MODES[1:]:
        X = run(bytes(8), bytes(8), m)
        print(m, X["accept"], X["checks"][-1])
