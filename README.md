# LayupLab

**Composite laminate analysis in Python: Classical Laminate Theory, hygrothermal residual stress, five ply failure criteria, and progressive failure with cascade detection.**

Give it a stacking sequence in standard notation (`[0/±45/90]s`, `[±22.5/0_2]s`, `[0/±30/±60/90]s` …), a ply material, loads and a temperature change. It returns:

* lamina and laminate properties: Q, Q̄, ABD, engineering and flexural constants, CTE, coupling flags
* thermal residual stresses from cure cool-down
* ply-by-ply stresses and strains in laminate and material axes
* first-ply failure load and **failure mode** under max stress, max strain, Tsai–Hill, Tsai–Wu and Hashin
* a **progressive failure sequence** up to collapse: every ply failure, whether it came from a load increase or a **cascade** (load redistribution at constant load), and the **secondary effects** of each event
* an HTML report with plots, plus JSON output
* a **browser app** (`ui/layuplab.html`): one self-contained file that runs offline. It has an exploded ply-stack view, a load slider that replays the failure cascade, and seven result tabs

### Browser app

Open `ui/layuplab.html` in any browser; nothing to install. The same file is built to `docs/index.html` so it can be served by GitHub Pages: go to **Settings → Pages → Deploy from a branch → `main` / `docs`**. Free accounts need a public repository for Pages. You can type a layup or build it with the ply buttons, pick or edit a material, and set loads and temperatures. Results update as you type.

| Tab | What it shows |
|---|---|
| Failure sequence | Load–strain curve with every event. Each event's secondary effects: redistribution to the surviving plies, new coupling, delamination-prone interfaces, stiffness and CTE after the event |
| Ply stresses | Through-thickness σ₁/σ₂/τ₁₂ (or σx/σy/τxy) with residual stress shown separately, either intact at the applied load or damaged at the slider load. Ply table with FI, R and mode |
| Properties | Laminate constants, laminate type in the course terminology, polar E(φ)/G(φ), [A] [B] [D], [Q], [Q̄] per angle, Nᵀ/Mᵀ |
| Criteria | First-ply failure under all five criteria, plus a strength-ratio map for every ply × criterion |
| Envelope | FPF, ultimate, and no-residual-stress envelopes in Nx–Ny, Nx–Nxy or Ny–Nxy |
| Interlaminar | τxz/τyz through the thickness from Qx/Qy, and the free-edge σz sign at each interface (Pagano–Pipes) |
| Design checks | Symmetry, balance, 10% rule, ply blocking, outer ±45, 0/90 jumps, D16/D26, and bolted-joint 40/50/10 guidance |

Other features: SI/US units, a "Copy link" that encodes the whole analysis in the URL, and export to JSON, CSV or a printed/PDF report. The browser engine (`ui/src/engine.js`) is a dependency-free port of the Python package. It is cross-validated against Python by `ui/tests/validate_engine.js`: 3,781 checks over 10 cases, including every progressive-failure event. Rebuild after editing `ui/src/` with `python ui/build.py`.

### Python package and CLI

```bash
pip install -e .
layuplab analyze "[0/±45/90]s" -m T300/5208 --Nx 150 --Ny 50 --dT -156 --html report.html
```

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

## What it solves: the analysis chain

| # | Tool | What is computed | Module |
|---|------|------------------|--------|
| 1 | Layup parser | Standard orientation code → ply list. Handles `±θ`/`∓θ`, `_n` or `₂` subscripts, `( )` groups, `s`, `ns`, mid-plane bar `90bar` / `9̄0`, and `T` | `layup.py` |
| 2 | Lamina | Q, S, E₁…G₁₂, strain allowables, CTE α, moisture β | `materials.py` |
| 3 | Micromechanics | Fiber + resin + Vf → lamina via rule of mixtures, Halpin–Tsai and Schapery CTE | `micromechanics.py` |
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
| 16 | Reporting | Console summary, self-contained HTML (inline SVG plots), JSON | `report.py` |

## Conventions and units

* **Internal units:** MPa, mm, N/mm (N), N·mm/mm (M), °C. `--units US` reads and writes ksi, Msi, in, lbf/in, in·lbf/in and °F.
* Ply angle θ goes from the x-axis to the fiber direction, counter-clockwise. Shear strain is engineering γ.
* **Ply 1 is the first ply in the notation** and sits at z = −h/2 (top, z positive downward). This matches the AE course notes ("Force and Moment Resultants" figure) and Jones.
* Laminate in-plane constants come from [A]⁻¹ and flexural constants from [D]⁻¹, so B is treated as zero, as in the course notes. Laminate CTE and the cure warping curvature use the full [ABD]⁻¹.
* ΔT = service temperature − stress-free temperature. Cooling from a 177 °C cure to 21 °C gives ΔT = −156 °C.
* Hashin matrix compression uses S<sub>T</sub> = Y<sub>c</sub>/2 unless `S23` is given. The fiber-tension shear term is off by default (Hashin–Rotem form). Set `Settings.hashin_alpha = 1` for the original 1980 form.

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

Custom materials: pass a `Lamina(...)`, a dict, or a JSON file path to `-m`. To build one from fiber and resin datasheets, use `micromechanics.lamina_from_constituents`.

## Material library

| Key | Notes |
|---|---|
| `T300/5208` | Tsai & Hahn; Kaw Table 2.1 |
| `AS/3501` | Tsai & Hahn |
| `IM7/8552` | Camanho et al. typical values (cross-check against NCAMP data) |
| `E-glass/epoxy` | Scotchply 1002, Tsai & Hahn; Kaw Table 2.1 |
| `Kevlar49/epoxy` | Tsai & Hahn |

These are typical published values for teaching and preliminary design. They are **not** design allowables.

## Validation

`pytest` runs 98 checks, including:

* Q and Q̄(60°) for T300/5208 match Kaw's textbook Examples 2.6/2.7.
* Off-axis modulus E<sub>x</sub>(θ) matches the closed-form transformation for θ = 0, 22.5, 30, 45, 60, 90 and −30°.
* Unidirectional laminate constants and CTE reproduce the lamina values. B for an unsymmetric [0/90] matches the closed form.
* [0/±45/90]s is detected as quasi-isotropic and its A matrix is invariant under rotation.
* Integrated ply stresses reproduce the applied N and M. Thermal residual stresses self-equilibrate.
* Uniaxial strengths and modes (Xt, Xc, Yt, Yc, S) hold for all five criteria. Off-axis Tsai–Hill and Tsai–Wu with residual stress match closed-form quadratic solutions.
* Cross-ply progressive failure: the 90° plies crack first, and the ultimate load is Xt × (0° thickness).
* Cascade detection, residual-stress-only failure, and the B coupling that appears when bending damage is unsymmetric.
* Interlaminar shear reproduces the isotropic 1.5 Q/t result from the course-notes exercise and vanishes at both faces. Free-edge σz has the classic sign for [90/0]s (tensile) versus [0/90]s (compressive).
* The browser engine matches Python to within 1e-7 or better in all 3,781 cross-validation checks.

`examples/angle_survey.py` runs every ply family (0, 90, ±22.5, ±30, ±45, ±60) and the mixed layups. See `examples/angle_survey_output.md`.

## Limitations (CLT scope)

The model uses plane stress per ply and perfect bonding, with no transverse shear, so interlaminar and free-edge stresses are not computed. Delamination is flagged heuristically only. Properties are linear-elastic and temperature-independent. Ply discount is a conservative engineering method: it has no in-situ strength, no damage mechanics and no nonlinear shear. With brittle-matrix data such as T300/5208 (Yt = 40 MPa), CLT predicts large cure-stress penalties on first-ply failure. In-situ strength corrections are on the roadmap.

## Project layout

```
layuplab/   layup.py  materials.py  micromechanics.py  clt.py  failure.py  analysis.py  report.py  cli.py
tests/      test_layup.py  test_clt.py  test_failure.py  test_progressive.py
ui/         layuplab.html (built app)  build.py  src/{engine.js, app.js, styles.css, index.html}
            fonts/ (Fira Sans, OFL)  tests/{make_reference.py, validate_engine.js}
examples/   angle_survey.py  configs/*.json  reports/*.html
```

## Continuous integration

`.github/workflows/tests.yml` runs on every push and pull request. It runs the Python test suite and the Python-vs-JavaScript cross-validation, then checks that the built app (`ui/layuplab.html`, `docs/index.html`) matches `ui/src/`.

## How this was built

LayupLab is developed through structured AI pair-programming with Claude: specification → implementation → verification against closed-form and textbook results. `PROMPTS.md` logs the prompts, decisions and checks.

MIT License.
