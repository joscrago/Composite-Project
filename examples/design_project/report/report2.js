// Chapters 2-3 of the report
const fs = require("fs");
const L = require("./rep_lib.js");
const { d, R, rich, P, T, H1, H2, H3, bullet, EQ, tableCaption, figCaption, table, spacer, image, f, fc } = L;
const M = require("./report.js");
const { add, RES, EXTRA, FIG, CR, CRL, CASEL, c, Rc, minFam, HF, TF, W, L22, L6, L20, L30 } = M;

// [0C_{4}/45C/...]_{s} from a compressed stack
const stackStr = st => "[" + st.map(([lab, n]) => lab + (n > 1 ? `_{${n}}` : "")).join("/") + "]_{s}";
const regR = (k, n, pred = () => true) => {
  const xs = EXTRA[k].regionR.filter(r => r.n === n && pred(r));
  return xs.length ? Math.min(...xs.map(r => r.R)) : null;
};
const inTop = r => r.theta >= 270 || r.theta < 90, inBot = r => r.theta >= 90 && r.theta < 270;

// flat-pattern size of every ply piece: length x arc width at the ply's radius in the full wall
function dropRows(key) {
  const ent = RES[key].entries, layers = RES[key].layers, nL = layers.length, N = 2 * nL;
  const t = l => (layers[l - 1][1] === "C" ? 0.0077 : 0.0052);
  const depth = l => { let s = 0; for (let i = 1; i < l; i++) s += t(i); return s; };
  return ent.filter(e => e.x1 != null || e.th1 - e.th0 < 360).map(e => {
    const full = e.th1 - e.th0 >= 360, arc = full ? 360 : ((e.th1 - e.th0) % 360 + 360) % 360;
    const rk = 4 - depth(e.layer) - t(e.layer) / 2, x1 = e.x1 == null ? 36 : e.x1;
    const mat = e.tag === "B" ? `${e.angle}° cloth` : `${e.angle}° tape`;
    return [`${e.layer}${e.piece}`, `${N + 1 - e.layer}${e.piece}`, mat, f(0, 1), f(x1, 1),
            full ? "0" : f(e.th0, 0), full ? "360" : f(e.th1 % 360 === 0 ? 360 : e.th1, 0),
            `${f(x1, 1)} × ${f(arc * Math.PI / 180 * rk, 2)}`];
  });
}
const DROPH = ["Layer", "Mirror layer", "Ply", "x_{0} (in)", "x_{1} (in)", "θ_{0} (deg)", "θ_{1} (deg)", "Flat pattern, length × width (in)"];
const DROPW = [0.55, 0.65, 0.85, 0.6, 0.6, 0.65, 0.65, 1.95];

function resultTable(k, cases) {
  return table(["Load case", ...CR.map(x => CRL[x]), "λ, averaged", "λ, weakest wall"],
    cases.map(cs => [CASEL[cs], ...CR.map(cr => f(Rc(k, cs, cr))), f(c(k, cs).buckling.smeared), f(c(k, cs).buckling.weakest)]),
    [1.2, 0.68, 0.68, 0.68, 0.68, 0.68, 0.7, 0.7]);
}

// ============================================================ 2 Individual load cases
add(H1("2 Analysis of the Individual Load Cases"));
add(T("Each load was first designed for alone, as the sheet required. For each case this chapter identified the local loads, the region family they implied, the buildable family and stacking sequence of each region, the ply extents, the weight, the expected manufacturing, and recommendations. The family percentages counted each cloth ply half toward 0° and half toward 90° (the course convention for woven plies); a 45° cloth ply supplied the ±45° fibers."));

// ---------------- 2.1 torsion
const tor = RES.torsion;
add(H2("2.1 Torsion"));
add(P("Local loads.", `Torque alone produced a uniform shear flow N_{xy} = T/(2πr^{2}) = ${fc(L22.Nxy_T)} lb/in in the 22-ply wall (r = ${f(L22.r, 4)} in), with N_{x} = 0. The shear flow was the same at every station and every angle, and it reversed sign with the torque.`));
add(P("Region family.", "Because the local loads were the same everywhere, the region family was a single region over the whole tube. No ply termination could be justified by the loads: a drop anywhere would have lowered the margin of a wall that already carried the full shear flow."));
add(P("Buildable family and stacking sequence.", `A search over the counts of 0° tape, 0/90 cloth, and 45° cloth plies found the lightest wall that met all requirements to be ${stackStr(tor.regions[0].stack)}, 22 plies and ${f(tor.regions[0].h, 4)} in thick, with a family of ${tor.regions[0].family.map(v => f(v, 0)).join("/")} (0/±45/90). Buckling, not strength, governed: λ = ${f(c("torsion", "torsion").buckling.smeared)} against R = ${f(Rc("torsion", "torsion", "hashin"))} (Hashin). The SP-8007 torsional buckling torque grew with D_{22}^{5/8}(1/a_{11})^{3/8}, so hoop bending stiffness and axial stiffness bought more torque capacity than additional ±45° plies would have. For that reason the 0/90 cloth plies, whose fill fibers supplied the hoop stiffness, were placed on the outside where they contributed the most to D_{22}, and the 0° tape sat at the mid-plane.`));
add(P("Results.", `Table 2:1 listed the load factors for both torque directions. Hashin governed at ${f(Rc("torsion", "torsion", "hashin"))} (matrix tension of the 0° tape, where the shear stress added to the cure residual transverse tension), and maximum stress and maximum strain gave ${f(Rc("torsion", "torsion", "max_strain"))} (cloth shear). The Tsai criteria fell below 1.5 (Tsai–Hill ${f(Rc("torsion", "torsion_rev", "tsai_hill"))} with −T), so this wall belonged to the 30-ply criterion family. The tip twisted ${f(c("torsion", "torsion").stiffness.twist, 2)}°, and the wall weighed ${f(W("torsion"), 2)} lb.`));
add(tableCaption(2, "Load Factors of the Torsion-Only Wall (22 Plies, One Region)"));
add(resultTable("torsion", ["torsion", "torsion_rev"]));
add(spacer());
add(image(FIG("drops_torsion"), 6.1));
add(figCaption(2, "Ply Solution of the Torsion-Only Wall: One Region of 22 Plies"));
add(P("Manufacturing and recommendations.", "The wall was a constant-thickness laminate of 22 full wraps with no ply cutting beyond the wrap patterns, the simplest possible build. Because buckling governed with only 1% margin over the requirement, the wall was sensitive to the buckling knockdown and to the cured ply thickness (Section 4.1). A torsion-only tube of this kind should be confirmed with a buckling test or a nonlinear buckling analysis before the margin is relied on."));

// ---------------- 2.2 axial
const ax = RES.axial;
add(H2("2.2 Axial Load"));
add(P("Local loads.", `The axial load alone produced a uniform running load N_{x} = P/(2πr) = ${fc(L6.Nx_P)} lb/in (r = ${f(L6.r, 4)} in) in tension, with no shear. As with torsion, the local loads were the same everywhere and the region family was a single region.`));
add(P("Buildable family and stacking sequence.", `The lightest wall that met R ≥ 1.5 was ${stackStr(ax.regions[0].stack)}: 6 plies, ${f(ax.regions[0].h, 4)} in thick, family ${ax.regions[0].family.map(v => f(v, 0)).join("/")}, ${f(W("axial"), 2)} lb. It kept one ply of each type in each half so that the wall stayed balanced and had some shear and hoop stiffness. Maximum strain governed at R = ${f(Rc("axial", "axial", "max_strain"))} (fiber tension in the tape), Hashin and maximum stress gave ${f(Rc("axial", "axial", "hashin"))}, and Tsai–Hill gave ${f(Rc("axial", "axial", "tsai_hill"))}. There was no compression, so the tube could not buckle. The tube stretched ${f(c("axial", "axial").stiffness.stretch, 3)} in.`));
add(tableCaption(2, "Load Factors of the Axial-Only Wall (6 Plies, One Region)"));
add(table(["Load case", ...CR.map(x => CRL[x]), "λ", "Stretch (in)"], [["Axial", ...CR.map(cr => f(Rc("axial", "axial", cr))), "no compression", f(c("axial", "axial").stiffness.stretch, 3)]],
  [1.0, 0.7, 0.7, 0.7, 0.7, 0.7, 1.0, 1.0]));
add(spacer());
add(P("Manufacturing and recommendations.", "A 0.041 in wall was below any practical minimum gauge for a part of this size: it would be easily damaged in handling, it could not take a bearing or bonded root joint, and six plies left no room for drops or repair. A real axial member would be built to a minimum gauge (typically 12 to 16 plies for a tube of this diameter) and would then have a large strength margin. The axial case alone therefore did not drive the design; its demand of about 2,600 lb/in was carried easily by the walls the other cases required."));

// ---------------- 2.3 bending
const bu = RES.bending_u, bt = RES.bending;
add(H2("2.3 Bending"));
add(P("Local loads.", `The tip load produced N_{x} = M(x) cos θ/(πr^{2}), which was ±${fc(L20.Nx_M)} lb/in at the top and bottom of the root (20-ply wall, r = ${f(L20.r, 4)} in), fell linearly with the moment to zero at the tip, and was zero at the sides. The transverse shear flow V sin θ/(πr) peaked at ±${fc(L20.Nxy_V)} lb/in at the sides and did not change along the length. Bending was therefore the one independent case whose local loads varied both along and around the tube, and the only one that justified ply drops.`));
add(P("Uniform starting wall.", `The lightest uniform wall was ${stackStr(bu.regions[0].stack)}: 20 plies, ${f(bu.regions[0].h, 4)} in, family ${bu.regions[0].family.map(v => f(v, 0)).join("/")}, ${f(W("bending_u"), 3)} lb. Maximum strain governed at R = ${f(Rc("bending_u", "bending", "max_strain"))}, in transverse (matrix) tension of the 0° tape at the bottom of the root. The bottom was in axial compression, its Poisson expansion stretched the tape transversely, and that strain added to the cure residual transverse tension of the tape. The bending compression on the bottom also set the buckling factor, λ = ${f(c("bending_u", "bending").buckling.smeared)}.`));
add(P("Region family from the local loads.", "The 0° tape carried the bending N_{x}, and the cloth carried the shear flow and supplied the hoop stiffness against buckling. The tape demand fell with the moment along the length and with cos θ around the tube, while the shear demand at the sides stayed the same along the length. The region family therefore kept all of the cloth full length and terminated tape plies as the moment fell. The innermost tape layer was needed only where |N_{x}| peaked, on the top and bottom near the root. Figure 2:2 showed the strength map of the uniform wall: the margin grew steadily toward the tip and toward the sides, which marked where plies could go."));
add(image(FIG("map_bending_u_bending_max_strain"), 6.2));
add(figCaption(2, "Strength Map of the Uniform Bending Wall (Maximum Strain)"));
add(P("Buildable family and ply extents.", "Three tape layers were terminated, each as a symmetric pair about the mid-plane. Layer 10 (with its mirror, layer 11) became a root pad that covered only the top and bottom bands, ±60° about θ = 0 and θ = 180°, from the root to 6 in. Layer 9 (mirror 12) ended at 15 in, and layer 7 (mirror 14) ended at 24 in, both all the way around. The stations came from a search in 3 in steps that moved each termination as close to the root as the strength of the thinner region and the buckling factor (both at least 1.5) allowed, followed by a simplification to as few ply pieces as practical. Table 2:3 listed the resulting regions and Table 2:4 the drop table. Figure 2:3 and Figure 2:4 showed the critical border sketch and the three-dimensional ply solution."));
add(tableCaption(2, "Regions and Stacking Sequences of the Bending Wall with Drops"));
const bRows = [
  ["A", "20", f(bt.regions[0].h, 4), "x 0–6 in; top band (θ 300°–60°)", stackStr(bt.regions[0].stack), bt.regions[0].family.map(v => f(v, 0)).join("/"), f(regR("bending", 20, inTop))],
  ["B", "20", f(bt.regions[0].h, 4), "x 0–6 in; bottom band (θ 120°–240°)", stackStr(bt.regions[0].stack), bt.regions[0].family.map(v => f(v, 0)).join("/"), f(regR("bending", 20, inBot))],
  ["C", "18", f(bt.regions[2].h, 4), "x 0–6 in at the sides; x 6–15 in all around", stackStr(bt.regions[2].stack), bt.regions[2].family.map(v => f(v, 0)).join("/"), f(regR("bending", 18))],
  ["D", "16", f(bt.regions[3].h, 4), "x 15–24 in all around", stackStr(bt.regions[3].stack), bt.regions[3].family.map(v => f(v, 0)).join("/"), f(regR("bending", 16))],
  ["E", "14", f(bt.regions[4].h, 4), "x 24–36 in all around", stackStr(bt.regions[4].stack), bt.regions[4].family.map(v => f(v, 0)).join("/"), f(regR("bending", 14))],
];
add(table(["Region", "Plies", "h (in)", "Where", "Stacking sequence (C = cloth)", "Family 0/±45/90 (%)", "Lowest R"], bRows,
  [0.55, 0.45, 0.55, 1.65, 1.6, 0.9, 0.6], { left: [3] }));
add(spacer());
add(tableCaption(2, "Drop Table of the Bending Wall (Outer Half; the Mirror Layer Has the Same Extent)"));
add(table(DROPH, dropRows("bending"), DROPW));
add(spacer());
add(image(FIG("drops_bending"), 6.3));
add(figCaption(2, "Ply-Drop Layup Diagram and Critical Border Sketch of the Bending Wall"));
add(image(FIG("iso_bending"), 6.2));
add(figCaption(2, "Three-Dimensional Ply Solution of the Bending Wall"));
add(P("Results.", `Table 2:5 compared the uniform and tailored walls. The drops removed ${f(W("bending_u") - W("bending"), 2)} lb, ${f(100 * (1 - W("bending") / W("bending_u")), 1)}% of the weight, and the strength barely changed: maximum strain still governed at the bottom of the root at R = ${f(Rc("bending", "bending", "max_strain"))}, because the root wall at the top and bottom was unchanged (Figure 2:5). Each thinner region kept a strength margin (R = ${f(regR("bending", 18))}, ${f(regR("bending", 16))}, and ${f(regR("bending", 14))} in regions C, D, and E). Buckling set the drop stations: the averaged-wall buckling factor fell to ${f(c("bending", "bending").buckling.smeared)} at the root, where the sides had lost the pad, and to just above 1.5 immediately past each termination (Figure 3:6). Read with the weakest local wall over the whole tube, the root gave λ = ${f(c("bending", "bending").buckling.weakest)}, a lower bound that a buckling analysis of the actual tailored shell should replace. The tip deflection grew from ${f(c("bending_u", "bending").stiffness.tip, 3)} to ${f(c("bending", "bending").stiffness.tip, 3)} in.`));
add(tableCaption(2, "Bending Wall: Uniform versus Tailored"));
add(table(["Wall", "Weight (lb)", ...CR.map(x => CRL[x]), "λ, averaged", "λ, weakest", "Tip (in)"], [
  ["Uniform, 20 plies", f(W("bending_u"), 3), ...CR.map(cr => f(Rc("bending_u", "bending", cr))), f(c("bending_u", "bending").buckling.smeared), f(c("bending_u", "bending").buckling.weakest), f(c("bending_u", "bending").stiffness.tip, 3)],
  ["Tailored, 20 to 14 plies", f(W("bending"), 3), ...CR.map(cr => f(Rc("bending", "bending", cr))), f(c("bending", "bending").buckling.smeared), f(c("bending", "bending").buckling.weakest), f(c("bending", "bending").stiffness.tip, 3)],
], [1.2, 0.6, 0.55, 0.55, 0.55, 0.55, 0.55, 0.6, 0.6, 0.55]));
add(spacer());
add(image(FIG("map_bending_bending_max_strain"), 6.2));
add(figCaption(2, "Strength Map of the Tailored Bending Wall (Maximum Strain; Ply Outlines in Red)"));
add(P("Manufacturing and recommendations.", "All three terminated layers were internal: layers 9 and 10 lay inside the cloth layer 8 and layer 7 lay between tape layer 6 and cloth layer 8, so every ply end was covered by continuous plies. Each termination dropped one ply on each side of the mid-plane, 0.0104 in in total, and the terminations were 6 in or more apart, well beyond the usual 20:1 taper (about 0.1 in per ply). The pad pieces were simple rectangles 6 in long and 8.0 in wide. Because buckling set the drop stations, the drops should not be moved toward the root without a buckling analysis of the tailored shell."));

// ---------------- 2.4 summary of independent cases
add(H2("2.4 Summary of the Independent Load Cases"));
add(T("Table 2:6 summarized the independent designs. Buckling governed torsion, strength governed the axial and bending cases, and only bending had local loads that varied enough to justify drops. The independent walls could not simply be added together for the combined case, because the combined shear flow and axial load acted on the same plies at the same points: the combined case was designed directly in Chapter 3."));
add(tableCaption(2, "Summary of the Independent Load-Case Designs"));
add(table(["Load case", "Wall", "Plies", "Weight (lb)", "Lowest R (criterion)", "λ", "Governed by"], [
  ["Torsion (±T)", stackStr(tor.regions[0].stack), "22", f(W("torsion"), 2), `${f(Rc("torsion", "torsion", "hashin"))} (Hashin)`, f(c("torsion", "torsion").buckling.smeared), "Torsional buckling"],
  ["Axial", stackStr(ax.regions[0].stack), "6", f(W("axial"), 2), `${f(Rc("axial", "axial", "max_strain"))} (max strain)`, "—", "Tape fiber tension"],
  ["Bending, uniform", stackStr(bu.regions[0].stack), "20", f(W("bending_u"), 2), `${f(Rc("bending_u", "bending", "max_strain"))} (max strain)`, f(c("bending_u", "bending").buckling.smeared), "Tape transverse strain"],
  ["Bending, with drops", "Regions A–E", "20–14", f(W("bending"), 2), `${f(Rc("bending", "bending", "max_strain"))} (max strain)`, f(c("bending", "bending").buckling.smeared), "Buckling sets the drops"],
], [1.15, 1.75, 0.5, 0.65, 1.05, 0.45, 1.0], { left: [6] }));
add(spacer());

require("./report3.js");
