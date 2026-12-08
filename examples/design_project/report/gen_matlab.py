"""Write matlab/design_project/design_definitions.m from designs.py (one source for every run)."""
from pathlib import Path as _P
HERE = _P(__file__).resolve().parent
ROOT = HERE.parents[2]
from designs import DESIGNS, FAMILY_CRITERIA, matlab_matrix

CASES_M = {"torsion": "torsion", "torsion_rev": "torsion_rev", "axial": "axial", "bending": "bending",
           "combined": "combined", "reversed": "reversed"}
NOTES = {
    "torsion": "Torsion only: the shear flow is the same everywhere, so one region (no drops).",
    "axial": "Axial only: Nx is the same everywhere, so one region (no drops).",
    "bending_u": "Bending only, uniform wall (the starting point for the drops).",
    "bending": "Bending only: root pad of layer 10 on the top and bottom bands (+/-60 deg) to 6 in;\n%   layer 9 stops at 15 in and layer 7 at 24 in (whole circumference).",
    "c30_u": "Combined loads, 30-ply wall (Hashin, max strain, max stress), uniform.",
    "c30": "Combined loads, 30-ply wall: layer 15 (center tape) only on the top and bottom bands (+/-45 deg)\n%   to 12 in; layer 14 stops at 21 in.",
    "c36_u": "Combined loads, 36-ply wall (Tsai-Wu, Tsai-Hill), uniform.",
    "c36": "Combined loads, 36-ply wall: layers 17 and 18 (the four center tape plies) run full length on the\n%   sides (45-135 and 225-315 deg) and stop at 12 in on the top and bottom quadrants.",
}
lines = ["function D = design_definitions()",
         "%DESIGN_DEFINITIONS  The ply solutions of the design project (generated from the software's design file).",
         "%   Each design: outer half of a symmetric wall, ply 1 = outer surface, one row per ply piece:",
         "%       [angle  material(1 tape, 2 cloth)  x0  x1(in, Inf = tip)  th0  th1(deg)  layer]",
         "%   A layer split into pieces (top band, sides, bottom band) has one row per piece; the pieces do not overlap.",
         "%   cases: load cases the design is checked for; crits: the criteria it was designed to (R >= 1.5).",
         ""]
for i, (k, d) in enumerate(DESIGNS.items(), start=1):
    cases = ", ".join(f"'{CASES_M[c]}'" for c in d["cases"])
    crits = ", ".join(f"'{c}'" for c in FAMILY_CRITERIA[d["family"]])
    lines += [f"% {NOTES[k]}",
              f"D({i}).key = '{k}';",
              f"D({i}).title = '{d['title']}';",
              f"D({i}).cases = {{{cases}}};",
              f"D({i}).crits = {{{crits}}};",
              f"D({i}).half = {matlab_matrix(k)};", ""]
lines.append("end")
open(ROOT / "matlab/design_project/design_definitions.m", "w").write("\n".join(lines) + "\n")
print("ok")
