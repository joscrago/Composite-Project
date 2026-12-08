"""Report figures (matplotlib) from the software's Python engine."""
from __future__ import annotations
from pathlib import Path as _P
HERE = _P(__file__).resolve().parent
ROOT = HERE.parents[2]

import json
import sys

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
from matplotlib.colors import BoundaryNorm, ListedColormap  # noqa: E402
from matplotlib.patches import Rectangle  # noqa: E402

sys.path.insert(0, str(ROOT))
from designs import DESIGNS, DT, G, IN, LBF, entries, loads, make_pm  # noqa: E402
from layuplab.analysis import Settings  # noqa: E402
from layuplab.plymap import buckling, section_loads, strength_map  # noqa: E402

OUT = str(HERE / "fig")
import os  # noqa: E402

os.makedirs(OUT, exist_ok=True)
plt.rcParams.update({"font.family": "DejaVu Sans", "font.size": 9, "axes.linewidth": 0.6, "axes.edgecolor": "#444",
                     "xtick.color": "#333", "ytick.color": "#333", "axes.labelcolor": "#222", "savefig.dpi": 200,
                     "axes.grid": False})
C_TAPE, C_C0, C_C45 = "#2b5d9b", "#9a9a9a", "#d9822b"
INK = "#222222"


def ply_color(angle, tag):
    if tag == "A":
        return C_TAPE
    return C_C45 if abs(angle) == 45 else C_C0


def save(fig, name):
    fig.savefig(f"{OUT}/{name}.png", bbox_inches="tight", facecolor="white")
    plt.close(fig)


# ---------------------------------------------------------------- 1. geometry and loads
def fig_geometry():
    fig = plt.figure(figsize=(6.5, 2.5))
    ax = fig.add_axes([0, 0, 0.64, 1])
    ax.set_aspect("equal"); ax.axis("off")
    L, R = 36, 4
    ax.add_patch(Rectangle((0, -R), L, 2 * R, fc="#eef2f7", ec=INK, lw=0.8))
    ax.add_patch(Rectangle((-2.5, -R - 2.5), 2.5, 2 * R + 5, fc="none", ec=INK, lw=0.8, hatch="////"))
    ax.plot([-1, L + 1], [0, 0], color="#777", lw=0.6, ls=(0, (6, 3, 1, 3)))
    ax.annotate("", xy=(L, -R - 6.5), xytext=(L, -R), arrowprops=dict(arrowstyle="-|>", color=INK, lw=1.1))
    ax.text(L + 0.8, -R - 5.8, "V = 8,000 lb (down)", va="center", fontsize=8)
    ax.annotate("", xy=(L + 9, 0), xytext=(L, 0), arrowprops=dict(arrowstyle="-|>", color=INK, lw=1.1))
    ax.text(L + 9.5, 0, "P = 65,000 lb", va="center", fontsize=8)
    # torque: double-headed arrow on the axis (right-hand rule), drawn beyond P
    ax.annotate("", xy=(L + 7, 2.6), xytext=(L + 1.5, 2.6), arrowprops=dict(arrowstyle="-|>", color=INK, lw=1.1))
    ax.annotate("", xy=(L + 7.9, 2.6), xytext=(L + 2.4, 2.6), arrowprops=dict(arrowstyle="-|>", color=INK, lw=1.1))
    ax.text(L + 9.5, 2.6, "T = ±275,000 in-lb", va="center", fontsize=8)
    ax.annotate("", xy=(0, R + 1.6), xytext=(L, R + 1.6), arrowprops=dict(arrowstyle="<|-|>", color="#555", lw=0.7))
    ax.text(L / 2, R + 2.2, "L = 36 in", ha="center", va="bottom", fontsize=8)
    ax.annotate("", xy=(8, -R - 2.4), xytext=(0.4, -R - 2.4), arrowprops=dict(arrowstyle="-|>", color="#555", lw=0.8))
    ax.text(8.6, -R - 2.4, "x", va="center", fontsize=9, style="italic")
    ax.text(-1.2, -R - 4.2, "rigid root", ha="center", va="top", fontsize=8)
    ax.set_xlim(-4, 62); ax.set_ylim(-12, 9)
    ax2 = fig.add_axes([0.68, 0.04, 0.31, 0.92])
    ax2.set_aspect("equal"); ax2.axis("off")
    t = np.linspace(0, 2 * np.pi, 200)
    ax2.plot(4 * np.cos(t), 4 * np.sin(t), color=INK, lw=1.0)
    ax2.plot(3.8 * np.cos(t), 3.8 * np.sin(t), color=INK, lw=0.5)
    ax2.plot([0, 0], [0, 4.6], color="#777", lw=0.6)
    a = np.radians(50)
    ax2.plot([0, -4.6 * np.sin(a)], [0, 4.6 * np.cos(a)], color="#777", lw=0.6)
    tt = np.linspace(0, a, 30)
    ax2.plot(-2.2 * np.sin(tt), 2.2 * np.cos(tt), color=INK, lw=0.8)
    ax2.text(-1.0, 2.6, "θ", fontsize=10, style="italic")
    ax2.text(0, 4.9, "top, θ = 0 (tension under V)", ha="center", fontsize=7)
    ax2.text(-4.5, 0, "90°", ha="right", va="center", fontsize=8)
    ax2.text(0, -4.5, "180°", ha="center", va="top", fontsize=8)
    ax2.text(4.5, 0, "270°", ha="left", va="center", fontsize=8)
    ax2.text(0, -0.3, "OD 8 in, seen\nfrom the tip", ha="center", va="top", fontsize=7, color="#555")
    ax2.set_xlim(-7, 7); ax2.set_ylim(-6.3, 6.0)
    save(fig, "geometry")


# ---------------------------------------------------------------- 2. running loads
def fig_running_loads():
    pm, _ = make_pm("c30_u")
    fig, axs = plt.subplots(1, 2, figsize=(6.5, 2.5), sharex=True)
    names = [("torsion", "Torsion"), ("axial", "Axial"), ("bending", "Bending"), ("combined", "Combined (+T)")]
    cols = ["#2b5d9b", "#4c9a5a", "#d9822b", "#222222"]
    for (c, lab), col in zip(names, cols):
        th, Nx, Nxy, _ = section_loads(pm, loads(c), 0.0, 72)
        k = LBF / IN
        axs[0].plot(np.r_[th, 360], np.r_[Nx, Nx[0]] / k, color=col, lw=1.4, label=lab)
        axs[1].plot(np.r_[th, 360], np.r_[Nxy, Nxy[0]] / k, color=col, lw=1.4, label=lab)
    for ax, t in zip(axs, ["Nx at the root (lb/in)", "Nxy at the root (lb/in)"]):
        ax.set_title(t, fontsize=9, loc="left")
        ax.set_xticks(range(0, 361, 90)); ax.set_xlabel("θ from the top (deg)")
        ax.axhline(0, color="#999", lw=0.5)
        ax.spines[["top", "right"]].set_visible(False)
    axs[0].legend(frameon=False, fontsize=7, loc="lower left")
    fig.tight_layout()
    save(fig, "running_loads")


# ---------------------------------------------------------------- 3. flattened R map
MD = json.load(open(HERE / "mapdata.json"))


def fig_map(key, case, crit, name, cap=3.0, note=None):
    _, ent = make_pm(key)
    m = MD["maps"][f"{key}_{case}_{crit}"]
    xs = np.array(m["xs"])
    th = np.r_[m["theta"], 360]
    R = np.array(m["R"])
    Rg = np.c_[R, R[:, 0]].T
    fig, ax = plt.subplots(figsize=(6.5, 2.6))
    lv = np.linspace(1.0, cap, 21)
    cs = ax.contourf(xs, th, np.clip(Rg, 1.0, cap), levels=lv, cmap="viridis")
    if Rg.min() < 1.5 < Rg.max():
        ax.contour(xs, th, Rg, levels=[1.5], colors="white", linewidths=0.9, linestyles="--")
    draw_outlines(ax, ent)
    k = m["crit"]
    ax.plot(k["x"], k["theta"], marker="*", ms=12, mfc="white", mec=INK, mew=0.7)
    ax.set_xlabel("x from the root (in)"); ax.set_ylabel("θ from the top (deg)")
    ax.set_yticks(range(0, 361, 90)); ax.set_xlim(0, 36); ax.set_ylim(0, 360)
    cb = fig.colorbar(cs, ax=ax, pad=0.02, ticks=[1, 1.5, 2, 2.5, 3])
    cb.set_label(f"R, {crit.replace('_', ' ')} (capped at {cap:g})", fontsize=8)
    cb.outline.set_linewidth(0.4)
    ax.set_title(f"lowest R = {k['R']:.3f} at x = {k['x']:.1f} in, θ = {k['theta']:g}°, {k['mode']}, {k['n']}-ply wall",
                 fontsize=8, loc="right")
    fig.tight_layout()
    save(fig, name)
    return k


def draw_outlines(ax, ent, lw=1.1):
    for e in ent:
        if e["x1"] is None and e["th1"] - e["th0"] >= 360:
            continue
        x1 = 36 if e["x1"] is None else e["x1"]
        segs = [(0, 360)] if e["th1"] - e["th0"] >= 360 else (
            [(e["th0"], e["th1"])] if e["th0"] < e["th1"] else [(e["th0"], 360), (0, e["th1"])])
        for a, b in segs:
            ax.add_patch(Rectangle((0, a), x1, b - a, fc="none", ec="#ff5a5a" if e["tag"] == "A" else "#ffd166",
                                   lw=lw, ls="-"))


# ---------------------------------------------------------------- 4. ply-drop layup diagram
def count_grid(pm, nx=289, nth=145):
    xs = np.linspace(0, 36, nx) * IN
    xs[-1] = 36 * IN
    th = np.linspace(0, 360, nth)
    N = np.array([[sum(pm.mask(float(x), float(t))) for x in xs] for t in th])
    return xs / IN, th, N


def fig_drops(key, name, cuts=(0, 90, 180)):
    pm, ent = make_pm(key)
    d = DESIGNS[key]
    nl = len(d["layers"])
    xs, th, N = count_grid(pm)
    lv = sorted(set(N.ravel()))
    fig = plt.figure(figsize=(6.5, 2.2 + 1.55 * len(cuts)))
    gs = fig.add_gridspec(1 + len(cuts), 1, height_ratios=[1.35] + [1] * len(cuts), hspace=0.55)
    ax = fig.add_subplot(gs[0])
    greys = plt.get_cmap("Greys")
    cols = [greys(0.15 + 0.6 * i / max(len(lv) - 1, 1)) for i in range(len(lv))]
    cmap = ListedColormap(cols)
    norm = BoundaryNorm([v - 0.5 for v in lv] + [lv[-1] + 0.5], len(lv))
    ax.pcolormesh(xs, th, N, cmap=cmap, norm=norm, shading="auto")
    if len(lv) > 1:
        ax.contour(xs, th, N, levels=[v + 0.5 for v in lv[:-1]], colors=INK, linewidths=1.0)
    # label each region once
    from scipy import ndimage
    for v in lv:
        lab, n = ndimage.label(N == v)
        for i in range(1, n + 1):
            yy, xx = np.nonzero(lab == i)
            if yy.size < 60:
                continue
            dist = ndimage.distance_transform_edt(np.pad(lab == i, 1))[1:-1, 1:-1]
            j = np.argmax(dist[yy, xx] * (1 + 0.0 * xx))
            ax.text(xs[xx[j]], th[yy[j]], f"{v}", ha="center", va="center", fontsize=9, fontweight="bold",
                    color="white" if v == lv[-1] and len(lv) > 1 else INK)
    ax.set_yticks(range(0, 361, 90)); ax.set_ylabel("θ (deg)")
    ax.set_xlim(0, 36); ax.set_ylim(0, 360)
    ax.set_title("Plies in the local wall over the flattened tube (critical border sketch)", fontsize=9, loc="left")
    # thickness views
    for c, cut in enumerate(cuts):
        a2 = fig.add_subplot(gs[1 + c], sharex=ax)
        for k in range(1, nl + 1):
            pieces = [e for e in ent if e["layer"] == k]
            col = ply_color(pieces[0]["angle"], pieces[0]["tag"])
            for e in pieces:
                cov = (e["th1"] - e["th0"] >= 360) or (e["th0"] <= cut < e["th1"] if e["th0"] < e["th1"]
                                                      else (cut >= e["th0"] or cut < e["th1"]))
                if cov:
                    x1 = 36 if e["x1"] is None else e["x1"]
                    a2.add_patch(Rectangle((0, k - 0.4), x1, 0.8, fc=col, ec="none"))
                    if x1 < 36:
                        a2.plot([x1, x1], [k - 0.5, k + 0.5], color=INK, lw=0.6)
        a2.set_ylim(nl + 0.6, 0.4)
        step = 1 if nl <= 12 else 2
        a2.set_yticks(range(1, nl + 1, step))
        a2.tick_params(labelsize=7)
        a2.set_ylabel("layer", fontsize=8)
        a2.set_title(f"Outer half of the wall along the length at θ = {cut}° (layer 1 = outer; the inner half mirrors it)",
                     fontsize=8, loc="left")
        if c == len(cuts) - 1:
            a2.set_xlabel("x from the root (in)")
    handles = [Rectangle((0, 0), 1, 1, fc=C_TAPE), Rectangle((0, 0), 1, 1, fc=C_C0), Rectangle((0, 0), 1, 1, fc=C_C45)]
    fig.legend(handles, ["0° tape", "0/90 cloth", "±45 cloth"], loc="lower right", ncol=3, frameon=False, fontsize=8,
               bbox_to_anchor=(0.98, -0.01))
    save(fig, name)


# ---------------------------------------------------------------- 5. 3D ply solution
def fig_3d(key, name):
    pm, _ = make_pm(key)
    xs, th, N = count_grid(pm, nx=145, nth=145)
    lv = sorted(set(N.ravel()))
    pal = plt.get_cmap("Blues")
    col = {v: pal(0.25 + 0.6 * i / max(len(lv) - 1, 1)) for i, v in enumerate(lv)}
    fc = np.empty(N.shape + (4,))
    for v in lv:
        fc[N == v] = col[v]
    X, TH = np.meshgrid(xs, np.radians(th))
    Y, Z = 4 * np.sin(-TH), 4 * np.cos(TH)
    fig = plt.figure(figsize=(6.5, 2.6))
    for i, (elev, lab) in enumerate([(30, "seen from above (top, θ = 0)"), (-30, "seen from below (bottom, θ = 180°)")]):
        ax = fig.add_subplot(1, 2, i + 1, projection="3d")
        ax.plot_surface(X, Y, Z, facecolors=fc, rstride=1, cstride=1, linewidth=0, antialiased=False, shade=False)
        ax.set_box_aspect((36, 8, 8), zoom=1.25)
        ax.view_init(elev=elev, azim=-60)
        ax.set_axis_off()
        ax.set_title(lab, fontsize=8, y=0.92)
        ax.text(0, 0, -6 if elev > 0 else 6, "root", fontsize=7, ha="center")
        ax.text(36, 0, -6 if elev > 0 else 6, "tip", fontsize=7, ha="center")
    handles = [Rectangle((0, 0), 1, 1, fc=col[v]) for v in lv]
    fig.legend(handles, [f"{v} plies" for v in lv], loc="lower center", frameon=False, fontsize=8, ncol=len(lv))
    fig.subplots_adjust(wspace=0.0, left=0, right=1, top=1, bottom=0.08)
    save(fig, name)


# ---------------------------------------------------------------- 6. buckling along the length
def fig_buckling(keys_cases, name):
    fig, ax = plt.subplots(figsize=(6.5, 3.1))
    cols = ["#2b5d9b", "#d9822b", "#4c9a5a"]
    for (key, case, lab), col in zip(keys_cases, cols):
        b = MD["buck"][f"{key}_{case}"]
        ax.plot(b["x"], b["smeared"], color=col, lw=1.5, label=f"{lab}: wall averaged around the tube")
        ax.plot(b["x"], b["weakest"], color=col, lw=1.0, ls="--", label=f"{lab}: weakest local wall")
    ax.axhline(1.5, color="#888", lw=0.6)
    ax.set_xlabel("x from the root (in)"); ax.set_ylabel("buckling load factor λ")
    ax.set_xlim(0, 36); ax.set_ylim(1.2, 3.6)
    ax.spines[["top", "right"]].set_visible(False)
    ax.legend(frameon=False, fontsize=7, ncol=2, loc="upper center", bbox_to_anchor=(0.5, -0.25))
    fig.tight_layout()
    save(fig, name)


def fig_tailored_loads(name):
    fig, axs = plt.subplots(1, 2, figsize=(6.5, 2.5), sharex=True)
    for key, ls, lab in [("c30_u", "--", "uniform 30-ply wall"), ("c30", "-", "tailored 30-ply wall")]:
        r = MD["loads"][key]["6"]
        th = np.r_[r["theta"], 360]
        axs[0].plot(th, np.r_[r["Nx"], r["Nx"][0]], color=INK if key == "c30" else "#888", ls=ls, lw=1.3, label=lab)
        axs[1].plot(th, np.r_[r["Nxy"], r["Nxy"][0]], color=INK if key == "c30" else "#888", ls=ls, lw=1.3, label=lab)
    for ax, t in zip(axs, ["Nx at x = 6 in, combined (lb/in)", "Nxy at x = 6 in, combined (lb/in)"]):
        ax.set_title(t, fontsize=9, loc="left"); ax.set_xticks(range(0, 361, 90)); ax.set_xlabel("θ from the top (deg)")
        for e in (45, 135, 225, 315):
            ax.axvline(e, color="#ccc", lw=0.6, zorder=0)
        ax.spines[["top", "right"]].set_visible(False)
    axs[0].legend(frameon=False, fontsize=7)
    fig.tight_layout()
    save(fig, name)


if __name__ == "__main__":
    which = sys.argv[1:] or ["all"]
    out = {}
    if "all" in which or "base" in which:
        fig_geometry(); fig_running_loads()
    if "all" in which or "maps" in which:
        for kk in MD["maps"]:
            key, rest = (kk.split("_", 1) if not kk.startswith(("bending_u", "c30_u", "c36_u")) else (kk[:kk.index("_", kk.index("_") + 1)], kk[kk.index("_", kk.index("_") + 1) + 1:]))
            case, crit = rest.split("_", 1)
            fig_map(key, case, crit, f"map_{key}_{case}_{crit}")
        fig_tailored_loads("tailored_loads")
    if "all" in which or "drops" in which:
        for key in ["torsion", "axial", "bending", "c30", "c36"]:
            fig_drops(key, f"drops_{key}", cuts=(0, 90) if key in ("torsion", "axial") else (0, 90, 180))
        for key in ["bending", "c30", "c36"]:
            fig_3d(key, f"iso_{key}")
    if "all" in which or "buck" in which:
        fig_buckling([("bending", "bending", "Bending wall"), ("c30", "reversed", "30-ply, combined (−T)"),
                      ("c36", "reversed", "36-ply, combined (−T)")], "buckling")
    print("figures done")
