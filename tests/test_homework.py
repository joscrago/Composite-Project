"""Regression tests built from the AE 510 / AE 709 homework problems (AS4/3501-6 sheet).

Each test checks the tool against a hand calculation or a closed form, so the homework
answers the app gives are traceable.
"""
import itertools

import numpy as np
import pytest

from layuplab.analysis import LoadCase, Settings, first_ply_failure
from layuplab.clt import Laminate
from layuplab.design import lightest_layup, stacking_order_search
from layuplab.layup import LayupError, compact_notation, laminate_family, parse_layup, parse_layup_tagged
from layuplab.materials import KSI, LIBRARY, MSI, get_material
from layuplab.micromechanics import property_estimates, sensitivity

RT, COLD, HOT = ("AS4/3501-6 tape (AE project)", "AS4/3501-6 tape -65F dry (AE project)",
                 "AS4/3501-6 tape 250F dry (AE project)")
LBF_IN, INLB_IN = 4.4482216152605 / 25.4, 4.4482216152605


# ---------------------------------------------------------------- notation (HW set 1, Q6-7)
def test_course_notation_forms():
    assert parse_layup("[-/+45, 90, +/-45, 0]os") == [-45, 45, 90, 45, -45, 0, -45, 45, 90, 45, -45]
    assert parse_layup("[45,-45,0,90]os") == parse_layup("[45/-45/0/90bar]s")
    two = parse_layup("[2(45,0,-45),90_2,-45,0_2,45]s")
    assert two[:6] == [45, 0, -45, 45, 0, -45] and len(two) == 24 and two == two[::-1]
    assert parse_layup("([0,45,-45,22.5,-22.5,90]s)") == parse_layup("[0/45/-45/22.5/-22.5/90]s")
    with pytest.raises(LayupError):
        parse_layup("[0/45]o")


@pytest.mark.parametrize("full, short", [
    ([45, -45, 0, 0, -45, 45, 90, 45, -45, 0, 0, -45, 45], "[±45/0_2/∓45/90]os"),
    ([45, 0, -45, 90, 45, 0, -45, 90, 90, -45, 0, 45, 90, -45, 0, 45], "[45/0/-45/90]2s"),
    ([0, 0, 0, 0], "[0_4]"),
    ([45, -45, -45, 45], "[±45]s"),
    ([0, 90, 0, 90, 0, 90], "[0/90]3"),
])
def test_shorthand_matches_course_answers(full, short):
    assert compact_notation(full) == short
    assert parse_layup(short) == full


@pytest.mark.parametrize("code", ["[2(45,0,-45),90_2,-45,0_2,45]s", "[0/±30/±60/90]s", "[(0/90)_2/±45]s",
                                  "[±22.5/0_2]s", "[0_2/90_2]", "[0/45/90]os", "[45/0/-45/90]3",
                                  "[±45/±45/0/90/0]os", "[30/-60/15]"])
def test_shorthand_round_trips(code):
    a = parse_layup(code)
    assert parse_layup(compact_notation(a)) == a


def test_shorthand_keeps_material_tags():
    t = parse_layup_tagged("[45@B/0_3/45@B/90]s")
    assert parse_layup_tagged(compact_notation(t)) == t


def test_family_hw6():
    fa = laminate_family(parse_layup("[-/+45, 90, +/-45, 0]os"))       # 1 / 8 / 2 of 11
    assert (fa["0"], fa["45"], fa["90"]) == pytest.approx((100 / 11, 800 / 11, 200 / 11))
    fb = laminate_family(parse_layup("[2(45,0,-45),90_2,-45,0_2,45]s"))  # 8 / 12 / 4 of 24
    assert (fb["0"], fb["45"], fb["90"]) == pytest.approx((100 / 3, 50, 100 / 6))


# ---------------------------------------------------------------- micromechanics (HW set 1, Q1-2)
def test_micromechanics_hw1_hand_values():
    r = property_estimates(E1f=40, G12f=8, nu12f=0.35, Em=0.5, num=0.3, Gm=0.2, Vf=0.55)
    assert r["E1_rom"] == pytest.approx(40 * 0.55 + 0.5 * 0.45)                 # 22.225 Msi
    assert r["nu12_rom"] == pytest.approx(0.35 * 0.55 + 0.3 * 0.45)             # 0.3275
    assert r["E2_irom"] == pytest.approx(1 / (0.55 / 40 + 0.45 / 0.5))         # 1.0944 Msi
    eta = (80 - 1) / (80 + 2)
    assert r["E2_ht"] == pytest.approx(0.5 * (1 + 2 * eta * 0.55) / (1 - eta * 0.55))   # 2.1907 Msi
    assert r["G12_irom"] == pytest.approx(1 / (0.55 / 8 + 0.45 / 0.2))         # 0.43127 Msi
    eta = (40 - 1) / (40 + 1)
    assert r["G12_ht"] == pytest.approx(0.2 * (1 + eta * 0.55) / (1 - eta * 0.55))      # 0.63887 Msi
    # Q4/Q5: with stiff fibers the lamina is stiffer than the matrix in both E2 and G12
    assert r["E2_irom"] > 0.5 and r["G12_irom"] > 0.2


def test_micromechanics_sensitivity_is_linear_for_rom():
    lo, mid, hi = (property_estimates(40, 8, 0.35, 0.5, 0.3, v, Gm=0.2) for v in (0.5, 0.55, 0.6))
    s = sensitivity(mid, lo, hi)
    assert s["E1_rom"][0] == pytest.approx(-s["E1_rom"][1])     # E1 is linear in Vf
    assert s["E2_irom"][1] > -s["E2_irom"][0]                    # E2 rises faster than linear


# ---------------------------------------------------------------- materials by temperature
@pytest.mark.parametrize("key, E2, G12, Xt, Yc", [(COLD, 2.3, 1.0, 230, 53.9), (RT, 1.9, 0.85, 274, 38.9),
                                                 (HOT, 1.6, 0.63, 267, 26.8)])
def test_sheet_conditions(key, E2, G12, Xt, Yc):
    m = LIBRARY[key]
    assert (m.E2, m.G12, m.Xt, m.Yc) == pytest.approx((E2 * MSI, G12 * MSI, Xt * KSI, Yc * KSI))
    assert m.S == pytest.approx(m.G12 * 23000e-6, rel=1e-6)                     # tau12 = G12 * gamma12
    assert m.e2c == m.e1c                                                        # eps2c ~ eps1c
    assert (m.alpha1, m.alpha2) == pytest.approx((0.4e-6 * 9 / 5, 15e-6 * 9 / 5))   # course CTE, per °C


# ---------------------------------------------------------------- Q, Q-bar, ply CTE (HW sets 2, 6)
def test_qbar_45_closed_form_and_ply_cte():
    m = get_material(RT)
    Q = m.Q()
    lam = Laminate.from_notation("[45/22.5]", m)
    q45 = lam.plies[0].Qbar
    assert q45[0, 0] == pytest.approx((Q[0, 0] + Q[1, 1] + 2 * Q[0, 1] + 4 * Q[2, 2]) / 4)
    assert q45[0, 2] == pytest.approx((Q[0, 0] - Q[1, 1]) / 4)
    c, s = np.cos(np.radians(22.5)), np.sin(np.radians(22.5))
    ax, ay, axy = lam.plies[1].alpha_xy
    assert ax == pytest.approx(m.alpha1 * c * c + m.alpha2 * s * s)
    assert ay == pytest.approx(m.alpha1 * s * s + m.alpha2 * c * c)
    assert axy == pytest.approx(2 * (m.alpha1 - m.alpha2) * c * s)


def test_orientation_error_changes_q16_only_to_first_order():
    Q = get_material(RT).Q()
    from layuplab.clt import Qbar
    q0, qp, qm = Qbar(Q, 0), Qbar(Q, 1.5), Qbar(Q, -1.5)
    assert qp[0, 2] == pytest.approx(-qm[0, 2]) and abs(qp[0, 2]) > 0
    assert qp[0, 0] == pytest.approx(qm[0, 0]) and abs(qp[0, 0] - q0[0, 0]) / q0[0, 0] < 0.002


# ---------------------------------------------------------------- laminate constants (HW set 3)
def test_unidirectional_0_4_constants_equal_lamina():
    m = get_material(RT)
    c = Laminate.from_notation("0_4", m).engineering_constants()
    assert (c["Ex"], c["Ey"], c["Gxy"], c["nuxy"]) == pytest.approx((m.E1, m.E2, m.G12, m.nu12))
    assert Laminate.from_notation("90_4", m).engineering_constants()["Ex"] == pytest.approx(m.E2)


def test_max_d66_order_puts_45s_outside():
    lam = Laminate.from_notation("[0/45/-45/90/22.5/-22.5]s", RT)
    r = stacking_order_search(lam, "D66")
    assert r.n_orders == 720 and r.n_ties == 8
    assert [abs(a) for a, _ in r.best[0].plies[:4]] == [45, 45, 22.5, 22.5]
    direct = Laminate.from_notation(r.best[0].notation, RT).D[2, 2]
    assert r.best[0].value == pytest.approx(direct)
    # no other order beats it
    half = [0, 45, -45, 90, 22.5, -22.5]
    best = max(Laminate.from_notation(list(p) + list(p[::-1]), RT).D[2, 2] for p in itertools.permutations(half))
    assert r.best[0].value == pytest.approx(best)


# ---------------------------------------------------------------- lightest layup (HW set 4, Q4)
def test_lightest_layup_hw4_q4():
    load = LoadCase(N=(100 * LBF_IN, -50 * LBF_IN, 0), M=(25 * INLB_IN, 0, 0))
    given = Laminate.from_notation("[45,-45,0,90]os", RT)
    R, _, _ = first_ply_failure(given, load, "max_strain")
    assert R < 1                                                      # the given laminate fails
    r = lightest_layup(RT, load, Settings("max_strain"), angles=(0, 45, 90), min_family=10)
    assert r.n_plies is not None and all(c.R >= 1 for c in r.passing)
    assert all(c.R < 1 for n, c in r.best_by_count.items() if n < r.n_plies)
    top = r.passing[0]
    assert top.R == pytest.approx(first_ply_failure(Laminate.from_notation(top.notation, RT), load, "max_strain")[0])
