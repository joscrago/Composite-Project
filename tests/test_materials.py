"""Material library, material files (SI/US), user folders and per-ply material tags."""
import json

import numpy as np
import pytest

from layuplab.analysis import LoadCase, Settings, first_ply_failure, progressive_failure
from layuplab.clt import Laminate
from layuplab.layup import LayupError, parse_layup_tagged
from layuplab.materials import (KSI, LIBRARY, MSI, get_material, load_material_file, material_from_record,
                                material_to_record, save_material)

TAPE = "AS4/3501-6 tape (AE project)"
CLOTH = "AS4/3501-6 cloth (AE project)"


def test_library_covers_course_carbon_glass_aramid():
    cats = {m.category for m in LIBRARY.values()}
    assert {"course", "carbon", "glass", "aramid"} <= cats
    assert {m.form for m in LIBRARY.values()} == {"UD", "fabric"}
    assert len(LIBRARY) >= 14
    for m in LIBRARY.values():
        assert m.E1 > 0 and m.E2 > 0 and m.G12 > 0 and m.t_ply > 0 and m.source


def test_project_sheet_values_convert_exactly():
    t = LIBRARY[TAPE]
    assert t.E1 == pytest.approx(18.7 * MSI) and t.E2 == pytest.approx(1.9 * MSI) and t.G12 == pytest.approx(0.85 * MSI)
    assert t.Xt == pytest.approx(274 * KSI) and t.Xc == pytest.approx(279.6 * KSI)
    assert t.Yt == pytest.approx(9.5 * KSI) and t.Yc == pytest.approx(38.9 * KSI)
    assert t.S == pytest.approx(0.85e6 * 0.023 / 1000 * KSI)          # tau12 = G12 * gamma12
    assert (t.e1t, t.e2t, t.e1c, t.e2c, t.g12u) == pytest.approx((9800e-6, 4530e-6, 11300e-6, 11300e-6, 23000e-6))
    assert t.t_ply == pytest.approx(0.0052 * 25.4)
    c = LIBRARY[CLOTH]
    assert c.is_fabric and c.E1 == pytest.approx(c.E2) and c.nu12 == 0.06
    assert c.S == pytest.approx(0.80e6 * 0.0168 / 1000 * KSI)


@pytest.mark.parametrize("units", ["SI", "US"])
@pytest.mark.parametrize("key", [TAPE, CLOTH, "T300/5208", "Kevlar49/epoxy fabric"])
def test_record_round_trip(units, key):
    m = LIBRARY[key]
    back = material_from_record(material_to_record(m, units))
    for f in ("E1", "E2", "G12", "nu12", "Xt", "Xc", "Yt", "Yc", "S", "alpha1", "alpha2", "t_ply", "density"):
        assert getattr(back, f) == pytest.approx(getattr(m, f), rel=1e-5, abs=1e-15)
    assert back.form == m.form and back.category == m.category


def test_negative_compressive_values_are_magnitudes():
    rec = {"key": "x", "units": "US", "E1": 20, "E2": 1.5, "G12": 0.8, "nu12": 0.3,
           "Xt": 250, "Xc": -200, "Yt": 8, "Yc": -30, "S": 12, "e1c": -9000, "t_ply": 0.005}
    m = material_from_record(rec)
    assert m.Xc == pytest.approx(200 * KSI) and m.Yc == pytest.approx(30 * KSI) and m.e1c == pytest.approx(9e-3)


def test_missing_required_property_is_reported():
    with pytest.raises(ValueError, match="E2"):
        material_from_record({"key": "x", "units": "SI", "E1": 100})


def test_unstable_elastic_constants_are_rejected():
    rec = {"key": "bad", "units": "SI", "E1": 10, "E2": 30, "G12": 5, "nu12": 0.7,
           "Xt": 100, "Xc": 100, "Yt": 40, "Yc": 100, "S": 50, "t_ply": 0.125}
    with pytest.raises(ValueError, match="nu12\\*nu21"):
        material_from_record(rec)


def test_user_folder_and_files(tmp_path, monkeypatch):
    m = LIBRARY[TAPE]
    rec = material_to_record(m, "US")
    rec["key"] = "My homework tape"
    rec["E1"] = 20.0
    (tmp_path / "hw.json").write_text(json.dumps(rec))
    monkeypatch.setenv("LAYUPLAB_MATERIALS", str(tmp_path))
    got = get_material("My homework tape")
    assert got.E1 == pytest.approx(20.0 * MSI)
    p = save_material(got, tmp_path / "copy.json", units="SI")
    assert load_material_file(p)[0].E1 == pytest.approx(got.E1, rel=1e-6)


def test_tags_parse_and_propagate():
    assert parse_layup_tagged("[45@B/0_2]s") == [(45, "B"), (0, None), (0, None), (0, None), (0, None), (45, "B")]
    assert [t for _, t in parse_layup_tagged("[(0/90)_2@c/45]")] == ["C"] * 4 + [None]
    assert [t for _, t in parse_layup_tagged("[±45@B/0]")] == ["B", "B", None]
    with pytest.raises(LayupError):
        parse_layup_tagged("[0@/90]")


def test_mixed_laminate_stiffness_is_sum_of_plies():
    lam = Laminate.from_notation("[45@B/0_3/90]s", TAPE, materials={"B": CLOTH})
    assert [p.material.key for p in lam.plies].count(CLOTH) == 2
    assert lam.h == pytest.approx(2 * LIBRARY[CLOTH].t_ply + 8 * LIBRARY[TAPE].t_ply)
    A = sum(p.Qbar * p.thickness for p in lam.plies)
    assert np.allclose(lam.A, A)
    assert lam.classify()["symmetric"]
    with pytest.raises(ValueError, match="@C"):
        Laminate.from_notation("[45@C/0]s", TAPE)


def test_strain_allowables_drive_max_strain():
    lam = Laminate.from_notation("[0]", TAPE)
    m = LIBRARY[TAPE]
    R, cp, _ = first_ply_failure(lam, LoadCase(N=(1, 0, 0)), "max_strain")
    assert R == pytest.approx(m.e1t * m.E1 * m.t_ply, rel=1e-6)   # sheet strain allowable, not Xt
    assert cp[0].mode == "FT"


def test_fabric_plies_use_warp_fill_names():
    lam = Laminate.from_notation("[0@B/45@B]s", TAPE, materials={"B": CLOTH})
    pr = progressive_failure(lam, LoadCase(N=(100, 0, 0)), Settings("max_strain"))
    assert any(w in pr.events[0].mode_detail for w in ("Warp", "Fill", "shear"))
    assert "Matrix" not in pr.events[0].mode_detail


def test_ply_tags_survive_rotation_and_reach_report():
    from layuplab.analysis import analyze
    from layuplab.report import to_text
    lam = Laminate.from_notation("[45@B/0_3/90]s", TAPE, materials={"B": CLOTH})
    assert [p.tag for p in lam.plies] == ["B", "A", "A", "A", "A", "A", "A", "A", "A", "B"]
    assert [p.tag for p in lam.rotated(30).plies] == [p.tag for p in lam.plies]
    res = analyze(lam, LoadCase(N=(300, 0, 100)), Settings("max_strain"))
    assert res.progressive.events            # degraded plies are rebuilt with their tag kept
    txt = to_text(res)
    assert f"A = {LIBRARY[TAPE].name}; B = {LIBRARY[CLOTH].name}" in txt
    assert " mat " in txt.splitlines()[next(i for i, l in enumerate(txt.splitlines()) if l.startswith("ply"))]
