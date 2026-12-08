# Crago's CLA (Composite Layer Analysis) roadmap (≈ 2 months)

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

## Phase 0.3: Materials ✅ (done)
- [x] Shared material library (`layuplab/data/materials.json`): AE project AS4/3501-6 tape and cloth, plus carbon, glass and aramid tapes and fabrics (14 entries, sources recorded per entry)
- [x] Material records in SI or US units, read and written by both the CLI and the app; user material folders for the CLI; "My materials" with import/export in the app
- [x] Per-ply material tags (`[45@B/0_3/90]s`) for tape/cloth hybrids, each material with its own ply thickness
- [x] Full property entry in the app (stiffness, strengths, strain allowables, CTE, CME, thickness, density)
- [x] Woven-fabric plies: warp/fill failure labels, weave drawn in the ply stack, fabric counted toward both directions in the 10% rule

## Phase 0.4: Crago's CLA, homework coverage and results export ✅ (done)
- [x] Renamed the app to Crago's CLA (Python package still `layuplab`; CLI also `crago-cla`)
- [x] Notation: leading multipliers `2(45,0,-45)`, odd symmetric `os`, outer parentheses; shortest-code shorthand and 0/±45/90 family for any ply list
- [x] AS4/3501-6 tape at −65 °F, RT and 250 °F dry; course CTE (α₁ = 0.4, α₂ = 15 µε/°F)
- [x] Tools: micromechanics with Vf sensitivity, [Q̄] at any angle with orientation errors, stacking-order search for a D term, lightest-layup search (exhaustive; exact fast screen in the browser)
- [x] Results workbook (Excel, 9 sheets, named ABD ranges) and MATLAB/Octave script, one consistent unit set
- [x] Homework problems in the Example menu; homework regression tests

## Design project: AS4/3501-6 cantilever tube (due 2026-12-10; see `examples/design_project/README.md`)
- [x] Tube module: running loads around the circumference of the 8 in OD × 36 in tube from torsion, axial load and tip bending; first-ply failure at every station; EA, EI, GJ, tip deflection and twist; thinnest wall (v0.5)
- [x] NASTRAN/PATRAN-style .f06 output for a laminate and for every tube station (v0.5)
- [x] Hand-calculation document for the design project (Claude doc; exported to `examples/design_project/notes/`)
- [x] Design criterion with residual stress: mixed tape/cloth walls; both criterion families reported (30-ply Hashin/max, 36-ply Tsai)
- [x] Shell buckling of the tube (Donnell axial, NASA SP-8007 knockdowns and torsion formula, interaction R_c + R_s² = 1); confirm the knockdowns against the class's method
- [x] Rigid-clamp root edge: edge shear Qx(0) and the interlaminar shear it drives
- [x] Tape and cloth plies in the tube tool, the tube command (`--mat`) and the shell tube model (one MAT8 per material)
- [x] Region sizing and ply drops: ply map on the flattened tube, drop tables, critical border sketches (`examples/design_project/`)
- [ ] Multi-region laminate table (HW7 style): guide laminate, ply drops between regions, family targets with tolerances, border checks
- [x] Mass and margin summary for the write-up (final report, `examples/design_project/report/`)
- [ ] .f06 from the Python CLI (the browser app writes it now)
- [ ] Confirm the cloth ply thickness (0.0077 in assumed) and densities with the course data

## Phase 1 (weeks 1–2): Match the course and your own data
- [ ] Reconcile the remaining conventions with the AE 709 failure-analysis homework (Tsai–Wu F12, degradation factors used in class).
- [ ] Reproduce 3–5 graded homework problems exactly; add them as regression tests (`tests/test_homework.py`).
- [ ] Add the remaining homework materials (send the property sheets) and the DBF team's real materials: 3K 2×2 twill carbon/epoxy wet layup and 6781 S2-glass. The woven-ply model now exists; resin datasheet properties can go through `micromechanics.py`.
- [ ] Cross-check the IM7/8552 entry against NCAMP B-basis data.

## Phase 2 (weeks 3–4): Better physics
- [ ] In-situ transverse and shear strengths (thin embedded plies are stronger), which fixes the over-predicted cure-stress penalty
- [ ] Puck and LaRC03/04 criteria (fracture-plane angle for matrix compression)
- [ ] Partial-degradation and Camanho–Matthews style degradation options; compare against total discount
- [ ] Fabric-specific degradation (a warp or fill failure keeps the other direction), instead of the tape ply-discount rules
- [ ] Temperature-dependent properties (hot/wet allowables)
- [ ] Simply-supported plate bending and buckling from D (Navier series), since composite panels usually buckle before material failure
- [ ] Interlaminar stress estimate at free edges (approximate) to back the delamination heuristic with numbers

## Phase 3 (weeks 5–6): Usability
- [x] ~~Web UI~~ (done in v0.2 as a static single-file app; host it on GitHub Pages for a shareable portfolio link)
- [x] Formal drawing-sheet interface (v0.8): section view with fiber-angle hatching, title block, revision-style event table, drafting-scale load slider; settings for theme, density, number format, plot style, layout and material colors
- [x] Brand identity (v0.9): face mark ([+45/90/−45/0]s laminate in profile) for the app icon, top bar, title block and favicon; C·L·A contour monogram for the startup screen; interface icons; all drawn by `ui/brand.py`
- [ ] Hot/wet knockdowns of matrix-dominated properties (from the Environmental Effects notes)
- [ ] Ply-drop / tapered-region analysis (Global Laminate Design notes)
- [ ] Batch mode: CSV of load cases → summary table of margins (envelope of all cases)
- [x] CAD groundwork (v0.6): STL import, beam-axis detection, slicing into sections, wall mid-line and thickness, thin-walled section properties, general single-cell closed-section running loads and wall checks (CLI `section`)
- [x] CAD import in the app (v0.7): STL, STEP and IGES (OpenCascade WebAssembly, occt-import-js), sections shaded by R, a 3-D section view, a section .f06; STEP/IGES in the Python CLI through Node.js
- [ ] Multi-cell and open sections; regions with different laminates (modulus-weighted section properties)
- [x] Shell FE from PATRAN/NASTRAN decks (v0.10): .bdf reader, MITC4/MITC3 laminated shells, RBE2/RBE3, angled and distributed loads, subcases, every-ply checks, 3-D view in the app, .f06 out; Python and browser solvers cross-validated
- [x] Changed-value highlighting for iterations: after an edit, every result that changed (tables, key figures, tool and FE results, the layup summary) flashes and keeps a "Previous: …" tooltip; tab switches show changes since last viewed; display-only actions never flash; setting to turn it off
- [ ] Read element forces back from a NASTRAN .f06 for ply checks (for models solved in NASTRAN itself)
- [ ] **Layer bonding graph (next):** visualize the ply drop-off (layer shortening) sequence and how laminates bond into built-up sections: I and L beams, spar caps, webs and flanges (plies running through, web plies turning into flanges, back-to-back halves, cap plies, the radius filler)
- [ ] Layup optimizer: minimum plies for given N/M with design rules (symmetric, balanced, ≥10 % per direction, no more than 4 adjacent same-angle plies)

## Distribution ✅ (v0.10)
- [x] Installable web app on GitHub Pages: manifest, service worker, offline use, app icons (turn on Pages: Settings › Pages › main /docs)
- [x] Desktop app (Tauri 2) for Windows, macOS and Linux from the same page: native save dialog, web links in the browser, OpenCascade bundled for offline STEP import
- [x] Release workflow: a version tag builds every installer into a draft GitHub release; PRs and manual runs build test installers
- [x] About box with the version, the engineering disclaimer, privacy note and licenses; THIRD_PARTY_NOTICES.md; IBM Plex subset renamed CLA Sans as the OFL requires
- [x] PUBLISHING.md: a plain-language guide to releases, code signing, updates, versioning and licenses; scripts/bump_version.py
- [ ] Code signing (Apple Developer ID and notarization; Azure Artifact Signing for Windows) when other people rely on the app
- [ ] Auto-update through the Tauri updater
- [ ] Open .bdf and saved-analysis files by double-clicking them (file associations)

## Phase 4 (weeks 7–8): Verification and presentation
- [ ] Benchmark against an independent tool (e.g., eLamX², ANSYS ACP or a hand-checked spreadsheet) for 3 layups; document the differences
- [ ] GitHub repository with CI (pytest on push), a README with an animated report preview, and docs
- [ ] Write-up: "Building a composite analysis tool with AI pair-programming": prompting strategy, how outputs were verified, and errors caught (from `PROMPTS.md`)
- [ ] Resume bullets and a portfolio page
