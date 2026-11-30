"""CLT checks against textbook values and physical invariants."""
import numpy as np
import pytest

from layuplab.clt import Laminate, Qbar
from layuplab.materials import LIBRARY

M = LIBRARY["T300/5208"]


def test_Q_matches_kaw_example():
    # Kaw, Mechanics of Composite Materials 2e, Example 2.6 (GPa)
    Q = M.Q() / 1e3
    assert Q[0, 0] == pytest.approx(181.8, rel=1e-3)
    assert Q[0, 1] == pytest.approx(2.897, rel=1e-3)
    assert Q[1, 1] == pytest.approx(10.35, rel=1e-3)
    assert Q[2, 2] == pytest.approx(7.17, rel=1e-3)


def test_Qbar_60_matches_kaw_example():
    # Kaw Example 2.7: 60 deg T300/5208 lamina (GPa)
    Qb = Qbar(M.Q(), 60) / 1e3
    expected = np.array([[23.65, 32.46, 20.05], [32.46, 109.4, 54.19], [20.05, 54.19, 36.74]])
    assert np.allclose(Qb, expected, rtol=2e-3)


def test_unidirectional_constants():
    lam = Laminate.from_notation("[0]4", M)
    c = lam.engineering_constants()
    assert c["Ex"] == pytest.approx(M.E1)
    assert c["Ey"] == pytest.approx(M.E2)
    assert c["Gxy"] == pytest.approx(M.G12)
    assert c["nuxy"] == pytest.approx(M.nu12)
    t = lam.thermal_expansion()
    assert t["alpha_x"] == pytest.approx(M.alpha1, abs=1e-12)
    assert t["alpha_y"] == pytest.approx(M.alpha2)


@pytest.mark.parametrize("theta", [0, 22.5, 30, 45, 60, 90, -30])
def test_off_axis_modulus(theta):
    lam = Laminate.from_notation(f"[{theta}]", M)
    c, s = np.cos(np.radians(theta)), np.sin(np.radians(theta))
    inv = c**4 / M.E1 + (1 / M.G12 - 2 * M.nu12 / M.E1) * s**2 * c**2 + s**4 / M.E2
    assert lam.engineering_constants()["Ex"] == pytest.approx(1 / inv, rel=1e-9)


def test_symmetric_has_no_B_and_unsymmetric_cross_ply_B():
    assert np.allclose(Laminate.from_notation("[0/±45/90]s", M).B, 0)
    t = M.t_ply
    lam = Laminate.from_notation("[0/90]", M)
    Q = M.Q()
    assert lam.B[0, 0] == pytest.approx(0.5 * t**2 * (Q[1, 1] - Q[0, 0]), rel=1e-9)
    assert lam.B[1, 1] == pytest.approx(-lam.B[0, 0], rel=1e-9)
    assert not lam.classify()["symmetric"]


@pytest.mark.parametrize("phi", [10, 22.5, 37, 60, 90])
def test_quasi_isotropic_invariance(phi):
    lam = Laminate.from_notation("[0/±45/90]s", M)
    assert lam.classify()["quasi_isotropic"]
    assert np.allclose(lam.rotated(phi).A, lam.A, rtol=1e-9, atol=1e-9 * np.abs(lam.A).max())


@pytest.mark.parametrize("layup", ["[0/±45/90]s", "[±30/0]", "[0/90]", "[±60/±22.5]s", "[45/0/-30/90]"])
def test_equilibrium(layup):
    """Integrated ply stresses reproduce N and M; residual stresses alone self-equilibrate."""
    lam = Laminate.from_notation(layup, M)
    N = np.array([120.0, -40.0, 25.0]); Mm = np.array([5.0, -3.0, 1.0])
    for NN, MM, dT in ((N, Mm, 0.0), (np.zeros(3), np.zeros(3), -150.0), (N, Mm, -150.0)):
        r = lam.solve(N=NN, M=MM, dT=dT)
        Nint = np.zeros(3); Mint = np.zeros(3)
        for p in r.plies:
            t = p.z[2] - p.z[0]
            s_top, s_mid, s_bot = p.stress_xy
            Nint += t * (s_top + 4 * s_mid + s_bot) / 6  # Simpson, exact for linear
            Mint += t * (p.z[0] * s_top + 4 * p.z[1] * s_mid + p.z[2] * s_bot) / 6
        assert np.allclose(Nint, NN, atol=1e-8 * (1 + np.abs(N).max()))
        assert np.allclose(Mint, MM, atol=1e-8 * (1 + np.abs(Mm).max()))


def test_free_thermal_expansion_of_single_material_ud_is_stress_free():
    r = Laminate.from_notation("[0]8", M).solve(dT=-150)
    for p in r.plies:
        assert np.allclose(p.stress_xy, 0, atol=1e-9)


def test_thermal_warping_only_when_unsymmetric():
    assert np.allclose([Laminate.from_notation("[0/90]s", M).thermal_expansion()[k]
                        for k in ("kappa_x", "kappa_y", "kappa_xy")], 0, atol=1e-15)
    t = Laminate.from_notation("[0/90]", M).thermal_expansion()
    assert abs(t["kappa_x"]) > 1e-8 and t["kappa_x"] == pytest.approx(-t["kappa_y"], rel=1e-6)


def test_cross_ply_residual_stress_sign():
    # cool-down: 90 plies (transverse direction along x) end up in transverse tension
    r = Laminate.from_notation("[0/90]s", M).solve(dT=-150)
    assert r.plies[1].stress_12[1, 1] > 0      # 90-ply sigma2 tension
    assert r.plies[0].stress_12[1, 0] < 0      # 0-ply sigma1 compression


def test_balanced_angle_ply_has_no_A16():
    lam = Laminate.from_notation("[±30]2s", M)
    cls = lam.classify()
    assert cls["balanced"] and cls["angle_ply"] and cls["bend_twist_coupling"]
    lam2 = Laminate.from_notation("[30/0]s", M)
    assert not lam2.classify()["balanced"]


def test_engineering_constants_use_A_inverse_for_unsymmetric():
    # course convention: Ex from [A]^-1 (B treated as zero)
    lam = Laminate.from_notation("[0/90]", M)
    a = np.linalg.inv(lam.A)
    assert lam.engineering_constants()["Ex"] == pytest.approx(1 / (lam.h * a[0, 0]))


def test_interlaminar_shear_isotropic_parabola():
    """Course notes exercise: for an isotropic plate tau_max = 1.5 Q/t at the mid-plane."""
    from layuplab.materials import Lamina
    E, nu = 70e3, 0.3
    iso = Lamina("iso", E, E, E / (2 * (1 + nu)), nu, 1, 1, 1, 1, 1, t_ply=0.25)
    lam = Laminate.from_notation("[0]8", iso)
    z, txz, tyz = lam.interlaminar_shear(Qx=10.0, Qy=4.0)
    i_mid = int(np.argmin(np.abs(z)))
    assert txz[i_mid] == pytest.approx(1.5 * 10.0 / lam.h, rel=1e-9)
    assert tyz[i_mid] == pytest.approx(1.5 * 4.0 / lam.h, rel=1e-9)
    assert abs(txz[-1]) < 1e-9 and abs(txz[0]) < 1e-12      # traction-free faces


@pytest.mark.parametrize("layup", ["[0/90]s", "[0/±45/90]s", "[±30/0_2]s"])
def test_interlaminar_shear_vanishes_at_both_faces(layup):
    lam = Laminate.from_notation(layup, M)
    z, txz, tyz = lam.interlaminar_shear(Qx=5.0, Qy=5.0)
    assert abs(txz[-1]) < 1e-9 * np.abs(txz).max() and abs(tyz[-1]) < 1e-9 * np.abs(tyz).max()


def test_free_edge_sign_cross_ply():
    """Classic result: under axial tension [90/0]s has tensile sigma_z at the mid-plane edge, [0/90]s compressive."""
    for layup, sign in (("[90/0]s", 1), ("[0/90]s", -1)):
        lam = Laminate.from_notation(layup, M)
        r = lam.solve(N=(100, 0, 0))
        mid = lam.free_edge_indicator(r)[1]      # interface between plies 2 and 3 (mid-plane)
        assert np.sign(mid["M"]) == sign
