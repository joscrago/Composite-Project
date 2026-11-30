"""First-ply failure, progressive (ply-discount) failure with cascade detection, and envelopes."""
from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np

from .clt import Laminate, Ply
from .failure import (CRITERIA, FIBER_MODES, MATRIX_MODES, MODE_EFFECTS, MODE_NAMES, MODES,
                      PlyStrength, _LOC, failure_index, governing_mode, mode_effect, mode_label,
                      shear_dominated, strength_ratio)


@dataclass
class LoadCase:
    """Applied mechanical resultants plus hygrothermal state.

    N = (Nx, Ny, Nxy) [N/mm]; M = (Mx, My, Mxy) [N*mm/mm]
    dT = service temperature - stress-free (cure) temperature [degC]; negative after cool-down
    dC = moisture content change (mass fraction, e.g. 0.005 = 0.5 %)
    """
    N: tuple = (0.0, 0.0, 0.0)
    M: tuple = (0.0, 0.0, 0.0)
    dT: float = 0.0
    dC: float = 0.0

    @property
    def mech(self) -> np.ndarray:
        return np.concatenate([np.asarray(self.N, float), np.asarray(self.M, float)])

    def has_mech(self) -> bool:
        return bool(np.any(self.mech != 0))


@dataclass
class Settings:
    criterion: str = "hashin"
    f12: float = -0.5            # Tsai-Wu normalized interaction coefficient
    hashin_alpha: float = 0.0    # shear contribution to Hashin fiber-tension mode (0 = Hashin-Rotem)
    degradation: float = 1e-6    # ply-discount residual stiffness factor
    collapse_ratio: float = 100.0  # compliance growth along load path that counts as collapse (<1% stiffness left)
    max_events: int = 200


# ------------------------------------------------------------------ first-ply failure
def ply_strengths(lam: Laminate, load: LoadCase, criterion: str, disabled=None,
                  f12: float = -0.5, hashin_alpha: float = 0.0, base_mats=None) -> list[PlyStrength]:
    disabled = disabled or [frozenset()] * len(lam.plies)
    r0 = lam.solve(dT=load.dT, dC=load.dC)                 # residual (hygrothermal only)
    r1 = lam.solve(N=load.N, M=load.M)                     # per unit load factor
    out = []
    for k, (p0, p1) in enumerate(zip(r0.plies, r1.plies)):
        mat = (base_mats[k] if base_mats else lam.plies[k].material)
        dis = disabled[k]
        s0, e0, s1, e1 = p0.stress_12, p0.strain_12, p1.stress_12, p1.strain_12
        if dis >= FIBER_MODES:
            out.append(PlyStrength(k + 1, lam.plies[k].angle, np.inf, "", "", 0.0))
            continue
        # degraded plies: evaluate stresses with the degraded stiffness but the *original* strengths
        R = strength_ratio(criterion, s0, s1, e0, e1, mat, dis, f12, hashin_alpha)
        j = int(np.argmin(R))
        fi_app = float(np.max(failure_index(criterion, s0 + s1, e0 + e1, mat, dis, f12, hashin_alpha)))
        if np.isfinite(R[j]):
            s_f = s0[j] + R[j] * s1[j]
            e_f = e0[j] + R[j] * e1[j]
            mode = governing_mode(criterion, s_f, e_f, mat, dis, f12, hashin_alpha)
        else:
            mode = ""
        out.append(PlyStrength(k + 1, lam.plies[k].angle, float(R[j]), mode, _LOC[j], fi_app))
    return out


def first_ply_failure(lam: Laminate, load: LoadCase, criterion: str, **kw):
    ps = ply_strengths(lam, load, criterion, **kw)
    Rmin = min(p.R for p in ps)
    crit = [p for p in ps if np.isfinite(Rmin) and p.R <= Rmin * (1 + 1e-6) + 1e-12]
    return Rmin, crit, ps


# ------------------------------------------------------------------ progressive failure
@dataclass
class PlyChange:
    ply: int
    angle: float
    R_before: float
    R_after: float
    dsig: tuple   # change in (s1, s2, |t12|) at the current load [MPa], max-|.| point


@dataclass
class FailureEvent:
    step: int
    load_factor: float
    plies: list            # 1-based ply numbers failing together
    angle: float
    mode: str
    mode_detail: str
    location: str
    trigger: str           # 'residual stress' | 'load increase' | 'cascade'
    stiffness_before: dict
    stiffness_after: dict
    cte_after: dict
    redistribution: list = field(default_factory=list)   # list[PlyChange]
    coupling: list = field(default_factory=list)          # list[str]
    interfaces: list = field(default_factory=list)        # list[str]
    effect: str = ""
    curve_index: int = -1   # index of the post-event point in the load-strain curve


@dataclass
class ProgressiveResult:
    criterion: str
    events: list
    fpf: float
    ultimate: float
    collapse_reason: str
    curve_load: list
    curve_strain: list
    curve_component: str
    final_state: list      # per ply: 'intact' | 'matrix cracked' | 'fiber failed'
    collapsed: bool = False


_COMP = ("εx⁰", "εy⁰", "γxy⁰", "κx", "κy", "κxy")
_LOADC = ("Nx", "Ny", "Nxy", "Mx", "My", "Mxy")


def _dominant_component(load: LoadCase) -> int:
    N = np.abs(np.asarray(load.N, float))
    if N.max() > 0:
        return int(np.argmax(N))
    return 3 + int(np.argmax(np.abs(np.asarray(load.M, float))))


def _state_snapshot(lam: Laminate) -> dict:
    ec = lam.engineering_constants()
    return {k: ec[k] for k in ("Ex", "Ey", "Gxy", "nuxy")}


def progressive_failure(lam0: Laminate, load: LoadCase, settings: Settings | None = None) -> ProgressiveResult:
    st = settings or Settings()
    crit = st.criterion
    n = len(lam0.plies)
    base_mats = [p.material for p in lam0.plies]
    flags = [{"matrix": False, "fiber": False} for _ in range(n)]
    disabled = [frozenset()] * n

    cache = {}

    def build():
        plies = []
        for k, p in enumerate(lam0.plies):
            key = (k, flags[k]["matrix"], flags[k]["fiber"])
            if key not in cache:
                cache[key] = p if not (flags[k]["matrix"] or flags[k]["fiber"]) else Ply(
                    p.angle, base_mats[k].degraded(flags[k]["matrix"], flags[k]["fiber"], st.degradation), p.thickness, p.tag)
            plies.append(cache[key])
        return lam0.with_plies(plies)

    def strengths(lam):
        return ply_strengths(lam, load, crit, disabled, st.f12, st.hashin_alpha, base_mats)

    L = load.mech
    if not np.any(L):
        raise ValueError("progressive_failure needs a non-zero mechanical load (N and/or M) to define the load path")
    Lhat = L / np.linalg.norm(L)
    c0 = float(Lhat @ lam0.abd @ Lhat)
    comp = _dominant_component(load)

    def strain_at(lam, lf):
        r = lam.solve(N=lf * np.asarray(load.N, float), M=lf * np.asarray(load.M, float), dT=load.dT, dC=load.dC)
        return float(np.concatenate([r.eps0, r.kappa])[comp])

    def local_stress_at(lam, lf):
        r = lam.solve(N=lf * np.asarray(load.N, float), M=lf * np.asarray(load.M, float), dT=load.dT, dC=load.dC)
        return [p.stress_12 for p in r.plies]

    lam = build()
    level = 0.0
    events: list[FailureEvent] = []
    curve_l = [0.0]
    curve_e = [strain_at(lam, 0.0)]
    ultimate = np.inf
    reason = ""
    fpf = None
    collapsed = False
    ps = strengths(lam)

    for step in range(1, st.max_events + 1):
        alive = [p for p in ps if np.isfinite(p.R)]
        if not alive:
            ultimate = level if events else np.inf
            reason = ("No ply reaches the failure criterion along this load path "
                      "(remaining plies are not stressed in any active mode).")
            break
        Rmin = min(p.R for p in alive)
        if Rmin <= level * (1 + 1e-9):
            trigger = "cascade" if events else "residual stress"
            at = level
            failing = [p for p in alive if p.R <= level * (1 + 1e-9)]
        else:
            trigger = "residual stress" if Rmin == 0.0 else "load increase"
            at = Rmin
            failing = [p for p in alive if p.R <= Rmin * (1 + 1e-6) + 1e-12]
        if fpf is None:
            fpf = at

        before = _state_snapshot(lam)
        cls_before = lam.classify()
        R_before = {p.ply: p.R for p in ps}
        sig_before = local_stress_at(lam, at)
        if at > level:
            curve_l.append(at)
            curve_e.append(strain_at(lam, at))
        level = at

        # apply damage
        for p in failing:
            k = p.ply - 1
            if p.mode in FIBER_MODES:
                flags[k]["fiber"] = True
                flags[k]["matrix"] = True
                disabled[k] = frozenset(MODES)
            else:
                flags[k]["matrix"] = True
                disabled[k] = disabled[k] | MATRIX_MODES
        lam = build()
        after = _state_snapshot(lam)
        cls_after = lam.classify()
        cte = lam.thermal_expansion()
        ps = strengths(lam)
        sig_after = local_stress_at(lam, level)
        curve_l.append(level)
        curve_e.append(strain_at(lam, level))

        # redistribution in surviving plies
        failed_now = {p.ply for p in failing}
        changes = []
        for q in ps:
            if q.ply in failed_now or flags[q.ply - 1]["fiber"]:
                continue
            d = sig_after[q.ply - 1] - sig_before[q.ply - 1]
            d[:, 2] = np.abs(sig_after[q.ply - 1][:, 2]) - np.abs(sig_before[q.ply - 1][:, 2])  # change in |tau12|
            j = int(np.argmax(np.abs(d).max(axis=1)))
            changes.append(PlyChange(q.ply, q.angle, R_before[q.ply], q.R, tuple(d[j])))
        changes.sort(key=lambda c: (c.R_after / c.R_before) if np.isfinite(c.R_before) and c.R_before > 0 else np.inf)

        coupling = []
        if cls_before["symmetric"] and not cls_after["symmetric"]:
            coupling.append("Damage is unsymmetric about the mid-plane, so B ≠ 0. In-plane load now also "
                            "bends/warps the laminate, and a temperature change produces curvature.")
        if cls_before["balanced"] and not cls_after["balanced"]:
            coupling.append("Damage unbalanced the laminate (A16/A26 ≠ 0), so axial load now induces shear strain.")

        interfaces = []
        for p in failing:
            if p.mode in MATRIX_MODES:
                k = p.ply - 1
                for nb in (k - 1, k + 1):
                    if 0 <= nb < n and nb + 1 not in failed_now:
                        a1, a2 = lam0.plies[k].angle, lam0.plies[nb].angle
                        jump = abs(((a2 - a1) + 90) % 180 - 90)
                        if jump >= 45:
                            interfaces.append(f"Ply {p.ply} ({a1:g}°) / ply {nb + 1} ({a2:g}°): Δθ = {jump:g}°")
        interfaces = sorted(set(interfaces))

        lead = failing[0]
        mat = base_mats[lead.ply - 1]
        detail = mode_label(lead.mode, mat.is_fabric)
        if lead.mode in ("MT", "MC") and crit == "hashin" and not mat.is_fabric:
            s_f = sig_before[lead.ply - 1][{"top": 0, "mid": 1, "bottom": 2}[lead.location]]
            if shear_dominated(s_f, mat):
                detail += " (τ12-dominated)"
        events.append(FailureEvent(
            step=step, load_factor=level, plies=[p.ply for p in failing], angle=lead.angle,
            mode=lead.mode, mode_detail=detail, location=lead.location, trigger=trigger,
            stiffness_before=before, stiffness_after=after, cte_after=cte,
            redistribution=changes[:4], coupling=coupling, interfaces=interfaces,
            effect=mode_effect(lead.mode, mat.is_fabric),
        ))
        events[-1].curve_index = len(curve_l) - 1
        # extra modes in the same event (e.g. one ply MT and another FT simultaneously)
        others = {(p.mode, base_mats[p.ply - 1].is_fabric) for p in failing[1:]
                  if (p.mode, base_mats[p.ply - 1].is_fabric) != (lead.mode, mat.is_fabric)}
        if others:
            events[-1].mode_detail += " + " + ", ".join(sorted({mode_label(m, fb) for m, fb in others}))

        # collapse check
        c = float(Lhat @ lam.abd @ Lhat)
        all_dead = all(f["fiber"] for f in flags)
        if all_dead or c / c0 > st.collapse_ratio:
            ultimate = level
            collapsed = True
            reason = ("All plies have fiber failure." if all_dead else
                      f"Laminate compliance along the load path increased {c / c0:,.0f}× after this event, "
                      "meaning no remaining load path (structural collapse).")
            break
    else:
        ultimate = level
        reason = "Stopped at max_events."

    state = ["fiber failed" if f["fiber"] else ("matrix cracked" if f["matrix"] else "intact") for f in flags]
    return ProgressiveResult(crit, events, fpf if fpf is not None else np.inf, ultimate, reason,
                             curve_l, curve_e, f"{_LOADC[comp]} vs {_COMP[comp]}", state, collapsed)


# ------------------------------------------------------------------ envelopes
def failure_envelope(lam: Laminate, criterion: str, dT: float = 0.0, dC: float = 0.0,
                     axes=(0, 1), n: int = 72, progressive: bool = False,
                     settings: Settings | None = None, fixed=None):
    """FPF (or ultimate) envelope in a plane of two load resultants (default Nx-Ny).

    axes index into (Nx, Ny, Nxy, Mx, My, Mxy). Returns arrays (x, y).
    """
    from dataclasses import replace as _replace
    st = _replace(settings or Settings(), criterion=criterion)
    phis = np.linspace(0, 2 * np.pi, n, endpoint=False)
    xs, ys = [], []
    for phi in phis:
        v = np.zeros(6) if fixed is None else np.array(fixed, float)
        v[axes[0]] = np.cos(phi)
        v[axes[1]] = np.sin(phi)
        lc = LoadCase(N=tuple(v[:3]), M=tuple(v[3:]), dT=dT, dC=dC)
        if progressive:
            r = progressive_failure(lam, lc, st).ultimate
        else:
            r = first_ply_failure(lam, lc, criterion, f12=st.f12, hashin_alpha=st.hashin_alpha)[0]
        r = r if np.isfinite(r) else np.nan
        xs.append(r * np.cos(phi)); ys.append(r * np.sin(phi))
    return np.array(xs), np.array(ys)


def criteria_comparison(lam: Laminate, load: LoadCase, settings: Settings | None = None) -> dict:
    st = settings or Settings()
    out = {}
    for c in CRITERIA:
        R, crit, _ = first_ply_failure(lam, load, c, f12=st.f12, hashin_alpha=st.hashin_alpha)
        out[c] = {"R": R, "plies": [p.ply for p in crit], "mode": crit[0].mode if crit else "",
                  "angle": crit[0].angle if crit else None, "location": crit[0].location if crit else ""}
    return out


# ------------------------------------------------------------------ one-call driver
@dataclass
class AnalysisResult:
    laminate: Laminate
    load: LoadCase
    settings: Settings
    classification: dict
    constants: dict
    thermal: dict
    moisture: dict
    residual: object          # clt.Response for hygrothermal-only state
    applied: object           # clt.Response for applied + hygrothermal
    ply_strengths: list       # list[PlyStrength] (intact laminate, chosen criterion)
    comparison: dict
    progressive: ProgressiveResult | None
    envelope: dict | None


def analyze(laminate: Laminate, load: LoadCase, settings: Settings | None = None,
            envelope: bool = True, envelope_points: int = 72) -> AnalysisResult:
    from dataclasses import replace as _replace
    st = settings or Settings()
    residual = laminate.solve(dT=load.dT, dC=load.dC)
    applied = laminate.solve(N=load.N, M=load.M, dT=load.dT, dC=load.dC)
    has_mech = load.has_mech()
    ps = ply_strengths(laminate, load if has_mech else LoadCase(N=(1, 0, 0), dT=load.dT, dC=load.dC),
                       st.criterion, f12=st.f12, hashin_alpha=st.hashin_alpha)
    comp = criteria_comparison(laminate, load, st) if has_mech else {}
    prog = progressive_failure(laminate, load, st) if has_mech else None
    env = None
    if envelope:
        s2 = _replace(st)
        fx, fy = failure_envelope(laminate, st.criterion, load.dT, load.dC, n=envelope_points, settings=s2)
        ux, uy = failure_envelope(laminate, st.criterion, load.dT, load.dC, n=envelope_points,
                                  progressive=True, settings=s2)
        env = {"fpf": (fx, fy), "ultimate": (ux, uy)}
        if load.dT != 0 or load.dC != 0:
            env["fpf_no_residual"] = failure_envelope(laminate, st.criterion, 0.0, 0.0,
                                                      n=envelope_points, settings=s2)
    return AnalysisResult(
        laminate=laminate, load=load, settings=st,
        classification=laminate.classify(), constants=laminate.engineering_constants(),
        thermal=laminate.thermal_expansion(), moisture=laminate.moisture_expansion(),
        residual=residual, applied=applied, ply_strengths=ps, comparison=comp,
        progressive=prog, envelope=env,
    )
