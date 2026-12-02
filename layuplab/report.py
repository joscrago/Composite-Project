"""Console and self-contained HTML reports (plots embedded as inline SVG)."""
from __future__ import annotations

import html
import io
import json
from datetime import datetime

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402

from . import __version__  # noqa: E402
from .analysis import AnalysisResult  # noqa: E402
from .failure import CRITERION_NAMES, MODE_NAMES, mode_label  # noqa: E402
from .layup import compact_notation, format_layup, laminate_family  # noqa: E402
from .materials import LB_IN3, Units  # noqa: E402

# Reference palette (dataviz skill, light mode)
C1, C2, C3 = "#257de0", "#f47230", "#00b894"
INK, INK2, GRID, AXIS = "#191919", "#666666", "#e7e7e7", "#c2c2c2"
# angle families -> fixed categorical order (identity also carried by direct text labels)
FAMILY_COLORS = {0.0: "#257de0", 22.5: "#00b894", 30.0: "#f2a600", 45.0: "#f47230",
                 60.0: "#ee7fac", 90.0: "#6a4ce2"}
FALLBACK = "#008a17"

_LOADS = ("Nx", "Ny", "Nxy", "Mx", "My", "Mxy")

plt.rcParams.update({
    "font.family": ["DejaVu Sans"], "font.size": 9, "axes.edgecolor": AXIS,
    "axes.labelcolor": INK2, "xtick.color": INK2, "ytick.color": INK2,
    "axes.grid": True, "grid.color": GRID, "grid.linewidth": 0.6,
    "axes.spines.top": False, "axes.spines.right": False, "svg.fonttype": "none",
    "legend.frameon": False, "axes.titlesize": 10, "axes.titlecolor": INK,
})


def _svg(fig) -> str:
    buf = io.StringIO()
    fig.savefig(buf, format="svg", bbox_inches="tight")
    plt.close(fig)
    s = buf.getvalue()
    return s[s.find("<svg"):]


def _fmt(v, nd=4):
    if v is None:
        return "—"
    if isinstance(v, str):
        return v
    if not np.isfinite(v):
        return "∞"
    if abs(v) < 1e-10:
        return "0"
    a = abs(v)
    if a >= 1e5 or a < 1e-3:
        return f"{v:.{nd - 1}e}"
    return f"{v:.{nd}g}"


# ===================================================================== plots
def plot_stack(res: AnalysisResult, units: Units):
    lam = res.laminate
    n = len(lam.plies)
    states = res.progressive.final_state if res.progressive else ["intact"] * n
    W = 10.0
    multi = len({p.tag for p in lam.plies}) > 1
    fig, ax = plt.subplots(figsize=(6.0, 6.0 * (n + 1.2) / 17.5 + 0.3))
    for k, p in enumerate(lam.plies):
        r = n - 1 - k                      # ply 1 drawn on top
        col = FAMILY_COLORS.get(abs(p.angle), FALLBACK)
        ax.add_patch(plt.Rectangle((0, r), W, 1, facecolor=col, alpha=0.20, edgecolor="white", lw=2))
        t = np.radians(p.angle)
        dx, dy = 0.36 * np.cos(t), 0.36 * np.sin(t)
        for xc in np.arange(0.55, W - 0.2, 0.9):
            ax.plot([xc - dx, xc + dx], [r + 0.5 - dy, r + 0.5 + dy], color=col, lw=1.5,
                    solid_capstyle="round")
            if p.material.is_fabric:       # fill yarns: short strokes at +90° to the warp
                ax.plot([xc + dy * 0.7, xc - dy * 0.7], [r + 0.5 - dx * 0.7, r + 0.5 + dx * 0.7], color=col,
                        lw=0.9, alpha=0.55, solid_capstyle="round")
        lab = f"{k + 1}:  {p.angle:+g}°" if p.angle else f"{k + 1}:  0°"
        if multi:
            lab += f"  {p.tag}"
        ax.text(W + 0.35, r + 0.5, lab, va="center", ha="left", color=INK, fontsize=8)
        if states[k] != "intact":
            ax.text(W + (3.5 if multi else 2.9), r + 0.5, "✕ fiber failed" if states[k] == "fiber failed" else "≈ matrix cracked",
                    va="center", ha="left", color=INK2, fontsize=7.5)
    ax.plot([-0.15, W + 0.15], [n / 2, n / 2], color=INK2, lw=0.8, ls=(0, (4, 3)))
    ax.text(-0.3, n / 2, "mid-plane", ha="right", va="center", fontsize=7, color=INK2)
    ax.text(-0.3, n - 0.5, "top\n(z = −h/2)", ha="right", va="center", fontsize=7, color=INK2)
    ax.set_xlim(-2.6, W + (7.4 if multi else 6.8))
    ax.set_ylim(-0.1, n + 0.1)
    ax.set_aspect("equal")
    ax.axis("off")
    ax.set_title("Stacking sequence (lines = fiber direction seen from above)", loc="left")
    return _svg(fig)


def plot_through_thickness(res: AnalysisResult, units: Units):
    lam = res.laminate
    sf, su = units.stress
    lf, lu = units.length
    comps = (("σ₁ (fiber dir.)", 0), ("σ₂ (transverse)", 1), ("τ₁₂ (shear)", 2))
    fig, axes = plt.subplots(1, 3, figsize=(9.6, 3.6), sharey=True)
    has_res = res.load.dT != 0 or res.load.dC != 0
    for ax, (lab, c) in zip(axes, comps):
        for resp, col, name, ls in ((res.applied, C1, "Applied + residual", "-"),
                                    (res.residual, C2, "Residual only", (0, (4, 2)))):
            if resp is res.residual and not has_res:
                continue
            zz, vv = [], []
            for p in resp.plies:
                zz += [p.z[0] * lf, p.z[2] * lf]
                vv += [p.stress_12[0, c] * sf, p.stress_12[2, c] * sf]
            ax.plot(vv, zz, color=col, lw=2, ls=ls, label=name)
        for zi in lam.z:
            ax.axhline(zi * lf, color=GRID, lw=0.6, zorder=0)
        ax.axvline(0, color=AXIS, lw=0.8)
        ax.set_title(lab, loc="left")
        ax.set_xlabel(f"stress [{su}]")
    axes[0].set_ylim(lam.z[-1] * lf, lam.z[0] * lf)
    axes[0].set_ylabel(f"z [{lu}]")
    if has_res:
        axes[0].legend(loc="lower left", fontsize=7.5)
    fig.suptitle("Ply stresses in material axes through the thickness", x=0.02, ha="left",
                 color=INK, fontsize=10)
    fig.tight_layout()
    return _svg(fig)


def plot_progressive(res: AnalysisResult, units: Units):
    pr = res.progressive
    comp = pr.curve_component.split(" vs ")[0]
    ci = _LOADS.index(comp)
    load_val = res.load.mech[ci]
    ff, fu = units.force_res if ci < 3 else units.moment_res
    is_strain = ci < 3
    x = np.array(pr.curve_strain) * (1e6 if is_strain else units.curvature[0])
    y = np.array(pr.curve_load) * load_val * ff
    collapsed = pr.collapsed and len(x) > 2
    xp, yp = (x[:-1], y[:-1]) if collapsed else (x, y)
    fig, ax = plt.subplots(figsize=(6.6, 3.9))
    ax.plot(xp, yp, color=C1, lw=2, label="Laminate response (ply discount)")
    xs_span = (xp.max() - xp.min()) or 1.0
    groups = []   # nearby events share one label, e.g. "2–4"
    for e in pr.events:
        i = min(e.curve_index, len(xp) - 1)
        casc = e.trigger == "cascade"
        ax.plot(xp[i], yp[i], marker="D" if casc else "o", ms=8, color=C2 if casc else C1,
                mec="white", mew=1.5, zorder=5 if casc else 6)
        if groups and np.isclose(yp[i], groups[-1]["y"]) and abs(xp[i] - groups[-1]["x"]) < 0.04 * xs_span:
            groups[-1]["steps"].append(e.step)
        else:
            groups.append({"x": xp[i], "y": yp[i], "steps": [e.step]})
    for g in groups:
        st_ = g["steps"]
        lab = str(st_[0]) if len(st_) == 1 else (f"{st_[0]}–{st_[-1]}" if st_ == list(range(st_[0], st_[-1] + 1))
                                                 else ", ".join(map(str, st_)))
        ax.annotate(lab, (g["x"], g["y"]), textcoords="offset points", xytext=(6, -13), fontsize=8, color=INK)
    span = (xp.max() - xp.min()) or 1.0
    if collapsed:
        ax.annotate("", xy=(xp[-1] + 0.10 * span, yp[-1]), xytext=(xp[-1], yp[-1]),
                    arrowprops=dict(arrowstyle="->", color=INK2, lw=1))
        ax.text(xp[-1] + 0.11 * span, yp[-1], "collapse", va="center", ha="left", fontsize=7.5, color=INK2)
    lo_y = min(0.0, yp.min(), load_val * ff); hi_y = max(0.0, yp.max(), load_val * ff)
    pad = 0.08 * ((hi_y - lo_y) or 1.0)
    ax.set_ylim(lo_y - pad, hi_y + pad)
    ax.set_xlim(xp.min() - 0.05 * span, xp.max() + 0.25 * span)
    ax.plot([], [], "o", color=C1, ms=8, mec="white", label="Failure event (load increase)")
    ax.plot([], [], "D", color=C2, ms=8, mec="white", label="Cascade event (same load)")
    ax.axhline(load_val * ff, color=INK2, lw=0.8, ls=(0, (4, 3)))
    ax.annotate("applied", (1.0, load_val * ff), xycoords=("axes fraction", "data"), xytext=(2, 0),
                textcoords="offset points", va="center", fontsize=7.5, color=INK2)
    sym = {"Nx": "εx⁰", "Ny": "εy⁰", "Nxy": "γxy⁰", "Mx": "κx", "My": "κy", "Mxy": "κxy"}[comp]
    ax.set_xlabel(f"mid-plane strain {sym} [µε]" if is_strain else f"curvature {sym} [{units.curvature[1]}]")
    ax.set_ylabel(f"{comp} [{fu}]")
    ax.set_title("Progressive failure: load vs. strain (numbers = event step)", loc="left")
    ax.legend(loc="lower right", fontsize=7.5)
    return _svg(fig)


def plot_envelope(res: AnalysisResult, units: Units):
    env = res.envelope
    ff, fu = units.force_res
    fig, ax = plt.subplots(figsize=(5.2, 5.0))
    series = [("ultimate", "Ultimate (progressive)", C2, "-"),
              ("fpf", "First-ply failure", C1, "-"),
              ("fpf_no_residual", "FPF, no residual stress", C3, (0, (4, 2)))]
    for key, name, col, ls in series:
        if key not in env:
            continue
        x, y = env[key]
        x = np.append(x, x[0]) * ff; y = np.append(y, y[0]) * ff
        ax.plot(x, y, color=col, lw=2, ls=ls, label=name)
    N = res.load.N
    if N[0] or N[1]:
        ax.plot(N[0] * ff, N[1] * ff, marker="o", ms=8, color=INK, mec="white", mew=1.5, zorder=5)
        ax.annotate("applied", (N[0] * ff, N[1] * ff), textcoords="offset points", xytext=(6, 6),
                    fontsize=8, color=INK)
    ax.axhline(0, color=AXIS, lw=0.8); ax.axvline(0, color=AXIS, lw=0.8)
    ax.set_xlabel(f"Nx [{fu}]"); ax.set_ylabel(f"Ny [{fu}]")
    ax.set_aspect("equal", adjustable="datalim")
    ax.set_title(f"Failure envelope in Nx–Ny (Nxy = 0), {CRITERION_NAMES[res.settings.criterion]}",
                 loc="left")
    ax.legend(loc="upper left", fontsize=7.5, bbox_to_anchor=(0, -0.13), ncol=2)
    return _svg(fig)


def plot_directional(res: AnalysisResult, units: Units):
    mf, mu = units.modulus
    phis = np.linspace(0, 360, 145)
    Ex = np.array([res.laminate.rotated(p).engineering_constants()["Ex"] for p in phis]) * mf
    fig = plt.figure(figsize=(4.6, 4.3))
    ax = fig.add_subplot(projection="polar")
    ax.plot(np.radians(phis), Ex, color=C1, lw=2)
    ax.set_title(f"In-plane modulus E(φ) [{mu}] vs. load direction φ", loc="left", pad=16)
    ax.tick_params(colors=INK2, labelsize=7.5)
    ax.grid(color=GRID)
    ax.spines["polar"].set_color(AXIS)
    return _svg(fig)


# ===================================================================== tables / html
CSS = """
:root{--ink:#191919;--ink2:#666;--grid:#e7e7e7;--axis:#c2c2c2;--plane:#f9f9f9;--blue:#257de0}
*{box-sizing:border-box}
body{font-family:system-ui,-apple-system,"Segoe UI",sans-serif;color:var(--ink);background:var(--plane);
 margin:0;line-height:1.45;font-size:14px}
main{max-width:1060px;margin:0 auto;padding:28px 22px 60px}
h1{font-size:22px;margin:0 0 4px} h2{font-size:17px;margin:34px 0 10px;padding-top:8px;border-top:1px solid var(--grid)}
h3{font-size:14px;margin:18px 0 6px}
.sub{color:var(--ink2);margin:0 0 18px}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:10px;margin:14px 0}
.card{background:#fff;border:1px solid rgba(11,11,11,.1);border-radius:8px;padding:12px 14px}
.card .k{color:var(--ink2);font-size:12px}.card .v{font-size:22px;font-weight:600;margin-top:2px}
.card .d{color:var(--ink2);font-size:12px;margin-top:2px}
table{border-collapse:collapse;background:#fff;font-size:12.5px;margin:6px 0 10px;width:100%}
th,td{border-bottom:1px solid var(--grid);padding:5px 8px;text-align:right;font-variant-numeric:tabular-nums;vertical-align:top}
th{color:var(--ink2);font-weight:600;background:#fbfbfb} td.l,th.l{text-align:left}
.fig{background:#fff;border:1px solid rgba(11,11,11,.1);border-radius:8px;padding:12px;margin:10px 0;overflow-x:auto}
.fig svg{max-width:100%;height:auto}
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:12px} @media(max-width:820px){.grid2{grid-template-columns:1fr}}
.tag{display:inline-block;border:1px solid var(--axis);border-radius:10px;padding:0 8px;font-size:12px;margin:2px 4px 2px 0;background:#fff}
.warn{background:#fff8e6;border:1px solid #f2d48a;border-radius:8px;padding:8px 12px;margin:8px 0;font-size:13px}
.event{background:#fff;border:1px solid rgba(11,11,11,.1);border-radius:8px;padding:12px 14px;margin:10px 0}
.event .hd{font-weight:600}.event .meta{color:var(--ink2);font-size:12.5px}
.event ul{margin:6px 0 0 18px;padding:0}.small{font-size:12.5px;color:var(--ink2)}
code{background:#f1f1f1;padding:1px 4px;border-radius:4px}
"""


def _angles(angs):
    u = sorted(set(angs))
    if len(u) == 2 and u[0] == -u[1]:
        return f"±{abs(u[0]):g}°"
    return "/".join(f"{a:g}°" for a in u)


def _table(headers, rows, left_cols=(0,)):
    h = "".join(f'<th class="{"l" if i in left_cols else ""}">{html.escape(str(x))}</th>'
                for i, x in enumerate(headers))
    body = ""
    for r in rows:
        body += "<tr>" + "".join(f'<td class="{"l" if i in left_cols else ""}">{x}</td>'
                                 for i, x in enumerate(r)) + "</tr>"
    return f"<table><thead><tr>{h}</tr></thead><tbody>{body}</tbody></table>"


def _matrix(M, f):
    return _table(["", "1", "2", "6"], [[["1", "2", "6"][i]] + [_fmt(M[i, j] * f, 5) for j in range(3)]
                                        for i in range(3)])


def _load_str(res, lf, units):
    ff, fu = units.force_res
    mf, mu = units.moment_res
    parts = []
    for i, v in enumerate(res.load.mech):
        if v:
            f, u = (ff, fu) if i < 3 else (mf, mu)
            parts.append(f"{_LOADS[i]} = {_fmt(lf * v * f, 4)} {u}")
    return ", ".join(parts) if parts else "none"


def to_html(res: AnalysisResult, units: Units | None = None, title: str | None = None) -> str:
    u = units or Units("SI")
    lam = res.laminate
    cls = res.classification
    st = res.settings
    mat0 = lam.plies[0].material
    sf, su = u.stress; mf, mu = u.modulus; lf, lu = u.length
    cf, cu = u.cte; tf, tu = u.dtemp
    pr = res.progressive
    crit_name = CRITERION_NAMES[st.criterion]
    E = []
    E.append(f"<h1>{html.escape(title or 'Laminate analysis report')}</h1>")
    E.append(f'<p class="sub">Crago\'s CLA v{__version__} · {datetime.now():%Y-%m-%d %H:%M} · '
             f'Classical Laminate Theory with hygrothermal residual stress and progressive ply-discount failure</p>')

    # ---------------- summary cards
    flags = [k for k in ("symmetric", "balanced", "quasi_isotropic", "cross_ply", "angle_ply") if cls[k]]
    E.append(f"<p><b>Layup</b> <code>{html.escape(lam.notation)}</code> → "
             f"<code>[{format_layup(lam.angles)}]</code> &nbsp; <b>Material</b> "
             f"{html.escape(_materials_str(lam))}</p>")
    E.append("<p>" + "".join(f'<span class="tag">{f.replace("_", "-")}</span>' for f in flags) + "</p>")
    for w in cls["warnings"]:
        E.append(f'<div class="warn">⚠ {html.escape(w)}</div>')
    cards = [("Plies / thickness", f"{cls['n_plies']} / {_fmt(lam.h * lf, 4)} {lu}",
              f"areal weight {_fmt(lam.areal_weight(), 4)} g/m²" if lam.areal_weight() else "")]
    cards.append(("Applied load", _load_str(res, 1.0, u),
                  f"ΔT = {_fmt(res.load.dT * tf, 4)} {tu}" + (f", ΔC = {res.load.dC:g}" if res.load.dC else "")))
    if pr:
        fpfe = pr.events[0] if pr.events else None
        if fpfe:
            cards.append(("First-ply failure (FPF)", f"R = {_fmt(pr.fpf, 4)}",
                          f"ply {', '.join(map(str, fpfe.plies))} ({_angles([lam.plies[q - 1].angle for q in fpfe.plies])}) · {fpfe.mode_detail} · "
                          f"MS = {_fmt(pr.fpf - 1, 3)}"))
        cards.append(("Ultimate (last-ply) failure", f"R = {_fmt(pr.ultimate, 4)}",
                      f"MS = {_fmt(pr.ultimate - 1, 3)} · {len(pr.events)} failure events, "
                      f"{sum(e.trigger == 'cascade' for e in pr.events)} cascade"))
    E.append('<div class="cards">' + "".join(
        f'<div class="card"><div class="k">{k}</div><div class="v">{v}</div><div class="d">{d}</div></div>'
        for k, v, d in cards) + "</div>")
    E.append(f'<p class="small">R is the factor on the applied mechanical load at which the event occurs '
             f'(hygrothermal residual stresses held constant). R &lt; 1 means the applied load already causes it. '
             f'Margin of safety MS = R − 1. Criterion: <b>{crit_name}</b>.</p>')

    # ---------------- stack + directional
    E.append('<div class="grid2"><div class="fig">' + plot_stack(res, u) + '</div><div class="fig">'
             + plot_directional(res, u) + "</div></div>")

    # ---------------- material
    E.append("<h2>1 · Lamina (ply) properties</h2>")
    by_tag = {}
    for p in lam.plies:
        by_tag.setdefault(p.tag, p.material)
    dens = (1.0, "g/cm³") if u.system == "SI" else (1 / LB_IN3, "lb/in³")
    for tag, m in sorted(by_tag.items()):
        allow = list(m.strain_allowables.values())
        from_str = " (strength ÷ modulus)" if m.e1t is None else ""
        rows = [
            ["Form", "Woven fabric (1 = warp, 2 = fill)" if m.is_fabric else "Unidirectional tape"],
            ["E₁ / E₂ / G₁₂", f"{_fmt(m.E1 * mf)} / {_fmt(m.E2 * mf)} / {_fmt(m.G12 * mf)} {mu}"],
            ["ν₁₂ / ν₂₁", f"{_fmt(m.nu12)} / {_fmt(m.nu21)}"],
            ["Xt / Xc", f"{_fmt(m.Xt * sf)} / {_fmt(m.Xc * sf)} {su}"],
            ["Yt / Yc", f"{_fmt(m.Yt * sf)} / {_fmt(m.Yc * sf)} {su}"],
            ["S₁₂", f"{_fmt(m.S * sf)} {su}"],
            ["Strain allowables ε₁t / ε₁c / ε₂t / ε₂c / γ₁₂",
             " / ".join(f"{a * 1e6:,.0f}" for a in allow) + " µε" + from_str],
            ["α₁ / α₂", f"{_fmt(m.alpha1 * cf)} / {_fmt(m.alpha2 * cf)} {cu}"],
            ["β₁ / β₂", f"{_fmt(m.beta1)} / {_fmt(m.beta2)}"],
            ["Ply thickness", f"{_fmt(m.t_ply * lf)} {lu}"],
            ["Density / Vf", (f"{_fmt(m.density * dens[0])} {dens[1]}" if m.density else "—")
             + f" / {_fmt(m.Vf) if m.Vf else '—'}"],
            ["Source", html.escape(m.source + (" — " + m.note if m.note else ""))],
        ]
        head = f"Material {tag}: {m.name}" if len(by_tag) > 1 else m.name
        E.append(f"<h3>{html.escape(head)}</h3>" + _table(["Property", "Value"], rows, left_cols=(0, 1)))
        Q = m.Q()
        E.append(f"<h3>Reduced stiffness [Q]{f' of {tag}' if len(by_tag) > 1 else ''} ({mu})</h3>" + _matrix(Q, mf))

    # ---------------- laminate properties
    c = res.constants
    E.append("<h2>2 · Laminate properties</h2>")
    rows = [
        ["Ex / Ey (in-plane)", f"{_fmt(c['Ex'] * mf)} / {_fmt(c['Ey'] * mf)} {mu}"],
        ["Gxy (in-plane)", f"{_fmt(c['Gxy'] * mf)} {mu}"],
        ["νxy / νyx", f"{_fmt(c['nuxy'])} / {_fmt(c['nuyx'])}"],
        ["ηxy,x / ηxy,y (shear–extension)", f"{_fmt(c['eta_xs'])} / {_fmt(c['eta_ys'])}"],
        ["Exᶠ / Eyᶠ / Gxyᶠ (flexural)", f"{_fmt(c['Exf'] * mf)} / {_fmt(c['Eyf'] * mf)} / {_fmt(c['Gxyf'] * mf)} {mu}"],
        ["αx / αy / αxy (laminate CTE)", f"{_fmt(res.thermal['alpha_x'] * cf)} / {_fmt(res.thermal['alpha_y'] * cf)} / "
                                         f"{_fmt(res.thermal['alpha_xy'] * cf)} {cu}"],
        ["Thermal curvature κx / κy / κxy per degree",
         f"{_fmt(res.thermal['kappa_x'] * u.curvature[0] / tf)} / {_fmt(res.thermal['kappa_y'] * u.curvature[0] / tf)} / "
         f"{_fmt(res.thermal['kappa_xy'] * u.curvature[0] / tf)} {u.curvature[1]}/{tu}"],
        ["βx / βy (moisture swelling)", f"{_fmt(res.moisture['beta_x'])} / {_fmt(res.moisture['beta_y'])}"],
    ]
    E.append(_table(["Property", "Value"], rows, left_cols=(0, 1)))
    E.append('<div class="grid2"><div>' + f"<h3>[A] ({u.force_res[1]})</h3>" + _matrix(lam.A, u.force_res[0]) +
             f"<h3>[B] ({u.B_unit[1]})</h3>" + _matrix(lam.B, u.B_unit[0]) + "</div><div>" +
             f"<h3>[D] ({u.D_unit[1]})</h3>" + _matrix(lam.D, u.D_unit[0]) +
             f"<h3>Hygrothermal resultants at ΔT, ΔC</h3>" +
             _table(["", "x", "y", "xy"], [
                 [f"N<sup>T+H</sup> ({u.force_res[1]})"] + [_fmt(v * u.force_res[0]) for v in res.residual.NT],
                 [f"M<sup>T+H</sup> ({u.moment_res[1]})"] + [_fmt(v * u.moment_res[0]) for v in res.residual.MT]]) +
             "</div></div>")

    # ---------------- residual stresses
    if res.load.dT or res.load.dC:
        E.append("<h2>3 · Hygrothermal residual stresses (no mechanical load)</h2>")
        E.append(f'<p class="small">Free thermal/moisture strain mismatch between plies of different orientation '
                 f'locks in stress on cool-down from cure (ΔT = {_fmt(res.load.dT * tf)} {tu}). '
                 f'These stresses are present before any load is applied.</p>')
        rows = []
        for p in res.residual.plies:
            s = p.stress_12[1] * sf
            rows.append([f"{p.index}", f"{p.angle:g}°", _fmt(s[0]), _fmt(s[1]), _fmt(s[2]),
                         _fmt(p.strain_xy[1][0] * 1e6), _fmt(p.strain_xy[1][1] * 1e6)])
        E.append(_table(["Ply", "θ", f"σ₁ [{su}]", f"σ₂ [{su}]", f"τ₁₂ [{su}]", "εx total [µε]", "εy total [µε]"],
                        rows, left_cols=()))
        E.append(f'<p class="small">Mid-plane strain from ΔT alone: εx⁰ = {_fmt(res.residual.eps0[0] * 1e6)} µε, '
                 f'εy⁰ = {_fmt(res.residual.eps0[1] * 1e6)} µε, γxy⁰ = {_fmt(res.residual.eps0[2] * 1e6)} µε; '
                 f'curvature κ = ({", ".join(_fmt(k * u.curvature[0]) for k in res.residual.kappa)}) {u.curvature[1]}.</p>')

    # ---------------- applied ply stresses
    E.append("<h2>4 · Ply stresses, strains and failure at the applied load</h2>")
    E.append(f'<p class="small">Mid-plane strains ε⁰ = ({", ".join(_fmt(v * 1e6) for v in res.applied.eps0)}) µε; '
             f'curvatures κ = ({", ".join(_fmt(v * u.curvature[0]) for v in res.applied.kappa)}) {u.curvature[1]}. '
             f'Each row is the critical point (top/mid/bottom) of the ply for {crit_name}.</p>')
    rows = []
    loc_i = {"top": 0, "mid": 1, "bottom": 2}
    for p, ps in zip(res.applied.plies, res.ply_strengths):
        j = loc_i.get(ps.location, 0)
        sx = p.stress_xy[j] * sf; s12 = p.stress_12[j] * sf; e12 = p.strain_12[j] * 1e6
        rows.append([f"{p.index}", f"{p.angle:g}°", ps.location or "—",
                     _fmt(sx[0]), _fmt(sx[1]), _fmt(sx[2]), _fmt(s12[0]), _fmt(s12[1]), _fmt(s12[2]),
                     _fmt(e12[0]), _fmt(e12[1]), _fmt(e12[2]), _fmt(ps.fi_applied, 3), _fmt(ps.R, 4),
                     mode_label(ps.mode, lam.plies[p.index - 1].material.is_fabric) if ps.mode else "—"])
    E.append(_table(["Ply", "θ", "at", f"σx", f"σy", f"τxy", "σ₁", "σ₂", "τ₁₂", "ε₁ µε", "ε₂ µε", "γ₁₂ µε",
                     "FI", "R", "Mode"], rows, left_cols=(14,)))
    E.append(f'<p class="small">Stresses in {su}. Strains are mechanical (stress-producing) strains in material axes. '
             f'FI = failure index at the applied load (≥ 1 fails; quadratic for Tsai–Hill/Tsai–Wu/Hashin, '
             f'linear for max stress/strain).</p>')
    E.append('<div class="fig">' + plot_through_thickness(res, u) + "</div>")

    if res.comparison:
        E.append("<h3>First-ply failure by criterion</h3>")
        rows = []
        for k, v in res.comparison.items():
            rows.append([CRITERION_NAMES[k], _fmt(v["R"], 4), _fmt(v["R"] - 1, 3) if np.isfinite(v["R"]) else "∞",
                         _load_str(res, v["R"], u) if np.isfinite(v["R"]) else "—",
                         ", ".join(map(str, v["plies"])), f"{v['angle']:g}°" if v["angle"] is not None else "—",
                         MODE_NAMES.get(v["mode"], "—")])
        E.append(_table(["Criterion", "R (FPF)", "MS", "FPF load", "Plies", "θ", "Mode"], rows,
                        left_cols=(0, 3, 6)))

    # ---------------- progressive failure
    if pr:
        E.append("<h2>5 · Progressive failure and cascade (secondary) effects</h2>")
        E.append(f'<p class="small">Ply-discount method: when a ply fails, its stiffness is knocked down '
                 f'(matrix modes → E₂, G₁₂, ν₁₂ × {st.degradation:g}; fiber modes → all moduli × {st.degradation:g}), '
                 f'ABD is rebuilt, residual stresses are recomputed, and every surviving ply is re-checked '
                 f'<i>at the same load</i>. A ply that now fails without any load increase is a <b>cascade</b> '
                 f'failure caused by load redistribution. Then the load is increased to the next failure.</p>')
        E.append('<div class="fig">' + plot_progressive(res, u) + "</div>")
        for e in pr.events:
            sa, sb = e.stiffness_after, e.stiffness_before
            def pct(k):
                return f"{100 * sa[k] / sb[k]:.0f}%" if sb[k] else "—"
            trig = {"cascade": "⟲ CASCADE: failed at constant load due to redistribution",
                    "load increase": "↑ load increase", "residual stress": "◆ residual stress alone (before load)"}[e.trigger]
            plies = ", ".join(f"{q}" for q in e.plies)
            E.append('<div class="event">')
            E.append(f'<div class="hd">Event {e.step}: {html.escape(e.mode_detail)} in ply {plies} '
                     f'({_angles([lam.plies[q - 1].angle for q in e.plies])})</div>')
            E.append(f'<div class="meta">R = {_fmt(e.load_factor, 4)} → {_load_str(res, e.load_factor, u)} · '
                     f'{trig} · at ply {e.location}</div>')
            E.append(f'<div class="meta">Laminate stiffness retained: Ex {pct("Ex")}, Ey {pct("Ey")}, '
                     f'Gxy {pct("Gxy")} · laminate CTE now αx = {_fmt(e.cte_after["alpha_x"] * cf, 3)}, '
                     f'αy = {_fmt(e.cte_after["alpha_y"] * cf, 3)} {cu}</div>')
            items = [f"<b>Physical consequence:</b> {html.escape(e.effect)}"]
            if e.redistribution:
                groups = {}
                for ch in e.redistribution:
                    if not np.isfinite(ch.R_before) and not np.isfinite(ch.R_after):
                        continue
                    arrow = f"{_fmt(ch.R_before, 3)} → {_fmt(ch.R_after, 3)}"
                    flag = " <b>(will cascade)</b>" if ch.R_after <= e.load_factor * (1 + 1e-9) else ""
                    ds = ", ".join(f"{n}{'+' if v >= 0 else ''}{_fmt(v * sf, 3)}"
                                   for n, v in zip(("Δσ₁ ", "Δσ₂ ", "Δ|τ₁₂| "), (ch.dsig[0], ch.dsig[1], ch.dsig[2]))
                                   if abs(v * sf) > 1e-3)
                    key = f": R {arrow}{flag}" + (f"; {ds} {su}" if ds else "")
                    groups.setdefault(key, []).append(ch)
                rd = []
                for key, chs in groups.items():
                    rd.append(f"ply {', '.join(str(c.ply) for c in chs)} ({_angles([c.angle for c in chs])})" + key)
                if rd:
                    items.append("<b>Load redistribution to surviving plies:</b> " + "; ".join(rd))
            for cpl in e.coupling:
                items.append("<b>New coupling:</b> " + html.escape(cpl))
            if e.interfaces:
                items.append("<b>Delamination-prone interfaces (heuristic, Δθ ≥ 45°):</b> " +
                             html.escape("; ".join(e.interfaces)))
            E.append("<ul>" + "".join(f"<li>{i}</li>" for i in items) + "</ul></div>")
        E.append(f'<p><b>End state:</b> {html.escape(pr.collapse_reason)}</p>')
        rows = [[f"{k + 1}", f"{lam.plies[k].angle:g}°", s] for k, s in enumerate(pr.final_state)]
        E.append(_table(["Ply", "θ", "State at ultimate"], rows, left_cols=(2,)))

    # ---------------- envelope
    if res.envelope:
        E.append("<h2>6 · Failure envelope</h2>")
        E.append('<div class="fig">' + plot_envelope(res, u) + "</div>")
        E.append('<p class="small">Each direction in the Nx–Ny plane is a separate proportional load path. '
                 'The gap between the first-ply and ultimate curves is the damage-tolerance reserve. '
                 'The dashed curve shows how much the cure residual stress shrinks (or shifts) the FPF envelope.</p>')

    # ---------------- assumptions
    E.append("<h2>Assumptions and limits</h2><ul class='small'>"
             "<li>Classical (Kirchhoff) laminate theory: plane stress in each ply, perfect bonding, linear-elastic "
             "plies, no transverse shear deformation. Interlaminar and free-edge stresses are not computed, so "
             "delamination is only flagged heuristically.</li>"
             "<li>Hygrothermal residual stresses are linear (ΔT relative to a stress-free temperature, "
             "typically the cure temperature) with temperature-independent properties.</li>"
             "<li>Ply-discount progressive failure is a lower-bound engineering method (no in-situ strength, "
             "no damage mechanics, no nonlinear shear). Cascade detection uses quasi-static redistribution.</li>"
             "<li>Library material values are typical published data for teaching/preliminary design, not design allowables.</li>"
             "</ul>")
    body = "\n".join(E)
    return (f"<!DOCTYPE html><html lang='en'><head><meta charset='utf-8'><meta name='viewport' "
            f"content='width=device-width,initial-scale=1'><title>{html.escape(title or DEFAULT_TITLE)}</title>"
            f"<style>{CSS}</style></head><body><main>{body}</main></body></html>")


DEFAULT_TITLE = "Crago's CLA report"


def _materials_str(lam) -> str:
    """'name' for one material, 'A = name; B = name' when plies are tagged with several."""
    by_tag = {}
    for p in lam.plies:
        by_tag.setdefault(p.tag, p.material.name)
    if len(by_tag) == 1:
        return next(iter(by_tag.values()))
    return "; ".join(f"{t} = {n}" for t, n in sorted(by_tag.items()))


# ===================================================================== console
def to_text(res: AnalysisResult, units: Units | None = None) -> str:
    u = units or Units("SI")
    lam = res.laminate; cls = res.classification; c = res.constants
    sf, su = u.stress; mf, mu = u.modulus; lf, lu = u.length; cf, cu = u.cte
    L = []
    L.append(f"Crago's CLA v{__version__}  |  {lam.notation}  ->  [{format_layup(lam.angles)}]")
    fam = laminate_family(lam.angles, [p.material.is_fabric for p in lam.plies])
    L.append(f"Shorthand: {compact_notation([(p.angle, p.tag) for p in lam.plies])}   "
             f"family 0/±45/90 = {fam['0']:.1f}/{fam['45']:.1f}/{fam['90']:.1f} %"
             + (f" (other angles {fam['other']:.1f} %)" if fam["other"] else ""))
    L.append(f"Material: {_materials_str(lam)}   plies: {cls['n_plies']}   h = {_fmt(lam.h * lf)} {lu}")
    L.append("Flags: " + ", ".join(k for k in ("symmetric", "balanced", "quasi_isotropic", "cross_ply", "angle_ply") if cls[k]))
    for w in cls["warnings"]:
        L.append("  ! " + w)
    L.append(f"Ex={_fmt(c['Ex'] * mf)} Ey={_fmt(c['Ey'] * mf)} Gxy={_fmt(c['Gxy'] * mf)} {mu}  "
             f"nuxy={_fmt(c['nuxy'])}  alpha_x={_fmt(res.thermal['alpha_x'] * cf)} alpha_y={_fmt(res.thermal['alpha_y'] * cf)} {cu}")
    L.append(f"Load: {_load_str(res, 1.0, u)}   dT={_fmt(res.load.dT * u.dtemp[0])} {u.dtemp[1]}")
    L.append("")
    multi = len({p.tag for p in lam.plies}) > 1
    L.append(f"{'ply':>3} {'angle':>6}{' mat' if multi else ''} {'s1':>9} {'s2':>9} {'t12':>9} {'FI':>7} {'R':>8}  mode  [{su}, {CRITERION_NAMES[res.settings.criterion]}]")
    loc_i = {"top": 0, "mid": 1, "bottom": 2}
    for p, ps in zip(res.applied.plies, res.ply_strengths):
        s = p.stress_12[loc_i.get(ps.location, 0)] * sf
        L.append(f"{p.index:>3} {p.angle:>6g}{'   ' + lam.plies[p.index - 1].tag if multi else ''} {s[0]:>9.2f} {s[1]:>9.2f} {s[2]:>9.2f} {ps.fi_applied:>7.3f} "
                 f"{_fmt(ps.R, 4):>8}  {ps.mode}")
    if res.comparison:
        L.append("")
        L.append("FPF by criterion: " + "  ".join(f"{CRITERION_NAMES[k]} R={_fmt(v['R'], 4)} ({v['mode']})"
                                               for k, v in res.comparison.items()))
    pr = res.progressive
    if pr:
        L.append("")
        L.append("Progressive failure:")
        for e in pr.events:
            L.append(f"  {e.step:>2}. R={_fmt(e.load_factor, 4):>8}  plies {e.plies} "
                     f"({_angles([lam.plies[q - 1].angle for q in e.plies])})  "
                     f"{e.mode_detail}  [{e.trigger}]  Ex->{100 * e.stiffness_after['Ex'] / e.stiffness_before['Ex']:.0f}%")
        L.append(f"  FPF R = {_fmt(pr.fpf, 4)}   ultimate R = {_fmt(pr.ultimate, 4)}")
        L.append(f"  {pr.collapse_reason}")
    return "\n".join(L)


def to_json(res: AnalysisResult) -> str:
    """Machine-readable summary (internal units: MPa, mm, N/mm, degC)."""
    def conv(o):
        if isinstance(o, np.ndarray):
            return o.tolist()
        if isinstance(o, (np.floating,)):
            return float(o)
        if isinstance(o, float) and not np.isfinite(o):
            return None
        raise TypeError(type(o))
    pr = res.progressive
    d = {
        "notation": res.laminate.notation, "angles": res.laminate.angles, "h_mm": res.laminate.h,
        "classification": res.classification, "constants": res.constants, "thermal": res.thermal,
        "A": res.laminate.A, "B": res.laminate.B, "D": res.laminate.D,
        "load": {"N": list(res.load.N), "M": list(res.load.M), "dT": res.load.dT, "dC": res.load.dC},
        "criterion": res.settings.criterion,
        "plies": [{"ply": p.index, "angle": p.angle, "z": p.z, "stress_12": p.stress_12, "strain_12": p.strain_12,
                   "stress_xy": p.stress_xy, "R": (s.R if np.isfinite(s.R) else None), "mode": s.mode}
                  for p, s in zip(res.applied.plies, res.ply_strengths)],
        "comparison": {k: {**v, "R": (v["R"] if np.isfinite(v["R"]) else None)} for k, v in res.comparison.items()},
        "progressive": None if pr is None else {
            "fpf": pr.fpf if np.isfinite(pr.fpf) else None,
            "ultimate": pr.ultimate if np.isfinite(pr.ultimate) else None,
            "collapse_reason": pr.collapse_reason, "final_state": pr.final_state,
            "events": [{"step": e.step, "R": e.load_factor, "plies": e.plies, "angle": e.angle, "mode": e.mode,
                        "detail": e.mode_detail, "trigger": e.trigger, "stiffness_after": e.stiffness_after,
                        "interfaces": e.interfaces, "coupling": e.coupling} for e in pr.events],
        },
    }
    return json.dumps(d, default=conv, indent=2)
