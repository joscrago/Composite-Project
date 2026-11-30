"""Command-line interface.

Examples
--------
  layuplab analyze "[0/±45/90]s" -m T300/5208 --Nx 150 --Ny 50 --dT -156 --html report.html
  layuplab analyze "[±30]2s" -m IM7/8552 --Nxy 80 --criterion tsai_wu --units US
  layuplab analyze --config examples/wing_skin.json
  layuplab materials
  layuplab parse "[0/90/±45_2]s"
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from . import __version__
from .analysis import LoadCase, Settings, analyze
from .clt import Laminate
from .failure import CRITERIA
from .layup import format_layup, parse_layup
from .materials import LIBRARY, Units, get_material
from .report import to_html, to_json, to_text


def _analyze(args) -> int:
    cfg = {}
    if args.config:
        cfg = json.loads(Path(args.config).read_text())

    def pick(name, default=None):
        v = getattr(args, name, None)
        return v if v is not None else cfg.get(name, default)

    layup = pick("layup")
    if not layup:
        print("error: a layup is required (positional or in --config)", file=sys.stderr)
        return 2
    units = Units(pick("units", "SI"))
    mat = get_material(cfg["material"] if isinstance(cfg.get("material"), dict) and args.material is None
                       else pick("material", "T300/5208"))
    t_ply = pick("t_ply")
    if t_ply is not None:
        t_ply = float(t_ply) / units.length[0]
    lam = Laminate.from_notation(layup, mat, t_ply=t_ply)

    N = [units.to_internal_force_res(float(pick(k, 0.0))) for k in ("Nx", "Ny", "Nxy")]
    M = [units.to_internal_moment_res(float(pick(k, 0.0))) for k in ("Mx", "My", "Mxy")]
    dT = units.to_internal_dtemp(float(pick("dT", 0.0)))
    load = LoadCase(N=tuple(N), M=tuple(M), dT=dT, dC=float(pick("dC", 0.0)))
    st = Settings(criterion=pick("criterion", "hashin"), f12=float(pick("f12", -0.5)),
                  degradation=float(pick("degradation", 1e-6)))
    res = analyze(lam, load, st, envelope=not pick("no_envelope", False))
    print(to_text(res, units))
    html_path = pick("html")
    if html_path:
        Path(html_path).write_text(to_html(res, units, pick("title")), encoding="utf-8")
        print(f"\nHTML report written to {html_path}")
    json_path = pick("json")
    if json_path:
        Path(json_path).write_text(to_json(res), encoding="utf-8")
        print(f"JSON results written to {json_path}")
    return 0


def _materials(args) -> int:
    for k, m in LIBRARY.items():
        print(f"{k:16s} E1={m.E1 / 1e3:6.1f} E2={m.E2 / 1e3:5.2f} G12={m.G12 / 1e3:5.2f} GPa  "
              f"Xt/Xc={m.Xt:g}/{m.Xc:g} Yt/Yc={m.Yt:g}/{m.Yc:g} S={m.S:g} MPa  "
              f"a1/a2={m.alpha1 * 1e6:g}/{m.alpha2 * 1e6:g} ue/C  t={m.t_ply} mm")
        print(f"{'':16s} source: {m.source}")
    return 0


def _parse(args) -> int:
    a = parse_layup(args.layup)
    print(f"{args.layup}  ->  [{format_layup(a)}]   ({len(a)} plies, ply 1 = top)")
    return 0


def main(argv=None) -> int:
    p = argparse.ArgumentParser(prog="layuplab", description="Composite laminate analysis (CLT + failure + cascade).")
    p.add_argument("--version", action="version", version=f"layuplab {__version__}")
    sub = p.add_subparsers(dest="cmd", required=True)

    a = sub.add_parser("analyze", help="analyze a laminate")
    a.add_argument("layup", nargs="?", help='stacking sequence, e.g. "[0/±45/90]s"')
    a.add_argument("-m", "--material", help=f"library key ({', '.join(LIBRARY)}) or a .json file")
    a.add_argument("--t-ply", dest="t_ply", type=float, help="ply thickness (mm, or in with --units US)")
    for k in ("Nx", "Ny", "Nxy"):
        a.add_argument(f"--{k}", type=float, help="force resultant (N/mm or lbf/in)")
    for k in ("Mx", "My", "Mxy"):
        a.add_argument(f"--{k}", type=float, help="moment resultant (N·mm/mm or in·lbf/in)")
    a.add_argument("--dT", type=float, help="service minus stress-free (cure) temperature, °C or °F")
    a.add_argument("--dC", type=float, help="moisture content change (mass fraction, 0.005 = 0.5%%)")
    a.add_argument("-c", "--criterion", choices=CRITERIA, help="failure criterion (default hashin)")
    a.add_argument("--f12", type=float, help="Tsai–Wu normalized interaction term (default -0.5)")
    a.add_argument("--degradation", type=float, help="ply-discount stiffness factor (default 1e-6)")
    a.add_argument("--units", choices=("SI", "US"), help="input/output units (default SI)")
    a.add_argument("--html", help="write an HTML report to this path")
    a.add_argument("--json", help="write machine-readable results to this path")
    a.add_argument("--title", help="report title")
    a.add_argument("--no-envelope", dest="no_envelope", action="store_true", default=None,
                   help="skip failure-envelope computation (faster)")
    a.add_argument("--config", help="JSON file with any of the options above")
    a.set_defaults(func=_analyze)

    m = sub.add_parser("materials", help="list library materials")
    m.set_defaults(func=_materials)

    q = sub.add_parser("parse", help="expand a stacking-sequence string")
    q.add_argument("layup")
    q.set_defaults(func=_parse)

    args = p.parse_args(argv)
    return args.func(args)


if __name__ == "__main__":
    raise SystemExit(main())
