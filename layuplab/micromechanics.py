"""Micromechanics: estimate lamina properties from fiber + matrix constituents.

Useful when you know the fiber and resin datasheets (e.g., a wet layup with a
known resin) but have no lamina-level test data.

Models
------
E1, nu12 ......... rule of mixtures
E2, G12 .......... Halpin-Tsai (xi = 2 for E2, xi = 1 for G12, circular fibers);
                   property_estimates() also gives the inverse rule of mixtures for comparison
alpha1, alpha2 ... Schapery (1968)
density .......... rule of mixtures

Fiber properties are allowed to be transversely isotropic (E1f != E2f), which matters
for carbon and aramid fibers. Strengths are NOT predicted here (micromechanical
strength prediction is unreliable); supply them from test data.
"""
from __future__ import annotations

from dataclasses import dataclass

from .materials import Lamina


@dataclass(frozen=True)
class Fiber:
    name: str
    E1: float          # MPa, axial
    E2: float          # MPa, transverse
    G12: float         # MPa
    nu12: float
    alpha1: float      # 1/degC
    alpha2: float      # 1/degC
    density: float     # g/cm^3


@dataclass(frozen=True)
class Matrix:
    name: str
    E: float           # MPa
    nu: float
    alpha: float       # 1/degC
    density: float     # g/cm^3

    @property
    def G(self) -> float:
        return self.E / (2 * (1 + self.nu))


def _halpin_tsai(Pf: float, Pm: float, Vf: float, xi: float) -> float:
    eta = (Pf / Pm - 1.0) / (Pf / Pm + xi)
    return Pm * (1 + xi * eta * Vf) / (1 - eta * Vf)


def lamina_from_constituents(
    fiber: Fiber,
    matrix: Matrix,
    Vf: float,
    strengths: dict,
    t_ply: float = 0.125,
    name: str | None = None,
) -> Lamina:
    """Build a Lamina from constituents. `strengths` needs keys Xt, Xc, Yt, Yc, S (MPa)."""
    if not 0.0 < Vf < 1.0:
        raise ValueError("Vf must be between 0 and 1")
    Vm = 1.0 - Vf
    E1 = fiber.E1 * Vf + matrix.E * Vm
    nu12 = fiber.nu12 * Vf + matrix.nu * Vm
    E2 = _halpin_tsai(fiber.E2, matrix.E, Vf, xi=2.0)
    G12 = _halpin_tsai(fiber.G12, matrix.G, Vf, xi=1.0)
    # Schapery thermal expansion
    alpha1 = (fiber.E1 * fiber.alpha1 * Vf + matrix.E * matrix.alpha * Vm) / E1
    alpha2 = (1 + fiber.nu12) * fiber.alpha2 * Vf + (1 + matrix.nu) * matrix.alpha * Vm - alpha1 * nu12
    rho = fiber.density * Vf + matrix.density * Vm
    return Lamina(
        name=name or f"{fiber.name}/{matrix.name} (Vf={Vf:.2f}, micromechanics)",
        E1=E1, E2=E2, G12=G12, nu12=nu12,
        Xt=strengths["Xt"], Xc=strengths["Xc"], Yt=strengths["Yt"], Yc=strengths["Yc"], S=strengths["S"],
        alpha1=alpha1, alpha2=alpha2, t_ply=t_ply, density=rho, Vf=Vf,
        source="Micromechanics: ROM (E1, nu12), Halpin-Tsai (E2, G12), Schapery (CTE)",
    )


# --------------------------------------------------------------------------- estimates table
def property_estimates(E1f: float, G12f: float, nu12f: float, Em: float, num: float, Vf: float,
                       E2f: float | None = None, Gm: float | None = None) -> dict:
    """Lamina stiffness estimates from fiber and matrix properties, by several models.

    Any consistent stiffness unit (Msi, GPa, MPa). E2f defaults to E1f (isotropic fiber)
    and Gm to Em / (2(1 + num)).

    Returns a dict:
      E1_rom      rule of mixtures (Voigt, iso-strain):   Ef·Vf + Em·Vm
      nu12_rom    rule of mixtures:                        νf·Vf + νm·Vm
      E2_irom     inverse rule of mixtures (Reuss, iso-stress): 1 / (Vf/E2f + Vm/Em)
      E2_ht       Halpin–Tsai, ξ = 2 (circular fibers, square array)
      G12_irom    inverse rule of mixtures:                1 / (Vf/G12f + Vm/Gm)
      G12_ht      Halpin–Tsai, ξ = 1
    """
    if not 0.0 <= Vf <= 1.0:
        raise ValueError("Vf must be between 0 and 1")
    E2f = E1f if E2f is None else E2f
    Gm = Em / (2.0 * (1.0 + num)) if Gm is None else Gm
    Vm = 1.0 - Vf
    return {
        "Vf": Vf,
        "E1_rom": E1f * Vf + Em * Vm,
        "nu12_rom": nu12f * Vf + num * Vm,
        "E2_irom": 1.0 / (Vf / E2f + Vm / Em),
        "E2_ht": _halpin_tsai(E2f, Em, Vf, xi=2.0),
        "G12_irom": 1.0 / (Vf / G12f + Vm / Gm),
        "G12_ht": _halpin_tsai(G12f, Gm, Vf, xi=1.0),
        "Gm": Gm,
    }


def sensitivity(base: dict, low: dict, high: dict) -> dict:
    """Percent change of each estimate at the low and high Vf relative to the nominal Vf."""
    keys = [k for k in base if k not in ("Vf", "Gm")]
    return {k: (100.0 * (low[k] / base[k] - 1.0), 100.0 * (high[k] / base[k] - 1.0)) for k in keys}


# A few typical constituents (manufacturer-typical values)
FIBERS = {
    "T300": Fiber("T300", E1=230e3, E2=15e3, G12=15e3, nu12=0.2, alpha1=-0.5e-6, alpha2=7e-6, density=1.76),
    "AS4": Fiber("AS4", E1=231e3, E2=15e3, G12=15e3, nu12=0.2, alpha1=-0.5e-6, alpha2=15e-6, density=1.79),
    "E-glass": Fiber("E-glass", E1=72.4e3, E2=72.4e3, G12=30.2e3, nu12=0.2, alpha1=5.0e-6, alpha2=5.0e-6, density=2.54),
}
MATRICES = {
    "epoxy": Matrix("epoxy", E=3.5e3, nu=0.35, alpha=60e-6, density=1.2),
}
