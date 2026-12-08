# Work plan and handoff

How to pick up work on Crago's CLA. It covers the priorities, the open tasks with enough context to start cold, and the rules that keep the Python, JavaScript and MATLAB engines in agreement. Updated 2026-12-08. The longer-range feature list is in `ROADMAP.md`; the session history is in `PROMPTS.md`; the design project is in `examples/design_project/README.md`.

## Priorities (set by Josh, 2026-12-08)

1. **Design project deliverables first** (due 2026-12-10). See the open items in `examples/design_project/README.md`.
2. **Speed and the move to JavaScript.** The JavaScript engine is the main engine; Python stays as the reference that CI cross-checks against; MATLAB mirrors the design-project path. The first pass is in PR #13.
3. **The user interface for ply-drop drawing:** first a rework of the ply-solution view that emphasizes detail and the ply drops (task A0), then a new *Functions* tab, with Stations as its first function (task A below). **Check with Josh before starting**, and again before each later phase.
4. **Cleanup of Josh's project folders** on his computer. This is last, needs Josh present, and nothing is deleted without his OK.

**Working preference:** speed. Use Node and the JavaScript engine for runs and checks. Regenerate Python reference files only when a change needs them. Let CI run the full Python suite.

## Open tasks

Each task lists what is needed, the files involved, and how to know it is done.

### A0. Rework the ply-solution interface (Josh, 2026-12-08: first thing next session)
Josh is not a fan of the current ply-drop tool's look. The **detail and the ply drops themselves should be the
emphasis**, the way the homework example we reviewed showed them. Confirm with Josh which homework he means; it is
likely HW7 (the multi-region laminate table with ply drops between regions) or the ply-drop sequence in the Global
Laminate Design notes.

Likely direction, to confirm with him:
- a ply-by-ply drawing in which each dropped ply's end is clearly visible (staircase or thickness view)
- a drop table beside the drawing
- region and border callouts on the flattened tube
- less emphasis on the color map

The report's ply-drop figures (`examples/design_project/report/fig/drops_*.png`) and the drawing sheets
(`report/sheets.py`) show the content he approved for the deliverables.

**Sketch 2–3 options for Josh before building.** This comes before, and feeds into, task A.

### A. Functions tab, with Stations first (UI; Josh's top UI request)
- **What Josh asked for:**
  - a tab of analysis functions, like Patran's Analysis menu or MATLAB apps, with Stations as the first function
  - "as much freedom as possible" for the user
  - both styles: **forms** (pick a function, fill a form, run) and **blocks wired together** (Simulink-like: geometry → stations → loads → laminate per region → checks)
- **Starting points:**
  - `ui/src/app.js`: the "Ply drops on the flattened tube" tool (`pmToolHTML`, `renderPm`, `runPm`, `pmMapSVG`, `wirePmDraw`), and the tube and CAD section tools, which already compute station-by-station results
  - `ui/src/engine.js`: `plyMapStations`, `plyMapSection`, `plyMapLoads`, `plyMapStrength`, `plyMapBuckling`
- **Design notes:**
  - Each function should be an engine call with typed inputs and outputs, so that a form and a block can both drive it.
  - Run the work in a Web Worker so the page never blocks (task B).
- **Done when:**
  - Josh has approved a sketch of the tab.
  - Stations runs from a form and from a block.
  - The results match the existing tools exactly.

### B. Ply-map runs in a Web Worker
The ply map is now fast (about 80 ms after a drag, about 0.3 s for a full run of five load cases), but it still runs on the page thread in `setTimeout` chunks (`runPm`). Move it to a worker the way the shell FE already does (`femWorker()` in `app.js` builds a worker from a Blob of the engine source); the station cache in `engine.js` should live in the worker.

**Done when:** a drag never blocks the page and the results are unchanged.

### C. Faster large shell models
After PR #13, the 72 × 48 tube takes about 7.7 s, and nearly all of it is the skyline LDLᵀ factorization (`factorize` in `ui/src/fem.js`). Options:
- a nested-dissection ordering with a sparse supernodal Cholesky
- or a WebAssembly solver

**Done when:** the FE cross-checks (`ui/tests/validate_fem.js`) still pass and 72 × 48 takes under about 2 s.

### D. JavaScript command line (JS main, Python reference)
Today the command line is Python (`crago-cla`). Add a Node entry point that runs the same commands from `ui/src/engine.js`, starting with `plymap`, `tube` and `analyze`, with the same spec files and similar output. Keep the Python CLI as the reference.

**Done when:** both CLIs print the same governing values for the design files in `examples/design_project/`.

### E. Tapered (polygonal) ply edges
Josh deferred these ("save the polygonal edges for a further mod"). Ply extents are rectangles today (`plyMapFrom`, `plyCoversX`, `plyCoversTh` in JS; `PlyExtent` in `layuplab/plymap.py`; `plymap_mask.m` in MATLAB). A polygon extent changes the mask test and the area/weight integral in all three. Band pieces could then follow the cos θ shape of the bending load.

**Done when:** all three engines agree and the cross-validation covers a polygon case.

### F. Smaller items already raised
- Interlaminar: `--Qx/--Qy` on `crago-cla analyze`, and a per-element interlaminar-shear check in the shell FE.
- Fabric labels: in fabric Hashin a shear-dominated failure is labeled warp/fill tension; a separate in-plane-shear label would read better. Tsai–Hill and Tsai–Wu use the tape interaction for cloth too; this is why the 36-ply wall exists.
- The ply-drop table flashes its Draw/arc button cell when a ply is edited (from the change highlighter); exclude cells that hold buttons.
- Layer bonding graph (I and L beams, spar caps, webs and flanges): show Josh 2–3 sketch options first. See `ROADMAP.md`.
- HW7 multi-region laminate table: needs a clean region list from Josh.
- Release: turn on GitHub Pages and tag a release (`PUBLISHING.md`).

### G. Folder cleanup on Josh's computer (last)
Josh wants out-of-date and duplicate "Composites Project" folders removed. Steps:
1. List the folders first.
2. Show Josh what would go.
3. Move rather than delete unless he says delete.

His important data belongs in Career › "Composites Project".

## Rules that keep the engines in agreement

- **Python is the reference.** `ui/tests/make_reference.py` and `ui/tests/make_fem_reference.py` write the JSON references. `ui/tests/validate_engine.js` (about 31,800 checks) and `ui/tests/validate_fem.js` (about 14,400 checks) must pass with 0 failures. Regenerate the references only when the math changes on purpose, and change Python and JavaScript together.
- `validate_engine.js` needs the CAD fixtures in `ui/tests/_cad/`, which `make_reference.py` writes. They are ignored by git.
- **Fast paths must equal reference paths.** `fastStrengthRatio` and `strengthRatioPoint` have reference twins (`…Ref`), and the validator checks 6,000 random points for exact equality. Keep it that way when optimizing.
- **Built files:**
  - After any change under `ui/src/`, run `python3 ui/build.py`. It writes `ui/crago-cla.html`, `docs/index.html` and `docs/sw.js`; commit them.
  - Two open PRs that both touch these files conflict; rebuild after merging the first.
- **MATLAB:** `matlab/design_project/` mirrors the ply-map path. If the math changes, update it, run `design_project_main` (MATLAB or Octave), and run `examples/design_project/report/compare_matlab.py`.
- **Tests:** `pytest -q` (about 206 tests) runs in CI on every PR.
- **The repository is public.** Keep personal IDs and anything private out of it (see `report/author.local.json`).
- **Git:**
  - Work on a branch (a separate `git worktree` per task works well) and open a PR into `main`.
  - Commits made by Claude end with the `Co-Authored-By` and `Claude-Session` lines used in the history.
  - Push only when asked.

## Where things are

| Path | What |
|---|---|
| `layuplab/` | Python reference engine and CLI (`crago-cla`): CLT, failure, tube, ply map, shell FE, CAD sections |
| `ui/src/engine.js` | JavaScript engine (main), cross-validated against Python |
| `ui/src/fem.js` | JavaScript shell FE (runs in a Web Worker in the app) |
| `ui/src/app.js`, `ui/src/styles.css` | The app; `ui/build.py` bundles it into one HTML file |
| `matlab/design_project/` | Stand-alone MATLAB/Octave implementation of the ply-map design path |
| `matlab/*.m` | MATLAB helpers that pull the latest app from GitHub |
| `examples/design_project/` | The design project: designs, notes, report pipeline, README |
| `tests/` | Python tests |
| `ui/tests/` | Reference generators and the JavaScript validators |
