"""Hand calculations for the mixed tape/cloth design-project tube, written from scratch.

No Crago's CLA code is used: this script is the independent check of the software. Every step of the
design doc's mixed-ply solution prints its numbers here. US units throughout: lb, in, psi, degF.

Plies are listed from the outer surface (ply 1) to the mid-plane; the wall is symmetric.
  ("T", 0)    AS4/3501-6 tape at 0 deg (along the tube axis)
  ("C", 0)    AS4/3501-6 cloth with warp at 0 deg and fill at 90 deg
  ("C", 45)   AS4/3501-6 cloth with warp at +45 deg and fill at -45 deg
"""
import sys
from math import pi, sqrt, exp, cos, sin, radians

import numpy as np

np.set_printoptions(linewidth=140, suppress=False)

# ---------------------------------------------------------------- given data (design-project sheet)
MAT = {
    # E1, E2, G12 (psi), nu12, Xt, Xc, Yt, Yc, S (psi), strain allowables (in/in), alpha1, alpha2 (/F), t (in)
    "T": dict(name="AS4/3501-6 tape", E1=18.7e6, E2=1.9e6, G12=0.85e6, nu12=0.30,
              Xt=274e3, Xc=279.6e3, Yt=9.5e3, Yc=38.9e3, S=19.55e3,
              e1t=9800e-6, e1c=11300e-6, e2t=4530e-6, e2c=11300e-6, g12=23000e-6,
              a1=0.4e-6, a2=15.0e-6, t=0.0052, fabric=False),
    "C": dict(name="AS4/3501-6 cloth", E1=10.2e6, E2=10.2e6, G12=0.80e6, nu12=0.06,
              Xt=112e3, Xc=82e3, Yt=112e3, Yc=82e3, S=13.44e3,
              e1t=12200e-6, e1c=9750e-6, e2t=12200e-6, e2c=9750e-6, g12=16800e-6,
              a1=1.17e-6, a2=1.17e-6, t=0.0077, fabric=True),
}
# Hashin's transverse shear strength for tape (as the software assumes): S_T = Yc / 2
OD, L = 8.0, 36.0
T0, P0, V0 = 275000.0, 65000.0, 8000.0
dT = 70.0 - 350.0                     # service minus stress-free (cure) temperature
RHO = 0.0578                          # lb/in^3, both materials

HALF = [("C", 0), ("C", 0), ("C", 0), ("C", 0), ("C", 45), ("T", 0), ("T", 0), ("C", 45), ("T", 0), ("T", 0),
        ("T", 0), ("T", 0), ("C", 45), ("T", 0), ("T", 0)]          # recommended 30-ply wall [0_4c/45c/0_2/45c/0_4/45c/0_2]s
if len(sys.argv) > 1:                 # e.g.  C0,C0,C0,C0,C45,T0,...   (outer ply to mid-plane)
    HALF = [(s[0], int(s[1:])) for s in sys.argv[1].split(",")]
PLIES = HALF + HALF[::-1]


def hdr(s):
    print("\n" + "=" * 100 + "\n" + s + "\n" + "=" * 100)


# ---------------------------------------------------------------- Step 1: lamina [Q]
def Qmat(m):
    nu21 = m["nu12"] * m["E2"] / m["E1"]
    d = 1 - m["nu12"] * nu21
    return np.array([[m["E1"] / d, m["nu12"] * m["E2"] / d, 0],
                     [m["nu12"] * m["E2"] / d, m["E2"] / d, 0],
                     [0, 0, m["G12"]]])


def Tsig(th):
    c, s = cos(radians(th)), sin(radians(th))
    return np.array([[c * c, s * s, 2 * c * s], [s * s, c * c, -2 * c * s], [-c * s, c * s, c * c - s * s]])


def Teps(th):                          # engineering strain transform: eps_12 = Teps @ eps_xy
    c, s = cos(radians(th)), sin(radians(th))
    return np.array([[c * c, s * s, c * s], [s * s, c * c, -c * s], [-2 * c * s, 2 * c * s, c * c - s * s]])


def Qbar(m, th):
    Ti = np.linalg.inv(Tsig(th))
    return Ti @ Qmat(m) @ Teps(th)


hdr("Step 1: lamina reduced stiffness [Q] (psi)")
for k, m in MAT.items():
    print(f"{m['name']}: nu21 = {m['nu12'] * m['E2'] / m['E1']:.5f}")
    print(Qmat(m).round(0))

# ---------------------------------------------------------------- Step 2: laminate definition
hdr("Step 2: laminate definition (ply 1 = outer surface, z positive inward, z0 = -h/2)")
t = np.array([MAT[mk]["t"] for mk, _ in PLIES])
h = t.sum()
z = np.concatenate([[-h / 2], -h / 2 + np.cumsum(t)])
n_t = sum(1 for mk, _ in PLIES if mk == "T")
n_c = len(PLIES) - n_t
fam = {0: 0.0, 45: 0.0, 90: 0.0}
for mk, th in PLIES:
    if mk == "C" and th == 0:
        fam[0] += 0.5; fam[90] += 0.5          # 0/90 cloth: half its fibers at 0, half at 90
    elif mk == "C":
        fam[45] += 1                           # 45 cloth: fibers at +45 and -45
    else:
        fam[abs(th) if abs(th) in fam else 45] += 1
N = len(PLIES)
code = "/".join(f"{th}{'c' if mk == 'C' else ''}" for mk, th in HALF)
print(f"[{code}]s  ({N} plies: {n_t} tape, {n_c} cloth)")
print(f"h = {n_t} x {MAT['T']['t']} + {n_c} x {MAT['C']['t']} = {h:.4f} in")
print(f"family 0/±45/90 (cloth 0 counts half 0, half 90): {100 * fam[0] / N:.1f} / {100 * fam[45] / N:.1f} / {100 * fam[90] / N:.1f} %")
for k, (mk, th) in enumerate(PLIES[: len(HALF)]):
    print(f"  ply {k + 1:2d}  {MAT[mk]['name']:17s} {th:>3}°  z = {z[k]:+.5f} to {z[k + 1]:+.5f}")

# ---------------------------------------------------------------- Step 3: Qbar
hdr("Step 3: transformed stiffness [Qbar] (psi) for each ply type")
QB = {}
for key in sorted(set(PLIES)):
    QB[key] = Qbar(MAT[key[0]], key[1])
    print(f"{MAT[key[0]]['name']} at {key[1]}°:\n{QB[key].round(0)}")

# ---------------------------------------------------------------- Step 4: ABD
hdr("Step 4: [A] (lb/in), [B] (lb), [D] (lb in) and laminate moduli")
A = np.zeros((3, 3)); B = np.zeros((3, 3)); D = np.zeros((3, 3))
for k, key in enumerate(PLIES):
    A += QB[key] * (z[k + 1] - z[k])
    B += QB[key] * (z[k + 1] ** 2 - z[k] ** 2) / 2
    D += QB[key] * (z[k + 1] ** 3 - z[k] ** 3) / 3
a = np.linalg.inv(A)
print("A =\n", A.round(0)); print("max |B| =", f"{abs(B).max():.2e}", "(symmetric: B = 0)"); print("D =\n", D.round(1))
Ex, Ey, Gxy, nuxy = 1 / (a[0, 0] * h), 1 / (a[1, 1] * h), 1 / (a[2, 2] * h), -a[0, 1] / a[0, 0]
print(f"Ex = {Ex / 1e6:.4f} Msi, Ey = {Ey / 1e6:.4f} Msi, Gxy = {Gxy / 1e6:.4f} Msi, nuxy = {nuxy:.4f}")

# ---------------------------------------------------------------- Step 5: tube section
hdr("Step 5: tube section properties")
R = OD / 2 - h / 2
EA, EI, GJ, GAs = Ex * h * 2 * pi * R, Ex * h * pi * R ** 3, Gxy * h * 2 * pi * R ** 3, Gxy * h * pi * R
W = RHO * 2 * pi * R * h * L
print(f"R = OD/2 - h/2 = {R:.4f} in; EA = {EA:.4e} lb; EI = {EI:.4e} lb in^2; GJ = {GJ:.4e} lb in^2; weight = {W:.2f} lb")


# ---------------------------------------------------------------- Step 6: running loads, four cases + reversed torque
def running(T, P, V, x=0.0, th=None):
    th = np.arange(0, 360, 5.0) if th is None else np.atleast_1d(th)
    M = V * (L - x)
    Nx = P / (2 * pi * R) + M * np.cos(np.radians(th)) / (pi * R ** 2)
    Nxy = T / (2 * pi * R ** 2) + V * np.sin(np.radians(th)) / (pi * R)
    return th, Nx, Nxy


CASES = {"1 torsion": (T0, 0, 0), "2 axial": (0, P0, 0), "3 bending": (0, 0, V0), "4 combined": (T0, P0, V0),
         "4r combined, torque reversed": (-T0, P0, V0)}
hdr("Step 6: root running loads (x = 0), lb/in")
for name, (T, P, V) in CASES.items():
    th, Nx, Nxy = running(T, P, V)
    print(f"{name:30s} Nx {Nx.min():9.1f} to {Nx.max():9.1f}   Nxy {Nxy.min():9.1f} to {Nxy.max():9.1f}")


# ---------------------------------------------------------------- Steps 7-8: ply strains and stresses, residual
def ply_response(N3, dT_):
    """Mid-plane strains and per-ply (sigma_12, mechanical eps_12) at each ply's mid-plane; no moments."""
    NT = np.zeros(3)
    for k, (mk, th) in enumerate(PLIES):
        m = MAT[mk]
        al_xy = np.linalg.inv(Teps(th)) @ np.array([m["a1"], m["a2"], 0.0])
        NT += QB[(mk, th)] @ al_xy * dT_ * (z[k + 1] - z[k])
    e0 = a @ (np.asarray(N3, float) + NT)
    out = []
    for k, (mk, th) in enumerate(PLIES):
        m = MAT[mk]
        e12_tot = Teps(th) @ e0
        e12_mech = e12_tot - np.array([m["a1"], m["a2"], 0.0]) * dT_
        s12 = Qmat(m) @ e12_mech
        out.append((s12, e12_mech))
    return e0, out


def mode_R(s0, s1, e0, e1, m):
    """Smallest R with criterion = 1 for stress s0 + R s1 (residual s0 fixed). Returns {criterion: (R, mode)}."""
    res = {}
    # max strain: each component is linear in R
    best = (np.inf, "")
    for i, (pos, neg, mt, mc) in enumerate([("e1t", "e1c", "FT", "FC"), ("e2t", "e2c", "MT", "MC"), (None, None, "S", "S")]):
        if e1[i] == 0:
            continue
        if i == 2:
            Rr = (m["g12"] - np.sign(e1[i]) * e0[i]) / abs(e1[i]); md = "S"
        elif e1[i] > 0:
            Rr = (m[pos] - e0[i]) / e1[i]; md = mt
        else:
            Rr = (-m[neg] - e0[i]) / e1[i]; md = mc
        if 0 <= Rr < best[0]:
            best = (Rr, md)
    res["max_strain"] = best

    # Hashin (tape: Hashin-Rotem fiber modes and Hashin matrix modes with S_T = Yc/2;
    #         cloth: warp and fill both fiber-dominated, tension (s/X)^2 + (t/S)^2, compression (s/X)^2)
    def roots(qa, qb, qc):             # qa R^2 + qb R + qc = 1, smallest R >= 0
        cs = np.roots([qa, qb, qc - 1]) if qa != 0 else ([(1 - qc) / qb] if qb != 0 else [])
        rr = [r.real for r in np.atleast_1d(cs) if abs(np.imag(r)) < 1e-9 and r.real >= 0]
        return min(rr) if rr else np.inf

    def quad(c0, c1, X):               # ((c0 + R c1)/X)^2
        return c1 * c1 / X ** 2, 2 * c0 * c1 / X ** 2, c0 * c0 / X ** 2

    S, Ss = m["S"], (s0[2], s1[2])
    shq = quad(Ss[0], Ss[1], S)
    best = (np.inf, "")
    for i, (Xt, Xc, mt, mc) in enumerate([("Xt", "Xc", "FT", "FC"), ("Yt", "Yc", "MT", "MC")]):
        # tension branch (valid where the normal stress is >= 0) and compression branch
        for tens in (True, False):
            q = quad(s0[i], s1[i], m[Xt] if tens else m[Xc])
            if m["fabric"] and tens:
                q = tuple(q[j] + shq[j] for j in range(3))
            elif not m["fabric"] and i == 1:
                if tens:
                    q = tuple(q[j] + shq[j] for j in range(3))
                else:              # tape matrix compression (Hashin): (s2/2ST)^2 + ((Yc/2ST)^2 - 1) s2/Yc + (t12/S)^2
                    ST = m["Yc"] / 2
                    q2 = quad(s0[1], s1[1], 2 * ST)
                    lin = ((m["Yc"] / (2 * ST)) ** 2 - 1) / m["Yc"]
                    q = (q2[0] + shq[0], q2[1] + lin * s1[1] + shq[1], q2[2] + lin * s0[1] + shq[2])
            Rr = roots(*q)
            sig = s0[i] + Rr * s1[i] if np.isfinite(Rr) else 0
            if np.isfinite(Rr) and ((sig >= -1e-6) if tens else (sig <= 1e-6)) and Rr < best[0]:
                best = (Rr, mt if tens else mc)
    res["hashin"] = best
    return res


def check(N3, dT_):
    """Laminate first-ply failure R under N3 with the residual from dT_ held fixed."""
    e0r, resid = ply_response((0, 0, 0), dT_)
    e0m, mech = ply_response(N3, 0.0)
    out = {}
    for crit in ("hashin", "max_strain"):
        best = (np.inf, "", [])
        for k, (mk, th) in enumerate(PLIES):
            Rr, md = mode_R(resid[k][0], mech[k][0], resid[k][1], mech[k][1], MAT[mk])[crit]
            if Rr < best[0] * (1 - 1e-9):
                best = (Rr, md, [k + 1])
            elif abs(Rr - best[0]) <= 1e-9 * best[0]:
                best[2].append(k + 1)
        out[crit] = best
    return out


hdr("Steps 7-9: strength ratio R around the root for every case (cure residual from dT = -280 F held fixed)")
summary = {}
for name, (T, P, V) in CASES.items():
    th, Nx, Nxy = running(T, P, V)
    for d in (0.0, dT):
        for crit in ("hashin", "max_strain"):
            worst = min(((check((Nx[i], 0, Nxy[i]), d)[crit], th[i], Nx[i], Nxy[i]) for i in range(len(th))),
                        key=lambda r: r[0][0])
            (Rr, md, pl), thc, nx, nxy = worst
            summary[(name, d, crit)] = Rr
            print(f"{name:30s} {'residual' if d else 'no resid':9s} {crit:10s} R = {Rr:6.3f} {md} plies {pl[:4]}"
                  f"{'...' if len(pl) > 4 else ''} at theta = {thc:5.1f}  (Nx {nx:8.1f}, Nxy {nxy:7.1f})")

# detailed ply table at the critical point of the combined case
th, Nx, Nxy = running(T0, P0, V0, th=[0.0])
hdr(f"Step 7 detail: top of the root, combined case: Nx = {Nx[0]:.1f}, Nxy = {Nxy[0]:.1f} lb/in")
e0m, mech = ply_response((Nx[0], 0, Nxy[0]), 0.0)
e0r, resid = ply_response((0, 0, 0), dT)
print(f"mid-plane strains (mechanical load): eps_x = {e0m[0] * 1e6:.0f}, eps_y = {e0m[1] * 1e6:.0f}, gamma_xy = {e0m[2] * 1e6:.0f} ue")
print(f"free cure strains (dT = {dT:.0f} F):     eps_x = {e0r[0] * 1e6:.0f}, eps_y = {e0r[1] * 1e6:.0f}, gamma_xy = {e0r[2] * 1e6:.0f} ue")
seen = set()
for k, key in enumerate(PLIES):
    if key in seen:
        continue
    seen.add(key)
    s, e = mech[k]; sr, er = resid[k]
    print(f"  {MAT[key[0]]['name']:17s} {key[1]:>3}°: load sigma_12 = ({s[0] / 1e3:8.2f}, {s[1] / 1e3:7.2f}, {s[2] / 1e3:6.2f}) ksi"
          f"   residual sigma_12 = ({sr[0] / 1e3:6.2f}, {sr[1] / 1e3:6.2f}, {sr[2] / 1e3:5.2f}) ksi; residual eps_12 = "
          f"({er[0] * 1e6:6.0f}, {er[1] * 1e6:6.0f}) ue")

# ---------------------------------------------------------------- Step 11: stiffness
hdr("Step 11: tip deflection and twist")
d_b = V0 * L ** 3 / (3 * EI); d_s = V0 * L / GAs; phi = T0 * L / GJ
print(f"tip deflection = V L^3/3EI + V L/(G A_s) = {d_b:.4f} + {d_s:.4f} = {d_b + d_s:.4f} in; twist = T L/GJ = {np.degrees(phi):.3f} deg")

# ---------------------------------------------------------------- Step 13: buckling
hdr("Step 13: buckling (Donnell axial search, SP-8007 knockdowns and torsion formula)")
best = (np.inf, 0, 0)
for mm in range(1, 401):
    al = mm * pi / L
    for n in range(0, 81):
        be = n / R
        Dw = D[0, 0] * al ** 4 + 2 * (D[0, 1] + 2 * D[2, 2]) * al ** 2 * be ** 2 + D[1, 1] * be ** 4
        Am = a[1, 1] * al ** 4 + (2 * a[0, 1] + a[2, 2]) * al ** 2 * be ** 2 + a[0, 0] * be ** 4
        Nn = (Dw + al ** 4 / (R ** 2 * Am)) / al ** 2
        if Nn < best[0]:
            best = (Nn, mm, n)
Ncr, mbest, nbest = best
teq = (D[0, 0] * D[1, 1] / (A[0, 0] * A[1, 1])) ** 0.25
ph = sqrt(R / teq) / 29.8
gb, ga = 1 - 0.731 * (1 - exp(-ph)), 1 - 0.901 * (1 - exp(-ph))
Tcr = 21.75 * D[1, 1] ** 0.625 * (1 / a[0, 0]) ** 0.375 * R ** 1.25 / L ** 0.5
Nxy_cr = 0.67 * Tcr / (2 * pi * R ** 2)
Nb, Na = V0 * L / (pi * R ** 2), P0 / (2 * pi * R)
print(f"Ncr = {Ncr:.0f} lb/in (m = {mbest}, n = {nbest}); t_eq = {teq:.5f} in, phi = {ph:.4f}, gamma_b = {gb:.4f}")
print(f"T_cr = {Tcr:.0f} in-lb; Nxy_cr = 0.67 T_cr/(2 pi R^2) = {Nxy_cr:.0f} lb/in; Batdorf Z = {L ** 2 / (R * h) * sqrt(0.91):.0f}")
lam_out = {}
for name, (T, P, V) in CASES.items():
    Mb = abs(V) * L / (pi * R ** 2); Pa = P / (2 * pi * R)
    Rc = max(Mb - Pa, 0) / (gb * Ncr) if P >= 0 else -Pa / (ga * Ncr) + Mb / (gb * Ncr)
    Rs_side = (abs(T) / (2 * pi * R ** 2) + abs(V) / (pi * R)) / Nxy_cr
    Rs_bot = abs(T) / (2 * pi * R ** 2) / Nxy_cr
    lam_f = lambda Rs: (1 / Rc if Rc > 0 else np.inf) if Rs == 0 else (-Rc + sqrt(Rc ** 2 + 4 * Rs ** 2)) / (2 * Rs ** 2)  # noqa: E731
    lam_out[name] = (lam_f(Rs_side), lam_f(Rs_bot))
    print(f"{name:30s} Rc = {Rc:.4f}  Rs = {Rs_side:.4f} (side) / {Rs_bot:.4f} (torsion only)  "
          f"lambda = {lam_out[name][0]:.3f} / {lam_out[name][1]:.3f}")

# ---------------------------------------------------------------- Step 16: interlaminar shear at the clamp
hdr("Step 16: rigid-clamp boundary layer and interlaminar shear")
_, Nx_, Nxy_ = running(T0, P0, V0, th=np.arange(0, 360, 5.0))
eps_y = a[1, 0] * Nx_ + a[1, 2] * Nxy_
k = int(np.argmax(np.abs(eps_y)))
w = eps_y[k] * R
beta = (1 / (4 * R ** 2 * D[0, 0] * a[1, 1])) ** 0.25
Qx0 = 4 * beta ** 3 * D[0, 0] * abs(w)
abd = np.linalg.inv(np.block([[A, B], [B, D]]))
b_, d_ = abd[:3, 3:], abd[3:, 3:]
acc, taus = 0.0, []
for kk, key in enumerate(PLIES):
    XB, XD = QB[key][0] @ b_[:, 0], QB[key][0] @ d_[:, 0]
    for s in np.linspace(0, 1, 17)[1:]:
        zz = z[kk] + (z[kk + 1] - z[kk]) * s
        taus.append((-(acc + XB * (zz - z[kk]) + 0.5 * XD * (zz ** 2 - z[kk] ** 2)), kk))
    acc = acc + XB * (z[kk + 1] - z[kk]) + 0.5 * XD * (z[kk + 1] ** 2 - z[kk] ** 2)
tmax = max(abs(tv) for tv, _ in taus)
Rils = min(MAT[PLIES[kk][0]]["S"] / (abs(tv) * Qx0) for tv, kk in taus if tv != 0)
print(f"w_inf = eps_y R = {eps_y[k] * 1e6:.0f} ue x {R:.4f} = {w:.5f} in at theta = {k * 5} deg; beta = {beta:.4f} /in; "
      f"decay pi/beta = {pi / beta:.3f} in")
print(f"Qx(0) = 4 beta^3 D11 |w| = {Qx0:.1f} lb/in; peak tau_xz = {tmax * h:.3f} Qx/h = {tmax * Qx0:.0f} psi; R = {Rils:.2f}")

hdr("Summary")
print(f"{N} plies, h = {h:.4f} in, {W:.2f} lb; worst strength R with residual: Hashin "
      f"{min(v for (n_, d_, c_), v in summary.items() if d_ and c_ == 'hashin'):.3f}, max strain "
      f"{min(v for (n_, d_, c_), v in summary.items() if d_ and c_ == 'max_strain'):.3f}; buckling lambda (combined) "
      f"{lam_out['4 combined'][0]:.3f} side / {lam_out['4 combined'][1]:.3f} torsion only; tip {d_b + d_s:.4f} in, "
      f"twist {np.degrees(phi):.3f} deg")
