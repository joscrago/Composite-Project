"""Survey: every ply family (0, 90, ±22.5, ±30, ±45, ±60) and common mixed layups.

Runs stiffness, CTE, first-ply failure and progressive failure for uniaxial Nx and for
in-plane shear Nxy, with cure residual stress, and prints a markdown table.

    python examples/angle_survey.py [material] [dT]
"""
import sys

from layuplab.analysis import LoadCase, Settings, progressive_failure
from layuplab.clt import Laminate
from layuplab.failure import MODE_NAMES

LAYUPS = [
    "[0]8", "[90]8", "[±22.5]2s", "[±30]2s", "[±45]2s", "[±60]2s",
    "[0/90]2s", "[0/±45/90]s", "[0/±30/±60/90]s", "[0/±22.5/±45/90]s", "[±45/0_2]s",
]


def angles(lam, plies):
    u = sorted({lam.plies[p - 1].angle for p in plies})
    return f"±{abs(u[0]):g}" if len(u) == 2 and u[0] == -u[1] else "/".join(f"{a:g}" for a in u)


def main(material="T300/5208", dT=-156.0):
    print(f"Material {material}, dT = {dT} °C, criterion Hashin, ply discount\n")
    print("| Layup | Ex GPa | Ey GPa | Gxy GPa | νxy | αx µε/°C | αy µε/°C | "
          "Nx FPF N/mm (ply, mode) | Nx ult N/mm | cascades | Nxy FPF N/mm (ply, mode) | Nxy ult N/mm |")
    print("|---|---|---|---|---|---|---|---|---|---|---|---|")
    for lay in LAYUPS:
        lam = Laminate.from_notation(lay, material)
        c = lam.engineering_constants(); t = lam.thermal_expansion()
        row = [lay, f"{c['Ex'] / 1e3:.1f}", f"{c['Ey'] / 1e3:.1f}", f"{c['Gxy'] / 1e3:.2f}", f"{c['nuxy']:.3f}",
               f"{t['alpha_x'] * 1e6:.2f}", f"{t['alpha_y'] * 1e6:.2f}"]
        for N in ((1.0, 0, 0), (0, 0, 1.0)):
            pr = progressive_failure(lam, LoadCase(N=N, dT=dT), Settings("hashin"))
            e0 = pr.events[0]
            row.append(f"{pr.fpf:.1f} ({angles(lam, e0.plies)}, {MODE_NAMES[e0.mode]})")
            row.append(f"{pr.ultimate:.1f}")
            if N[0]:
                row.append(str(sum(e.trigger == "cascade" for e in pr.events)))
        print("| " + " | ".join(row) + " |")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "T300/5208", float(sys.argv[2]) if len(sys.argv) > 2 else -156.0)
