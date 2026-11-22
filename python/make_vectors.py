"""Writes ../js/vectors.json: 40 seed pairs x 4 prover modes, every value the page shows."""
import json, os, random
import akita_toy as A

rng = random.Random(2026)
seeds = [(bytes.fromhex("414b495441574900"), bytes.fromhex("504f494e54000000"))]
while len(seeds) < 40:
    seeds.append((bytes(rng.randrange(256) for _ in range(8)), bytes(rng.randrange(256) for _ in range(8))))
out = []
for ws, ps in seeds:
    for mode in A.MODES:
        R = A.run(ws, ps, mode)
        P, st, pr = R["prv"], R["st"], R["proof"]
        out.append({
            "wseed": list(ws), "pseed": list(ps), "mode": mode, "S": R["pp"]["S"], "f": R["f"], "r": R["r"],
            "s": st["s"], "t": st["t"], "that": st["that"], "u": st["u"], "v": P["v"], "vclaim": P["vclaim"],
            "e": P["e"], "ehat": P["ehat"], "tries": [{"nonce": t["nonce"], "ch": t["ch"], "z": t["z"], "bad": [list(b) for b in t["bad"]]} for t in P["tries"]],
            "zhat": P["zhat"], "w": P["w"], "tT": pr["tT"], "alpha": P["alpha"], "tau0": P["tau0"], "tau1": P["tau1"],
            "V": P["rel"]["V"], "m": P["rel"]["m"], "msetup": P["rel"]["msetup"], "Y": P["rel"]["Y"],
            "range": [{"g": x["g"], "r": x["r"]} for x in P["range_rounds"]], "s_claim": pr["s_claim"], "gamma": P["gamma"],
            "fused": [{"g": x["g"], "r": x["r"]} for x in P["fused_rounds"]], "vW": pr["vW"], "eT": pr["eT"], "chT": P["chT"], "zT": pr["zT"],
            "accept": R["accept"], "checks": [[n, c] for n, c in R["checks"]],
        })
path = os.path.join(os.path.dirname(__file__), "..", "js", "vectors.json")
json.dump(out, open(path, "w"))
print("wrote", len(out), "runs to", os.path.normpath(path))
