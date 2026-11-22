# Development

How the pieces fit, how to change them without breaking the page, and how to run the browser checks.
The protocol itself is described in the [README](../README.md).

## How the pieces fit

```
python/akita_toy.py ──make_vectors.py──▶ js/vectors.json
        (reference)                          │
                                             ▼ compared value for value by js/test-core.js
app/00-head.html ─┐
app/10-core.js ───┤  the engine: a line-by-line twin of akita_toy.py
app/20-steps.js ──┼──build.sh──▶ one self-contained HTML page
app/30-ui.js ─────┘  the walk (steps, narration) and the UI on top of it
```

- **The Python is the source of truth.** Every value the page shows is also produced by
  `akita_toy.py`, and `make_vectors.py` dumps those values for 40 seed pairs × 4 prover modes
  (`honest`, `claim`, `digit`, `swap`) into `js/vectors.json`.
- **`app/10-core.js` mirrors it function for function.** Keep the two in step: a change to one
  without the other shows up as mismatches in `js/test-core.js`.
- **The built page is also a Node module.** `build.sh` wraps the UI in
  `if (typeof module !== "undefined" && module.exports) { …export AKITA, buildSteps, KEYSTONES… } else { …UI… }`,
  so the tests extract the page's last `<script>` block and run it in Node. They test exactly
  what ships, not the sources.
- **The page checks itself.** `30-ui.js` reports any derivation mismatch with `console.error`, and the
  drawer's self-test (`window.__AKITA_UI.selfTest()`) re-runs SHAKE-256 known answers, the ring and
  digit facts, Lemma 7.3 and fresh honest runs in the browser.

## Changing things

**A protocol change** (anything in `akita_toy.py`):

```sh
(cd python && NRUNS=300 python3 test_akita_toy.py)   # 1. reference still sound
(cd python && python3 make_vectors.py)               # 2. regenerate js/vectors.json
#                                                      3. mirror the change in app/10-core.js
sh app/build.sh dist/akita-pcs-visualizer.html       # 4. build
node js/test-core.js  dist/akita-pcs-visualizer.html # 5. engine == reference
node js/test-steps.js dist/akita-pcs-visualizer.html # 6. walk still well formed
```

If a new value appears on the page, add it to the dict in `make_vectors.py` and to the comparisons
in `js/test-core.js`, so it is checked.

**A walk or UI change** (`20-steps.js`, `30-ui.js`, `00-head.html`): build, run `js/test-steps.js`,
then the browser probe below. `test-steps.js` also runs on the sources without a build
(`node js/test-steps.js` with no argument reads `app/10-core.js` + `app/20-steps.js`).

Seeds and modes worth knowing: the default seeds are `414b495441574900` / `504f494e54000000`
(51 steps, nonce 0 rejected and nonce 1 kept). Walks are 50–52 steps honest and shorter in the cheat
modes, because the walk stops where the verifier rejects.

## Browser checks (`qa/`)

The scripts drive headless Chrome over the DevTools protocol (`qa/cdp.js`) with a throwaway profile and
the HTTP cache off. They expect the page at
`http://localhost:8080/utilities/akita-pcs-visualizer.html`.

**Standalone** (this repo only):

```sh
sh app/build.sh dist/utilities/akita-pcs-visualizer.html
(cd dist && python3 -m http.server 8080) &
node qa/probe.js
```

**Inside the website checkout**: run `sh app/build.sh` with no argument and serve the site's
`public/` directory on port 8080.

Chrome's temporary profile goes under `$TMPDIR` for the scripts that pass it through; set `TMPDIR` to
keep it out of the system temp directory.

| Script | Usage | What it does |
|---|---|---|
| `probe.js` | `node qa/probe.js [url]` | At six viewports (1920×1080 down to 1024×640): walks every step in every mode, clicks every picker and tree node, and sweeps the DOM for page overflow, clipped or ellipsis-truncated text, content escaping `overflow:hidden`, and lowercase symbols inside uppercase labels. Then runs the self-test and checks that a 900×700 screen gets the size gate. Exit 1 on any issue or console error. **Run this before shipping.** |
| `seeds.js` | `node qa/seeds.js` | Picks unusual seed pairs (cheats accepted by luck, 1 and 3+ nonce tries) and walks every step of each in every mode in the browser. Exit 1 on console errors. *Reads the built page from the website checkout path to choose seeds, so it needs that setup or an edit to the path at its top.* |
| `shots.js` | `node qa/shots.js outdir w h id[:mode[:tray]] …` | Screenshots of chosen steps, e.g. `commit`, `fold:swap`, `relation:honest:spec`. Trays: `spec`, `map`, `key` (Legend). |
| `wshot.js` | `node qa/wshot.js outdir id[:mode[:pick=n]] …` | Full-height captures of the Working panel at 1440 wide. |
| `textdump.js` | `node qa/textdump.js id[:mode] …` | Prints the Working panel's text per step and flags `NaN`, `undefined`, `null`, `−0` and `[object`. `LINES=n` sets how many lines to show (default 14). |
| `drawershot.js` | `node qa/drawershot.js out.png` | Opens the drawer, runs the self-test, and captures the sheet. |
| `pageshot.js` | `node qa/pageshot.js url out.png w h` | Any page: waits for images, reports horizontal overflow and broken images, captures the viewport. |
| `noteshot.js` | `node qa/noteshot.js url out.png width scale` | The article body (`.entry-content`) of a page such as the release note, clipped. *Website only.* |
| `shelfshot.js` | `node qa/shelfshot.js out.png width` | The utilities shelf on the site's `/reactor.html`. *Website only.* |

Step ids (`ring`, `gadget`, `setup`, `chal`, `ajtai`, `commit`, `claim`, `partials`, `fold`, `next`,
`relation`, `ringswitch`, …) are the `id` fields in `app/20-steps.js`. In the browser,
`window.__AKITA_UI` exposes `go(i)`, `steps()`, `setMode(m)`, `setSeeds(w, p)`, `openTray(t)`,
`drawer()` and `selfTest()` for poking at the page by hand.

### Not macOS?

`qa/cdp.js` hardcodes Chrome at `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`.
Change `CHROME` there to your Chrome or Chromium binary (for example `/usr/bin/google-chrome`).
