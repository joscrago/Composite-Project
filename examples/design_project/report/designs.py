"""Design-project ply solutions: one definition used for the software runs, the app files, the MATLAB inputs
and the report tables.

A design is the outer half of a symmetric wall, ply 1 = outer surface. Each layer is (angle, material, pattern):
    material  "T" tape, "C" cloth
    pattern   None                full ply
              ("F", x1)           whole circumference, root to x1 (in)
              ("B", x1, phi)      top and bottom bands only (theta within +/- phi of 0 and of 180), root to x1
              ("S", x1, phi)      sides run full length; top and bottom bands (+/- phi) stop at x1
Pieces of one layer do not overlap, so each point of the wall still holds at most one ply per layer.
"""
from __future__ import annotations
from pathlib import Path as _P
HERE = _P(__file__).resolve().parent
ROOT = HERE.parents[2]

import json
import sys

sys.path.insert(0, str(ROOT))

from layuplab.plymap import PlyExtent, ply_map  # noqa: E402
from layuplab.tube import TubeGeometry, TubeLoads  # noqa: E402

IN, LBF = 25.4, 4.4482216152605
TAPE, CLOTH = "AS4/3501-6 tape (AE project)", "AS4/3501-6 cloth (AE project)"
G = TubeGeometry(OD=8 * IN, L=36 * IN)
DT_F = -280.0
DT = DT_F / 1.8
T0, P0, V0 = 275000.0, 65000.0, 8000.0
CASES = {
    "torsion": (T0, 0, 0), "torsion_rev": (-T0, 0, 0), "axial": (0, P0, 0), "bending": (0, 0, V0),
    "combined": (T0, P0, V0), "reversed": (-T0, P0, V0),
}
CASE_LABEL = {"torsion": "Torsion (+T)", "torsion_rev": "Torsion (−T)", "axial": "Axial", "bending": "Bending",
              "combined": "Combined (+T)", "reversed": "Combined (−T)"}
CRITERIA = ["max_stress", "max_strain", "tsai_hill", "tsai_wu", "hashin"]
CRIT_LABEL = {"max_stress": "Max stress", "max_strain": "Max strain", "tsai_hill": "Tsai–Hill",
              "tsai_wu": "Tsai–Wu", "hashin": "Hashin"}


def loads(case):
    T, P, V = CASES[case]
    return TubeLoads(T=T * LBF * IN, P=P * LBF, V=V * LBF)


def L(s):
    """'C0/C45/T0' -> [(0, 'C', None), ...]"""
    return [(float(t[1:]), t[0], None) for t in s.split("/")]


def with_patterns(layers, pats):
    out = list(layers)
    for layer, pat in pats.items():          # layer numbers are 1-based
        a, m, _ = out[layer - 1]
        out[layer - 1] = (a, m, pat)
    return out


W30 = L("C0/C0/C0/C0/C45/T0/T0/C45/T0/T0/T0/T0/C45/T0/T0")
W36 = L("C0/C0/C0/C0/C45/C0/C45/C45/T0/T0/C45/T0/T0/T0/T0/C45/T0/T0")
DESIGNS = {
    "torsion": dict(title="Torsion-only wall", family="hashin", cases=["torsion", "torsion_rev"],
                    layers=L("C0/C0/C0/C0/C45/C0/C45/T0/C45/T0/T0")),
    "axial": dict(title="Axial-only wall", family="hashin", cases=["axial"], layers=L("T0/C45/C0")),
    "bending_u": dict(title="Bending-only wall, no drops", family="hashin", cases=["bending"],
                      layers=L("C45/C0/C0/C0/T0/T0/T0/C0/T0/T0")),
    "bending": dict(title="Bending-only wall with drops", family="hashin", cases=["bending"],
                    layers=with_patterns(L("C45/C0/C0/C0/T0/T0/T0/C0/T0/T0"),
                                         {10: ("B", 6, 60), 9: ("F", 15), 7: ("F", 24)})),
    "c30_u": dict(title="Combined, 30-ply wall, no drops", family="hashin", cases=list(CASES), layers=W30),
    "c30": dict(title="Combined, 30-ply wall with drops", family="hashin", cases=list(CASES),
                layers=with_patterns(W30, {15: ("B", 12, 45), 14: ("F", 21)})),
    "c36_u": dict(title="Combined, 36-ply wall, no drops", family="tsai", cases=list(CASES), layers=W36),
    "c36": dict(title="Combined, 36-ply wall with drops", family="tsai", cases=list(CASES),
                layers=with_patterns(W36, {17: ("S", 12, 45), 18: ("S", 12, 45)})),
}
FAMILY_CRITERIA = {"hashin": ["hashin", "max_strain", "max_stress"], "tsai": ["tsai_wu", "tsai_hill"]}


def entries(layers):
    """Half-stack entries: dict(angle, tag, x0, x1 (in, None = tip), th0, th1, layer, piece)."""
    out = []
    for i, (a, m, pat) in enumerate(layers, start=1):
        base = dict(angle=a, tag="B" if m == "C" else "A", x0=0.0, layer=i)
        if pat is None:
            out.append(dict(base, x1=None, th0=0.0, th1=360.0, piece=""))
            continue
        kind, x1 = pat[0], pat[1]
        xx = None if x1 >= 36 else float(x1)
        if kind == "F":
            out.append(dict(base, x1=xx, th0=0.0, th1=360.0, piece=""))
            continue
        phi = float(pat[2])
        top = dict(base, x1=xx, th0=360 - phi, th1=phi, piece="a")
        bot = dict(base, x1=xx, th0=180 - phi, th1=180 + phi, piece="b" if kind == "B" else "c")
        if kind == "B":
            out += [top, bot]
        else:
            out += [top, dict(base, x1=None, th0=phi, th1=180 - phi, piece="b"), bot,
                    dict(base, x1=None, th0=180 + phi, th1=360 - phi, piece="d")]
    return out


def notation(ent):
    return "[" + "/".join(f"{e['angle']:g}" + ("@B" if e["tag"] == "B" else "") for e in ent) + "]s"


def make_pm(key):
    ent = entries(DESIGNS[key]["layers"])
    ext = {}
    for k, e in enumerate(ent, start=1):
        if e["x1"] is not None or e["th1"] - e["th0"] < 360:
            ext[k] = PlyExtent(x0=0.0, x1=None if e["x1"] is None else e["x1"] * IN, th0=e["th0"], th1=e["th1"])
    return ply_map(notation(ent), TAPE, G, ext, materials={"B": CLOTH}, mirror=True, name=DESIGNS[key]["title"]), ent


def spec(key):
    """JSON spec the app and the command line open."""
    d = DESIGNS[key]
    ent = entries(d["layers"])
    plies = []
    for k, e in enumerate(ent, start=1):
        if e["x1"] is not None or e["th1"] - e["th0"] < 360:
            plies.append({"ply": k, "x0": 0, "x1": e["x1"], "th0": e["th0"], "th1": e["th1"]})
    return {"name": d["title"], "units": "US", "layup": notation(ent), "material": TAPE, "materials": {"B": CLOTH},
            "OD": 8, "L": 36, "loads": {"T": T0, "P": P0, "V": V0}, "dT": DT_F,
            "criterion": FAMILY_CRITERIA[d["family"]][0], "mirror": True, "plies": plies}


def matlab_matrix(key):
    """MATLAB rows [angle mat x0 x1 th0 th1 layer] for the outer half."""
    rows = []
    for e in entries(DESIGNS[key]["layers"]):
        x1 = "Inf" if e["x1"] is None else f"{e['x1']:g}"
        mat = 2 if e["tag"] == "B" else 1
        lab = ("cloth" if mat == 2 else "tape ") + f" {e['angle']:g}" + (f", layer {e['layer']}{e['piece']}" if e["piece"] or e["x1"] is not None else "")
        rows.append(f"    {e['angle']:3g} {mat}  0 {x1:>4} {e['th0']:4g} {e['th1']:4g} {e['layer']:3d}   % {lab}")
    return "[\n" + "\n".join(rows) + "\n]"


if __name__ == "__main__":
    # designs.json (read by the Node scripts), entries.json (sens.js) and the app/CLI design files
    json.dump({k: dict(title=d["title"], family=d["family"], cases=d["cases"],
                       layers=[[a_, m, list(p) if p else None] for a_, m, p in d["layers"]],
                       entries=entries(d["layers"]), layup=notation(entries(d["layers"]))) for k, d in DESIGNS.items()},
              open(HERE / "designs.json", "w"), indent=1)
    json.dump({k: entries(d["layers"]) for k, d in DESIGNS.items()}, open(HERE / "entries.json", "w"))
    for k in DESIGNS:
        json.dump(spec(k), open(HERE.parent / f"plymap_{k}.json", "w"), indent=1)
    print("wrote designs.json, entries.json and", len(DESIGNS), "design files")
