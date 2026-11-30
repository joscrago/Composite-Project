"""Failure criteria, modes and strength ratios."""
import numpy as np
import pytest

from layuplab.analysis import LoadCase, first_ply_failure
from layuplab.clt import Laminate
from layuplab.failure import CRITERIA, strength_ratio
from layuplab.materials import LIBRARY

M = LIBRARY["T300/5208"]
h1 = M.t_ply


@pytest.mark.parametrize("crit", CRITERIA)
@pytest.mark.parametrize("layup,N,strength,mode", [
    ("[0]", (1, 0, 0), M.Xt, "FT"),
    ("[0]", (-1, 0, 0), M.Xc, "FC"),
    ("[90]", (1, 0, 0), M.Yt, "MT"),
    ("[90]", (-1, 0, 0), M.Yc, "MC"),
])
def test_uniaxial_strengths_and_modes(crit, layup, N, strength, mode):
    R, crit_plies, _ = first_ply_failure(Laminate.from_notation(layup, M), LoadCase(N=N), crit)
    assert R == pytest.approx(strength * h1, rel=1e-6)
    assert crit_plies[0].mode == mode


@pytest.mark.parametrize("crit,mode", [("max_stress", "S"), ("max_strain", "S"), ("tsai_hill", "S"),
                                       ("tsai_wu", "S"), ("hashin", "MT")])
def test_pure_shear(crit, mode):
    R, cp, _ = first_ply_failure(Laminate.from_notation("[0]", M), LoadCase(N=(0, 0, 1)), crit)
    assert R == pytest.approx(M.S * h1, rel=1e-6)
    assert cp[0].mode == mode


@pytest.mark.parametrize("theta", [15, 30, 45, 60])
def test_off_axis_tsai_hill_closed_form(theta):
    c, s = np.cos(np.radians(theta)), np.sin(np.radians(theta))
    X, Y, S = M.Xt, M.Yt, M.S
    sx = 1 / np.sqrt(c**4 / X**2 + (1 / S**2 - 1 / X**2) * c**2 * s**2 + s**4 / Y**2)
    R, _, _ = first_ply_failure(Laminate.from_notation(f"[{theta}]", M), LoadCase(N=(1, 0, 0)), "tsai_hill")
    assert R == pytest.approx(sx * h1, rel=1e-6)


def test_tsai_wu_quadratic_closed_form_with_residual():
    # sigma = s0 + R s1 -> solve a R^2 + b R + c = 0 analytically
    s0 = np.array([[-20.0, 25.0, 3.0]]); s1 = np.array([[100.0, 10.0, 20.0]])
    F1 = 1 / M.Xt - 1 / M.Xc; F2 = 1 / M.Yt - 1 / M.Yc
    F11 = 1 / (M.Xt * M.Xc); F22 = 1 / (M.Yt * M.Yc); F66 = 1 / M.S**2; F12 = -0.5 * np.sqrt(F11 * F22)
    Fv = np.array([F1, F2, 0]); Fm = np.array([[F11, F12, 0], [F12, F22, 0], [0, 0, F66]])
    a = s1[0] @ Fm @ s1[0]
    b = Fv @ s1[0] + 2 * s0[0] @ Fm @ s1[0]
    c = Fv @ s0[0] + s0[0] @ Fm @ s0[0] - 1
    Rexp = (-b + np.sqrt(b * b - 4 * a * c)) / (2 * a)
    R = strength_ratio("tsai_wu", s0, s1, np.zeros((1, 3)), np.zeros((1, 3)), M)[0]
    assert R == pytest.approx(Rexp, rel=1e-7)


def test_residual_alone_can_fail():
    s0 = np.array([[0.0, 1.2 * M.Yt, 0.0]]); s1 = np.array([[1.0, 0.0, 0.0]])
    R = strength_ratio("max_stress", s0, s1, np.zeros((1, 3)), np.zeros((1, 3)), M)[0]
    assert R == 0.0


def test_residual_stress_lowers_cross_ply_fpf():
    lam = Laminate.from_notation("[0/90]s", M)
    R_cold, _, _ = first_ply_failure(lam, LoadCase(N=(100, 0, 0), dT=-150), "max_stress")
    R_none, _, _ = first_ply_failure(lam, LoadCase(N=(100, 0, 0)), "max_stress")
    assert R_cold < R_none
