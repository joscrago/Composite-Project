"""Write small STEP test parts (AP203 advanced B-rep) for the STEP import tests.

    python ui/tests/make_step.py   -> ui/tests/fixtures/tube_in.step (true cylinders, inches)
                                       ui/tests/fixtures/box_spar_mm.step (planar faces, millimetres)

The tube is the AE design-project tube: 8 in OD, 0.1872 in wall, 36 in long, along +x, written with
cylindrical faces and circular edges as a CAD program would, so the import has to tessellate curved
surfaces and convert inches to millimetres. Each circle is split into two half arcs, so there are no
seam edges.
"""
import math
from pathlib import Path

OUT = Path(__file__).with_name("fixtures")


def real(v):
    """STEP real: always a decimal point, upper-case exponent (1.E-16, 4.0)."""
    t = repr(float(v)).upper()
    mant, _, exp = t.partition("E")
    if "." not in mant:
        mant += "."
    return mant + ("E" + exp if exp else "")


class Step:
    def __init__(self, name, unit):
        self.ents, self.name = [], name
        ac = self.add("APPLICATION_CONTEXT('configuration controlled 3D designs of mechanical parts and assemblies')")
        self.add(f"APPLICATION_PROTOCOL_DEFINITION('international standard','config_control_design',1994,{ac})")
        mc = self.add(f"MECHANICAL_CONTEXT('',{ac},'mechanical')")
        pr = self.add(f"PRODUCT('{name}','{name}','',({mc}))")
        pf = self.add(f"PRODUCT_DEFINITION_FORMATION_WITH_SPECIFIED_SOURCE('','',{pr},.NOT_KNOWN.)")
        pc = self.add(f"PRODUCT_DEFINITION_CONTEXT('part definition',{ac},'design')")
        pd = self.add(f"PRODUCT_DEFINITION('design','',{pf},{pc})")
        self.pds = self.add(f"PRODUCT_DEFINITION_SHAPE('','',{pd})")
        mm = self.add("(LENGTH_UNIT()NAMED_UNIT(*)SI_UNIT(.MILLI.,.METRE.))")
        lu = mm
        if unit == "in":
            lm = self.add(f"LENGTH_MEASURE_WITH_UNIT(LENGTH_MEASURE(25.4),{mm})")
            de = self.add("DIMENSIONAL_EXPONENTS(1.,0.,0.,0.,0.,0.,0.)")
            lu = self.add(f"(CONVERSION_BASED_UNIT('INCH',{lm})LENGTH_UNIT()NAMED_UNIT({de}))")
        au = self.add("(NAMED_UNIT(*)PLANE_ANGLE_UNIT()SI_UNIT($,.RADIAN.))")
        su = self.add("(NAMED_UNIT(*)SI_UNIT($,.STERADIAN.)SOLID_ANGLE_UNIT())")
        un = self.add(f"UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(1.E-06),{lu},'distance_accuracy_value','')")
        self.ctx = self.add(f"(GEOMETRIC_REPRESENTATION_CONTEXT(3)GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT(({un}))"
                            f"GLOBAL_UNIT_ASSIGNED_CONTEXT(({lu},{au},{su}))REPRESENTATION_CONTEXT('',''))")
        self.faces = []

    def add(self, text):
        self.ents.append(text)
        return f"#{len(self.ents)}"

    def pt(self, p):
        return self.add(f"CARTESIAN_POINT('',({','.join(real(c) for c in p)}))")

    def dir(self, d):
        n = math.sqrt(sum(c * c for c in d))
        return self.add(f"DIRECTION('',({','.join(real(c / n) for c in d)}))")

    def place(self, origin, axis, ref):
        return self.add(f"AXIS2_PLACEMENT_3D('',{self.pt(origin)},{self.dir(axis)},{self.dir(ref)})")

    def vertex(self, p):
        return {"id": self.add(f"VERTEX_POINT('',{self.pt(p)})"), "p": p}

    def line(self, a, b):
        d = [b["p"][i] - a["p"][i] for i in range(3)]
        L = math.sqrt(sum(c * c for c in d))
        vec = self.add(f"VECTOR('',{self.dir(d)},{real(L)})")
        ln = self.add(f"LINE('',{self.pt(a['p'])},{vec})")
        return self.add(f"EDGE_CURVE('',{a['id']},{b['id']},{ln},.T.)")

    def circle(self, x, R):
        return self.add(f"CIRCLE('',{self.place((x, 0.0, 0.0), (1.0, 0.0, 0.0), (0.0, 1.0, 0.0))},{real(R)})")

    def arc(self, a, b, circ):
        return self.add(f"EDGE_CURVE('',{a['id']},{b['id']},{circ},.T.)")

    def face(self, surface, loops, same_sense=True):
        bounds = []
        for j, lp in enumerate(loops):
            oes = ",".join(self.add(f"ORIENTED_EDGE('',*,*,{e},{'.T.' if fwd else '.F.'})") for e, fwd in lp)
            el = self.add(f"EDGE_LOOP('',({oes}))")
            bounds.append(self.add(f"{'FACE_OUTER_BOUND' if j == 0 else 'FACE_BOUND'}('',{el},.T.)"))
        self.faces.append(self.add(f"ADVANCED_FACE('',({','.join(bounds)}),{surface},{'.T.' if same_sense else '.F.'})"))

    def plane(self, origin, normal, ref):
        return self.add(f"PLANE('',{self.place(origin, normal, ref)})")

    def text(self):
        sh = self.add(f"CLOSED_SHELL('',({','.join(self.faces)}))")
        so = self.add(f"MANIFOLD_SOLID_BREP('{self.name}',{sh})")
        ax = self.place((0.0, 0.0, 0.0), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0))
        rep = self.add(f"ADVANCED_BREP_SHAPE_REPRESENTATION('{self.name}',({so},{ax}),{self.ctx})")
        self.add(f"SHAPE_DEFINITION_REPRESENTATION({self.pds},{rep})")
        body = "\n".join(f"#{i + 1}={e};" for i, e in enumerate(self.ents))
        return ("ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION(('Crago''s CLA test part'),'2;1');\n"
                f"FILE_NAME('{self.name}.step','2026-12-01T00:00:00',(''),(''),'','','');\n"
                "FILE_SCHEMA(('CONFIG_CONTROL_DESIGN'));\nENDSEC;\nDATA;\n" + body + "\nENDSEC;\nEND-ISO-10303-21;\n")


def prism(name, outer, inner, L, unit="mm"):
    """Planar-faced prismatic wall along +x; outer and inner are counter-clockwise (y, z) loops."""
    s, n = Step(name, unit), len(outer)
    ring = lambda P, x: [s.vertex((x, p[0], p[1])) for p in P]                    # noqa: E731
    o0, o1, i0, i1 = ring(outer, 0.0), ring(outer, L), ring(inner, 0.0), ring(inner, L)
    R = {key: [s.line(V[k], V[(k + 1) % n]) for k in range(n)] for key, V in (("o0", o0), ("o1", o1), ("i0", i0), ("i1", i1))}
    Lo = [s.line(o0[k], o1[k]) for k in range(n)]
    Li = [s.line(i0[k], i1[k]) for k in range(n)]

    def side_plane(a, b, outward):
        p, q = a["p"], b["p"]
        t = [q[i] - p[i] for i in range(3)]
        nrm = (0.0, -t[2], t[1]) if outward else (0.0, t[2], -t[1])                # x × t or t × x
        return s.plane(p, nrm, t)

    for k in range(n):
        k2 = (k + 1) % n
        s.face(side_plane(o0[k], o0[k2], True), [[(R["o0"][k], True), (Lo[k2], True), (R["o1"][k], False), (Lo[k], False)]])
        s.face(side_plane(i0[k], i0[k2], False), [[(Li[k], True), (R["i1"][k], True), (Li[k2], False), (R["i0"][k], False)]])
    s.face(s.plane((0.0, 0.0, 0.0), (-1.0, 0.0, 0.0), (0.0, 1.0, 0.0)),
           [[(R["o0"][k], False) for k in reversed(range(n))], [(R["i0"][k], True) for k in range(n)]])
    s.face(s.plane((L, 0.0, 0.0), (1.0, 0.0, 0.0), (0.0, 1.0, 0.0)),
           [[(R["o1"][k], True) for k in range(n)], [(R["i1"][k], False) for k in reversed(range(n))]])
    return s.text()


def tube(name, Ro, Ri, L, unit="in"):
    """Circular tube along +x with true cylindrical faces; each circle is two half arcs."""
    s = Step(name, unit)
    v = {}
    for tag, R in (("o", Ro), ("i", Ri)):
        for end, x in (("0", 0.0), ("1", L)):
            v[tag + end] = (s.vertex((x, R, 0.0)), s.vertex((x, -R, 0.0)))          # angle 0 and pi
    arcs = {}
    for tag, R in (("o", Ro), ("i", Ri)):
        for end, x in (("0", 0.0), ("1", L)):
            c = s.circle(x, R)
            a, b = v[tag + end]
            arcs[tag + end] = (s.arc(a, b, c), s.arc(b, a, c))                       # 0 -> pi, pi -> 2 pi
    lines = {tag: (s.line(v[tag + "0"][0], v[tag + "1"][0]), s.line(v[tag + "0"][1], v[tag + "1"][1])) for tag in "oi"}
    axis = s.place((0.0, 0.0, 0.0), (1.0, 0.0, 0.0), (0.0, 1.0, 0.0))
    cyl_o = s.add(f"CYLINDRICAL_SURFACE('',{axis},{real(Ro)})")
    cyl_i = s.add(f"CYLINDRICAL_SURFACE('',{s.place((0.0, 0.0, 0.0), (1.0, 0.0, 0.0), (0.0, 1.0, 0.0))},{real(Ri)})")
    A0, A1, La = arcs["o0"], arcs["o1"], lines["o"]
    s.face(cyl_o, [[(A0[0], True), (La[1], True), (A1[0], False), (La[0], False)]])
    s.face(cyl_o, [[(A0[1], True), (La[0], True), (A1[1], False), (La[1], False)]])
    B0, B1, Lb = arcs["i0"], arcs["i1"], lines["i"]
    s.face(cyl_i, [[(Lb[0], True), (B1[0], True), (Lb[1], False), (B0[0], False)]], same_sense=False)
    s.face(cyl_i, [[(Lb[1], True), (B1[1], True), (Lb[0], False), (B0[1], False)]], same_sense=False)
    s.face(s.plane((0.0, 0.0, 0.0), (-1.0, 0.0, 0.0), (0.0, 1.0, 0.0)), [[(A0[1], False), (A0[0], False)], [(B0[0], True), (B0[1], True)]])
    s.face(s.plane((L, 0.0, 0.0), (1.0, 0.0, 0.0), (0.0, 1.0, 0.0)), [[(A1[0], True), (A1[1], True)], [(B1[1], False), (B1[0], False)]])
    return s.text()


def rect(b, d, per_side):
    c = [(b / 2, -d / 2), (b / 2, d / 2), (-b / 2, d / 2), (-b / 2, -d / 2)]
    return [(c[i][0] + t / per_side * (c[(i + 1) % 4][0] - c[i][0]), c[i][1] + t / per_side * (c[(i + 1) % 4][1] - c[i][1]))
            for i in range(4) for t in range(per_side)]


if __name__ == "__main__":
    OUT.mkdir(exist_ok=True)
    for old in OUT.glob("*faceted*.step"):
        old.unlink()
    (OUT / "tube_in.step").write_text(tube("design_tube", 4.0, 4.0 - 0.1872, 36.0, unit="in"))
    (OUT / "box_spar_mm.step").write_text(prism("box_spar", rect(152.4, 76.2, 1), rect(152.4 - 9.5, 76.2 - 9.5, 1), 1219.2))
    for f in sorted(OUT.glob("*.step")):
        print(f.name, f.stat().st_size, "bytes")
