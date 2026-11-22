# mini-akita

Akita at toy size, **q = 229, ring dimension 4**, over Z₂₂₉[X]/(X⁴ + 1): one commitment and its
opening proof, written to back the
[Akita PCS Visualizer](https://gweb3networks.com/utilities/akita-pcs-visualizer.html)
(release note: `/reactor/akita-pcs-visualizer.html`).

Paper: Q. Dao, O. Bodaghi, A. Khajehpour, G. Vitto, M. Badakhshan, M. Georghiades, F. Liu, J. Zhang,
J. Thaler, *Akita: A High-Performance Lattice-Based Polynomial Commitment Scheme*,
[ePrint 2026/1983](https://eprint.iacr.org/2026/1983). Section, figure and equation numbers in the
code are the paper's.

Nothing here is secure. The ring has dimension 4 and the field 229 elements. It is a teaching model,
not a library: do not use it to commit to anything you care about.

## Requirements

- **Python 3** (standard library only; tested with 3.14) for the reference implementation and its tests.
- **Node.js 24+** (standard library only; the QA driver uses Node 24's global `fetch` and `WebSocket`).
- **Google Chrome** for the `qa/` browser checks. The driver expects the macOS install path
  (`/Applications/Google Chrome.app/...`); edit `CHROME` in `qa/cdp.js` elsewhere.

There is nothing to install: no `pip`, no `npm`.

## Quick start

```sh
sh app/build.sh dist/akita-pcs-visualizer.html    # build the page to a local file
open dist/akita-pcs-visualizer.html               # it is self-contained; any browser opens it
```

With no argument, `build.sh` writes into the website checkout it was made for
(`../nexus/g-web3-networks-2.0/public/utilities/`), so outside that setup always pass an output path.

## Tests

```sh
(cd python && NRUNS=300 python3 test_akita_toy.py)     # reference: 9,042 checks, ~2 s
node js/test-core.js  dist/akita-pcs-visualizer.html   # shipped engine vs Python vectors: 4,962 comparisons
node js/test-steps.js dist/akita-pcs-visualizer.html   # the walk: 60 seed pairs × 4 modes
```

Each prints a summary line and fails loudly on a mismatch. The browser checks in `qa/` and the workflow
for changing the protocol are in [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).

## Layout

| Path | What it is |
|---|---|
| `python/akita_toy.py` | The reference implementation: setup, commitment, the level-0 fold, both sum-checks, the terminal level, and a verifier that reads only u, r, v and the proof |
| `python/test_akita_toy.py` | Its tests (9,042 checks at `NRUNS=300`): ring and digit facts, all 552 challenge differences inverted, Lemma 7.3, honest runs, each cheat caught where expected, 126 single-value proof tamperings rejected |
| `python/make_vectors.py` | Writes `js/vectors.json` (40 seed pairs × 4 prover modes, every value the page shows) |
| `app/10-core.js` | The JavaScript engine shipped in the page, a line-by-line twin of the Python |
| `app/20-steps.js` | The walk: 50–52 steps (51 with the default seeds), narration, 16 cornerstones |
| `app/30-ui.js`, `app/00-head.html` | The page: lanes, working views, Spec / Map / Legend trays, drawer, self-test; markup and styles |
| `app/build.sh` | Concatenates the four into one self-contained HTML file (`sh app/build.sh [out.html]`; default: into the site) |
| `docs/DEVELOPMENT.md` | How the pieces fit, the change workflow, and every QA script's usage |
| `js/test-core.js` | Holds the shipped page's script to the Python reference value for value (4,962 comparisons) |
| `js/test-steps.js` | Builds the walk for 60 seed pairs × 4 modes and checks its structure, including that every value a step names has a Values lane |
| `qa/` | Headless-Chrome tooling: `cdp.js` (driver), `probe.js` (click-driven probe at six viewports), `seeds.js` (every step of 12 unusual seed pairs in the browser), `shots.js`, `wshot.js` (full-height Working panel), `textdump.js`, `pageshot.js`, `noteshot.js`, `shelfshot.js`, `drawershot.js` |

## The protocol at this size

The smallest schedule with Akita's recursive shape: the root fold (level 0) is also the final
nonterminal fold, so instead of committing to its successor it sends the terminal inner state
t′ᵢ = A_T·s′ᵢ (Fig. 4, step 3); the terminal level (Section 8.2) reveals its response.

| | This toy | The paper's running example |
|---|---|---|
| field | F₂₂₉, k = 1 (challenges in F₂₂₉) | 32-bit base field, degree-4 extension |
| ring | Z₂₂₉[X]/(X⁴ + 1); q ≡ 5 (mod 8), X⁴ + 1 = (X² − 122)(X² + 122) | d_A = 2048, 1024, then 128 |
| polynomial | 16 values = 4 ring elements, B = 2 blocks of M = 2 | 2³⁰ values, B = 1024 blocks of M = 512 |
| digits | balanced base 4, {−2, −1, 0, 1}: 4 per residue (−170 … 85), 2 for z (−10 … 5) | bases per level, b⋆ ≤ 64 |
| setup | one vector S of 32 entries; A, B, D, A_T are all its 1 × 8 prefix view | prefix views of one seeded vector |
| challenges | 24: two coefficients ±1 (all differences invertible) | certified families of ≥ 2¹²⁸ |
| commitment | u = B·G⁻¹(A·sᵢ): 4 field elements | compressed to 128 bytes |
| next witness | w = (ẑ \| ê \| t̂) = 16 + 8 + 8 ring elements = 128 digits | plus quotient and compression digits |
| ring check | quotient-free (transpose convolution, 7.3) | quotient lifting at levels 0–1, quotient-free 2–5 |
| range check | Q_sq(s) = s(s − 2), s = w(w + 1), one 7-round sum-check | product tree for b⋆ > 8 |
| relation | 5 rows (fold, A, B, D, scalar) batched by eq(τ₁, row), fused sum-check (125) | Figure 5 rows, fused sum-check |
| terminal | 4 blocks of 8, z′ revealed, ‖z′‖∞ ≤ 16; checks (128), (129), (130) | same, with last-block digests |
| proof | 126 values + 2 nonces | 58–68 KB |

## Departures from the paper (all forced by the size or chosen for legibility)

- k = 1, so there is no tensor reduction or trace map; at k = 1 with d_car = d_A, direct coefficient packing and evaluation trace give the same partials eᵢ = Σₓ eq(r_pos, x)·F_{i,x}.
- One committed fold; no setup offloading (σ_S is computed by the verifier and shown as Σ S[p]·ω̄(p)), no compression chains, no slicing, no ℓ₂ certificate, one claim (no batching), one ring dimension for every matrix.
- The terminal sends every t′ᵢ and e′ᵢ rather than all but the last plus 32-byte digests.
- Sum-check rounds send g(0), g(1), g(2), g(3) (the paper's compressed format drops one value).
- Randomness: S, f and r from SHAKE-256 of seeds; the Fiat–Shamir transcript is SHAKE-256 over labelled 2-byte residues (this repo's own encoding), squeezing with 2-byte rejection (x < 229·286) for field elements and 1-byte rejection (b < 240, b mod 24) for challenges.

## Findings worth keeping

- **Nonce retries are common at this size.** z = c₀·s₀ + c₁·s₁ has coefficients in [−8, 8] but two digits write only [−10, 5]; over 300 runs the root fold needed 1 try 230 times, 2 tries 48, 3 tries 18, 4 tries 3, 6 tries once.
- **Toy-size luck.** A false claimed value passes when ε₄ = eq(τ₁, 4) = 0 (3/300 runs, ≈ 3/229); an out-of-range digit passes when eq(τ₀, x) = 0 at its index (10/300, ≈ 7/229). A swapped witness never passes (A_T·Δ ≠ 0 for a single-digit Δ). The page's verdict says why when luck happens.
- **Where each cheat is caught.** False value: relation sum-check round 1 (the scalar row fails). Digit out of range: range sum-check round 1 (every row still holds, since the digits recompose). Swap after binding: the terminal check A_T·z′ = Σ c′ᵢ·t′ᵢ, which then differs by exactly c′ᵢ·A_T·Δ.
- **The setup's share is one inner product.** Because A, B, D read the same prefix, the setup part of m̃(r₂) is Σ_{p<32} S[p]·ω̄(p), with ω̄(p) obtained by running the relation with S replaced by the unit vector e_p; the page checks m̃(r₂) = local part + σ_S.

## The page's defaults

Witness seed `414b495441574900` ("AKITAWI"), point seed `504f494e54000000` ("POINT"): r = (90, 117, 114, 62),
v = f̃(r) = 86, u = (115, 8, 148, 124); the root fold's nonce 0 is rejected (z₅[1] = 6 > 5) and nonce 1
kept; the walk has 51 steps and every cheat is caught.
