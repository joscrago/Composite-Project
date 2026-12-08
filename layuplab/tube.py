"""Thin-walled circular tube (cantilever) under torque, axial load and a transverse tip load.

Membrane (running) loads around the circumference come from thin-wall beam theory, with the
laminate wall uniform around the circumference:

    R      = OD/2 - h/2                         mid-surface radius
    M(x)   = V (L - x)                          bending moment at station x (x = 0 at the root)
    Nx(θ)  = P / (2πR) + M cos θ / (π R²)       axial + bending   (θ measured from the top,
                                                counter-clockwise as seen looking at the tip end;
                                                a downward tip load puts the top in tension)
    Nxy(θ) = T / (2πR²) + V sin θ / (π R)       torsion (Bredt) + transverse shear flow
    Ny     = 0                                  no internal pressure

The wall is checked as a laminate under (Nx, 0, Nxy) at every station, with residual thermal
stress from ΔT held fixed (first-ply failure load factor R, same definition as everywhere
else). Laminate axis x is the tube axis and y the hoop direction, positive in the direction of
increasing θ; ply 1 is the outer surface. T is right-handed about the tip end's outward axis. The
general section solver in cad.py reproduces these formulas for a circular mid-line (tested).

Section stiffness uses the laminate's in-plane constants: EA = Ex h 2πR, EI = Ex h π R³,
GJ = Gxy h 2π R³, and the thin-tube shear stiffness G A_s with A_s = π R h. Tip deflection is
V L³/(3 EI) + V L/(G A_s); tip twist is T L / GJ.

Buckling (hand method, `tube_buckling`), orthotropic, B = 0 and D16 = D26 = 0 assumed:

    axial      Donnell:  Ncr = min over m, n of [D(α, β) + α⁴/(R² Am(α, β))] / α²,  α = mπ/L, β = n/R
                         D(α, β)  = D11 α⁴ + 2(D12 + 2D66) α²β² + D22 β⁴
                         Am(α, β) = a22 α⁴ + (2a12 + a66) α²β² + a11 β⁴   (a = A⁻¹)
    knockdowns NASA SP-8007:  φ = √(R / t_eq) / 29.8,  t_eq = (D11 D22 / (A11 A22))^¼
                         γ_axial = 1 − 0.901(1 − e^−φ),  γ_bending = 1 − 0.731(1 − e^−φ)
    torsion    SP-8007 moderate length:  T_cr = 21.75 D22^⅝ (1/a11)^⅜ R^5/4 / L^½,  γ_torsion = 0.67
    interaction  R_c + R_s² = 1, with R_c = net compression / (γ Ncr) and R_s = Nxy / (γ_t T_cr / 2πR²);
                 the load factor λ solves λ R_c + (λ R_s)² = 1.

Two shear readings are reported: the largest shear anywhere (the side, torsion plus tip-load shear flow;
conservative) and the shear at the point of largest compression (torsion only for a downward tip load).

Clamp boundary layer (`check_tube(...).clamp`): far from a rigid root the wall changes radius by
w∞ = εy R; the clamp holds w = w' = 0, which bends the wall over a length π/β with
β⁴ = 1 / (4 R² D11 a22). The edge moment and shear are Mx(0) = 2β² D11 |w∞| and Qx(0) = 4β³ D11 |w∞|;
Qx drives the interlaminar shear τxz (Laminate.interlaminar_shear), checked against S13 = S12 of each ply.

Not included: local effects of a real root fitting and non-circular sections. Buckling uses the class's
hand method and should be confirmed against the class's own knockdown factors.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from math import pi

import numpy as np

from .analysis import LoadCase, Settings, first_ply_failure
from .clt import Laminate


@dataclass
class TubeGeometry:
    OD: float          # outer diameter (mm)
    L: float           # length, root to tip (mm)


@dataclass
class TubeLoads:
    T: float = 0.0     # torque (N·mm)
    P: float = 0.0     # axial force, tension positive (N)
    V: float = 0.0     # transverse tip load, downward positive (N)


@dataclass
class Station:
    theta: float       # degrees from the top, counter-clockwise looking at the tip end
    Nx: float
    Nxy: float
    R: float
    mode: str
    plies: list


@dataclass
class TubeResult:
    radius: float                      # mid-surface radius (mm)
    h: float
    x: float
    moment: float                      # bending moment at x (N·mm)
    stations: list = field(default_factory=list)
    critical: Station | None = None
    EA: float = 0.0
    EI: float = 0.0
    GJ: float = 0.0
    GAs: float = 0.0
    tip_deflection: float = 0.0        # mm, bending + shear
    tip_deflection_bending: float = 0.0
    tip_twist_deg: float = 0.0
    stretch: float = 0.0               # axial extension P L / EA (mm)
    buckling: "TubeBuckling | None" = None
    clamp: "TubeClamp | None" = None


@dataclass
class TubeBuckling:
    Ncr: float                 # classical axial buckling running load, Donnell (N/mm)
    m: int                     # axial half-waves at the minimum
    n: int                     # circumferential full waves at the minimum (0 = axisymmetric)
    half_wave: float           # L/m (mm)
    phi: float
    gamma_axial: float
    gamma_bending: float
    T_cr: float                # classical torsional buckling torque (N·mm)
    gamma_torsion: float
    Nxy_cr: float              # knocked-down shear buckling running load γ_t T_cr / (2πR²) (N/mm)
    Z: float                   # Batdorf length parameter L²/(R h) √(1 − 0.3²); SP-8007 torsion needs a moderate length
    Nc_axial: float            # compression from P per unit circumference (N/mm, 0 when P is tension)
    Nc_bending: float          # peak bending compression |M| / (πR²) (N/mm)
    Nc_net: float              # net compression at the bottom, P/(2πR) included (N/mm, ≥ 0)
    Rc: float                  # compression demand / capacity
    Ns_side: float             # largest shear running load (N/mm)
    Ns_bottom: float           # shear at the point of largest compression (N/mm)
    Rs_side: float
    Rs_bottom: float
    load_factor: float         # λ with the side shear (conservative)
    load_factor_bottom: float  # λ with the shear at the compression point


@dataclass
class TubeClamp:
    beta: float                # boundary-layer wave number (1/mm)
    decay_length: float        # π/β (mm)
    theta: float               # station with the largest radial change (deg)
    eps_y: float               # hoop strain there, far from the root
    w_inf: float               # radial change εy R (mm, outward positive)
    Mx0: float                 # edge moment 2β² D11 |w∞| (N·mm/mm)
    Qx0: float                 # edge transverse shear 4β³ D11 |w∞| (N/mm)
    tau_factor: float          # peak |τxz| h / Qx for this laminate (1.5 for an isotropic wall)
    tau_max: float             # peak |τxz| at the root (MPa)
    z_max: float               # where it peaks (mm from the mid-plane, positive inward)
    ply: int                   # ply holding the governing point (1 = outer)
    R: float                   # min over plies of S12 / |τxz|


def mid_radius(OD: float, h: float) -> float:
    R = OD / 2.0 - h / 2.0
    if R <= 0:
        raise ValueError("The wall is thicker than the tube radius")
    return R


def running_loads(geom: TubeGeometry, loads: TubeLoads, h: float, x: float = 0.0, n: int = 72):
    """Return (theta_deg, Nx, Nxy) arrays at n equally spaced stations around the circumference."""
    if not 0.0 <= x <= geom.L:
        raise ValueError("Station x must lie between the root (0) and the tip (L)")
    R = mid_radius(geom.OD, h)
    M = loads.V * (geom.L - x)
    th = np.arange(n) * 360.0 / n
    t = np.radians(th)
    Nx = loads.P / (2 * pi * R) + M * np.cos(t) / (pi * R ** 2)
    Nxy = loads.T / (2 * pi * R ** 2) + loads.V * np.sin(t) / (pi * R)
    return th, Nx, Nxy


def station_loads(geom: TubeGeometry, loads: TubeLoads, h: float, x: float = 0.0, n: int = 72, dT: float = 0.0,
                  dC: float = 0.0) -> list:
    """LoadCase per circumferential station (used by the lightest-layup search)."""
    _, Nx, Nxy = running_loads(geom, loads, h, x, n)
    return [LoadCase(N=(float(a), 0.0, float(b)), dT=dT, dC=dC) for a, b in zip(Nx, Nxy)]


def _interaction(Rc: float, Rs: float) -> float:
    if Rs <= 0:
        return 1.0 / Rc if Rc > 0 else float("inf")
    return (-Rc + np.sqrt(Rc ** 2 + 4 * Rs ** 2)) / (2 * Rs ** 2)


def tube_buckling(lam: Laminate, geom: TubeGeometry, loads: TubeLoads, x: float = 0.0,
                  gamma_torsion: float = 0.67, m_max: int = 400, n_max: int = 80) -> TubeBuckling:
    """Buckling load factor of the tube wall at station x (see the module docstring for the method)."""
    return buckling_from_stiffness(lam.ABD[:3, :3], lam.ABD[3:, 3:], lam.h, geom, loads, x, gamma_torsion, m_max, n_max)


def buckling_from_stiffness(A, D, h: float, geom: TubeGeometry, loads: TubeLoads, x: float = 0.0,
                            gamma_torsion: float = 0.67, m_max: int = 400, n_max: int = 80) -> TubeBuckling:
    """tube_buckling for a wall given by its [A], [D] and thickness (e.g. stiffness averaged around a tailored tube)."""
    R = mid_radius(geom.OD, h)
    L = geom.L
    A = np.asarray(A, float)
    D = np.asarray(D, float)
    a = np.linalg.inv(A)
    m = np.arange(1, m_max + 1)[:, None]
    n = np.arange(0, n_max + 1)[None, :]
    al, be = m * pi / L, n / R
    Dw = D[0, 0] * al ** 4 + 2 * (D[0, 1] + 2 * D[2, 2]) * al ** 2 * be ** 2 + D[1, 1] * be ** 4
    Am = a[1, 1] * al ** 4 + (2 * a[0, 1] + a[2, 2]) * al ** 2 * be ** 2 + a[0, 0] * be ** 4
    Nm = (Dw + al ** 4 / (R ** 2 * Am)) / al ** 2
    i, j = np.unravel_index(np.argmin(Nm), Nm.shape)
    Ncr = float(Nm[i, j])
    t_eq = (D[0, 0] * D[1, 1] / (A[0, 0] * A[1, 1])) ** 0.25
    phi = float(np.sqrt(R / t_eq) / 29.8)
    g_a = 1 - 0.901 * (1 - np.exp(-phi))
    g_b = 1 - 0.731 * (1 - np.exp(-phi))
    T_cr = 21.75 * D[1, 1] ** 0.625 * (1 / a[0, 0]) ** 0.375 * R ** 1.25 / L ** 0.5
    Nxy_cr = gamma_torsion * T_cr / (2 * pi * R ** 2)
    M = abs(loads.V * (L - x))
    Na = loads.P / (2 * pi * R)
    Nb = M / (pi * R ** 2)
    if loads.P >= 0:
        Nc_axial, net = 0.0, max(Nb - Na, 0.0)
        Rc = net / (g_b * Ncr)
    else:
        Nc_axial, net = -Na, Nb - Na
        Rc = Nc_axial / (g_a * Ncr) + Nb / (g_b * Ncr)
    Ns_side = abs(loads.T) / (2 * pi * R ** 2) + abs(loads.V) / (pi * R)
    Ns_bot = abs(loads.T) / (2 * pi * R ** 2)
    Rs_side, Rs_bot = Ns_side / Nxy_cr, Ns_bot / Nxy_cr
    return TubeBuckling(Ncr=Ncr, m=int(m[i, 0]), n=int(n[0, j]), half_wave=float(L / m[i, 0]), phi=phi,
                        gamma_axial=float(g_a), gamma_bending=float(g_b), T_cr=float(T_cr),
                        gamma_torsion=gamma_torsion, Nxy_cr=float(Nxy_cr),
                        Z=float(L ** 2 / (R * h) * np.sqrt(1 - 0.09)), Nc_axial=float(Nc_axial),
                        Nc_bending=float(Nb), Nc_net=float(max(net, 0.0)), Rc=float(Rc), Ns_side=float(Ns_side),
                        Ns_bottom=float(Ns_bot), Rs_side=float(Rs_side), Rs_bottom=float(Rs_bot),
                        load_factor=float(_interaction(Rc, Rs_side)), load_factor_bottom=float(_interaction(Rc, Rs_bot)))


def clamp_edge(lam: Laminate, geom: TubeGeometry, loads: TubeLoads, x_theta: tuple | None = None,
               n: int = 72) -> TubeClamp:
    """Boundary layer at a rigid root clamp: edge moment, edge shear and the interlaminar shear it drives."""
    h = lam.h
    R = mid_radius(geom.OD, h)
    a = np.linalg.inv(lam.ABD[:3, :3])
    D11 = lam.ABD[3, 3]
    th, Nx, Nxy = running_loads(geom, loads, h, 0.0, n)
    eps_y = a[1, 0] * Nx + a[1, 2] * Nxy
    k = int(np.argmax(np.abs(eps_y)))
    w = float(eps_y[k] * R)
    beta = (1.0 / (4 * R ** 2 * D11 * a[1, 1])) ** 0.25
    Mx0 = 2 * beta ** 2 * D11 * abs(w)
    Qx0 = 4 * beta ** 3 * D11 * abs(w)
    per = 16
    z, tx, _ = lam.interlaminar_shear(Qx=1.0, per_ply=per)
    i = int(np.argmax(np.abs(tx)))
    Rmin, ply = float("inf"), 1
    for p_i, p in enumerate(lam.plies):
        seg = np.abs(tx[p_i * per: (p_i + 1) * per + 1]).max() * Qx0
        if seg > 0 and p.material.S / seg < Rmin * (1 - 1e-9):        # ties (mirror plies): the outer one
            Rmin, ply = p.material.S / seg, p_i + 1
    return TubeClamp(beta=float(beta), decay_length=float(pi / beta), theta=float(th[k]), eps_y=float(eps_y[k]),
                     w_inf=w, Mx0=float(Mx0), Qx0=float(Qx0), tau_factor=float(abs(tx[i]) * h),
                     tau_max=float(abs(tx[i]) * Qx0), z_max=float(z[i]), ply=ply, R=float(Rmin))


def check_tube(lam: Laminate, geom: TubeGeometry, loads: TubeLoads, settings: Settings | None = None,
               x: float = 0.0, n: int = 72, dT: float = 0.0, dC: float = 0.0) -> TubeResult:
    st = settings or Settings()
    h = lam.h
    R = mid_radius(geom.OD, h)
    th, Nx, Nxy = running_loads(geom, loads, h, x, n)
    c = lam.engineering_constants()
    res = TubeResult(radius=R, h=h, x=x, moment=loads.V * (geom.L - x))
    res.EA = c["Ex"] * h * 2 * pi * R
    res.EI = c["Ex"] * h * pi * R ** 3
    res.GJ = c["Gxy"] * h * 2 * pi * R ** 3
    res.GAs = c["Gxy"] * h * pi * R
    res.tip_deflection_bending = loads.V * geom.L ** 3 / (3 * res.EI)
    res.tip_deflection = res.tip_deflection_bending + loads.V * geom.L / res.GAs
    res.tip_twist_deg = np.degrees(loads.T * geom.L / res.GJ)
    res.stretch = loads.P * geom.L / res.EA
    for t_, a, b in zip(th, Nx, Nxy):
        if a == 0 and b == 0:
            res.stations.append(Station(float(t_), 0.0, 0.0, float("inf"), "", []))
            continue
        Rf, crit, _ = first_ply_failure(lam, LoadCase(N=(float(a), 0.0, float(b)), dT=dT, dC=dC), st.criterion,
                                        f12=st.f12, hashin_alpha=st.hashin_alpha)
        res.stations.append(Station(float(t_), float(a), float(b), float(Rf), crit[0].mode if crit else "",
                                    sorted({p.ply for p in crit})))
    res.critical = min(res.stations, key=lambda s: s.R)
    res.buckling = tube_buckling(lam, geom, loads, x)
    res.clamp = clamp_edge(lam, geom, loads)
    return res
