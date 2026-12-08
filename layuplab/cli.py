"""Command-line interface.

Examples
--------
  layuplab analyze "[0/±45/90]s" -m T300/5208 --Nx 150 --Ny 50 --dT -156 --html report.html
  layuplab analyze "[±30]2s" -m IM7/8552 --Nxy 80 --criterion tsai_wu --units US
  layuplab analyze --config examples/wing_skin.json
  layuplab materials
  layuplab parse "[45,-45,0,0,-45,45,90,45,-45,0,0,-45,45]"      (shorthand + family)
  layuplab micro --Ef 40 --Gf 8 --nuf 0.35 --Em 0.5 --Gm 0.2 --num 0.3 --Vf 0.55 --spread 0.05
  layuplab qbar -m "as4 tape" --angles 0,45,-45,90 --errors 1.5,3,4.5 --units US
  layuplab order "[0/45/-45/90/22.5/-22.5]s" -m "as4 tape" --term D66
  layuplab lightest -m "as4 tape" --Nx 100 --Ny -50 --Mx 25 -c max_strain --units US --rule10
  layuplab tube "[±45/0_4/90/0_2/±45/0_2]s" -m "as4 tape" --OD 8 --L 36 --T 275000 --P 65000 --V 8000 --units US -c max_strain

`crago-cla` is the same program as `layuplab`.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import numpy as np

from . import __version__
from .analysis import LoadCase, Settings, analyze
from .clt import Laminate
from .failure import CRITERIA
from .layup import compact_notation, format_layup, laminate_family, parse_layup
from .materials import (LIBRARY, Units, get_material, material_to_record, user_material_dirs,
                        user_materials)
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
    tagged = dict(cfg.get("materials", {}))
    for spec in (args.mat or []):
        if "=" not in spec:
            print(f"error: --mat expects TAG=MATERIAL, got {spec!r}", file=sys.stderr)
            return 2
        k, v = spec.split("=", 1)
        tagged[k.strip().upper()] = v.strip()
    lam = Laminate.from_notation(layup, mat, t_ply=t_ply, materials=tagged)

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
    if args.show:
        m = get_material(args.show)
        print(json.dumps(material_to_record(m, args.units or "SI"), indent=2))
        return 0
    u = Units(args.units or "SI")
    mf, mu = u.modulus
    sf, su = u.stress
    lf, lu = u.length
    groups = {}
    allm = dict(LIBRARY)
    for k, m in user_materials().items():
        allm.setdefault(k, m)
    for k, m in allm.items():
        groups.setdefault(m.category or "other", []).append((k, m))
    for cat in ("course", "carbon", "glass", "aramid", "other"):
        if cat not in groups:
            continue
        print(f"\n{cat.upper()}")
        for k, m in groups[cat]:
            print(f"  {k:31s} {m.form:6s} E1/E2/G12 = {m.E1 * mf:.4g}/{m.E2 * mf:.4g}/{m.G12 * mf:.3g} {mu}   "
                  f"Xt/Xc/Yt/Yc/S = {m.Xt * sf:.4g}/{m.Xc * sf:.4g}/{m.Yt * sf:.3g}/{m.Yc * sf:.3g}/{m.S * sf:.3g} {su}   "
                  f"t = {m.t_ply * lf:.4g} {lu}")
    dirs = user_material_dirs()
    print("\nYour material folders: " + (", ".join(map(str, dirs)) if dirs else
          "none yet (create ~/.layuplab/materials or ./materials and put .json files there)"))
    print("Template: layuplab materials --show 'AS4/3501-6 tape (AE project)' --units US > my_material.json")
    return 0


CASES = {"torsion": (1, 0, 0), "axial": (0, 1, 0), "bending": (0, 0, 1), "combined": (1, 1, 1), "reversed": (-1, 1, 1)}


def _plymap(args) -> int:
    from .plymap import buckling, drop_table, load_spec, regions, stiffness, strength_map, weight
    from .tube import TubeLoads
    spec_units = None
    with open(args.spec) as fh:
        spec = json.load(fh)
    units = (args.units or spec.get("units") or "SI").upper()
    pm, spec = load_spec(args.spec, units)
    u = Units(units)
    lf, lu = u.length
    ff, _ = u.B_unit
    mf_, mu_ = u.D_unit
    nf, nu = u.force_res
    ld = spec.get("loads", {})
    T = (args.T if args.T is not None else ld.get("T", 0.0)) / mf_
    P = (args.P if args.P is not None else ld.get("P", 0.0)) / ff
    V = (args.V if args.V is not None else ld.get("V", 0.0)) / ff
    dT = u.to_internal_dtemp(float(args.dT if args.dT is not None else spec.get("dT", 0.0)))
    st = Settings(criterion=args.criterion or spec.get("criterion", "hashin"))
    cases = list(CASES) if args.case == "all" else [args.case]
    print(f"Ply map {spec.get('name', args.spec)}: OD {pm.geom.OD * lf:g} {lu}, L {pm.geom.L * lf:g} {lu}; "
          f"stack {pm.lam.notation}, {len(pm.lam.plies)} ply pieces (pieces of one layer do not overlap)")
    mass = weight(pm)
    print(f"Weight {mass / 453.59237:.3f} lb ({mass / 1000:.4g} kg); criterion {st.criterion}, dT = {args.dT if args.dT is not None else spec.get('dT', 0)}")
    print("\nDrop table (plies that do not cover the whole tube):")
    rows = [r for r in drop_table(pm) if not r["full"]]
    if not rows:
        print("  none: every ply covers the whole tube")
    for r in rows:
        print(f"  ply {r['ply']:3d}  {r['angle']:+5.0f} {r['tag']}  x {r['x0'] * lf:7.3f} to {r['x1'] * lf:7.3f} {lu}   "
              f"theta {r['th0']:5.0f} to {r['th1']:5.0f} deg")
    print("\nRegions (distinct local laminates):")
    for g in regions(pm):
        print(f"  {g['n']:3d} plies, h {g['h'] * lf:.4f} {lu}, {100 * g['fraction']:5.1f} % of the surface, "
              f"x {g['x_range'][0] * lf:.2f} to {g['x_range'][1] * lf:.2f} {lu}")
    grids = []
    for name in cases:
        a, b, c = CASES[name]
        loads = TubeLoads(T=a * T, P=b * P, V=c * V)
        if loads.T == 0 and loads.P == 0 and loads.V == 0:
            continue
        m = strength_map(pm, loads, st, dT=dT, nx=args.nx, n=args.n, case=name)
        k = m.critical
        s = stiffness(pm, loads, args.n)
        bk = buckling(pm, loads, args.n)
        print(f"\n[{name}] lowest R = {k.R:.4g} at x = {k.x * lf:.3f} {lu}, theta = {k.theta:g} deg, {k.mode} in plies "
              f"{k.plies} ({k.n_plies}-ply local wall); Nx {k.Nx * nf:.6g}, Nxy {k.Nxy * nf:.6g} {nu}")
        print(f"  buckling load factor, weakest local wall: {bk.load_factor:.4g} (side shear) / {bk.load_factor_bottom:.4g} "
              f"(torsion only), at x = {bk.x * lf:.3f} {lu} ({bk.plies} plies)")
        print(f"  buckling load factor, wall averaged around the tube: {bk.smeared:.4g} / {bk.smeared_bottom:.4g}, "
              f"at x = {bk.smeared_x * lf:.3f} {lu}")
        print(f"  tip deflection {s.tip_deflection * lf:.5g} {lu} (bending {s.tip_deflection_bending * lf:.5g}), "
              f"twist {s.tip_twist_deg:.4g} deg, stretch {s.stretch * lf:.4g} {lu}")
        grids.append(m)
    if args.csv:
        with open(args.csv, "w") as fh:
            fh.write(f"case,x_{lu},theta_deg,Nx,Nxy,R,mode,plies_present,critical_plies\n")
            for m in grids:
                for p in m.points:
                    fh.write(f"{m.case},{p.x * lf:.6g},{p.theta:g},{p.Nx * nf:.6g},{p.Nxy * nf:.6g},{p.R:.6g},{p.mode},"
                             f"{p.n_plies},{' '.join(map(str, p.plies))}\n")
        print(f"\nWrote {args.csv}")
    return 0


def _parse(args) -> int:
    a = parse_layup(args.layup)
    fabric = None
    if args.material or args.mat:
        tagged = {}
        for spec in (args.mat or []):
            if "=" not in spec:
                print(f"error: --mat expects TAG=MATERIAL, got {spec!r}", file=sys.stderr)
                return 2
            k, v = spec.split("=", 1)
            tagged[k.strip().upper()] = v.strip()
        lam = Laminate.from_notation(args.layup, get_material(args.material or "T300/5208"), materials=tagged)
        fabric = [p.material.is_fabric for p in lam.plies]
    f = laminate_family(a, fabric)
    print(f"{args.layup}  ->  [{format_layup(a)}]   ({len(a)} plies, ply 1 = top)")
    print(f"shorthand: {compact_notation(a)}")
    print(f"family 0/±45/90: {f['0']:.1f} / {f['45']:.1f} / {f['90']:.1f} %" + (f"   other angles {f['other']:.1f} %" if f["other"] else ""))
    return 0


def _floats(text: str) -> list[float]:
    return [float(x) for x in str(text).replace(";", ",").replace(" ", ",").split(",") if x.strip()]


def _micro(args) -> int:
    from .micromechanics import property_estimates, sensitivity
    kw = dict(E1f=args.Ef, G12f=args.Gf, nu12f=args.nuf, Em=args.Em, num=args.num, E2f=args.E2f, Gm=args.Gm)
    vfs = [args.Vf - args.spread, args.Vf, args.Vf + args.spread] if args.spread else [args.Vf]
    rows = [property_estimates(Vf=v, **kw) for v in vfs]
    names = [("E1_rom", "E1   rule of mixtures"), ("nu12_rom", "nu12 rule of mixtures"),
             ("E2_irom", "E2   inverse rule of mixtures"), ("E2_ht", "E2   Halpin-Tsai (xi=2)"),
             ("G12_irom", "G12  inverse rule of mixtures"), ("G12_ht", "G12  Halpin-Tsai (xi=1)")]
    print("Micromechanics (same stiffness units as the inputs)" + ("" if args.Gm else
          f";  Gm = Em/(2(1+num)) = {rows[0]['Gm']:.4g}"))
    print(f"{'':32s}" + "".join(f"{'Vf = ' + format(r['Vf'], '.3g'):>14s}" for r in rows))
    for k, lab in names:
        print(f"{lab:32s}" + "".join(f"{r[k]:>14.5g}" for r in rows))
    if len(rows) == 3:
        sens = sensitivity(rows[1], rows[0], rows[2])
        print("\nChange from the nominal Vf:")
        for k, lab in names:
            lo, hi = sens[k]
            print(f"  {lab:30s} {lo:+7.2f} %  /  {hi:+7.2f} %")
    return 0


def _qbar(args) -> int:
    from .clt import Qbar
    u = Units(args.units or "SI")
    mf, mu = u.modulus
    m = get_material(args.material or "T300/5208")
    Q = m.Q()
    errs = _floats(args.errors) if args.errors else []
    print(f"{m.name}   [Q] and [Q-bar] in {mu}")
    print("[Q]\n" + "\n".join("  " + "".join(f"{v * mf:>12.5g}" for v in row) for row in Q))
    for a in _floats(args.angles):
        nominal = Qbar(Q, a)
        print(f"\n[Q-bar] at {a:g} deg")
        print("\n".join("  " + "".join(f"{v * mf:>12.5g}" for v in row) for row in nominal))
        for e in errs:
            for s in (+1, -1):
                q = Qbar(Q, a + s * e)
                d = [(q[i, j] - nominal[i, j]) * mf for i, j in ((0, 0), (1, 1), (0, 1), (2, 2), (0, 2), (1, 2))]
                print(f"    {a + s * e:>7g} deg  Q11 {q[0, 0] * mf:9.5g}  Q22 {q[1, 1] * mf:9.5g}  Q12 {q[0, 1] * mf:9.5g}  "
                      f"Q66 {q[2, 2] * mf:9.5g}  Q16 {q[0, 2] * mf:9.4g}  Q26 {q[1, 2] * mf:9.4g}   "
                      f"(dQ11 {d[0]:+.4g}, dQ16 {d[4]:+.4g})")
    return 0


def _order(args) -> int:
    from .design import stacking_order_search
    u = Units(args.units or "SI")
    lam = Laminate.from_notation(args.layup, get_material(args.material or "T300/5208"))
    r = stacking_order_search(lam, args.term, maximize=not args.minimize)
    f, lab = u.D_unit
    goal = "smallest" if args.minimize else "largest"
    print(f"{r.n_orders:,} distinct orders searched ({'half-stack, kept symmetric' if r.symmetric else 'full stack'}). "
          f"{goal} {args.term}:")
    for c in r.best:
        print(f"  {c.value * f:12.5g} {lab}   {c.notation}")
    if r.n_ties > 1:
        print(f"  ({r.n_ties} orders share the best value)")
    print(f"  current order: {r.current * f:.5g} {lab};  opposite extreme: {r.worst.value * f:.5g} {lab}  {r.worst.notation}")
    return 0


def _lightest(args) -> int:
    from .design import lightest_layup
    u = Units(args.units or "SI")
    N = [u.to_internal_force_res(float(getattr(args, k) or 0.0)) for k in ("Nx", "Ny", "Nxy")]
    M = [u.to_internal_moment_res(float(getattr(args, k) or 0.0)) for k in ("Mx", "My", "Mxy")]
    load = LoadCase(N=tuple(N), M=tuple(M), dT=u.to_internal_dtemp(float(args.dT or 0.0)))
    st = Settings(criterion=args.criterion or "hashin")
    t_ply = float(args.t_ply) / u.length[0] if args.t_ply else None
    r = lightest_layup(args.material or "T300/5208", load, st, angles=_floats(args.angles),
                       balanced=not args.unbalanced, allow_odd=not args.even_only, max_plies=args.max_plies,
                       required_R=args.R, min_family=10.0 if args.rule10 else 0.0, t_ply=t_ply)
    if r.n_plies is None:
        print(f"No layup up to {args.max_plies} plies reaches R >= {args.R:g} ({r.evaluated:,} candidates).")
    else:
        print(f"Fewest plies: {r.n_plies}  ({r.evaluated:,} candidates checked, R >= {args.R:g} required)")
        for c in r.passing:
            f = c.family
            print(f"  {c.notation:28s} R = {c.R:7.4g}  {c.mode:3s} plies {c.critical_plies}   "
                  f"family {f['0']:.0f}/{f['45']:.0f}/{f['90']:.0f}")
    print("Best at each ply count: " + ",  ".join(f"{n}: R {c.R:.3g}" for n, c in sorted(r.best_by_count.items())))
    return 0


def _tube(args) -> int:
    from .design import lightest_layup
    from .tube import TubeGeometry, TubeLoads, check_tube, station_loads
    u = Units(args.units or "SI")
    lf, lu = u.length
    ff, fu = u.B_unit            # force (N or lbf)
    mf_, mu_ = u.D_unit          # moment (N·mm or lbf·in)
    nf, nu = u.force_res
    geom = TubeGeometry(OD=args.OD / lf, L=args.L / lf)
    loads = TubeLoads(T=(args.T or 0.0) / mf_, P=(args.P or 0.0) / ff, V=(args.V or 0.0) / ff)
    dT = u.to_internal_dtemp(float(args.dT or 0.0))
    st = Settings(criterion=args.criterion or "hashin")
    if args.lightest:
        r = lightest_layup(args.material or "T300/5208", lambda h: station_loads(geom, loads, h, args.x / lf, min(args.stations, 24), dT),
                           st, angles=_floats(args.angles), min_family=10.0 if args.rule10 else 0.0, max_plies=args.max_plies)
        if r.n_plies is None:
            print(f"No wall up to {args.max_plies} plies reaches R >= 1 ({r.evaluated:,} layups checked).")
        else:
            print(f"Thinnest wall: {r.n_plies} plies ({r.evaluated:,} layups checked; ply order does not change R under membrane loads)")
            for c in r.passing:
                print(f"  {c.notation:34s} R = {c.R:7.4g}  {c.mode}")
        return 0
    if not args.layup:
        print("error: give the wall layup, or use --lightest", file=sys.stderr)
        return 2
    tagged = {}
    for spec in (args.mat or []):
        if "=" not in spec:
            print(f"error: --mat expects TAG=MATERIAL, got {spec!r}", file=sys.stderr)
            return 2
        k, v = spec.split("=", 1)
        tagged[k.strip().upper()] = v.strip()
    lam = Laminate.from_notation(args.layup, get_material(args.material or "T300/5208"), materials=tagged)
    r = check_tube(lam, geom, loads, st, x=args.x / lf, n=args.stations, dT=dT)
    c = r.critical
    print(f"Tube OD {args.OD:g} {lu}, L {args.L:g} {lu}; wall {lam.notation}: {len(lam.plies)} plies, h = {lam.h * lf:.5g} {lu}, "
          f"mid-surface radius {r.radius * lf:.5g} {lu}")
    print(f"Station x = {args.x:g} {lu} from the root: bending moment {r.moment * mf_:.6g} {mu_}")
    print(f"EA = {r.EA * ff:.5g} {fu}   EI = {r.EI * mf_ * lf:.5g}   GJ = {r.GJ * mf_ * lf:.5g} {fu}·{lu}²")
    print(f"Tip deflection {r.tip_deflection * lf:.5g} {lu} (bending {r.tip_deflection_bending * lf:.5g}); tip twist {r.tip_twist_deg:.4g} deg; "
          f"axial stretch {r.stretch * lf:.4g} {lu}")
    print(f"\n{'theta':>7} {'Nx (' + nu + ')':>16} {'Nxy (' + nu + ')':>16} {'R':>9}  mode")
    step = max(1, len(r.stations) // 12)
    for i, s_ in enumerate(r.stations):
        if i % step == 0 or s_ is c:
            print(f"{s_.theta:7.2f} {s_.Nx * nf:16.6g} {s_.Nxy * nf:16.6g} {s_.R:9.4g}  {s_.mode}{'   <- critical' if s_ is c else ''}")
    print(f"\nCritical: theta = {c.theta:g} deg, R = {c.R:.4g} (margin {c.R - 1:+.4g}), {c.mode} in plies {c.plies}")
    b, cl = r.buckling, r.clamp
    print(f"\nBuckling at x = {args.x:g} {lu} (hand method: Donnell axial, NASA SP-8007 knockdowns and torsion formula)")
    print(f"  axial Ncr {b.Ncr * nf:.6g} {nu} (m = {b.m}, n = {b.n}, half-wave {b.half_wave * lf:.4g} {lu}); "
          f"phi {b.phi:.4f}, gamma axial {b.gamma_axial:.4f}, bending {b.gamma_bending:.4f}")
    print(f"  torsion T_cr {b.T_cr * mf_:.6g} {mu_}, gamma {b.gamma_torsion:g}: Nxy_cr {b.Nxy_cr * nf:.6g} {nu} "
          f"(Batdorf Z = {b.Z:.0f})")
    print(f"  compression {b.Nc_net * nf:.6g} {nu}: Rc = {b.Rc:.4f}; shear {b.Ns_side * nf:.6g} {nu} (side): "
          f"Rs = {b.Rs_side:.4f}; {b.Ns_bottom * nf:.6g} {nu} (torsion only): Rs = {b.Rs_bottom:.4f}")
    print(f"  load factor to buckling (Rc + Rs^2 = 1): {b.load_factor:.4g} with the side shear, "
          f"{b.load_factor_bottom:.4g} with torsion-only shear")
    tu = "psi" if lu == "in" else "MPa"
    ts = 1 / 0.006894757293168361 if lu == "in" else 1.0
    print(f"Rigid-clamp edge at the root: w = {cl.w_inf * lf:.4g} {lu} at theta = {cl.theta:g} deg, decay length "
          f"{cl.decay_length * lf:.4g} {lu}; Qx(0) = {cl.Qx0 * nf:.4g} {nu}, peak tau_xz = {cl.tau_factor:.3f} Qx/h = "
          f"{cl.tau_max * ts:.4g} {tu} (ply {cl.ply}), R = {cl.R:.3g} against S13 = S12")
    return 0


def _section(args) -> int:
    from .cad import (ThinWallSection, cantilever_loads, check_section, read_cad, sections_along)
    u = Units(args.units or "SI")
    lf, lu = u.length
    ff, fu = u.B_unit
    mf_, mu_ = u.D_unit
    nf, nu = u.force_res
    mesh = read_cad(args.file)
    fr = _floats(args.stations)
    if mesh.units_note.endswith("millimetres") and lf != 1.0:
        mesh.vertices = mesh.vertices * lf                       # STEP/IGES come back in mm: show them in --units
    res = sections_along(mesh, stations=fr, mode=args.mode)
    note = ("STEP/IGES units converted by OpenCascade" if mesh.units_note.endswith("millimetres")
            else f"STL has no units; lengths are read as {lu} (use --units to match the CAD export)")
    print(f"{args.file}: {len(mesh.vertices):,} vertices, {len(mesh.triangles):,} triangles. {note}.")
    ax = res["axis"]
    print(f"Beam axis (largest extent) ({ax[0]:.4f}, {ax[1]:.4f}, {ax[2]:.4f}), length {res['length']:.5g} {lu}")
    lam = None
    if args.layup:
        lam = Laminate.from_notation(args.layup, get_material(args.material or "T300/5208"))
    for stn in res["stations"]:
        head = f"\nStation {stn['fraction']:.3g} of the length (x = {stn['x']:.5g} {lu} from the axis start)"
        if "wall" not in stn:
            print(head + ": the plane does not cut a closed section" + (f" ({stn['open_chains']} open chains: is the mesh watertight?)" if stn["open_chains"] else ""))
            continue
        wall = stn["wall"]
        t_geo = float(np.median(wall["thickness"])) if wall["thickness"] is not None else None
        t = lam.h * lf if lam is not None else (t_geo or 0.0)          # in the file's length units
        if not t:
            print(head + ": surface model; give --layup so the wall thickness is known")
            continue
        sec = ThinWallSection(wall["midline"], t)
        print(head + f": {len(stn['loops'])} loop(s), {wall['mode']} wall" + (f", CAD wall {t_geo:.4g} {lu}" if t_geo else "")
              + (f" (min {wall['thickness'].min():.4g}, max {wall['thickness'].max():.4g})" if t_geo else ""))
        print(f"  mid-line perimeter {sec.perimeter:.5g} {lu}, enclosed area {sec.enclosed:.5g} {lu}², wall t used {t:.4g} {lu}")
        print(f"  Iuu {sec.Iuu:.5g}  Iww {sec.Iww:.5g}  Iuw {sec.Iuw:.4g} {lu}⁴   J {sec.J:.5g} {lu}⁴")
        if lam is not None and (args.P or args.T or args.Fu or args.Fw):
            # the laminate check runs in internal units (N, mm): convert the file's geometry and the loads
            sec_mm = ThinWallSection(wall["midline"] / lf, lam.h)
            loads_mm = cantilever_loads(res["length"] / lf, stn["x"] / lf, P=(args.P or 0.0) / ff, T=(args.T or 0.0) / mf_,
                                        Fu=(args.Fu or 0.0) / ff, Fw=(args.Fw or 0.0) / ff)
            chk = check_section(lam, sec_mm, loads_mm, Settings(criterion=args.criterion or "hashin"),
                                dT=u.to_internal_dtemp(float(args.dT or 0.0)), every=max(1, len(sec_mm.midline) // 72))
            k = chk.critical
            pu, pw = chk.points[k] * lf
            print(f"  critical point (u, w) = ({pu:.4g}, {pw:.4g}) {lu}: Nx {chk.Nx[k] * nf:.6g}, Nxy {chk.Nxy[k] * nf:.6g} {nu}; "
                  f"R = {chk.R[k]:.4g} (margin {chk.R[k] - 1:+.4g}), {chk.mode} in plies {chk.plies}")
    return 0


def _fem(args) -> int:
    from . import bdf, fem
    from .fem_f06 import write_f06
    from .fem_models import tube_bdf
    if args.write_tube:
        Path(args.file).write_text(tube_bdf(n_circ=args.n_circ, n_len=args.n_len, tip=args.tip))
        print(f"Wrote the design-project tube model to {args.file}")
        return 0
    try:
        model = bdf.read_bdf(args.file)
        res = fem.solve(model, criterion=args.criterion or "hashin", dT_uniform=args.dT_load, residual_dT=args.dT,
                        subcases=[int(x) for x in args.subcase.split(",")] if args.subcase else None)
    except (fem.FEMError, ValueError) as e:
        print(f"error: {e}", file=sys.stderr)
        return 1
    u = f" ({args.units})" if args.units else " (model units)"
    print(f"{args.file}: {model.summary()}")
    if model.ignored:
        print("Not used: " + ", ".join(f"{k} x{v}" for k, v in sorted(model.ignored.items())))
    for w in model.warnings:
        print("Warning: " + w)
    for sc in res.subcases:
        print(f"\nSubcase {sc.sid}{' - ' + sc.label if sc.label else ''}{u}")
        a, r_ = sc.applied, sc.reaction_sum
        print(f"  applied loads  F = ({a[0]:.6g}, {a[1]:.6g}, {a[2]:.6g})  M = ({a[3]:.6g}, {a[4]:.6g}, {a[5]:.6g}) about the origin")
        print(f"  equilibrium    applied + reactions = {np.max(np.abs(a + r_)):.3g} (largest component)")
        dmax = np.max(np.linalg.norm(sc.disp_basic[:, :3], axis=1))
        i = int(np.argmax(np.linalg.norm(sc.disp_basic[:, :3], axis=1)))
        print(f"  largest displacement {dmax:.6g} at grid {res.fm.gids[i]}")
        for n in sc.notes:
            print("  note: " + n)
        ranked = sorted((e for e in sc.elements if np.isfinite(e.R)), key=lambda e: e.R)
        if not ranked:
            print("  no ply failure under any multiple of the loads (or no strengths in the material cards)")
            continue
        print(f"  {'element':>8} {'R':>9} {'margin':>9} {'ply':>4}  location  mode")
        for e in ranked[:args.top]:
            print(f"  {e.eid:8d} {e.R:9.4g} {e.R - 1:+9.4g} {e.ply:4d}  {e.location:8s}  {e.mode}")
    if args.f06:
        Path(args.f06).write_text(write_f06(res, units=args.units or ""))
        print(f"\nWrote {args.f06}")
    return 0


def main(argv=None) -> int:
    p = argparse.ArgumentParser(prog="crago-cla", description="Crago's CLA (Composite Layer Analysis): CLT, failure and cascade.")
    p.add_argument("--version", action="version", version=f"Crago's CLA {__version__}")
    sub = p.add_subparsers(dest="cmd", required=True)

    a = sub.add_parser("analyze", help="analyze a laminate")
    a.add_argument("layup", nargs="?", help='stacking sequence, e.g. "[0/±45/90]s"')
    a.add_argument("-m", "--material", help=f"library key ({', '.join(LIBRARY)}) or a .json file")
    a.add_argument("--t-ply", dest="t_ply", type=float, help="ply thickness (mm, or in with --units US)")
    a.add_argument("--mat", action="append", metavar="TAG=MATERIAL",
                   help="material for plies tagged @TAG in the layup, e.g. --mat B='AS4/3501-6 cloth (AE project)'")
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

    m = sub.add_parser("materials", help="list library and user materials, or print one as a JSON file")
    m.add_argument("--show", metavar="KEY", help="print this material as a JSON record (a template for your own)")
    m.add_argument("--units", choices=("SI", "US"))
    m.set_defaults(func=_materials)

    q = sub.add_parser("parse", help="expand a stacking-sequence string; print its shorthand and family")
    q.add_argument("layup")
    q.add_argument("-m", "--material", help="default ply material (woven plies count half to θ and half to θ + 90)")
    q.add_argument("--mat", action="append", metavar="TAG=MATERIAL", help="material for plies tagged @TAG")
    q.set_defaults(func=_parse)

    mi = sub.add_parser("micro", help="lamina E1, E2, G12, nu12 from fiber and matrix properties")
    for k, h in (("Ef", "fiber axial modulus"), ("Gf", "fiber shear modulus"), ("nuf", "fiber Poisson ratio"),
                 ("Em", "matrix modulus"), ("num", "matrix Poisson ratio"), ("Vf", "fiber volume fraction (0-1)")):
        mi.add_argument(f"--{k}", type=float, required=True, help=h)
    mi.add_argument("--E2f", type=float, help="fiber transverse modulus (default = Ef)")
    mi.add_argument("--Gm", type=float, help="matrix shear modulus (default Em/(2(1+num)))")
    mi.add_argument("--spread", type=float, default=0.0, help="also evaluate Vf ± spread (e.g. 0.05)")
    mi.set_defaults(func=_micro)

    qb = sub.add_parser("qbar", help="[Q] and [Q-bar] at any angles, with optional orientation errors")
    qb.add_argument("-m", "--material")
    qb.add_argument("--angles", required=True, help="comma-separated angles, e.g. 0,45,-45,90,22.5,-22.5")
    qb.add_argument("--errors", help="orientation errors to add and subtract, e.g. 1.5,3,4.5")
    qb.add_argument("--units", choices=("SI", "US"))
    qb.set_defaults(func=_qbar)

    o = sub.add_parser("order", help="best stacking order of a laminate's plies for one D term")
    o.add_argument("layup")
    o.add_argument("-m", "--material")
    o.add_argument("--term", default="D66", choices=("D11", "D22", "D12", "D66", "D16", "D26", "bend_twist"))
    o.add_argument("--minimize", action="store_true", help="minimize instead of maximize")
    o.add_argument("--units", choices=("SI", "US"))
    o.set_defaults(func=_order)

    lt = sub.add_parser("lightest", help="fewest symmetric plies that carry a load case")
    lt.add_argument("-m", "--material")
    lt.add_argument("--t-ply", dest="t_ply", type=float)
    for k in ("Nx", "Ny", "Nxy", "Mx", "My", "Mxy"):
        lt.add_argument(f"--{k}", type=float)
    lt.add_argument("--dT", type=float, help="service minus stress-free temperature")
    lt.add_argument("-c", "--criterion", choices=CRITERIA)
    lt.add_argument("--angles", default="0,45,90", help="angles to use (±θ pairs for θ other than 0/90)")
    lt.add_argument("--unbalanced", action="store_true", help="allow +θ and -θ independently")
    lt.add_argument("--even-only", dest="even_only", action="store_true", help="no odd ply counts")
    lt.add_argument("--rule10", action="store_true", help="at least 10%% of each family in --angles")
    lt.add_argument("--max-plies", dest="max_plies", type=int, default=16)
    lt.add_argument("--R", type=float, default=1.0, help="required first-ply failure factor (default 1)")
    lt.add_argument("--units", choices=("SI", "US"))
    lt.set_defaults(func=_lightest)

    tb = sub.add_parser("tube", help="thin-walled cantilever tube under torque, axial load and a tip load")
    tb.add_argument("layup", nargs="?", help="wall laminate (ply 1 = outer surface); omit with --lightest")
    tb.add_argument("-m", "--material")
    tb.add_argument("--mat", action="append", metavar="TAG=MATERIAL",
                    help="material for plies tagged @TAG in the layup, e.g. --mat C=\"as4 cloth\" (repeatable)")
    tb.add_argument("--OD", type=float, required=True, help="outer diameter (mm or in)")
    tb.add_argument("--L", type=float, required=True, help="length, root to tip")
    tb.add_argument("--T", type=float, help="torque (N·mm or in·lbf)")
    tb.add_argument("--P", type=float, help="axial load, tension positive (N or lbf)")
    tb.add_argument("--V", type=float, help="tip load, downward positive (N or lbf)")
    tb.add_argument("--x", type=float, default=0.0, help="station from the root (default 0, the root)")
    tb.add_argument("--stations", type=int, default=72, help="stations around the circumference (default 72)")
    tb.add_argument("--dT", type=float, help="service minus stress-free temperature")
    tb.add_argument("-c", "--criterion", choices=CRITERIA)
    tb.add_argument("--units", choices=("SI", "US"))
    tb.add_argument("--lightest", action="store_true", help="find the thinnest wall instead of checking one")
    tb.add_argument("--angles", default="0,45,90")
    tb.add_argument("--rule10", action="store_true")
    tb.add_argument("--max-plies", dest="max_plies", type=int, default=60)
    tb.set_defaults(func=_tube)

    pmp = sub.add_parser("plymap", help="tube with ply drops: strength map per load case, drop table, weight")
    pmp.add_argument("spec", help="JSON: layup, material, materials, OD, L, units, loads {T, P, V}, dT, "
                                  "plies [{ply, x0, x1, th0, th1}] (extents of dropped plies; mirror plies follow)")
    pmp.add_argument("--case", choices=list(CASES) + ["all"], default="all")
    pmp.add_argument("--T", type=float); pmp.add_argument("--P", type=float); pmp.add_argument("--V", type=float)
    pmp.add_argument("--dT", type=float, help="service minus stress-free temperature")
    pmp.add_argument("-c", "--criterion", choices=CRITERIA)
    pmp.add_argument("--nx", type=int, default=37, help="stations along the length (plus each side of every drop)")
    pmp.add_argument("--n", type=int, default=72, help="points around the circumference")
    pmp.add_argument("--units", choices=("SI", "US"))
    pmp.add_argument("--csv", help="write the R map of every case")
    pmp.set_defaults(func=_plymap)

    sc = sub.add_parser("section", help="cut an STL part into cross-sections; section properties and wall checks")
    sc.add_argument("file", help="STL, STEP or IGES file exported from NX, SolidWorks, CATIA, Creo, ... "
                                 "(STEP/IGES need Node.js and  npm install occt-import-js)")
    sc.add_argument("--stations", default="0,0.25,0.5,0.75,1", help="fractions of the length to cut at")
    sc.add_argument("--mode", choices=("auto", "solid", "surface"), default="auto",
                    help="solid: two faces per wall; surface: one loop is the mid-line")
    sc.add_argument("--layup", help="wall laminate for the check (ply 1 = outer surface)")
    sc.add_argument("-m", "--material")
    sc.add_argument("--P", type=float, help="axial tip load, tension positive")
    sc.add_argument("--T", type=float, help="tip torque")
    sc.add_argument("--Fu", type=float, help="tip force along section u")
    sc.add_argument("--Fw", type=float, help="tip force along section w (downward is negative)")
    sc.add_argument("--dT", type=float)
    sc.add_argument("-c", "--criterion", choices=CRITERIA)
    sc.add_argument("--units", choices=("SI", "US"), help="units of the STL coordinates and the loads")
    sc.set_defaults(func=_section)

    fe = sub.add_parser("fem", help="laminated shell FE analysis of a NASTRAN/PATRAN bulk data file (.bdf)")
    fe.add_argument("file", help="NASTRAN input (.bdf, .dat, .nas) with CQUAD4/CTRIA3, PCOMP/PSHELL, MAT8/MAT1, "
                                 "loads and SPCs; or the file to write with --write-tube")
    fe.add_argument("-c", "--criterion", choices=CRITERIA)
    fe.add_argument("--dT", type=float, help="service minus stress-free (cure) temperature: the free-laminate "
                                             "cure residual stress in every ply, not restrained by the supports")
    fe.add_argument("--dT-load", dest="dT_load", type=float,
                    help="a temperature change on every element applied as a load (restrained by the supports, "
                         "like a NASTRAN TEMPD), on top of any TEMP loads")
    fe.add_argument("--subcase", help="comma-separated subcase ids (default: all)")
    fe.add_argument("--f06", help="write a Nastran-style .f06 of the results")
    fe.add_argument("--top", type=int, default=10, help="elements to list, lowest R first (default 10)")
    fe.add_argument("--units", help="label for the model's units (e.g. 'lbf, in, psi'); nothing is converted")
    fe.add_argument("--write-tube", dest="write_tube", action="store_true",
                    help="write the design-project tube as a shell model to FILE instead of analysing")
    fe.add_argument("--n-circ", dest="n_circ", type=int, default=36)
    fe.add_argument("--n-len", dest="n_len", type=int, default=24)
    fe.add_argument("--tip", choices=("RBE2", "RBE3"), default="RBE2")
    fe.set_defaults(func=_fem)

    args = p.parse_args(argv)
    return args.func(args)


if __name__ == "__main__":
    raise SystemExit(main())
