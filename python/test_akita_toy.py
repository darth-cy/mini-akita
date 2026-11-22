"""Tests for akita_toy.py.  python3 test_akita_toy.py  (NRUNS=300 by default)."""
import os
import random
import akita_toy as A
from akita_toy import Q, D, md

NRUNS = int(os.environ.get("NRUNS", "300"))
fails = []
count = [0]


def ok(c, what):
    count[0] += 1
    if not c:
        fails.append(what)


def poly_mul_mod(a, b, mod):
    """Plain polynomial product of coefficient lists mod (mod, q)."""
    out = [0] * (len(a) + len(b) - 1)
    for i, x in enumerate(a):
        for j, y in enumerate(b):
            out[i + j] = (out[i + j] + x * y) % Q
    return out


def test_ring():
    ok(122 * 122 % Q == Q - 1, "122^2 = -1 mod 229")
    ok(Q % 8 == 5, "q = 5 mod 8")
    # (X^2 - 122)(X^2 + 122) = X^4 - 122^2 = X^4 + 1
    ok(poly_mul_mod([md(-122), 0, 1], [122, 0, 1], Q) == [1, 0, 0, 0, 1], "X^4 + 1 = (X^2 - 122)(X^2 + 122)")
    # X^2 - 122 has no root: 122 is not a square mod q
    ok(pow(122, (Q - 1) // 2, Q) == Q - 1, "122 is a non-residue, so X^2 - 122 is irreducible")
    ok(pow(Q - 122, (Q - 1) // 2, Q) == Q - 1, "-122 is a non-residue, so X^2 + 122 is irreducible")
    ok(A.rmul([0, 0, 0, 1], [0, 1, 0, 0]) == [Q - 1, 0, 0, 0], "X^3 * X = -1")
    rng = random.Random(1)
    for _ in range(200):
        a = [rng.randrange(Q) for _ in range(D)]
        b = [rng.randrange(Q) for _ in range(D)]
        full = poly_mul_mod(a, b, Q) + [0]
        red = [md(full[j] - full[j + D]) for j in range(D)]
        ok(A.rmul(a, b) == red, "negacyclic product")
        al = rng.randrange(Q)
        ok(A.reval(A.rmul(a, b), al) == md(sum(b[j] * k for j, k in enumerate(A.kappa(a, al)))), "Lemma 7.3")
        if any(a):
            ia = A.rinv(a)
            if ia is not None:
                ok(A.rmul(a, ia) == [1, 0, 0, 0], "inverse")


def test_challenges():
    C = A.CHAL
    ok(len(C) == 24 and len({tuple(c) for c in C}) == 24, "24 distinct challenges")
    ok(all(sum(abs(x) for x in c) == 2 for c in C), "l1 norm 2")
    n = 0
    for i, c in enumerate(C):
        for j, d in enumerate(C):
            if i != j:
                diff = [md(x - y) for x, y in zip(c, d)]
                iv = A.rinv(diff)
                ok(iv is not None and A.rmul(diff, iv) == [1, 0, 0, 0], "difference invertible")
                n += 1
    ok(n == 24 * 23, "all 552 ordered differences")
    # every short element with |coef| <= 10 is invertible (sqrt(q/2) = 10.7)
    rng = random.Random(2)
    for _ in range(2000):
        a = [rng.randint(-10, 10) for _ in range(D)]
        if any(a):
            ok(A.rinv([md(x) for x in a]) is not None, "short element invertible")


def test_digits():
    ok(A.interval(4) == (-170, 85) and A.interval(2) == (-10, 5), "intervals")
    for x in range(Q):
        ds = A.digits_int(A.lift(x), A.DELTA)
        ok(all(d in A.DIGITS for d in ds), "digit alphabet")
        ok(md(sum(d * 4 ** k for k, d in enumerate(ds))) == x, "recomposes mod q")
    for z in range(-10, 6):
        ds = A.digits_int(z, 2)
        ok(ds[0] + 4 * ds[1] == z and all(d in A.DIGITS for d in ds), "response digits")


def test_runs():
    rng = random.Random(7)
    tries = []
    lucky = {m: 0 for m in A.MODES}
    where = {m: {} for m in A.MODES}
    for t in range(NRUNS):
        ws = bytes(rng.randrange(256) for _ in range(8))
        ps = bytes(rng.randrange(256) for _ in range(8))
        R = A.run(ws, ps)
        P, pr, st, pp = R["prv"], R["proof"], R["st"], R["pp"]
        ok(R["accept"], "honest run accepts")
        tries.append(len(P["tries"]))
        # every relation row holds on the honest witness
        for row in range(A.NREL):
            lhs = md(sum(P["w"][u] * P["rel"]["W"][row][u] for u in range(128)))
            ok(lhs == P["rel"]["Y"][row], "row %d holds at alpha" % row)
        ok(md(sum(P["w"][u] * P["rel"]["m"][u] for u in range(128))) == P["rel"]["V"], "batched row")
        # ring forms of the rows
        c = [A.CHAL[k] for k in P["ch"]]
        lhs0 = A.radd(A.rmul(c[0], P["e"][0]), A.rmul(c[1], P["e"][1]))
        Gz = A.gcomp([[md(v) for v in a] for a in P["z"]])
        rhs0 = A.radd(A.rscale(Gz[0], md(1 - R["r"][2])), A.rscale(Gz[1], R["r"][2]))
        ok(lhs0 == rhs0, "fold row in the ring")
        lhs1 = A.radd(A.rmul(c[0], st["t"][0]), A.rmul(c[1], st["t"][1]))
        ok(lhs1 == A.matvec(pp["A"], [[md(v) for v in a] for a in P["z"]]), "inner row in the ring")
        ok(A.matvec(pp["D"], P["ehat"][0] + P["ehat"][1]) == pr["vD"], "opening row")
        ok(A.mle(R["f"], R["r"]) == P["v"], "v = f~(r)")
        sc = md(sum(A.eq(R["r"][3:4], i) * A.eq(R["r"][0:2], j) * P["e"][i][j] for i in range(2) for j in range(4)))
        ok(sc == P["v"], "partials carry the claim")
        # the range identity and the claims the sum-checks leave
        ok(md(sum(A.eq(P["tau0"], u) * A.qsq(P["svals"][u]) for u in range(128))) == 0, "range sum is 0")
        ok(A.mle(P["svals"], P["rvirt"]) == pr["s_claim"], "s_claim = s~(r_virt)")
        ok(A.mle([md(x) for x in P["w"]], P["r2"]) == pr["vW"], "v_W = w~(r2)")
        ok(all(x in A.DIGITS for x in P["w"]), "w is digits")
        ok(R["vdata"]["r2"] == P["r2"] and R["vdata"]["rvirt"] == P["rvirt"] and R["vdata"]["chT"] == P["chT"], "transcript replays")
        # terminal: last-block recomputation would work (invertible c'_3)
        cT = [A.CHAL[k] for k in P["chT"]]
        ok(A.rinv([md(x) for x in cT[3]]) is not None, "c'_3 invertible")
        # cheats
        for m in A.MODES[1:]:
            X = A.run(ws, ps, m)
            last = X["checks"][-1][0] if X["checks"] else "none"
            if X["accept"]:
                lucky[m] += 1
            else:
                where[m][last] = where[m].get(last, 0) + 1
    print("tries per root fold:", {k: tries.count(k) for k in sorted(set(tries))})
    print("cheats caught at:", where)
    print("cheats accepted (toy-size soundness error):", lucky)
    ok(set(where["claim"]) <= {"fused round 1"}, "false value caught at fused round 1")
    ok(set(where["digit"]) <= {"range round 1"}, "bad digit caught at range round 1")
    ok(set(where["swap"]) <= {"terminal commitment"}, "swap caught at the terminal commitment")
    ok(lucky["swap"] == 0, "swap never accepted")
    ok(lucky["claim"] <= NRUNS // 20 and lucky["digit"] <= NRUNS // 10, "luck is rare")


def test_tamper():
    """Changing any one proof value is rejected (bar toy-size luck)."""
    rng = random.Random(9)
    R = A.run(bytes(8), bytes(8))
    pr = R["proof"]
    keys = []
    for i in range(4):
        keys.append(("vD", i))
    for i in range(4):
        for j in range(4):
            keys.append(("tT", i, j))
            keys.append(("eT", i, j))
    for k in range(7):
        for t in range(4):
            keys.append(("range", k, t))
            keys.append(("fused", k, t))
    keys += [("s_claim",), ("vW",)]
    for x in range(8):
        for j in range(4):
            keys.append(("zT", x, j))
    rej = 0
    for key in keys:
        import copy
        p2 = copy.deepcopy(pr)
        o = p2
        for kk in key[:-1]:
            o = o[kk]
        if len(key) == 1:
            p2[key[0]] = md(p2[key[0]] + 1)
        else:
            o[key[-1]] = o[key[-1]] + 1 if key[0] == "zT" else md(o[key[-1]] + 1)
        acc, _, _ = A.verify(R["pp"], R["st"]["u"], R["r"], R["prv"]["vclaim"], p2)
        rej += not acc
    print("tampered proofs rejected: %d of %d" % (rej, len(keys)))
    ok(rej >= len(keys) - 2, "tampering rejected")


if __name__ == "__main__":
    test_ring()
    test_challenges()
    test_digits()
    test_runs()
    test_tamper()
    print("%d checks, %d failed" % (count[0], len(fails)))
    for f in fails[:20]:
        print("  FAIL:", f)
    raise SystemExit(1 if fails else 0)
