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

Not included: shell buckling (axial, bending, torsion), local effects at the root fixture,
and non-circular sections. Those need the class's buckling method and knock-down factors.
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
    return res
