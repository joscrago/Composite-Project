"""Ply failure criteria, failure-mode identification and strength ratios.

Criteria (plane stress, material axes):
    max_stress  - non-interactive, mode = governing component
    max_strain  - non-interactive on mechanical strain, mode = governing component
    tsai_hill   - interactive (Azzi-Tsai-Hill, tension/compression strengths by sign)
    tsai_wu     - interactive, F12 = f12* sqrt(F11 F22) (default f12* = -0.5)
    hashin      - mode-based (Hashin 1980 / Hashin-Rotem fiber mode by default). Woven fabric plies use the
                  fabric form of Matzenmiller, Lubliner and Taylor (1995; LS-DYNA MAT_058 with FS = -1):
                  warp and fill are both fiber-dominated, so each direction gets the same check,
                  tension (s/Xt)^2 + (t12/S)^2 and compression (s/Xc)^2 (warp: s1, Xt, Xc; fill: s2, Yt, Yc).

Failure modes:
    FT fiber tension | FC fiber compression | MT matrix tension
    MC matrix compression | S in-plane shear

Load factor (strength ratio) R:
    stresses are  sigma(R) = sigma_residual + R * sigma_mech
    where sigma_residual comes from hygrothermal loads (cure cool-down, moisture) that do
    NOT scale with the applied load. R is the smallest factor at which the criterion
    reaches 1. R < 1 means the applied load fails the ply; R == 0 means the residual
    stress alone fails it. Margin of safety MS = R - 1.
"""
from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from .materials import Lamina

CRITERIA = ("max_stress", "max_strain", "tsai_hill", "tsai_wu", "hashin")
CRITERION_NAMES = {
    "max_stress": "Maximum stress",
    "max_strain": "Maximum strain",
    "tsai_hill": "Tsai–Hill",
    "tsai_wu": "Tsai–Wu",
    "hashin": "Hashin",
}
MODES = ("FT", "FC", "MT", "MC", "S")
FIBER_MODES = {"FT", "FC"}
MATRIX_MODES = {"MT", "MC", "S"}
MODE_NAMES = {
    "FT": "Fiber tension",
    "FC": "Fiber compression",
    "MT": "Matrix tension",
    "MC": "Matrix compression",
    "S": "In-plane shear",
}

# Physical consequence ("secondary effect") of each primary failure mode.
MODE_EFFECTS = {
    "FT": (
        "Fiber breakage: the ply loses essentially all load-carrying capability. Load dumps "
        "into neighbouring plies at once, which usually triggers ultimate (last-ply) failure. "
        "Broken fiber ends also create local stress concentrations and fiber–matrix debonding."
    ),
    "FC": (
        "Fiber microbuckling / kink-band formation: the ply collapses in compression and its axial "
        "stiffness is lost. Kink bands tend to grow across the laminate and can trigger "
        "delamination and sudden compressive collapse, so this mode is often catastrophic."
    ),
    "MT": (
        "Transverse matrix cracking: E2 and G12 of the ply drop, so load shifts into the "
        "fiber-dominated plies (stiffness loss, higher strains). Crack tips that reach an interface with "
        "a large ply-angle change are prime sites for delamination. The cracks also open paths for "
        "moisture and fluids and relieve that ply's thermal residual stress, which redistributes it into "
        "the remaining plies."
    ),
    "MC": (
        "Matrix compression failure on an inclined shear plane (≈53°): the fracture surfaces can "
        "wedge apart and drive delamination at the adjacent interfaces. Transverse and shear stiffness "
        "of the ply are lost and load redistributes into the neighbouring plies."
    ),
    "S": (
        "In-plane shear cracking of the matrix and fiber–matrix interface: G12 (and E2) collapse. "
        "Angle-ply laminates lose shear stiffness and can 'scissor' (fiber rotation), and the shear "
        "cracks act as delamination initiators at the ply interfaces."
    ),
}


# Woven fabric plies: direction 1 = warp, 2 = fill, both fiber-dominated.
FABRIC_MODE_NAMES = {
    "FT": "Warp tension",
    "FC": "Warp compression",
    "MT": "Fill tension",
    "MC": "Fill compression",
    "S": "In-plane shear",
}
FABRIC_MODE_EFFECTS = {
    "FT": ("Warp tow fracture: the fabric ply loses its load capacity along the warp direction and that load "
           "transfers to neighbouring plies. In a woven ply the fill tows still carry load, but fracture of one tow "
           "family usually leads quickly to ply failure."),
    "FC": ("Warp tow compression failure (tow kinking, often at crimp points of the weave). Compression failure "
           "of fabric plies can trigger delamination and sudden compressive collapse."),
    "MT": ("Fill tow fracture: the fabric loses its load capacity along the fill direction and load transfers to "
           "the remaining plies."),
    "MC": "Fill tow compression failure (kinking at crimp points), with load transfer to neighbouring plies.",
    "S": ("In-plane shear failure of the resin-rich regions and tow interfaces: G12 collapses and the cracks can "
          "initiate delamination at ply interfaces."),
}


def mode_label(mode: str, fabric: bool = False) -> str:
    return (FABRIC_MODE_NAMES if fabric else MODE_NAMES).get(mode, mode)


def mode_effect(mode: str, fabric: bool = False) -> str:
    return (FABRIC_MODE_EFFECTS if fabric else MODE_EFFECTS).get(mode, "")


def _sign_pick(v, tens, comp):
    return np.where(v >= 0, tens, comp)


def mode_indices(criterion: str, s: np.ndarray, e: np.ndarray, mat: Lamina,
                 f12: float = -0.5, hashin_alpha: float = 0.0) -> dict:
    """Per-mode failure indices (>= 1 means failure).

    s, e : (..., 3) local stresses [s1, s2, t12] and mechanical strains [e1, e2, g12].
    For interactive criteria the single index is returned under key 'ALL'.
    """
    # round-off noise (e.g. sigma2 = -1e-15 under pure shear) must not decide tension vs compression
    s = np.asarray(s, dtype=float)
    tol = 1e-9 * np.max(np.abs(s), axis=-1, keepdims=True)
    s = np.where(np.abs(s) < tol, 0.0, s)
    e = np.asarray(e, dtype=float)
    tol_e = 1e-9 * np.max(np.abs(e), axis=-1, keepdims=True)
    e = np.where(np.abs(e) < tol_e, 0.0, e)
    s1, s2, t = s[..., 0], s[..., 1], s[..., 2]
    z = np.zeros_like(s1)
    if criterion == "max_stress":
        return {
            "FT": np.where(s1 > 0, s1 / mat.Xt, z),
            "FC": np.where(s1 < 0, -s1 / mat.Xc, z),
            "MT": np.where(s2 > 0, s2 / mat.Yt, z),
            "MC": np.where(s2 < 0, -s2 / mat.Yc, z),
            "S": np.abs(t) / mat.S,
        }
    if criterion == "max_strain":
        a = mat.strain_allowables
        e1, e2, g = e[..., 0], e[..., 1], e[..., 2]
        return {
            "FT": np.where(e1 > 0, e1 / a["e1t"], z),
            "FC": np.where(e1 < 0, -e1 / a["e1c"], z),
            "MT": np.where(e2 > 0, e2 / a["e2t"], z),
            "MC": np.where(e2 < 0, -e2 / a["e2c"], z),
            "S": np.abs(g) / a["g12u"],
        }
    if criterion == "tsai_hill":
        X = _sign_pick(s1, mat.Xt, mat.Xc)
        Y = _sign_pick(s2, mat.Yt, mat.Yc)
        return {"ALL": (s1 / X) ** 2 - s1 * s2 / X**2 + (s2 / Y) ** 2 + (t / mat.S) ** 2}
    if criterion == "tsai_wu":
        F1 = 1 / mat.Xt - 1 / mat.Xc
        F2 = 1 / mat.Yt - 1 / mat.Yc
        F11 = 1 / (mat.Xt * mat.Xc)
        F22 = 1 / (mat.Yt * mat.Yc)
        F66 = 1 / mat.S**2
        F12 = f12 * np.sqrt(F11 * F22)
        return {"ALL": F1 * s1 + F2 * s2 + F11 * s1**2 + F22 * s2**2 + F66 * t**2 + 2 * F12 * s1 * s2}
    if criterion == "hashin" and mat.is_fabric:
        sh = (t / mat.S) ** 2
        return {
            "FT": np.where(s1 >= 0, (s1 / mat.Xt) ** 2 + sh, z),
            "FC": np.where(s1 < 0, (s1 / mat.Xc) ** 2, z),
            "MT": np.where(s2 >= 0, (s2 / mat.Yt) ** 2 + sh, z),
            "MC": np.where(s2 < 0, (s2 / mat.Yc) ** 2, z),
        }
    if criterion == "hashin":
        ST = mat.S_transverse
        mc = (s2 / (2 * ST)) ** 2 + ((mat.Yc / (2 * ST)) ** 2 - 1) * s2 / mat.Yc + (t / mat.S) ** 2
        return {
            "FT": np.where(s1 >= 0, (s1 / mat.Xt) ** 2 + hashin_alpha * (t / mat.S) ** 2, z),
            "FC": np.where(s1 < 0, (s1 / mat.Xc) ** 2, z),
            "MT": np.where(s2 >= 0, (s2 / mat.Yt) ** 2 + (t / mat.S) ** 2, z),
            "MC": np.where(s2 < 0, mc, z),
        }
    raise ValueError(f"Unknown criterion '{criterion}'. Choose from {CRITERIA}")


def dominant_mode(s: np.ndarray, mat: Lamina) -> str:
    """Mode attribution by largest stress/strength ratio (used for interactive criteria)."""
    s = np.asarray(s, dtype=float)
    s = np.where(np.abs(s) < 1e-9 * np.abs(s).max(), 0.0, s)
    s1, s2, t = s
    r = {
        ("FT" if s1 >= 0 else "FC"): abs(s1) / (mat.Xt if s1 >= 0 else mat.Xc),
        ("MT" if s2 >= 0 else "MC"): abs(s2) / (mat.Yt if s2 >= 0 else mat.Yc),
        "S": abs(t) / mat.S,
    }
    return max(r, key=r.get)


def failure_index(criterion: str, s, e, mat: Lamina, disabled: frozenset = frozenset(),
                  f12: float = -0.5, hashin_alpha: float = 0.0):
    """Governing failure index over enabled modes, shape (...)."""
    if disabled >= FIBER_MODES:          # fiber failure -> ply is dead
        return np.zeros(np.shape(s)[:-1])
    if criterion in ("tsai_hill", "tsai_wu") and disabled & MATRIX_MODES:
        # matrix already cracked: only the fiber-direction terms remain meaningful
        s = np.array(s, dtype=float, copy=True)
        s[..., 1] = 0.0
        s[..., 2] = 0.0
    idx = mode_indices(criterion, s, e, mat, f12, hashin_alpha)
    vals = [v for k, v in idx.items() if k == "ALL" or k not in disabled]
    return np.max(np.stack(vals), axis=0) if vals else np.zeros(np.shape(s)[:-1])


def governing_mode(criterion: str, s, e, mat: Lamina, disabled: frozenset = frozenset(),
                   f12: float = -0.5, hashin_alpha: float = 0.0) -> str:
    """Mode at a single point (s, e are (3,))."""
    if criterion in ("tsai_hill", "tsai_wu"):
        if disabled & MATRIX_MODES:
            return "FT" if s[0] >= 0 else "FC"
        return dominant_mode(s, mat)
    idx = mode_indices(criterion, np.asarray(s)[None], np.asarray(e)[None], mat, f12, hashin_alpha)
    cand = {k: float(v[0]) for k, v in idx.items() if k not in disabled}
    return max(cand, key=cand.get)


def shear_dominated(s, mat: Lamina) -> bool:
    s1, s2, t = s
    return abs(t) / mat.S > abs(s2) / (mat.Yt if s2 >= 0 else mat.Yc)


# ------------------------------------------------------------------ strength ratio
@dataclass
class PlyStrength:
    ply: int            # 1-based
    angle: float
    R: float            # load factor on mechanical load at failure (inf if never)
    mode: str           # governing mode at failure ("" if none)
    location: str       # 'top' | 'mid' | 'bottom'
    fi_applied: float   # failure index at R = 1 (applied load + residual)


_LOC = ("top", "mid", "bottom")


def strength_ratio(criterion: str, s0: np.ndarray, s1: np.ndarray, e0: np.ndarray, e1: np.ndarray,
                   mat: Lamina, disabled: frozenset = frozenset(), f12: float = -0.5,
                   hashin_alpha: float = 0.0, lam_cap: float = 1e4):
    """Smallest R >= 0 with FI(s0 + R s1) >= 1 for each of n points.

    s0, e0 : residual (hygrothermal) local stress / mech strain, shape (n, 3)
    s1, e1 : per-unit-load local stress / mech strain, shape (n, 3)
    Returns R array (n,) with np.inf where no failure occurs below lam_cap * scale.
    """
    n = s0.shape[0]
    R = np.full(n, np.inf)
    fi0 = failure_index(criterion, s0, e0, mat, disabled, f12, hashin_alpha)
    R[fi0 >= 1.0] = 0.0
    # scale estimate from a max-stress ratio of the unit-load state
    ratio = np.max(np.abs(s1) / np.array([min(mat.Xt, mat.Xc), min(mat.Yt, mat.Yc), mat.S]), axis=1)
    act = np.nonzero((fi0 < 1.0) & (ratio > 0))[0]
    if act.size == 0:
        return R

    def fi_at(lams):  # lams (m, G) for active points
        S = s0[act][:, None, :] + lams[..., None] * s1[act][:, None, :]
        E = e0[act][:, None, :] + lams[..., None] * e1[act][:, None, :]
        return failure_index(criterion, S, E, mat, disabled, f12, hashin_alpha)

    lam0 = 1.0 / ratio[act]
    grid = lam0[:, None] * np.logspace(-5, np.log10(lam_cap), 600)[None, :]
    hit = fi_at(grid) >= 1.0
    has = hit.any(axis=1)
    first = np.argmax(hit, axis=1)
    rows = np.arange(act.size)
    hi = grid[rows, first]
    lo = np.where(first > 0, grid[rows, np.maximum(first - 1, 0)], 0.0)
    # three rounds of 64-point refinement -> relative precision ~1e-9
    for _ in range(3):
        sub = lo[:, None] + (hi - lo)[:, None] * np.linspace(0.0, 1.0, 65)[None, :]
        h2 = fi_at(sub) >= 1.0
        h2[:, -1] = True
        f2 = np.argmax(h2, axis=1)
        new_hi = sub[rows, f2]
        new_lo = np.where(f2 > 0, sub[rows, np.maximum(f2 - 1, 0)], lo)
        lo, hi = new_lo, new_hi
    R[act] = np.where(has, hi, np.inf)
    return R


def strength_ratio_bisect(criterion: str, s0: np.ndarray, s1: np.ndarray, e0: np.ndarray, e1: np.ndarray,
                          mat: Lamina, disabled: frozenset = frozenset(), f12: float = -0.5,
                          hashin_alpha: float = 0.0, lam_cap: float = 1e4, coarse: int = 48, iters: int = 48):
    """Same answer as strength_ratio, about ten times faster, for many points at once (the FE ply checks).

    Brackets the first crossing of FI = 1 on a coarse logarithmic grid, then bisects. Every criterion here is
    convex along the load ray (a maximum of convex quadratic or linear terms), so FI - 1 changes sign once for
    R >= 0 and the bracket holds the same root the fine grid of strength_ratio finds."""
    n = s0.shape[0]
    R = np.full(n, np.inf)
    fi0 = failure_index(criterion, s0, e0, mat, disabled, f12, hashin_alpha)
    R[fi0 >= 1.0] = 0.0
    ratio = np.max(np.abs(s1) / np.array([min(mat.Xt, mat.Xc), min(mat.Yt, mat.Yc), mat.S]), axis=1)
    act = np.nonzero((fi0 < 1.0) & (ratio > 0))[0]
    if act.size == 0:
        return R
    a0, a1, b0, b1 = s0[act], s1[act], e0[act], e1[act]

    def fi_at(lams):
        S = a0[:, None, :] + lams[..., None] * a1[:, None, :]
        E = b0[:, None, :] + lams[..., None] * b1[:, None, :]
        return failure_index(criterion, S, E, mat, disabled, f12, hashin_alpha)

    lam0 = 1.0 / ratio[act]
    grid = lam0[:, None] * np.logspace(-5, np.log10(lam_cap), coarse)[None, :]
    hit = fi_at(grid) >= 1.0
    has = hit.any(axis=1)
    first = np.argmax(hit, axis=1)
    rows = np.arange(act.size)
    hi = grid[rows, first]
    lo = np.where(first > 0, grid[rows, np.maximum(first - 1, 0)], 0.0)
    for _ in range(iters):
        mid = 0.5 * (lo + hi)
        h = fi_at(mid[:, None])[:, 0] >= 1.0
        hi = np.where(h, mid, hi)
        lo = np.where(h, lo, mid)
    R[act] = np.where(has, hi, np.inf)
    return R
