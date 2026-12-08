"""Ply-drop layup diagram sheets: one landscape page per design (PDF)."""
from pathlib import Path as _P
HERE = _P(__file__).resolve().parent
ROOT = HERE.parents[2]
import json
import math

import matplotlib

matplotlib.use("Agg")
import matplotlib.image as mpimg  # noqa: E402
import matplotlib.pyplot as plt  # noqa: E402
from matplotlib.backends.backend_pdf import PdfPages  # noqa: E402
from matplotlib.patches import Rectangle  # noqa: E402

RES = json.load(open(HERE / "results.json"))
EXTRA = json.load(open(HERE / "extra.json"))
INK = "#222222"
plt.rcParams.update({"font.family": "DejaVu Sans", "font.size": 7.5})

HF, TF = ["hashin", "max_strain", "max_stress"], ["tsai_wu", "tsai_hill"]
CRL = {"max_stress": "max stress", "max_strain": "max strain", "tsai_hill": "Tsai–Hill", "tsai_wu": "Tsai–Wu", "hashin": "Hashin"}

SHEETS = [
    ("torsion", "Torsion-only wall", ["torsion", "torsion_rev"], [("A", "whole tube")]),
    ("axial", "Axial-only wall", ["axial"], [("A", "whole tube")]),
    ("bending", "Bending-only wall with ply drops", ["bending"],
     [("A", "x 0–6, top 300°–60°"), ("B", "x 0–6, bottom 120°–240°"),
      ("C", "x 0–6 sides; 6–15 all"), ("D", "x 15–24, all around"), ("E", "x 24–36, all around")]),
    ("c30", "Combined loads, 30-ply wall with ply drops (Hashin, max strain, max stress)", ["combined", "reversed"],
     [("A", "x 0–12, top 315°–45°"), ("B", "x 0–12, bottom 135°–225°"),
      ("C", "x 0–12 sides; 12–21 all"), ("D", "x 21–36, all around")]),
    ("c36", "Combined loads, 36-ply wall with ply drops (Tsai–Wu, Tsai–Hill)", ["combined", "reversed"],
     [("A", "x 0–12, top and bottom"), ("B", "sides, full length"),
      ("C", "x 12–36, top and bottom")]),
]


def stack_str(st):
    return "[" + "/".join(f"{lab}{n if n > 1 else ''}" if False else (lab + (f"$_{{{n}}}$" if n > 1 else "")) for lab, n in st) + "]$_s$"


def region_rows(key, labels):
    regs = sorted(RES[key]["regions"], key=lambda r: -r["n"])
    seen, uniq = set(), []
    for r in regs:
        k = (r["n"], tuple(tuple(s) for s in r["stack"]))
        if k not in seen:
            seen.add(k)
            uniq.append(r)
    rows = []
    for lab, where in labels:
        n = {"torsion": 22, "axial": 6}.get(key)
        if n is None:
            n = {("bending", "A"): 20, ("bending", "B"): 20, ("bending", "C"): 18, ("bending", "D"): 16, ("bending", "E"): 14,
                 ("c30", "A"): 30, ("c30", "B"): 30, ("c30", "C"): 28, ("c30", "D"): 26,
                 ("c36", "A"): 36, ("c36", "B"): 36, ("c36", "C"): 32}[(key, lab)]
        r = next(u for u in uniq if u["n"] == n)
        rows.append([lab, str(n), f"{r['h']:.4f}", where, stack_str(r["stack"]), "/".join(f"{v:.0f}" for v in r["family"])])
    return rows


def drop_rows(key):
    ent, layers = RES[key]["entries"], RES[key]["layers"]
    N = 2 * len(layers)
    t = lambda l: 0.0077 if layers[l - 1][1] == "C" else 0.0052
    out = []
    for e in ent:
        full = e["th1"] - e["th0"] >= 360
        if e["x1"] is None and full:
            continue
        arc = 360 if full else (e["th1"] - e["th0"]) % 360
        rk = 4 - sum(t(i) for i in range(1, e["layer"])) - t(e["layer"]) / 2
        x1 = 36 if e["x1"] is None else e["x1"]
        mat = f"{e['angle']:g}° {'cloth' if e['tag'] == 'B' else 'tape'}"
        out.append([f"{e['layer']}{e['piece']}", f"{N + 1 - e['layer']}{e['piece']}", mat, "0.0", f"{x1:.1f}",
                    "0" if full else f"{e['th0']:g}", "360" if full else f"{(e['th1'] if e['th1'] % 360 else 360):g}",
                    f"{x1:.1f} × {arc * math.pi / 180 * rk:.2f}"])
    return out


def summary(key, cases, fam):
    c = RES[key]["cases"]
    Rmin = min(c[cs]["crit"][cr]["R"] for cs in cases for cr in fam)
    cs, cr = min(((cs, cr) for cs in cases for cr in fam), key=lambda p: c[p[0]]["crit"][p[1]]["R"])
    k = c[cs]["crit"][cr]
    lam = [c[x]["buckling"] for x in cases]
    sm = min(b["smeared"] for b in lam if b["smeared"] is not None) if any(b["smeared"] for b in lam) else None
    wk = min(b["weakest"] for b in lam if b["weakest"] is not None) if any(b["weakest"] for b in lam) else None
    csl = {"torsion": "torsion (+T)", "torsion_rev": "torsion (−T)", "axial": "axial", "bending": "bending", "combined": "combined (+T)", "reversed": "combined (−T)"}[cs]
    return [("Root laminate (C = cloth)", stack_str(RES[key]["regions"][0]["stack"])),
            ("Weight", f"{RES[key]['weight']:.3f} lb"),
            ("Lowest R, design criteria", f"{Rmin:.3f} ({CRL[cr]}, {csl})\nat x = {k['x']:.1f} in, θ = {k['theta']:g}°, {k['n_plies']}-ply wall"),
            ("Buckling λ, avg. / weakest", "no compression (tension only)" if sm is None else f"{sm:.3f} / {wk:.3f}"),
            ("Ply pieces, full stack", f"{RES[key]['n_entries']}  ({EXTRA[key]['tape_ft2']:.1f} ft² tape, {EXTRA[key]['cloth_ft2']:.1f} ft² cloth)")]


def draw_table(ax, top, headers, rows, widths, fs=6.6, rowh=0.034):
    x0 = 0.0
    xs = [x0]
    for w in widths:
        xs.append(xs[-1] + w)
    y = top
    ax.add_patch(Rectangle((0, y - rowh), xs[-1], rowh, transform=ax.transAxes, fc="#d9e2ec", ec="#888", lw=0.4))
    for i, h in enumerate(headers):
        ax.text(xs[i] + 0.006, y - rowh / 2, h, transform=ax.transAxes, va="center", fontsize=fs, fontweight="bold")
    y -= rowh
    for r in rows:
        ax.add_patch(Rectangle((0, y - rowh), xs[-1], rowh, transform=ax.transAxes, fc="white", ec="#bbb", lw=0.3))
        for i, v in enumerate(r):
            ax.text(xs[i] + 0.006, y - rowh / 2, v, transform=ax.transAxes, va="center", fontsize=fs)
        y -= rowh
    return y


def sheet(pdf, num, total, key, title, cases, labels):
    fam = TF if RES[key]["family"] == "tsai" else HF
    fig = plt.figure(figsize=(11, 8.5))
    fig.add_artist(Rectangle((0.015, 0.02), 0.97, 0.96, transform=fig.transFigure, fill=False, ec=INK, lw=1.2))
    fig.text(0.03, 0.952, title, fontsize=13, fontweight="bold")
    fig.text(0.03, 0.912, "Ply-drop layup diagram. AS4/3501-6 tape and cloth, OD 8 in × L 36 in, rigid root at x = 0; θ measured from the top "
             "(the top is in tension under the tip load).\nPly 1 is the outer surface; the inner half of the wall mirrors the outer half.", fontsize=8, color="#444")
    # left: region map + thickness views
    axl = fig.add_axes([0.025, 0.12, 0.52, 0.79]); axl.axis("off")
    axl.imshow(mpimg.imread(f"{HERE}/fig/drops_{key}.png"))
    # right column
    axr = fig.add_axes([0.56, 0.12, 0.415, 0.79]); axr.axis("off")
    y = 1.0
    axr.text(0, y, "Design summary", fontsize=9, fontweight="bold", transform=axr.transAxes, va="top")
    y -= 0.03
    for k, v in summary(key, cases, fam):
        axr.text(0, y, k, fontsize=7, color="#555", transform=axr.transAxes, va="top")
        axr.text(0.30, y, v, fontsize=7, transform=axr.transAxes, va="top", linespacing=1.4)
        y -= 0.027 * (1 + v.count("\n"))
    y -= 0.012
    axr.text(0, y, "Regions (stacking sequence by region)", fontsize=9, fontweight="bold", transform=axr.transAxes, va="top")
    y = draw_table(axr, y - 0.022, ["Region", "Plies", "h (in)", "Where (x in in)", "Local laminate", "0/45/90 %"],
                   region_rows(key, labels), [0.085, 0.07, 0.09, 0.30, 0.335, 0.12])
    y -= 0.022
    axr.text(0, y, "Drop table (outer half; the mirror layer has the same extent)", fontsize=9, fontweight="bold", transform=axr.transAxes, va="top")
    dr = drop_rows(key)
    if dr:
        y = draw_table(axr, y - 0.022, ["Layer", "Mirror", "Ply", "x₀", "x₁ (in)", "θ₀", "θ₁ (deg)", "Flat pattern L × W (in)"],
                       dr, [0.07, 0.08, 0.13, 0.06, 0.09, 0.07, 0.10, 0.40], fs=6.4, rowh=0.03)
    else:
        axr.text(0, y - 0.03, "No drops: every ply covers the whole tube (the local loads are the same everywhere).", fontsize=7.5,
                 transform=axr.transAxes, va="top")
        y -= 0.06
    try:
        im = mpimg.imread(f"{HERE}/fig/iso_{key}.png")
        h = max(min(y - 0.01, 0.30), 0.12)
        axi = fig.add_axes([0.56, 0.12 + 0.79 * 0.0, 0.415, 0.79 * h]); axi.axis("off"); axi.imshow(im)
        axr.text(0, h + 0.005, "Three-dimensional ply solution", fontsize=9, fontweight="bold", transform=axr.transAxes, va="bottom")
    except FileNotFoundError:
        pass
    # title block
    tb = [("Project", "Composite structures design project: tailored cantilever tube"), ("Drawn by", "Joshua Crago"),
          ("Instructor", "Richard Hale"), ("Date", "10 December 2026"), ("Scale", "Not to scale"), ("Sheet", f"{num} of {total}")]
    x = 0.03
    ws = [0.37, 0.12, 0.12, 0.12, 0.09, 0.08]
    for (k, v), w in zip(tb, ws):
        fig.add_artist(Rectangle((x, 0.03), w, 0.065, transform=fig.transFigure, fill=False, ec=INK, lw=0.6))
        fig.text(x + 0.005, 0.078, k, fontsize=6.5, color="#666")
        fig.text(x + 0.005, 0.045, v, fontsize=8.5)
        x += w
    pdf.savefig(fig)
    fig.savefig(f"{HERE}/sheets/sheet_{num}_{key}.png", dpi=110)
    plt.close(fig)


if __name__ == "__main__":
    import os
    os.makedirs(HERE / "sheets", exist_ok=True)
    with PdfPages(HERE / "Ply_Drop_Layup_Diagrams.pdf") as pdf:
        for i, (key, title, cases, labels) in enumerate(SHEETS, start=1):
            sheet(pdf, i, len(SHEETS), key, title, cases, labels)
    print("ok")
