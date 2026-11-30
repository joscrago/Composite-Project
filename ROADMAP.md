# LayupLab roadmap (≈ 2 months)

Each phase ends with something demonstrable: a passing test suite, a report, or a screenshot for the README.

## Phase 0: Core engine ✅ (v0.1, done)
- [x] Layup parser for standard notation (±θ, subscripts, groups, s, mid-plane bar)
- [x] Lamina Q/S, transformations, Q̄, ABD, engineering and flexural constants, coupling flags
- [x] Thermal and moisture: Nᵀ/Mᵀ, laminate CTE, warping, residual ply stresses
- [x] Five failure criteria with mode identification; strength ratio that keeps residual stress fixed
- [x] Progressive ply-discount failure with cascade detection and secondary-effect reporting
- [x] FPF and ultimate envelopes, HTML/JSON/console reports, CLI, 92 tests

## Phase 0.2: Browser app and course alignment ✅ (done)
- [x] Single-file offline web UI: exploded ply stack, load slider replaying the cascade, 7 result tabs, SI/US units, shareable links, JSON/CSV/PDF export
- [x] JavaScript engine cross-validated against Python (3,781 checks)
- [x] Course notes reviewed (macromechanics, failure, environmental, interlaminar, global design, joints). Confirmed z/ply-numbering convention; switched to [A]⁻¹ constants; added course laminate taxonomy
- [x] Interlaminar shear from Qx/Qy (course derivation) and free-edge σz sign indicator
- [x] Design-guideline checks (symmetry, balance, 10% rule, blocking, 0/90 jumps, D16/D26, bolted-joint 40/50/10)

## Phase 1 (weeks 1–2): Match the course and your own data
- [ ] Reconcile the remaining conventions with the AE 709 failure-analysis homework (Tsai–Wu F12, degradation factors used in class).
- [ ] Reproduce 3–5 graded homework problems exactly; add them as regression tests (`tests/test_homework.py`).
- [ ] Add the DBF team's real materials: 3K 2×2 twill carbon/epoxy wet layup and 6781 S2-glass. Use a woven-ply model (E₁ ≈ E₂) and resin datasheet properties through `micromechanics.py`.
- [ ] Cross-check the IM7/8552 entry against NCAMP B-basis data.

## Phase 2 (weeks 3–4): Better physics
- [ ] In-situ transverse and shear strengths (thin embedded plies are stronger), which fixes the over-predicted cure-stress penalty
- [ ] Puck and LaRC03/04 criteria (fracture-plane angle for matrix compression)
- [ ] Partial-degradation and Camanho–Matthews style degradation options; compare against total discount
- [ ] Temperature-dependent properties (hot/wet allowables)
- [ ] Simply-supported plate bending and buckling from D (Navier series), since composite panels usually buckle before material failure
- [ ] Interlaminar stress estimate at free edges (approximate) to back the delamination heuristic with numbers

## Phase 3 (weeks 5–6): Usability
- [x] ~~Web UI~~ (done in v0.2 as a static single-file app; host it on GitHub Pages for a shareable portfolio link)
- [ ] Hot/wet knockdowns of matrix-dominated properties (from the Environmental Effects notes)
- [ ] Ply-drop / tapered-region analysis (Global Laminate Design notes)
- [ ] Batch mode: CSV of load cases → summary table of margins (envelope of all cases)
- [ ] Layup optimizer: minimum plies for given N/M with design rules (symmetric, balanced, ≥10 % per direction, no more than 4 adjacent same-angle plies)

## Phase 4 (weeks 7–8): Verification and presentation
- [ ] Benchmark against an independent tool (e.g., eLamX², ANSYS ACP or a hand-checked spreadsheet) for 3 layups; document the differences
- [ ] GitHub repository with CI (pytest on push), a README with an animated report preview, and docs
- [ ] Write-up: "Building a composite analysis tool with AI pair-programming": prompting strategy, how outputs were verified, and errors caught (from `PROMPTS.md`)
- [ ] Resume bullets and a portfolio page
