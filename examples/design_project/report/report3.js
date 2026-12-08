// Chapter 3 (combined case) and Chapter 4 (sensitivity, weight, manufacturing, cost)
const L = require("./rep_lib.js");
const { P, T, H1, H2, bullet, EQ, tableCaption, figCaption, table, spacer, image, f, fc } = L;
const M = require("./report.js");
const { add, RES, SENS, EXTRA, TH, FIG, CR, CRL, CASEL, c, Rc, minFam, HF, TF, W, L30 } = M;

const stackStr = st => "[" + st.map(([lab, n]) => lab + (n > 1 ? `_{${n}}` : "")).join("/") + "]_{s}";
const regR = (k, n, pred = () => true) => { const xs = EXTRA[k].regionR.filter(r => r.n === n && pred(r)); return xs.length ? Math.min(...xs.map(r => r.R)) : null; };
const inTop = r => r.theta >= 270 || r.theta < 90, inBot = r => r.theta >= 90 && r.theta < 270;
const sides = r => (r.theta >= 45 && r.theta < 135) || (r.theta >= 225 && r.theta < 315);
function dropRows(key) {
  const ent = RES[key].entries, layers = RES[key].layers, nL = layers.length, N = 2 * nL;
  const t = l => (layers[l - 1][1] === "C" ? 0.0077 : 0.0052);
  const depth = l => { let s = 0; for (let i = 1; i < l; i++) s += t(i); return s; };
  return ent.filter(e => e.x1 != null || e.th1 - e.th0 < 360).map(e => {
    const full = e.th1 - e.th0 >= 360, arc = full ? 360 : ((e.th1 - e.th0) % 360 + 360) % 360;
    const rk = 4 - depth(e.layer) - t(e.layer) / 2, x1 = e.x1 == null ? 36 : e.x1;
    return [`${e.layer}${e.piece}`, `${N + 1 - e.layer}${e.piece}`, e.tag === "B" ? `${e.angle}° cloth` : `${e.angle}° tape`, f(0, 1), f(x1, 1),
            full ? "0" : f(e.th0, 0), full ? "360" : f(e.th1 % 360 === 0 ? 360 : e.th1, 0), `${f(x1, 1)} × ${f(arc * Math.PI / 180 * rk, 2)}`];
  });
}
const DROPH = ["Layer", "Mirror layer", "Ply", "x_{0} (in)", "x_{1} (in)", "θ_{0} (deg)", "θ_{1} (deg)", "Flat pattern, length × width (in)"];
const DROPW = [0.55, 0.65, 0.85, 0.6, 0.6, 0.65, 0.65, 1.95];
const ALL = ["torsion", "torsion_rev", "axial", "bending", "combined", "reversed"];
function resultTable(k, cases) {
  return table(["Load case", ...CR.map(x => CRL[x]), "λ, averaged", "λ, weakest wall"],
    cases.map(cs => [CASEL[cs], ...CR.map(cr => f(Rc(k, cs, cr))), f(c(k, cs).buckling.smeared), f(c(k, cs).buckling.weakest)]),
    [1.2, 0.68, 0.68, 0.68, 0.68, 0.68, 0.7, 0.7]);
}
const fam = r => r.family.map(v => f(v, 1)).join("/");

// ============================================================ 3 Combined case
const u30 = RES.c30_u, t30 = RES.c30, u36 = RES.c36_u, t36 = RES.c36;
add(H1("3 Analysis of the Combined Load Case"));
add(H2("3.1 Local Loads and Region Boundaries"));
const nx = th => L30.Nx_P + L30.Nx_M * Math.cos(th * Math.PI / 180), nxy = th => L30.Nxy_T + L30.Nxy_V * Math.sin(th * Math.PI / 180);
add(P("Local loads at the root.", `With all three loads acting, N_{x} at the root of the 30-ply wall ranged from ${fc(nx(180))} lb/in at the bottom to ${fc(nx(0))} lb/in at the top, and the shear flow ranged from ${fc(nxy(270))} to ${fc(nxy(90))} lb/in, with the largest shear on the side where torsion and the transverse shear flow added (θ = 90° for +T, 270° for −T). Table 3:1 listed the running loads at the key points. Along the length, the bending part of N_{x} fell linearly to zero at the tip, while the axial part and both shear flows stayed the same.`));
add(tableCaption(3, "Running Loads at the Root, Combined Case, 30-Ply Wall (+T)"));
add(table(["θ (deg)", "Location", "N_{x} (lb/in)", "N_{xy} (lb/in)", "Character"], [
  ["0", "Top", fc(nx(0)), fc(nxy(0)), "Largest tension (bending + axial), torsion shear"],
  ["50", "Upper side", fc(nx(50)), fc(nxy(50)), "Critical point of the uniform wall (Hashin)"],
  ["90", "Side", fc(nx(90)), fc(nxy(90)), "Largest shear (torsion + transverse shear)"],
  ["180", "Bottom", fc(nx(180)), fc(nxy(180)), "Compression (bending exceeds axial tension)"],
  ["270", "Other side", fc(nx(270)), fc(nxy(270)), "Least shear for +T; largest for −T"],
], [0.6, 0.9, 1.0, 1.0, 3.0], { left: [4] }));
add(spacer());
add(P("Where the uniform wall had margin.", `Figure 3:1 showed the Hashin map of the uniform 30-ply wall under the combined load. The lowest value, R = ${f(Rc("c30_u", "combined", "hashin"))}, sat at the root at θ = 50° (and at 310° for −T). There, the large tension from bending and the large shear flow met in the outer 0/90 cloth plies, and the check was dominated by shear. The map rose toward the tip as the moment fell, and rose most on the top and bottom quadrants away from the root, where the transverse shear flow was small. It hardly rose at the sides, where the shear flow, which did not decrease along the length, governed.`));
add(L.image(FIG("map_c30_u_combined_hashin"), 6.2));
add(figCaption(3, "Strength Map of the Uniform 30-Ply Wall, Combined Case (+T), Hashin"));
add(P("Region boundaries.", "The local loads divided the tube into three kinds of region. The top and bottom quadrants near the root carried the largest N_{x} and needed the most 0° tape. The sides (45° to 135° and 225° to 315°) carried the largest shear flow at every station, so the plies that resisted shear could not be terminated along the sides. Toward the tip, the moment and with it the tape demand fell everywhere. The boundaries were placed at θ = ±45° about the top and bottom (the quadrant lines) and at stations chosen so that each thinner region kept R ≥ 1.5 and λ ≥ 1.5."));
add(P("Load attraction.", `A tailored wall did not carry the same running loads as a uniform one, because a stiffer region attracted more load. At x = 6 in in the 30-ply design, the 30-ply top band carried N_{x} = ${fc(TH.Nx_0)} lb/in against ${fc(TH.Nx_0_uniform)} lb/in in the uniform wall, and the 28-ply side carried ${fc(TH.Nx_90)} lb/in against ${fc(TH.Nx_90_uniform)} lb/in (Figure 3:2, Appendix A). Equations 2 and 3 captured this redistribution; Equation 1 did not.`));
add(L.image(FIG("tailored_loads"), 6.2));
add(figCaption(3, "Running Loads at x = 6 in, Uniform and Tailored 30-Ply Walls (Quadrant Lines in Gray)"));

// ---------------- 3.2 30-ply
add(H2("3.2 Thirty-Ply Solution (Hashin, Maximum Strain, Maximum Stress)"));
add(P("Starting wall.", `The uniform wall ${stackStr(u30.regions[0].stack)} had 16 plies of 0° tape, 8 of 0/90 cloth, and 6 of 45° cloth, a thickness of ${f(u30.regions[0].h, 4)} in, a family of ${fam(u30.regions[0])}, and a weight of ${f(W("c30_u"), 3)} lb. Under the combined loads it gave R = ${f(Rc("c30_u", "combined", "hashin"))} (Hashin), ${f(Rc("c30_u", "combined", "max_strain"))} (maximum strain), and ${f(Rc("c30_u", "combined", "max_stress"))} (maximum stress), and λ = ${f(c("c30_u", "combined").buckling.smeared)}. Its 0/90 cloth was placed on the outside for hoop bending stiffness and damage tolerance, and its 45° cloth was spread through the thickness so that no more than four tape plies were stacked together.`));
add(P("Buildable family and ply extents.", "Two tape layers at the mid-plane were tailored. Layer 15 (with its mirror, layer 16), the innermost tape layer, was kept only on the top and bottom quadrants (±45° about θ = 0 and θ = 180°) from the root to 12 in, where bending put the largest N_{x} into the wall. Layer 14 (mirror 17) ran all the way around from the root to 21 in. Every region kept the outer cloth, the three 45° cloth layers, and the 0° tape layers 6, 7, and 9 to 12. Table 3:2 listed the regions and their local laminates, Table 3:3 the drop table, and Figure 3:3 and Figure 3:4 the critical border sketch and the three-dimensional ply solution."));
add(tableCaption(3, "Regions and Local Laminates of the Tailored 30-Ply Wall"));
add(table(["Region", "Plies", "h (in)", "Where", "Local laminate (C = cloth)", "Family 0/±45/90 (%)", "Lowest R"], [
  ["A", "30", f(t30.regions[0].h, 4), "x 0–12 in; top quadrant (315°–45°)", stackStr(t30.regions[0].stack), fam(t30.regions[0]), f(regR("c30", 30, inTop))],
  ["B", "30", f(t30.regions[0].h, 4), "x 0–12 in; bottom quadrant (135°–225°)", stackStr(t30.regions[0].stack), fam(t30.regions[0]), f(regR("c30", 30, inBot))],
  ["C", "28", f(t30.regions[2].h, 4), "x 0–12 in at the sides; x 12–21 in all around", stackStr(t30.regions[2].stack), fam(t30.regions[2]), f(regR("c30", 28))],
  ["D", "26", f(t30.regions[3].h, 4), "x 21–36 in all around", stackStr(t30.regions[3].stack), fam(t30.regions[3]), f(regR("c30", 26))],
], [0.55, 0.45, 0.55, 1.65, 1.6, 0.9, 0.6], { left: [3] }));
add(spacer());
add(tableCaption(3, "Drop Table of the Tailored 30-Ply Wall (Outer Half; the Mirror Layer Has the Same Extent)"));
add(table(DROPH, dropRows("c30"), DROPW));
add(spacer());
add(L.image(FIG("drops_c30"), 6.3));
add(figCaption(3, "Ply-Drop Layup Diagram and Critical Border Sketch of the Tailored 30-Ply Wall"));
add(L.image(FIG("iso_c30"), 6.2));
add(figCaption(3, "Three-Dimensional Ply Solution of the Tailored 30-Ply Wall"));
const k30 = c("c30", "reversed").crit.hashin;
add(P("Results.", `Table 3:4 listed the load factors for every load case. The lowest Hashin value was R = ${f(k30.R)} at x = ${f(k30.x, 0)} in and θ = ${f(k30.theta, 0)}° under −T (θ = 80° under +T), in the 26-ply wall just past the termination of layer 14 (Figure 3:5). There the side carried the full shear flow (N_{xy} = ${fc(Math.abs(k30.Nxy))} lb/in) together with N_{x} = ${fc(k30.Nx)} lb/in, and the check was again governed by shear in the outer 0/90 cloth (labeled warp tension by the fabric Hashin criterion). Maximum stress and maximum strain gave ${f(Rc("c30", "combined", "max_stress"))}, in cloth shear at the same station. Region A, the top quadrant at the root, reached ${f(regR("c30", 30, inTop))}, and region C, the 28-ply side at the root, reached ${f(regR("c30", 28))}. Buckling gave λ = ${f(c("c30", "reversed").buckling.smeared)} in the 26-ply region with both readings, because that region was uniform around the tube (Figure 3:6). The design weighed ${f(W("c30"), 3)} lb, ${f(W("c30_u") - W("c30"), 2)} lb (${f(100 * (1 - W("c30") / W("c30_u")), 1)}%) less than the uniform wall. The tip deflected ${f(c("c30", "combined").stiffness.tip, 3)} in and twisted ${f(c("c30", "combined").stiffness.twist, 2)}°. The rigid-clamp boundary layer gave an interlaminar-shear load factor of ${f(c("c30", "combined").clamp.R, 2)}.`));
add(tableCaption(3, "Load Factors of the Tailored 30-Ply Wall (Design Criteria: Hashin, Maximum Strain, Maximum Stress)"));
add(resultTable("c30", ALL));
add(spacer());
add(L.image(FIG("map_c30_reversed_hashin"), 6.2));
add(figCaption(3, "Strength Map of the Tailored 30-Ply Wall, Combined Case (−T), Hashin"));
add(L.image(FIG("buckling"), 6.3));
add(figCaption(3, "Buckling Load Factor along the Tube for the Tailored Designs"));
add(P("Tsai criteria.", `Under Tsai–Hill this wall reached only R = ${f(Rc("c30", "reversed", "tsai_hill"))} (and ${f(Rc("c30_u", "reversed", "tsai_hill"))} before the drops). It was not a Tsai design; the 36-ply wall of Section 3.3 met the Tsai criteria.`));

// ---------------- 3.3 36-ply
add(H2("3.3 Thirty-Six-Ply Solution (Tsai–Wu, Tsai–Hill)"));
add(P("Starting wall.", `The uniform wall ${stackStr(u36.regions[0].stack)} added one 0/90 cloth layer and one 45° cloth layer to each half of the 30-ply wall: ${f(u36.regions[0].h, 4)} in, family ${fam(u36.regions[0])}, ${f(W("c36_u"), 3)} lb. Tsai–Hill governed at R = ${f(Rc("c36_u", "reversed", "tsai_hill"))} on the side at θ = 270° under −T (fiber compression in the 45° cloth), and Tsai–Wu gave ${f(Rc("c36_u", "combined", "tsai_wu"))}. The extra cloth raised the buckling factor to ${f(c("c36_u", "combined").buckling.smeared)}.`));
add(P("Buildable family and ply extents.", "Because Tsai–Hill governed on the sides, where the shear flow did not decrease along the length, no ply could be terminated on the sides. The margin appeared only on the top and bottom quadrants away from the root, where the moment had fallen and the transverse shear flow was small. The four center tape plies (layers 17 and 18 with their mirrors 19 and 20) were therefore split into four pieces each: two side pieces that ran the full length, and top and bottom pieces that ended at 12 in. Table 3:5, Table 3:6, Figure 3:7, and Figure 3:8 gave the regions, the drop table, the critical border sketch, and the three-dimensional ply solution."));
add(tableCaption(3, "Regions and Local Laminates of the Tailored 36-Ply Wall"));
add(table(["Region", "Plies", "h (in)", "Where", "Local laminate (C = cloth)", "Family 0/±45/90 (%)", "Lowest R"], [
  ["A", "36", f(t36.regions[0].h, 4), "x 0–12 in, top and bottom quadrants", stackStr(t36.regions[0].stack), fam(t36.regions[0]), f(Math.min(regR("c36", 36, r => !sides(r) && r.x < 12.0001))), ],
  ["B", "36", f(t36.regions[0].h, 4), "Sides (45°–135°, 225°–315°), full length", stackStr(t36.regions[0].stack), fam(t36.regions[0]), f(regR("c36", 36, sides))],
  ["C", "32", f(t36.regions[4].h, 4), "x 12–36 in, top and bottom quadrants", stackStr(t36.regions[4].stack), fam(t36.regions[4]), f(regR("c36", 32))],
], [0.55, 0.45, 0.55, 1.65, 1.6, 0.9, 0.6], { left: [3] }));
add(spacer());
add(tableCaption(3, "Drop Table of the Tailored 36-Ply Wall (Outer Half; the Mirror Layer Has the Same Extent)"));
add(table(DROPH, dropRows("c36"), DROPW));
add(spacer());
add(L.image(FIG("drops_c36"), 6.3));
add(figCaption(3, "Ply-Drop Layup Diagram and Critical Border Sketch of the Tailored 36-Ply Wall"));
add(L.image(FIG("iso_c36"), 6.2));
add(figCaption(3, "Three-Dimensional Ply Solution of the Tailored 36-Ply Wall"));
add(P("Results.", `Table 3:7 listed the load factors. Tsai–Hill governed at R = ${f(Rc("c36", "reversed", "tsai_hill"))} on the 36-ply side at the 12 in station, essentially the value of the uniform wall, and Tsai–Wu gave ${f(Rc("c36", "combined", "tsai_wu"))}. The 32-ply quadrants reached ${f(regR("c36", 32))} (Figure 3:9). Buckling gave λ = ${f(c("c36", "reversed").buckling.smeared)} with the averaged wall and ${f(c("c36", "reversed").buckling.weakest)} with the weakest local wall, both far above 1.5. The drops saved ${f(W("c36_u") - W("c36"), 2)} lb (${f(100 * (1 - W("c36") / W("c36_u")), 1)}%), for a weight of ${f(W("c36"), 3)} lb. The modest saving followed directly from the local loads: under the Tsai criteria the shear-dominated sides set the wall over the whole length.`));
add(tableCaption(3, "Load Factors of the Tailored 36-Ply Wall (Design Criteria: Tsai–Wu, Tsai–Hill)"));
add(resultTable("c36", ALL));
add(spacer());
add(L.image(FIG("map_c36_reversed_tsai_hill"), 6.2));
add(figCaption(3, "Strength Map of the Tailored 36-Ply Wall, Combined Case (−T), Tsai–Hill"));

// ---------------- 3.4 comparison
add(H2("3.4 Each Load Alone on the Combined Designs, and Comparison"));
add(P("Individual loads on the combined designs.", `Tables 3:4 and 3:7 also gave each load alone on the two combined designs. No single load came close to failing either wall: the lowest design-family value under a single load was ${f(Math.min(...["torsion", "torsion_rev", "axial", "bending"].map(cs => minFam("c30", cs, HF))))} for the 30-ply design (maximum strain under bending, the tape transverse strain at the bottom of the root) and ${f(Math.min(...["torsion", "torsion_rev", "axial", "bending"].map(cs => minFam("c36", cs, TF))))} for the 36-ply design (Tsai–Hill under −T). Only the combination of shear flow and axial load brought the walls to R ≈ 1.5, which confirmed that the combined case, not any individual load, sized the tube.`));
add(tableCaption(3, "Comparison of the Combined-Case Designs"));
const cmpRow = (k, lab, famc) => [lab, String(RES[k].n_layers), f(W(k), 3), f(Math.min(minFam(k, "combined", famc), minFam(k, "reversed", famc))),
  f(Math.min(c(k, "combined").buckling.smeared, c(k, "reversed").buckling.smeared)), f(c(k, "combined").stiffness.tip, 3), f(c(k, "combined").stiffness.twist, 2), f(c(k, "combined").clamp.R, 2)];
add(table(["Design", "Plies at root", "Weight (lb)", "Lowest R, design criteria", "λ", "Tip (in)", "Twist (deg)", "Root clamp R"], [
  cmpRow("c30_u", "30-ply, uniform", HF), cmpRow("c30", "30-ply, tailored", HF), cmpRow("c36_u", "36-ply, uniform", TF), cmpRow("c36", "36-ply, tailored", TF),
], [1.35, 0.6, 0.7, 0.95, 0.55, 0.6, 0.7, 0.75]));
add(spacer());

// ============================================================ 4 Sensitivity, weight, manufacturing, cost
add(H1("4 Sensitivity, Weight, Manufacturing, and Cost"));
add(H2("4.1 Sensitivity"));
add(T("Table 4:1 gave the lowest design-criteria load factor and the averaged buckling factor of the three tailored designs when one input at a time was changed. Ply misalignment rotated every ply by the same angle. Load direction rotated the tip load about the tube axis, which was the same as rotating the drop pattern the other way. The geometry rows changed the cured ply thickness of both forms, the outer diameter, and the length."));
const SR = ["nominal", "plies rotated +3 deg", "plies rotated -3 deg", "plies rotated +5 deg", "plies rotated -5 deg", "tip load turned 10 deg (pattern rotated)", "tip load turned 20 deg", "ply thickness -5%", "ply thickness +5%", "OD 7.9 in", "L 38 in"];
const SL = { "nominal": "Nominal", "plies rotated +3 deg": "Plies rotated +3°", "plies rotated -3 deg": "Plies rotated −3°", "plies rotated +5 deg": "Plies rotated +5°", "plies rotated -5 deg": "Plies rotated −5°",
  "tip load turned 10 deg (pattern rotated)": "Tip load turned 10° about the axis", "tip load turned 20 deg": "Tip load turned 20° about the axis", "ply thickness -5%": "Cured ply thickness −5%", "ply thickness +5%": "Cured ply thickness +5%", "OD 7.9 in": "OD 7.9 in (−1.25%)", "L 38 in": "L 38 in (+5.6%)" };
const sgroup = r => r.startsWith("plies") ? "Misalignment" : r.startsWith("tip") ? "Load direction" : r === "nominal" ? "" : "Geometry";
add(tableCaption(4, "Sensitivity of the Tailored Designs (R: Lowest Design-Criteria Load Factor; λ: Averaged Buckling Factor)"));
add(table(["Group", "Change", "30-ply R", "30-ply λ", "36-ply R", "36-ply λ", "Bending R", "Bending λ"],
  SR.map(r => [sgroup(r), SL[r], f(SENS.c30[r].R), f(SENS.c30[r].b), f(SENS.c36[r].R), f(SENS.c36[r].b), f(SENS.bending[r].R), f(SENS.bending[r].b)]),
  [0.95, 1.9, 0.6, 0.6, 0.6, 0.6, 0.65, 0.6], { shadeRows: k => k === 0, left: [1] }));
add(spacer());
const dm = (k, r) => f(100 * (SENS[k][r].R / SENS[k].nominal.R - 1), 0);
add(P("Load misalignment.", `The 30-ply design was very sensitive to ply misalignment: a 3° rotation of the layup lowered R by ${dm("c30", "plies rotated +3 deg").replace("-", "")}% and a 5° rotation by ${dm("c30", "plies rotated +5 deg").replace("-", "")}%. Its governing plies were 0/90 cloth plies loaded mainly in shear, and a small rotation turned part of the large shear flow into direct fiber stress in the same check. The 36-ply design lost ${dm("c36", "plies rotated +3 deg").replace("-", "")}% at +3° and ${dm("c36", "plies rotated +5 deg").replace("-", "")}% at +5°, and the bending design gained, because its governing tape plies were loaded in direct stress. Turning the tip load about the axis hardly mattered: the 30-ply design was governed in a region that was uniform around the tube, and the bands of the other two designs were wide enough (±45° and ±60°) to absorb a 20° rotation with about 1% loss. A layup angle tolerance of ±2° or better was therefore needed for the 30-ply design, or a larger margin.`));
add(P("Nominal geometry.", `A 5% thinner cured ply lowered R by about 5% and the averaged buckling factor by about 11% (to ${f(SENS.c30["ply thickness -5%"].b)} for the 30-ply design and ${f(SENS.bending["ply thickness -5%"].b)} for the bending design), because buckling scaled with a higher power of the thickness than strength did. The thin-cure case would put both of those designs below λ = 1.5, so the cured ply thickness had to be held to nominal or the buckling margin increased. An outer diameter 0.1 in smaller cost 2% to 3% in R, and a 2 in longer tube cost 3% to 5% in λ through the torsional buckling formula's L^{−1/2}.`));
add(P("Boundary conditions.", "Beam theory assumed that plane sections stayed plane, which did not hold at a rigid root. A laminated-shell finite element model of the uniform 30-ply tube (48 × 36 elements, residual stress included) run earlier in this project matched the beam-theory tip deflection (0.3452 in) and twist (4.451° against 4.431°). Beyond 3 in from the root it gave Hashin R = 1.502 and maximum strain R = 1.507 against beam-theory values of 1.581 and 1.632 at the same station, about 5% to 8% lower. At the clamped edge itself it gave Hashin R = 1.245, in tape matrix tension, from the local bending of the boundary layer. The interlaminar shear of the same boundary layer stayed low (R = 7.2 to 7.9). The root fitting therefore needed to relieve the clamp, for example with a tapered root pad-up of cloth plies or a fitting that introduced the load gradually, and the tailored designs should be confirmed with a shell model before release. The buckling formulas assumed simply supported ends; the rigid root raised the true buckling load slightly, so the buckling values were conservative in that respect."));

add(H2("4.2 Weight"));
add(tableCaption(4, "Weight Summary"));
add(table(["Design", "Plies", "Weight (lb)", "Change from uniform", "Tape area (ft^{2})", "Cloth area (ft^{2})", "Ply pieces"], [
  ["Torsion only", "22", f(W("torsion"), 3), "—", f(EXTRA.torsion.tape_ft2, 1), f(EXTRA.torsion.cloth_ft2, 1), String(EXTRA.torsion.pieces)],
  ["Axial only", "6", f(W("axial"), 3), "—", f(EXTRA.axial.tape_ft2, 1), f(EXTRA.axial.cloth_ft2, 1), String(EXTRA.axial.pieces)],
  ["Bending, uniform", "20", f(W("bending_u"), 3), "—", f(EXTRA.bending_u.tape_ft2, 1), f(EXTRA.bending_u.cloth_ft2, 1), String(EXTRA.bending_u.pieces)],
  ["Bending, tailored", "20–14", f(W("bending"), 3), `${f(100 * (W("bending") / W("bending_u") - 1), 1)}%`, f(EXTRA.bending.tape_ft2, 1), f(EXTRA.bending.cloth_ft2, 1), String(EXTRA.bending.pieces)],
  ["Combined, 30-ply uniform", "30", f(W("c30_u"), 3), "—", f(EXTRA.c30_u.tape_ft2, 1), f(EXTRA.c30_u.cloth_ft2, 1), String(EXTRA.c30_u.pieces)],
  ["Combined, 30-ply tailored", "30–26", f(W("c30"), 3), `${f(100 * (W("c30") / W("c30_u") - 1), 1)}%`, f(EXTRA.c30.tape_ft2, 1), f(EXTRA.c30.cloth_ft2, 1), String(EXTRA.c30.pieces)],
  ["Combined, 36-ply uniform", "36", f(W("c36_u"), 3), "—", f(EXTRA.c36_u.tape_ft2, 1), f(EXTRA.c36_u.cloth_ft2, 1), String(EXTRA.c36_u.pieces)],
  ["Combined, 36-ply tailored", "36–32", f(W("c36"), 3), `${f(100 * (W("c36") / W("c36_u") - 1), 1)}%`, f(EXTRA.c36.tape_ft2, 1), f(EXTRA.c36.cloth_ft2, 1), String(EXTRA.c36.pieces)],
], [1.8, 0.6, 0.75, 0.9, 0.85, 0.85, 0.75]));
add(spacer());
add(T(`The weights were laminate weights of the 36 in tube (ply areas at each ply's own radius times thickness and density), without the root fitting. The criterion choice was the largest weight driver: the Tsai design weighed ${f(100 * (W("c36") / W("c30") - 1), 0)}% more than the 30-ply design. Tailoring saved 14% where the loads varied strongly (bending), 7% for the combined 30-ply wall, and 3% for the 36-ply wall, whose governing shear flow did not vary along the length.`));

add(H2("4.3 Manufacturing"));
add(P("Process.", "The tube would be laid up by hand on a steel or aluminum mandrel, the 0° tape as strips cut to the drop-table lengths and the cloth as wraps, then vacuum bagged and autoclave cured at 350 °F and 85 to 100 psi, which was the cure the material properties assumed. Filament winding was not suitable, because it could not place 0° fibers. The 0/90 cloth on the outer surface gave a durable, damage-tolerant skin that was also easy to machine at the root."));
add(P("Ply drops.", "Every drop in the three tailored designs was internal and covered by continuous cloth and tape, and every drop was a symmetric pair about the mid-plane, so each region stayed symmetric and balanced and the cured tube would not warp. Each termination removed 0.0104 in (two tape plies), and the stations were at least 6 in apart, so the usual guidance of a 20:1 taper (about 0.1 in per ply) and staggered terminations was easily met. The analysis held the outer diameter fixed; with a mandrel the inner surface was fixed instead, and the outer surface would step in by about 0.01 in at each drop, which a caul plate or a smoothing cloth ply would cover."));
add(P("Ply pieces.", "The band pieces of the tailored walls (the bending pad, layer 15 of the 30-ply wall, and the split center layers of the 36-ply wall) were plain rectangles whose flat-pattern sizes were listed in the drop tables. They should be kitted, labeled by layer and piece, and located on the mandrel with a laser projector or with index marks at θ = 45°, 135°, 225°, and 315°. Butt splices between pieces of one layer belonged on the side quadrant lines and should be staggered from layer to layer."));
add(P("Inspection.", "Ultrasonic C-scan of the drop stations and of the root region was recommended, because porosity collected in the resin pockets at ply terminations and the root carried the highest interlaminar shear."));

add(H2("4.4 Cost Drivers"));
add(bullet("**Labor:** hand layup time scaled with the number of plies and pieces to place and inspect. The tailored 30-ply wall added two pieces to the uniform wall's 30, and the 36-ply wall added 12; the uniform walls needed no cutting beyond full wraps."));
add(bullet("**Material:** the laminate weights ranged from 9.1 lb to 12.0 lb for the combined designs. Woven cloth cost more per pound than tape and the combined designs used 86 to 122 ft^{2} of it, so the 36-ply wall cost more in both material and labor."));
add(bullet("**Tooling and cure:** one mandrel and one autoclave cycle served every design; tailoring changed neither."));
add(bullet("**Quality:** each ply termination was an inspection item and a potential delamination site, so the number of drop stations (two in each tailored design) was itself a cost and risk driver."));
add(bullet("**Criterion and margin:** the choice of failure criterion moved the weight by about 29% (Section 4.2), far more than any tailoring, so settling the criterion with the customer was the single largest cost decision."));

require("./report4.js");
