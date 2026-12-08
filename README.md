<p><img src="docs/brand/face-mark.svg" width="96" height="96" alt="Crago's CLA mark: a laminate cross-section whose edge is a face in profile"></p>

# Crago's CLA: Composite Layer Analysis

**Composite laminate analysis by Josh Crago: Classical Laminate Theory, hygrothermal residual stress, five ply failure criteria, and progressive failure with cascade detection, in Python and in a single-file browser app.**

The Python package is still imported as `layuplab` (the project's working name). The command-line tool answers to `crago-cla`, and to the earlier names `crago-cls` and `layuplab`.

Give it a stacking sequence in standard notation (`[0/±45/90]s`, `[2(45,0,-45),90_2]s`, `[-/+45, 90, +/-45, 0]os` …), one or more ply materials, loads and a temperature change. Tape and cloth can be mixed in one laminate by tagging plies: `[45@B/0_3/90]s`. It returns:

* lamina and laminate properties: Q, Q̄, ABD, engineering and flexural constants, CTE, coupling flags
* thermal residual stresses from cure cool-down
* ply-by-ply stresses and strains in laminate and material axes
* first-ply failure load and **failure mode** under max stress, max strain, Tsai–Hill, Tsai–Wu and Hashin
* a **progressive failure sequence** up to collapse: every ply failure, whether it came from a load increase or a **cascade** (load redistribution at constant load), and the **secondary effects** of each event
* an HTML report with plots, plus JSON output
* the **shorthand** of any expanded ply list and its **laminate family** (0/±45/90 percentages)
* **tools** for the rest of the coursework: micromechanics (rule of mixtures, inverse rule of mixtures, Halpin–Tsai, with a fiber-volume sensitivity), [Q̄] at any angle with orientation errors, the stacking order that maximizes or minimizes a bending stiffness, and the lightest layup that carries a load
* a **thin-walled tube check** for the design project: running loads from torque, axial load and a tip load around the circumference of a cantilevered tube, first-ply failure at every station, the critical point, section stiffness, tip deflection and twist, **buckling** (orthotropic Donnell axial buckling, NASA SP-8007 knockdowns and torsion formula), the interlaminar shear a rigid root clamp drives, and the thinnest wall that carries the loads. Tape and cloth plies mix in the wall like everywhere else (`--mat C="as4 cloth"`)
* a **NASTRAN/PATRAN-style `.f06`** for a laminate or for every station of the tube: bulk data echo (MAT8, PCOMP), the equivalent PSHELL/MAT2, element forces, layered-composite stresses and strains, failure indices and strength ratios
* a **results workbook** (Excel) and a **MATLAB/Octave script** holding ABD, its inverse, Q, Q̄, ply z-coordinates, ply stresses and strains, failure results and the stiffness after every failure event, all in one consistent unit set
* a **material library** of 16 tapes and fabrics (the course AS4/3501-6 tape at −65 °F, RT and 250 °F dry, and the cloth, plus common carbon, glass and aramid systems), and your own materials entered by hand or loaded from JSON files
* **laminated shell finite elements from PATRAN or NASTRAN**: read a `.bdf` deck (CQUAD4/CTRIA3, PCOMP/PSHELL, MAT8/MAT1, point loads, pressure including angled pressure, gravity, SPCs, RBE2/RBE3, temperatures, subcases), solve it, and check every ply of every element, with a 3-D view in the app and a `.f06` out
* a **browser app** (`ui/crago-cla.html`): one self-contained file that runs offline. It has a drawing-sheet interface with a laminate section view (or an exploded isometric stack), a load-path scale that replays the failure cascade, a title block, seven result sheets and a Tools sheet, and settings for theme, density, number format, plot style, layout and material colors

### Browser app, web app and desktop app

Open `ui/crago-cla.html` in any browser; nothing to install. The same page is built to `docs/` for GitHub Pages (**Settings → Pages → Deploy from a branch → `main` / `docs`**), where it is an installable web app that also works offline: https://joscrago.github.io/Composite-Project/. A desktop app for Windows, macOS and Linux (built with Tauri from the same page) is attached to each [release](https://github.com/joscrago/Composite-Project/releases). `PUBLISHING.md` explains all three and how to make a release. Click the face mark at the top left for the About box (version, licenses, the engineering disclaimer). You can type a layup or build it with the ply buttons, choose materials, and set loads and temperatures. Results update as you type. It opens on the AS4/3501-6 tape at its 0.0052 in reference ply thickness, in US units.

**Interface.** The app is laid out like an engineering drawing:
- **Panels.** Neutral grey input panels sit around white drawing sheets. Each input panel can be collapsed, and the panel column can be dragged wider, moved to the right or hidden.
- **Section view.** The laminate is drawn as a section through its thickness, to scale. Hatching shows each ply's fiber angle, with dots for 90° fibers seen end-on. Matrix cracks and fiber breaks are marked in red. The section also has a thickness dimension and a dash-dot mid-plane line. An exploded isometric stack is one click away.
- **Notes column.** Next to the drawing are the load factor, a table of failure events in the style of a revision block (each event marked with a numbered delta), and the load-path slider drawn as a drafting scale.
- **Title block.** It carries the mark and records the laminate, materials, criterion, ΔT, ply count, thickness, load factor, units, date and version. Printing always produces the light drawing sheet.
- **Changed values.** After any edit (a load, a temperature, the layup, a tool input), every result whose value changed gets a short highlighter mark that fades, and hovering it shows the previous value until the next edit. Switching to another tab after an edit marks what changed there since you last looked; changing units or number format, scrubbing the load path or replaying the cascade marks nothing. Settings → Numbers → Changed values turns it off.
- **Startup screen.** While the app loads, the C·L·A monogram draws itself in on a graphite screen. A click or any key skips it, and Settings → Startup screen turns it off.

**Settings** (saved in the browser):
- **Appearance:** light or dark theme, a white or blueprint drawing sheet, comfortable or compact density, three text sizes, and the startup screen on or off.
- **Numbers:** significant figures (auto or 3–6) and notation (auto, fixed, scientific or engineering).
- **Ply colors:** hatching only, by fiber angle, or by material. Material colors are editable, also from the swatch on each material row.
- **Charts:** colored or black dashed lines, line weight, and grid on or off.
- **Layout:** which ply drawing shows by default, whether the properties strip and title block are shown, and the input panel's side and width.

The color palettes pass colorblind-separation checks in both themes. Interface type is CLA Sans (a subset of IBM Plex Sans and Plex Sans Condensed, renamed as the font license requires); the wordmark is Red Hat Display and Red Hat Text, and the startup screen is set in Bodoni Moda. All are under the SIL Open Font License (`ui/fonts/OFL-*.txt`) and embedded, so the file still works offline.

**Materials panel.** Each material row (A–D) has a library picker, a ply-thickness box and an **Edit properties** dialog for every lamina property: stiffness, strengths, optional strain allowables, CTE, CME, ply thickness and density, in SI or US units. Plies without a tag use material A. To mix materials, add a row and tag its plies (`45@B`, `±45@B`, `(0/90)_2@C`), or select the row and use the ply buttons. Changes to a library material are stored as edits on top of it. **Save to My materials** keeps a material in this browser, **Export** writes it as a JSON file, and **Import material file** loads JSON files from someone else or from the Python CLI. Copied links include any custom materials, so they open the same analysis on another computer. Woven-fabric plies are drawn with a weave and report failure as warp or fill instead of fiber or matrix.

| Tab | What it shows |
|---|---|
| Failure sequence | Load–strain curve with every event. Each event's secondary effects: redistribution to the surviving plies, new coupling, delamination-prone interfaces, stiffness and CTE after the event |
| Ply stresses | Through-thickness σ₁/σ₂/τ₁₂ (or σx/σy/τxy) with residual stress shown separately, either intact at the applied load or damaged at the slider load. Ply table with FI, R and mode |
| Properties | Laminate constants, laminate type in the course terminology, polar E(φ)/G(φ), [A] [B] [D], [Q], [Q̄] per angle, Nᵀ/Mᵀ |
| Criteria | First-ply failure under all five criteria, plus a strength-ratio map for every ply × criterion |
| Envelope | FPF, ultimate, and no-residual-stress envelopes in Nx–Ny, Nx–Nxy or Ny–Nxy |
| Interlaminar | τxz/τyz through the thickness from Qx/Qy, and the free-edge σz sign at each interface (Pagano–Pipes) |
| Design checks | Symmetry, balance, 10% rule, ply blocking, outer ±45, 0/90 jumps, D16/D26, and bolted-joint 40/50/10 guidance |
| Tools | Thin-walled tube under T, P and V (design project defaults), with a tube `.f06` and a thinnest-wall search; CAD part import (STL, STEP, IGES) with a wall check at every section (see [CAD import](#cad-import)); micromechanics with a Vf ± spread table (and "make a material" from the estimate); [Q] and [Q̄] at any list of angles with ply CTE and orientation-error tables; stacking-order search for D11…D66 or \|D16\| + \|D26\|; lightest-layup search for the sidebar loads, criterion and temperatures |

The Example menu has the course homework problems ready to open: the `[0/±45/±22.5/90]s` laminate under Nx and Mx, the −65 °F and 250 °F cases with 350 °F cure residual stress, and `[45,-45,0,90]os` under combined load.

**NASTRAN-style output.** Export → *NASTRAN-style output (.f06)* writes the current laminate as one QUAD4 "element", and *Download tube .f06* in the Tools tab writes one element per station around the tube (element 1001 is θ = 0°, the top). The file follows MSC Nastran's layout: page headers with carriage control, a sorted bulk data echo of MAT8 and PCOMP cards in small-field format, the equivalent PSHELL with membrane (A/t), bending (12D/t³) and coupling (B/t²) MAT2 entries, element forces, stresses and strains in layered composite elements at each ply mid-plane, failure indices (FP), strength ratios with margins, and the progressive ply-failure sequence. It is a classical-laminate-theory result in Nastran's format, not a finite-element solution; ply 1 sits at Z0 = −t/2 as in a PCOMP.

**Results workbook.** Export → *Results workbook (Excel)* writes nine sheets: Summary, Plies (t and z), Materials, Q and Qbar, ABD (with named ranges `A_matrix`, `B_matrix`, `D_matrix`, `ABD`, `abd`), Constants, Response (top/mid/bottom of every ply, applied and residual), Failure, and Progressive ([A], [B], [D] after each event). Every number is full double precision in one consistent unit set (SI: N, mm, MPa, °C; US: lbf, in, psi, °F), so `A = ΣQ̄·t` and `{ε⁰; κ} = [abd]{N; M}` hold without unit conversion. *MATLAB / Octave script* writes the same values into a struct named `cls`.

Other features: SI/US units, a "Copy link" that encodes the whole analysis in the URL, and export to Excel, MATLAB, JSON, CSV or a printed/PDF report. The browser engine (`ui/src/engine.js`) is a dependency-free port of the Python package, and `ui/src/xlsx.js` writes the workbook without any library. The engine is cross-validated against Python by `ui/tests/validate_engine.js`: 19,556 checks over 13 analysis cases (three of them mixed tape/cloth), every library material, every progressive-failure event, the notation, micromechanics, stacking-order and lightest-layup tools, the tube (with buckling and the root edge, three tubes of them tape/cloth), and the CAD pipeline (`ui/src/cad.js`). Rebuild after editing `ui/src/` with `python ui/build.py`.

### Python package and CLI

```bash
pip install -e .
layuplab analyze "[0/±45/90]s" -m T300/5208 --Nx 150 --Ny 50 --dT -156 --html report.html

# AE project materials, US units, cloth on the ±45 plies (tag B), tape everywhere else (A)
layuplab analyze "[45@B/0_3/45@B/90]s" -m "as4 tape" --mat B="as4 cloth" --units US --Nx 300 --Nxy 120 --dT 0 -c max_strain

layuplab materials                                    # library + your own folders, grouped by type
layuplab materials --show "as4 tape" --units US > materials/my_tape.json   # template to edit

# homework tools (crago-cla is the same program)
crago-cla parse "[45,-45,0,0,-45,45,90,45,-45,0,0,-45,45]"     # -> [±45/0_2/∓45/90]os, family 30.8/61.5/7.7 %
crago-cla micro --Ef 40 --Gf 8 --nuf 0.35 --Em 0.5 --Gm 0.2 --num 0.3 --Vf 0.55 --spread 0.05
crago-cla qbar -m "as4 tape" --angles 0,45,-45,90 --errors 1.5,3,4.5 --units US
crago-cla order "[0/45/-45/90/22.5/-22.5]s" -m "as4 tape" --term D66 --units US      # -> [±45/±22.5/0/90]s
crago-cla lightest -m "as4 tape" --Nx 100 --Ny -50 --Mx 25 -c max_strain --units US --rule10   # -> [0/±45/90]os

# design project tube: 8 in OD x 36 in, T = 275,000 in-lb, P = 65,000 lb, V = 8,000 lb at the tip
crago-cla tube "[±45/0_4/90/0_2/±45/0_2]s" -m "as4 tape" --OD 8 --L 36 --T 275000 --P 65000 --V 8000 --units US -c max_strain
crago-cla tube -m "as4 tape" --OD 8 --L 36 --T 275000 --P 65000 --V 8000 --units US -c max_strain --lightest --rule10
# a tape/cloth wall: 0° tape, cloth tagged @C at 0/90 and at ±45
crago-cla tube "[0_4@C/45@C/0/45@C/0_4/45@C/0_2]s" -m "as4 tape" --mat C="as4 cloth" --OD 8 --L 36 --T 275000 --P 65000 --V 8000 --units US --dT -280
```

**Tube model.** Mid-surface radius R = OD/2 − h/2; bending moment M(x) = V(L − x); Nx(θ) = P/2πR + M cos θ/πR²; Nxy(θ) = T/2πR² + V sin θ/πR; Ny = 0. θ is measured from the top (the tension side for a downward tip load), laminate x is the tube axis and ply 1 is the outer surface. EA = Ex·h·2πR, EI = Ex·h·πR³, GJ = Gxy·h·2πR³, tip deflection V L³/3EI + V L/(Gxy·h·πR), tip twist T L/GJ.

**Tube buckling** (hand method, B = 0 and D16 = D26 = 0 assumed). Axial: the orthotropic Donnell load Ncr = min over m, n of [D11α⁴ + 2(D12 + 2D66)α²β² + D22β⁴ + α⁴/(R²(a22α⁴ + (2a12 + a66)α²β² + a11β⁴))]/α² with α = mπ/L, β = n/R and a = A⁻¹. NASA SP-8007 knockdowns: φ = √(R/t_eq)/29.8 with t_eq = (D11D22/A11A22)^¼, γ = 1 − 0.901(1 − e^−φ) for axial load and 1 − 0.731(1 − e^−φ) for bending. Torsion: SP-8007's moderate-length formula T_cr = 21.75 D22^⅝ (1/a11)^⅜ R^5/4 / L^½ with γ = 0.67. Interaction R_c + R_s² = 1; the reported load factor λ solves λR_c + (λR_s)² = 1, once with the largest shear (the side of the tube, conservative) and once with the torsion-only shear at the compression point. Check the knockdowns against the class's method.

**Root edge.** A rigid clamp holds the wall's radius while the wall away from it changes radius by w∞ = εy R. Over a length π/β, with β⁴ = 1/(4R²D11a22), this bends the wall with Mx(0) = 2β²D11|w∞| and Qx(0) = 4β³D11|w∞|. Qx drives the interlaminar shear τxz (course notes), checked against S13 = S12 of each ply. Fixture flexibility and non-circular sections are not included.

**Lightest-layup search.** Every symmetric layup (optionally balanced, optionally with a 0° or 90° mid-plane ply, optionally meeting the 10% rule) is enumerated in order of ply count until one reaches the required first-ply failure factor. With no moments the stacking order cannot change R, so only ply counts per angle are searched; with no shear or twist load, mirror-image layups are evaluated once. The browser screens candidates with an exact closed-form first-failure solver (each failure index is a polynomial of degree ≤ 2 in the load factor between sign changes) and confirms the winners with the standard solver, so the R shown matches the analysis tabs.

```
Progressive failure:
   1. R=   0.336  plies [4, 5] (90°)  Matrix tension  [load increase]  Ex->97%
   2. R=  0.4261  plies [2, 3, 6, 7] (±45°)  Matrix tension  [load increase]  Ex->89%
   3. R=  0.8195  plies [1, 8] (0°)  Matrix tension  [load increase]  Ex->100%
   4. R=    3.75  plies [1, 8] (0°)  Fiber tension  [load increase]  Ex->25%
   5. R=    3.75  plies [2, 3, 6, 7] (±45°)  Fiber tension  [cascade]  Ex->0%
  FPF R = 0.336   ultimate R = 3.75
```

`R` is the factor on the applied mechanical load at which each event happens. The thermal residual stress is held constant, so `R < 1` means the applied load already does it. Margin of safety = R − 1.

---

## CAD import

NX `.prt` and SolidWorks `.sldprt` are proprietary formats that need the vendors' own kernels, so the import uses the neutral formats every CAD program exports: **STL, STEP and IGES**. STL needs nothing. STEP, IGES and BREP go through [OpenCascade](https://dev.opencascade.org) in its WebAssembly build, [occt-import-js](https://github.com/kovacsv/occt-import-js) (LGPL-2.1), which tessellates the B-rep into the same triangle mesh and converts the file's units to millimetres.

**In the app** (Tools tab, *CAD part*): choose a file, or one of the two sample parts. Then set the STL units, the beam axis and which end is the root, and the tip loads. The app cuts the part at the stations you list and checks the current laminate all the way round every section with the sidebar criterion and temperatures. It shows:
- a table of section properties and the lowest R at each station
- the selected section, shaded by R, with the critical point marked
- a 3-D view of the sections along the part
- a `.f06` download for the selected section
- the part as STL (so a STEP file becomes an STL in millimetres)

OpenCascade is about 8 MB, so it is not built into the single-file app: the first STEP or IGES file loads it from the jsDelivr CDN, which needs an internet connection.

**From Python:**

```bash
# STL: say what units the CAD export used
crago-cla section part.stl --units US --layup "[±45/0_4/90/0_2/±45/0_2]s" -m "as4 tape" --P 65000 --T 275000 --Fw -8000 -c max_strain
# STEP / IGES: needs Node.js and, once,  npm install occt-import-js
crago-cla section part.step --units US --stations 0,0.5,1 --layup "[(0/±45/90)_2/(0/±45)_2/0_4]s" -m "as4 tape" --P 65000 --T 275000 --Fw -8000
```

`layuplab/cad.py` (mirrored by `ui/src/cad.js`):
1. `read_cad` reads STL directly, or STEP/IGES/BREP through occt-import-js under Node.js, and welds the vertices.
2. `principal_axis` finds the beam axis (largest spread of the geometry); a CAD axis can be chosen instead.
3. `slice_mesh` cuts the part with planes along that axis and chains the cuts into closed loops.
4. `wall_from_loops` turns each cut into a wall mid-line:
   * from two nested loops for a solid wall, which also gives the local thickness
   * from one loop for a surface model
5. `ThinWallSection` computes thin-walled section properties: centroid, I<sub>uu</sub>, I<sub>ww</sub>, I<sub>uw</sub>, enclosed area, J.
6. `section_running_loads` and `check_section`: a general single-cell closed-section solver gives Nx(s) and Nxy(s) around any closed shape from N, both bending moments, both shears and the torque, and the laminate is checked at every point. For a circle it reproduces the tube module exactly. Box sections match the closed-form bending, Bredt torsion and web shear flows.

Conventions: the part is a cantilever fixed at the root, loaded at the tip. Section axis w is the CAD +Z direction (or +Y when the beam runs along Z), u = w × axis, and s runs counter-clockwise seen from the tip. Ply 1 is the outer surface. Cuts at the end faces are moved 0.1% of the length inside the part.

Planned next:
- multi-cell and open sections
- regions with different laminates (modulus-weighted sections)
- a NASTRAN round trip: write PCOMP/MAT8 cards for PATRAN, then read element forces back from the `.f06` for ply checks

### MATLAB: a copy that updates itself

`matlab/` has a few functions that keep a copy of this repository up to date from GitHub, using MATLAB's built-in Git (R2023b or later). Paste this into the Command Window once:

```matlab
repo = gitclone("https://github.com/joscrago/Composite-Project.git", fullfile(userpath, "Composite-Project"));
addpath(fullfile(repo.WorkingFolder, "matlab")); cla_install
```

From then on MATLAB pulls the latest version each time it starts and prints a line when something new arrived. `cla_update` updates on demand, `cla_app` opens the app from your copy, and `cla_install(Remove=true)` undoes the setup. Local edits inside the repository are never overwritten: the update is skipped and the files are listed. See [matlab/README.md](matlab/README.md).

**Picking up work?** `WORKPLAN.md` lists the priorities, the open tasks with their context, and the rules that keep the
engines in agreement. The design project (designs, notes, numbers and the report pipeline) is in
`examples/design_project/README.md`.

## Ply drops on the flattened tube

The **Ply drops on the flattened tube** tool (Tools tab, after the tube check) draws the tube as a flat rectangle,
x along the length and θ around, over the strength map of the chosen load case and criterion. Each ply that does
not cover the whole tube is a rectangle you can drag; R, buckling and weight update as you edit. The same model is
in Python (`layuplab/plymap.py`) and on the command line:

```bash
python -m layuplab.cli plymap examples/design_project/plymap_c30.json --case all
```

- **Running loads:** thin-walled beam theory with a wall that varies around and along the tube (axial stiffness
  `k = 1/a11` of each local laminate, Bredt torsion, transverse shear flow), so stiff regions attract load.
- **Buckling:** each station read two ways, the wall averaged around the tube (design value) and the weakest local
  wall as a uniform tube (lower bound).
- **Weight:** each ply's area at its own radius.
- **Design files:** `examples/design_project/plymap_*.json` hold the design-project ply solutions (torsion, axial,
  bending with drops, combined 30-ply and 36-ply walls, with and without drops).
- **MATLAB:** `matlab/design_project/` reproduces the tool from the equations (`design_project_main.m`); it agrees
  with the app to about 1e-7 in R and 1e-10 in buckling, stiffness and weight.

## Shell finite elements from PATRAN or NASTRAN

Mesh a part in PATRAN, Femap, HyperMesh or Simcenter, export the NASTRAN bulk data (`.bdf`, `.dat`, `.nas`), and Crago's CLA solves it with its own laminated shell elements and checks every ply.

**In the app** (Tools tab, *Shell model from PATRAN or NASTRAN*): open a file, or pick a sample built from the current laminate (the design-project tube with an RBE2 spider at the tip and a second, angled tip-load subcase; a pressurized plate) or the Scordelis–Lo roof benchmark. The solve runs in a background worker. You get:
- the critical element, ply, face and failure mode, and the equilibrium check (applied load against reactions)
- a 3-D view colored by strength ratio or displacement, with the deformed shape; drag to turn, click an element for its plies
- the lowest-R elements and the selected element's forces and ply stresses
- a Nastran-style `.f06` (displacements, SPC forces, element forces, layered-composite stresses with R and mode, first-ply summary) and the `.bdf`

The sidebar ΔT is applied as the **cure residual** (each ply carries its free laminate's residual stress, as in the rest of the app) or as a temperature load that the supports restrain, like a NASTRAN TEMPD. The file's own TEMP and TEMPD loads always apply. R is the factor on the mechanical loads with the thermal state held fixed.

**From Python:**

```bash
crago-cla fem model.bdf -c hashin --dT -280 --f06 model.f06     # --dT: cure residual; --dT-load: temperature load
crago-cla fem tube.bdf --write-tube --n-circ 36 --n-len 24        # write the design-project tube as a shell model
```

**What it reads:** GRID (with CP/CD coordinate systems CORD2R/C/S), CQUAD4/CQUADR, CTRIA3/CTRIAR (THETA or MCID material angle, ZOFFS), PCOMP (Z0, LAM=SYM) and PSHELL, MAT8 and MAT1, FORCE/MOMENT and FORCE1/2, MOMENT1/2, PLOAD4 (corner pressures and a direction vector for angled loads), PLOAD, PLOAD2, GRAV (with CONM2 masses), LOAD combinations, SPC/SPC1/SPCADD, enforced motion (SPC values and SPCD), RBE2, RBE3, TEMP/TEMPD, and case control SUBCASE, LOAD, SPC, TEMPERATURE, TITLE and LABEL. Small, large and free field formats, continuations and THRU all work. Other cards are listed and skipped.

**Elements** (`layuplab/fem.py`, mirrored by `ui/src/fem.js`): flat shells with six DOF per node. CQUAD4 is MITC4 (assumed transverse shear, so thin plates do not lock) with a QM6 incompatible-mode membrane; CTRIA3 is a constant-strain membrane with MITC3 shear and shear stabilization. Both use the full laminate ABD about the reference plane (offsets included), transverse shear from the plies' G13 and G23, and a Hughes–Brezzi drilling stiffness. Rigid elements are eliminated as constraint equations, so reactions pass through them. Python uses a sparse direct solver; the browser uses a skyline LDLᵀ factorization in reverse Cuthill–McKee order, factored once per support set.

## What it solves: the analysis chain

| # | Tool | What is computed | Module |
|---|------|------------------|--------|
| 1 | Layup parser | Standard orientation code → ply list. Handles `±θ`/`∓θ` (or `+/-`, `-/+`), commas or slashes, `_n` or `₂` subscripts, `( )` groups and leading multipliers `2(45,0,-45)`, `s`, `ns`, odd symmetric `os` or mid-plane bar `90bar` / `9̄0`, `T`, and material tags `@B` on a ply, pair or group. The reverse direction gives the shortest standard code for any expanded list (dynamic programming over runs, ±θ pairs and repeated blocks) and the 0/±45/90 family | `layup.py` |
| 2 | Lamina | Q, S, E₁…G₁₂, strain allowables, CTE α, moisture β; UD tape or woven fabric; library, JSON files and SI/US records | `materials.py` |
| 3 | Micromechanics | Fiber + resin + Vf → lamina via rule of mixtures, Halpin–Tsai and Schapery CTE; side-by-side rule of mixtures / inverse rule / Halpin–Tsai estimates with Vf sensitivity | `micromechanics.py` |
| 4 | Transformation | T<sub>σ</sub>, T<sub>ε</sub> (engineering shear), Q̄(θ), α<sub>xy</sub>(θ) | `clt.py` |
| 5 | Laminate stiffness | A, B, D, inverse abd, in-plane E<sub>x</sub>, E<sub>y</sub>, G<sub>xy</sub>, ν<sub>xy</sub>, η coefficients, flexural constants, directional E(φ) | `clt.py` |
| 6 | Classification | Symmetric, balanced, quasi-isotropic, cross-/angle-ply; B, A16/A26 and D16/D26 coupling warnings | `clt.py` |
| 7 | Hygrothermal | Nᵀ, Mᵀ (+ moisture), laminate CTE, free thermal warping curvature, residual ply stresses | `clt.py` |
| 8 | Laminate response | ε⁰, κ under N, M, ΔT, ΔC → ply strains and stresses at top/mid/bottom, global and local axes | `clt.py` |
| 9 | Failure criteria | Max stress, max strain, Tsai–Hill, Tsai–Wu (f₁₂* adjustable), Hashin; mode = FT/FC/MT/MC/S | `failure.py` |
| 10 | Strength ratio | Smallest R with FI(σ<sub>res</sub> + Rσ<sub>mech</sub>) = 1, so residual stress is *not* scaled with load | `failure.py` |
| 11 | Progressive failure | Ply discount (matrix → E₂, G₁₂, ν₁₂; fiber → all). After each event: rebuild ABD, recompute residual stress, re-check every ply **at the same load** (cascade), then raise the load. Stops at <1 % stiffness on the load path | `analysis.py` |
| 12 | Secondary effects | Per event: stiffness retained, new laminate CTE, change in each surviving ply's reserve factor and stresses ("will cascade" flag), new B or A16 coupling from unsymmetric or unbalanced damage, delamination-prone interfaces (heuristic), physical consequence of the mode | `analysis.py`, `failure.py` |
| 13 | Interlaminar shear | τxz, τyz through the thickness from transverse shear resultants Qx, Qy, by integrating equilibrium (course notes; isotropic check 1.5 Q/t) | `clt.py` |
| 14 | Free-edge indicator | Sign and relative size of interlaminar σz at each interface from the moment of the CLT σy (or σx) above it (Pagano–Pipes) | `clt.py` |
| 15 | Envelopes | FPF and ultimate envelopes in N<sub>x</sub>–N<sub>y</sub>, with and without residual stress | `analysis.py` |
| 15a | CAD sections | STL read, beam-axis detection, plane slicing into loops, wall mid-line and thickness, thin-walled section properties, general closed-section running loads and wall checks | `cad.py` |
| 15b | Thin-walled tube | Running loads around a cantilevered circular tube from T, P and a tip load; first-ply failure at every station; section stiffness, tip deflection and twist; Donnell/SP-8007 buckling; rigid-clamp edge shear and interlaminar shear | `tube.py` |
| 16 | Design searches | Best stacking order for one D term (exhaustive over distinct orders, kept symmetric); lightest symmetric layup that carries a load case (exhaustive by ply count, 10% rule and balance optional) | `design.py` |
| 17 | Reporting | Console summary, self-contained HTML (inline SVG plots), JSON; in the app, an Excel workbook and a MATLAB script | `report.py`, `ui/src/xlsx.js` |

## Conventions and units

* **Internal units:** MPa, mm, N/mm (N), N·mm/mm (M), °C. `--units US` reads and writes ksi, Msi, in, lbf/in, in·lbf/in and °F.
* Ply angle θ goes from the x-axis to the fiber direction, counter-clockwise. Shear strain is engineering γ.
* **Ply 1 is the first ply in the notation** and sits at z = −h/2 (top, z positive downward). This matches the AE course notes ("Force and Moment Resultants" figure) and Jones.
* Laminate in-plane constants come from [A]⁻¹ and flexural constants from [D]⁻¹, so B is treated as zero, as in the course notes. Laminate CTE and the cure warping curvature use the full [ABD]⁻¹.
* ΔT = service temperature − stress-free temperature. Cooling from a 177 °C cure to 21 °C gives ΔT = −156 °C.
* Hashin matrix compression uses S<sub>T</sub> = Y<sub>c</sub>/2 unless `S23` is given. The fiber-tension shear term is off by default (Hashin–Rotem form). Set `Settings.hashin_alpha = 1` for the original 1980 form.
* Hashin on woven fabric checks warp and fill alike, because both are fiber directions (Matzenmiller, Lubliner and Taylor's fabric form, as in LS-DYNA MAT_058): tension (σ/X<sub>t</sub>)² + (τ₁₂/S)² ≥ 1, compression (σ/X<sub>c</sub>)² ≥ 1. A balanced cloth therefore gives the same R whichever way a shear load acts. In a shell model, a MAT8 with the same stiffness and strengths in both directions is read as fabric.

## Python API

```python
from layuplab.clt import Laminate
from layuplab.analysis import LoadCase, Settings, analyze
from layuplab.report import to_html

lam = Laminate.from_notation("[0/±30/±60/90]s", "IM7/8552")
res = analyze(lam, LoadCase(N=(200, 0, 60), dT=-160), Settings(criterion="tsai_wu"))
print(res.constants["Ex"], res.thermal["alpha_x"])
for e in res.progressive.events:
    print(e.step, e.load_factor, e.plies, e.mode_detail, e.trigger, e.coupling)
open("report.html", "w").write(to_html(res))
```

Mixed materials in Python: `Laminate.from_notation("[45@B/0_3/90]s", "as4 tape", materials={"B": "as4 cloth"})`. Each tagged material uses its own ply thickness; `t_ply=` overrides material A only. Custom materials can be a `Lamina(...)`, a dict, a material key, or a JSON file path. To build one from fiber and resin datasheets, use `micromechanics.lamina_from_constituents`.

## Material library

The library lives in `layuplab/data/materials.json` and is shared by the Python package and the browser app. The sheet's compressive modulus E₁c is recorded in each note but not used: CLT takes one E₁.

| Group | Key | Form | Source |
|---|---|---|---|
| Course | `AS4/3501-6 tape (AE project)` | UD, 0.0052 in | AE homework / design-project sheet (RT dry), including its strain allowables; α₁ = 0.4, α₂ = 15 µε/°F from the homework |
| Course | `AS4/3501-6 tape -65F dry (AE project)`, `AS4/3501-6 tape 250F dry (AE project)` | UD, 0.0052 in | The same sheet's −65 °F and 250 °F dry rows (aliases `as4 tape -65f`, `as4 tape 250f`) |
| Course | `AS4/3501-6 cloth (AE project)` | fabric, 0.0077 in* | AE design-project sheet (RT dry) |
| Carbon | `T300/5208`, `AS/3501` | UD | Tsai & Hahn (1980); Kaw Table 2.1 |
| Carbon | `IM7/8552` | UD | Camanho et al. (2007) typical values |
| Carbon | `Std carbon/epoxy UD`, `Std carbon/epoxy fabric` | UD, fabric | ACP Composites property table (RT dry) |
| Carbon | `HM carbon/epoxy UD`, `HM carbon/epoxy fabric` | UD, fabric | ACP Composites property table (RT dry) |
| Glass | `E-glass/epoxy` | UD | Tsai & Hahn; Kaw Table 2.1 |
| Glass | `E-glass/epoxy fabric` | fabric | ACP Composites property table |
| Glass | `S-glass/epoxy` | UD | NTNU TMM4175 typical values |
| Aramid | `Kevlar49/epoxy` | UD | Tsai & Hahn (1980) |
| Aramid | `Kevlar49/epoxy fabric` | fabric | ACP Composites property table |

\* The project sheet gives no cloth thickness. 0.0077 in is assumed from the Hexcel 3501-6 / AS4 plain-weave datasheet; change it in the app or with `--mat`. The sheet's CTE, CME and density values for both course materials are typical figures, and each record's `note` field says which.

These are typical published values for teaching and preliminary design. They are **not** design allowables.

**Your own materials.** A material file is plain JSON, in either unit system:

```json
{ "format": "layuplab-material/1", "key": "My prepreg", "category": "carbon", "form": "UD", "units": "US",
  "E1": 20.0, "E2": 1.4, "G12": 0.75, "nu12": 0.3,
  "Xt": 300, "Xc": 220, "Yt": 8, "Yc": 32, "S": 14,
  "alpha1": -0.2, "alpha2": 16, "t_ply": 0.0052 }
```

`"units": "SI"` means GPa, MPa, mm, 1e-6/°C and g/cm³. `"US"` means Msi, ksi, in, 1e-6/°F and lb/in³. Strain allowables (`e1t`, `e1c`, `e2t`, `e2c`, `g12u`) are in µε and optional: when they are missing, max strain uses strength ÷ modulus. Write compressive values as magnitudes; negative values are accepted and flipped. Optional fields are `beta1`, `beta2`, `density` and `Vf`, plus `name`, `source` and `note`. For fabric, direction 1 is warp and 2 is fill. The CLI finds files in `./materials`, `~/.layuplab/materials` and any folder in `LAYUPLAB_MATERIALS`, so `-m "My prepreg"` then works anywhere. The browser app imports and exports the same format.

## Validation

`pytest` runs 188 checks, including:

* Q and Q̄(60°) for T300/5208 match Kaw's textbook Examples 2.6/2.7.
* Off-axis modulus E<sub>x</sub>(θ) matches the closed-form transformation for θ = 0, 22.5, 30, 45, 60, 90 and −30°.
* Unidirectional laminate constants and CTE reproduce the lamina values. B for an unsymmetric [0/90] matches the closed form.
* [0/±45/90]s is detected as quasi-isotropic and its A matrix is invariant under rotation.
* Integrated ply stresses reproduce the applied N and M. Thermal residual stresses self-equilibrate.
* Uniaxial strengths and modes (Xt, Xc, Yt, Yc, S) hold for all five criteria. Off-axis Tsai–Hill and Tsai–Wu with residual stress match closed-form quadratic solutions.
* Cross-ply progressive failure: the 90° plies crack first, and the ultimate load is Xt × (0° thickness).
* Cascade detection, residual-stress-only failure, and the B coupling that appears when bending damage is unsymmetric.
* Interlaminar shear reproduces the isotropic 1.5 Q/t result from the course-notes exercise and vanishes at both faces. Free-edge σz has the classic sign for [90/0]s (tensile) versus [0/90]s (compressive).
* Material records convert exactly from the project sheet's US units and round-trip through JSON in both unit systems. The mixed tape/cloth A matrix equals the ply-by-ply sum, the sheet strain allowables (not strength ÷ modulus) drive max strain, and fabric plies report warp and fill modes.
* Homework regression tests (`tests/test_homework.py`): course notation forms; the shorthand answers to the notation problems; laminate families; micromechanics against hand calculations; the −65 °F / RT / 250 °F sheet values; Q̄(45°) and ply CTE closed forms; orientation-error symmetry; 0₄ and 90₄ constants; the D66-maximizing order checked against brute force over all 720 orders; and the lightest layup for the combined-load problem, with every smaller ply count shown to fail.
* CAD import: binary and ASCII STL read identically; a tube rotated 30° in the CAD frame gives the right axis, wall thickness (1e-4), I and J (faceting error < 0.1%); the general section solver reproduces the tube formulas; box sections match closed-form I, J, Bredt torsion and web shear flow; open meshes are detected. A true-cylinder STEP tube written in inches (`ui/tests/make_step.py`) comes back in millimetres with the right wall, I within 0.2% and R within 0.5% of the tube formulas.
* Tube running loads integrate back to the applied axial force, bending moment, torque and transverse shear; section-stiffness and tip formulas; the thinnest-wall search over many stations matches a station-by-station check. Buckling reproduces the design-project hand numbers (λ = 1.431 and 1.722 for the 36-ply candidate) and the isotropic classical load E t²/(R√(3(1 − ν²))); the root-edge check reproduces the hand Qx(0) = 350 lb/in and 1.5 Qx/h for an isotropic wall. A tape/cloth tube gives the same R for either torque direction.
* The browser engine matches Python to within 1e-7 or better in all 19,556 cross-validation checks (tube stations with buckling and the root edge, the tube's thinnest-wall search, and the CAD pipeline from STL bytes to mid-lines, section properties, running loads and R at every point of four test parts included). With occt-import-js installed, 19 more checks read the STEP test parts. Its fast first-failure screen agrees with the standard solver to 1.3e-7 (the standard solver's own precision) on 20,000 random laminates, loads and criteria.
* Shell FE: a membrane patch test on distorted quads gives exact constant strain; a cantilever and simply supported isotropic and cross-ply plates match beam and Navier solutions; thin plates do not lock; the Scordelis–Lo roof comes within 1.5% (quads) and 1.2% (triangles) of 0.3024 at 16 × 16; the design tube's running loads, tip deflection and twist match thin-wall beam theory within 1%, and an element's R equals the CLT R of its own resultants; RBE2 against RBE3, angled loads, CD systems, MCID against THETA, enforced motion, gravity with load combinations, free and restrained thermal states, the cure residual, PSHELL von Mises, and the card formats.
* The browser FE matches Python on 21 decks covering every card and option, one of them a tape/cloth tube (13,935 checks: displacements to 1e-7, forces to 1e-6, R to 2e-6, the same critical ply, face and mode).
* The exported workbook reproduces the Python A and D matrices exactly, [ABD]·[abd] = I to 4e-16, and A = ΣQ̄·t from its own Q̄ and t columns to 2e-16.

`examples/angle_survey.py` runs every ply family (0, 90, ±22.5, ±30, ±45, ±60) and the mixed layups. See `examples/angle_survey_output.md`.

## Limitations (CLT scope)

The model uses plane stress per ply and perfect bonding. Interlaminar shear comes from the Qx/Qy equilibrium integral, and the free-edge σz result is a sign-and-trend indicator, not a stress value. Delamination is flagged heuristically only. Woven fabric is modeled as an orthotropic ply (1 = warp, 2 = fill) with the same ply-discount rules as tape. Properties are linear-elastic and temperature-independent. Ply discount is a conservative engineering method: it has no in-situ strength, no damage mechanics and no nonlinear shear. With brittle-matrix data such as T300/5208 (Yt = 40 MPa), CLT predicts large cure-stress penalties on first-ply failure. In-situ strength corrections are on the roadmap.

## Brand

<p><img src="docs/brand/face-mark.svg" width="88" alt="Face mark"> &nbsp; <img src="docs/brand/cla-monogram.svg" height="88" alt="C·L·A monogram"></p>

* **Face mark** (app icon, top bar, title block, favicon). A laminate cross-section whose right edge is a face in profile. The plies are [+45/90/−45/0]s, top to bottom. The last of the 90° fiber ends, outlined, is the eye. The −45 ply shapes a smiling mouth, the 0° plies form the chin, and a subscript s closes the notation. At 40 px and below it drops to the outline, the ply lines and the eye.
* **C·L·A monogram** (startup screen). Nested hairline contours. The C is a set of failure envelopes (contours of constant strength ratio) opened at the load path. The L and A are drawn the same way, with a 16° slant to lean with the C, and the dots between the letters are the C's load point.
* **Interface icons** on the same rules: a 24 px grid, square ends, mitered corners, 45° diagonals, and ply lines and fiber-end dots. They mark the input panels and the Settings button. The rest of the set (tube, CAD, mesh, report, progressive failure, sheet theme) is ready for later features.

All of it is drawn by `ui/brand.py`, so the app, the docs and any future edit share one geometry. `python ui/brand.py` writes the SVGs in `docs/brand/`: the marks, app icons for the light, panel and blueprint themes, a favicon that follows the browser's light or dark mode, and the icons. The build injects the same marks into the app.

## Project layout

```
layuplab/   layup.py  materials.py  micromechanics.py  clt.py  failure.py  analysis.py  design.py  tube.py  cad.py  report.py  cli.py
            bdf.py (NASTRAN reader)  fem.py (shell elements, solver, ply checks)  fem_models.py (sample decks)  fem_f06.py
            data/materials.json (material library, shared with the app)
tests/      test_layup.py  test_clt.py  test_failure.py  test_progressive.py  test_materials.py  test_homework.py  test_tube.py  test_cad.py
            test_brand.py  test_fem.py  test_versions.py
ui/         crago-cla.html (built app)  build.py  brand.py (marks and icons)  src/{engine.js, fem.js, cad.js, xlsx.js, f06.js, app.js, styles.css, index.html}
            fonts/ (CLA Sans = IBM Plex subset, Red Hat Display/Text, Bodoni Moda; OFL)
            tests/{make_reference.py, validate_engine.js, make_fem_reference.py, validate_fem.js, make_step.py, fixtures/*.step}
docs/       GitHub Pages: index.html, manifest.webmanifest, sw.js (installable, offline)  icons/  brand/ (marks, app icons, favicon, icons as SVG)
src-tauri/  desktop app (Tauri): tauri.conf.json, capabilities/, src/main.rs, icons/
scripts/    bump_version.py (sets the version everywhere for a release)
matlab/     cla_install, cla_update, cla_app, cla_version (keep a copy up to date from GitHub in MATLAB)  tests/run_tests.m
examples/   angle_survey.py  configs/*.json  reports/*.html
PUBLISHING.md  THIRD_PARTY_NOTICES.md
```

## Continuous integration

`.github/workflows/tests.yml` runs on every push and pull request. It installs occt-import-js for the STEP tests, runs the Python test suite (including a check that `docs/brand/` matches `ui/brand.py`) and both Python-vs-JavaScript cross-validations (laminate engine and shell FE), then checks that the built app (`ui/crago-cla.html`, `docs/`) matches `ui/src/`.

`.github/workflows/matlab.yml` tests the MATLAB helpers with MATLAB's built-in Git (a local repository stands in for GitHub).

`.github/workflows/desktop.yml` builds the desktop installers for Windows, macOS (Apple silicon and Intel) and Linux. A version tag (`v0.10.0`) attaches them to a draft release; a pull request that touches the desktop app, or *Run workflow*, keeps them as downloadable artifacts.

## How this was built

Crago's CLA is developed by Josh Crago through structured AI pair-programming with Claude: specification → implementation → verification against closed-form and textbook results. `PROMPTS.md` logs the prompts, decisions and checks.

MIT License. Fonts and OpenCascade are under their own licenses: see `THIRD_PARTY_NOTICES.md`.
