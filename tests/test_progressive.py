"""Progressive (ply-discount) failure and cascade detection."""
import numpy as np
import pytest

from layuplab.analysis import LoadCase, Settings, analyze, progressive_failure
from layuplab.clt import Laminate
from layuplab.cli import main
from layuplab.materials import LIBRARY

M = LIBRARY["T300/5208"]


@pytest.mark.parametrize("crit", ["max_stress", "hashin", "tsai_wu"])
def test_cross_ply_sequence_and_ultimate(crit):
    lam = Laminate.from_notation("[0/90]s", M)
    pr = progressive_failure(lam, LoadCase(N=(100, 0, 0)), Settings(crit))
    first = pr.events[0]
    assert set(first.plies) == {2, 3} and first.mode == "MT"           # 90s crack first
    # after the 90s are discounted, the 0s carry all of Nx: ultimate = Xt * (0-ply thickness)
    if crit == "tsai_wu":
        # interactive: Poisson-induced sigma2 (~19 MPa) in the 0-plies lowers the predicted fiber failure
        assert 0.8 * 375 < pr.ultimate * 100 < 375
    else:
        assert pr.ultimate * 100 == pytest.approx(M.Xt * 2 * M.t_ply, rel=1e-4)
    assert pr.events[-1].mode == "FT"
    assert pr.collapsed


def test_quasi_iso_has_cascade():
    lam = Laminate.from_notation("[0/±45/90]s", M)
    pr = progressive_failure(lam, LoadCase(N=(100, 0, 0)), Settings("hashin"))
    assert any(e.trigger == "cascade" for e in pr.events)
    assert pr.fpf < pr.ultimate


def test_residual_stress_trigger():
    lam = Laminate.from_notation("[0/90]s", M)
    pr = progressive_failure(lam, LoadCase(N=(100, 0, 0), dT=-400), Settings("max_stress"))
    assert pr.events[0].trigger == "residual stress" and pr.fpf == 0.0


def test_bending_damage_creates_coupling():
    lam = Laminate.from_notation("[0/90]2s", M)
    pr = progressive_failure(lam, LoadCase(M=(10, 0, 0)), Settings("hashin"))
    assert any(e.coupling for e in pr.events)   # top/bottom damage is unsymmetric -> B != 0


def test_monotonic_load_levels():
    lam = Laminate.from_notation("[0/±30/±60/90]s", LIBRARY["IM7/8552"])
    pr = progressive_failure(lam, LoadCase(N=(200, 0, 60), dT=-160), Settings("tsai_wu"))
    lv = [e.load_factor for e in pr.events]
    assert all(b >= a for a, b in zip(lv, lv[1:]))
    for e in pr.events:
        if e.trigger == "cascade":
            assert any(np.isclose(e.load_factor, o.load_factor) for o in pr.events if o.step < e.step)


def test_analyze_and_cli(tmp_path):
    res = analyze(Laminate.from_notation("[±45]s", M), LoadCase(N=(50, 0, 0), dT=-100), envelope_points=12)
    assert res.progressive is not None and res.envelope is not None
    out = tmp_path / "r.html"
    js = tmp_path / "r.json"
    rc = main(["analyze", "[0/±45/90]s", "-m", "T300/5208", "--Nx", "100", "--dT", "-150",
               "--html", str(out), "--json", str(js), "--no-envelope"])
    assert rc == 0 and out.stat().st_size > 10_000 and js.stat().st_size > 1000
