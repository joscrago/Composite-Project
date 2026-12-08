# Design project: tailored AS4/3501-6 cantilever tube

Everything needed to check, reproduce or continue the composite-structures design project (due 10 December 2026).
The solution, the method, the numbers, the open questions, and how each deliverable was made.

## The problem

| Item | Requirement |
|---|---|
| Part | Cantilever tube, OD 8.0 in, L 36.0 in, rigid root |
| Material | AS4/3501-6 tape and woven cloth, 350 °F cure; room temperature, dry |
| Loads | Torque 275,000 in-lb (fully reversible); axial 65,000 lb (tension); tip load 8,000 lb down (root moment 288,000 in-lb) |
| Cases | Each load alone, then all three combined (checked with +T and −T) |
| Each case | 3-D ply solution: region family from local loads, buildable family, stacking by region, ply extensions and ply geometry; weight; manufacturing; recommendations |
| Combined case | Region boundaries and local laminates |
| Report | Drop table, 3-D ply solution, critical border sketch; sensitivity to load misalignment, nominal geometry and boundary conditions; weight, manufacturing and cost drivers |

**Rubric (100 points):**

| Area | Points |
|---|---|
| Material properties for the environment | 10 |
| Load cases, individually and combined, with justification | 50 |
| Report quality | 15 |
| Critical border sketch and 3-D ply solution | 15 |
| Manufacturing and cost drivers | 10 |

**Deliverables:** a final summary report (Word, AE 521 report format), the MATLAB code that reproduces the software (`matlab/design_project/`), and the ply-drop layup diagrams (inside the report, and as separate drawing sheets).

## Status (2026-12-08)

- **Done and delivered:**
  - the report (53 pages)
  - the MATLAB code
  - the five ply-drop diagram sheets
- **Still open:**
  - report changes Josh hasn't listed yet
  - the course number for the title page (left off because it wasn't known)
- **Checks:**
  - All numbers reproduce exactly from this folder (`report/run_all.sh`).
  - The MATLAB code matches the app to 1.3e-7 in R and about 3e-10 elsewhere.
  - The speed work (PR #13) changes no values: all 145 strength values and every buckling factor were re-checked.

## Final designs

Design criteria: **R ≥ 1.5** at every point (first-ply failure with the −280 °F cure residual held fixed) and buckling **λ ≥ 1.5**. Stacking is written for the outer half; C marks a cloth ply. The inner half mirrors it, and every drop is a symmetric pair.

| Design (file) | Plies | Weight | Governing values | Drops |
|---|---|---|---|---|
| Torsion only (`plymap_torsion.json`) | 22, one region | 7.92 lb | buckling λ 1.516; Hashin 1.719 | none: the shear flow is the same everywhere |
| Axial only (`plymap_axial.json`) | 6, one region | 2.14 lb | max strain 1.610; no compression | none; a real part is set by minimum gauge |
| Bending only, uniform (`plymap_bending_u.json`) | 20 | 6.64 lb | max strain 1.917; λ 1.580 | (starting wall) |
| Bending only, with drops (`plymap_bending.json`) | 20 → 14 | 5.69 lb (−14%) | max strain 1.904; λ 1.507 averaged / 1.334 weakest wall | layer 10 kept only on ±60° top and bottom bands to 6 in; layer 9 ends at 15 in; layer 7 ends at 24 in |
| Combined, 30-ply, uniform (`plymap_c30_u.json`) | 30 | 9.75 lb | Hashin 1.570, max strain 1.632, max stress 1.607; Tsai–Hill 1.038; λ 1.729 | (starting wall) |
| **Combined, 30-ply, with drops** (`plymap_c30.json`) | 30 / 28 / 26 | **9.10 lb** (−6.7%) | Hashin 1.523, max strain/stress 1.555 at x = 21 in on the side; λ 1.519; Tsai–Hill 0.993 | layer 15 only on ±45° top and bottom quadrants to 12 in; layer 14 ends at 21 in |
| Combined, 36-ply, uniform (`plymap_c36_u.json`) | 36 | 12.04 lb | Tsai–Hill 1.513, Tsai–Wu 1.622; λ 2.773 | (starting wall) |
| **Combined, 36-ply, with drops** (`plymap_c36.json`) | 36 / 32 | **11.71 lb** (−2.7%) | Tsai–Hill 1.512, Tsai–Wu 1.621; λ 2.690 / 2.409 | layers 17–18 (the four center tape plies) run full length on the sides and stop at 12 in on the top and bottom quadrants |

Root laminates:
- **30-ply:** `[0_4@B/45@B/0_2/45@B/0_4/45@B/0_2]s` (h = 0.1910 in).
- **36-ply:** `[0_4@B/45@B/0@B/45_2@B/0_2/45@B/0_4/45@B/0_2]s` (h = 0.2372 in).
- `@B` is cloth in the software's notation.

**Which combined design?** It depends on the failure criterion the class uses for woven cloth:
- Hashin, maximum strain and maximum stress give the 30-ply wall.
- Tsai–Wu and Tsai–Hill give the 36-ply wall, because they apply the tape's interaction term to cloth.

The report presents both; Josh decides which one counts.

## Method (what the numbers mean)

- **CLT** with tape and cloth plies. The cure residual (ΔT = 70 − 350 = −280 °F) is held fixed while the mechanical load is scaled: σ(R) = σ_res + R·σ_mech. The cloth's fill fibers leave the 0° tape with about 6.2 ksi transverse residual tension, which is why maximum strain governs several walls.
- **Criteria:** maximum stress, maximum strain, Tsai–Hill, Tsai–Wu (F12* = −0.5), and Hashin. Cloth uses the fabric form of Hashin (Matzenmiller–Lubliner–Taylor): warp and fill each get (σ/X)² + (τ/S)² in tension and (σ/X)² in compression.
- **Tailored running loads:** each ply covers a rectangle of the flattened tube (x₀ ≤ x < x₁, θ₀ ≤ θ < θ₁). The local laminate at a point is the set of plies that cover it.
  - The section is solved from [K₀ K₁; K₁ K₂]{ε₀; κ} = {P; M}, with K_n = ∮ k zⁿ ds, k = 1/a₁₁ and z = r cos θ.
  - N_xy = T/(2A_m) + V·q(θ), with the transverse shear flow carrying no torque.
  - Stiff regions attract load. For a uniform wall this reduces exactly to the textbook formulas.
- **Stations:** 37 evenly spaced, plus both sides of every ply end; 72 points around (5°). The report used 13 evenly spaced stations; it gives identical minima because the critical points sit at the root and at ply ends, which are always stations.
- **Buckling:**
  - Donnell axial search over m and n, with NASA SP-8007 knockdowns.
  - SP-8007 moderate-length torsion formula (γ = 0.67).
  - Interaction R_c + R_s² = 1, with the largest shear on the tube.
  - A tailored station is read two ways:
    - the wall's [A], [D] and h averaged around the tube (the design value)
    - the weakest local wall as a uniform tube (a lower bound)
- **Root clamp:** boundary layer β⁴ = 1/(4r²D₁₁a₂₂), edge shear Q_x0 = 4β³D₁₁|w|. The interlaminar shear it drives is checked against S₁₂.
- **Weight:** each ply's area at its own radius (outer mold line fixed), times thickness and density.

**Assumptions to confirm with the class:**
- Tsai–Wu F12* = −0.5; Hashin S_T = Yc/2 for tape.
- Interlaminar strength S13 = S12.
- Cloth ply thickness 0.0077 in and density 0.0578 lb/in³.
- Tape CTE 0.4 / 15 µε/°F; cloth CTE 1.17 µε/°F.
- Simply supported ends for buckling.

## How the designs were found

1. **All tape (2026-12-05, `notes/all_tape_solution.md`):** a 36-ply all-tape wall cracks its 90° plies under the cure residual alone (R = 0.14 to 0.34). Torsional buckling also rejected every drop. Superseded.
2. **Mixed tape and cloth (2026-12-06, `notes/mixed_tape_cloth_solution.md`):** 0° tape with cloth for every off-axis ply removes the residual cracking at +2% weight. This produced the uniform 30-ply (Hashin family) and 36-ply (Tsai family) walls.
3. **Ply drops (2026-12-07):** a search in 3 in steps over each tape layer: full, ended at x, top/bottom bands only, or sides full length. Each layer was moved as close to the root as R ≥ 1.5 and λ ≥ 1.5 (averaged) allowed, then simplified to as few ply pieces as practical.

   Lessons:
   - A band ply that covers only one side removes tape from the other side's band. Each band must keep its own ply, so a layer becomes separate top, bottom and side pieces.
   - The weakest-wall buckling rule rejects every partial drop, so the averaged reading is the design value.

## Reproduce the values

All three routes agree.

- **App:** Tools → "Ply drops on the flattened tube". Open a `plymap_*.json` design file from this folder; R, buckling and weight update as plies are dragged.
- **Command line:**
  ```bash
  crago-cla plymap examples/design_project/plymap_c30.json --case all
  ```
- **MATLAB:** in `matlab/design_project/`, run `design_project_main`. It writes `results_matlab*.csv` and a flattened R map and ply-drop diagram for each design to `figures/`. It runs in MATLAB R2016b or later and in GNU Octave.

### Rebuild every number, figure and deliverable (`report/`)

```bash
cd examples/design_project/report && ./run_all.sh
```

Needs Python 3 (numpy, matplotlib, scipy), Node 18+ with `docx` (`npm i -g docx`), and LibreOffice for the table of contents. It writes `Design_Project_Report_final.docx` and `Ply_Drop_Layup_Diagrams.pdf`.

The title-page IDs are not in the repository, because it is public. Put them in an untracked `report/author.local.json`:

```json
{ "aiaa_id": "…", "student_id": "…" }
```

| File | Role |
|---|---|
| `designs.py` | **Single source of the designs** (layers and drop patterns). Writes `designs.json`, `entries.json` and the `plymap_*.json` files |
| `gen_matlab.py` | Writes `matlab/design_project/design_definitions.m` from `designs.py` |
| `results.js` | Every design × load case × criterion with the app engine → `results.json` (the report's numbers; committed as the frozen reference) |
| `extra.js`, `mapdata.js`, `sens.js` | Ply areas and lowest R per region; fine R grids and buckling along the tube; sensitivity studies |
| `tailored_hand.py` | Appendix A numbers for the tailored section at x = 6 in |
| `compare_matlab.py` | MATLAB CSVs vs `results.json` → `matlab_check.json` (the report's verification table) |
| `figures.py`, `sheets.py` | Report figures (`fig/`) and the ply-drop diagram sheets (PDF) |
| `rep_lib.js`, `report.js` … `report4.js` | The Word report (docx-js): chapters 1–5, references, Appendix A hand calculations, Appendix B MATLAB listing |
| `toc.py` | Fills the table of contents and lists of figures and tables (page numbers from a LibreOffice render), kept as Word fields |

**To change a design:**
1. Edit `designs.py`.
2. Run `./run_all.sh`.
3. Check the regions and numbers in the report text, which point at specific regions in a few places (`report2.js`, `report3.js`).
4. Re-run MATLAB and `compare_matlab.py`.

## Open work on the design project (can be delegated)

- [ ] Josh's report changes (not yet listed) and the course number on the title page.
- [ ] Proofread the report against the rubric (the material-properties table and the load-case justifications carry most points).
- [ ] *(Recommended by the report, not required)* A shell-FE and buckling check of the tailored designs. Beam theory reads 5–8% higher than the shell model away from the root on the uniform 30-ply wall, and 1.245 vs 1.570 at the rigid clamp edge.
- [ ] *(Optional)* A root-fitting sketch: the report recommends a tapered cloth pad-up to relieve the clamp boundary layer.
