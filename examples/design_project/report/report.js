// Design-project final report (AE 521 report format) -> Design_Project_Report.docx
const fs = require("fs");
process.chdir(__dirname);
const L = require("./rep_lib.js");
const { d, R, rich, P, T, H1, H1np, H2, H3, bullet, numbered, EQ, tableCaption, figCaption, nextTab, nextFig, table, spacer,
        image, f, fc, sci, FONT, noBorders } = L;
const { Document, Packer, Paragraph, TextRun, AlignmentType, HeadingLevel, Footer, PageNumber, NumberFormat,
        TableOfContents, StyleLevel, LevelFormat, PageBreak, Table, TableRow, TableCell, WidthType, BorderStyle,
        ShadingType, VerticalAlign, SectionType } = d;

const RES = JSON.parse(fs.readFileSync("results.json"));
const SENS = JSON.parse(fs.readFileSync("sens.json"));
const EXTRA = JSON.parse(fs.readFileSync("extra.json"));
const TH = JSON.parse(fs.readFileSync("tailored_hand.json"));
const MC = JSON.parse(fs.readFileSync("matlab_check.json"));
const FIG = n => `fig/${n}.png`;
const CR = ["max_stress", "max_strain", "tsai_hill", "tsai_wu", "hashin"];
const CRL = { max_stress: "Max stress", max_strain: "Max strain", tsai_hill: "Tsai–Hill", tsai_wu: "Tsai–Wu", hashin: "Hashin" };
const CASEL = { torsion: "Torsion (+T)", torsion_rev: "Torsion (−T)", axial: "Axial", bending: "Bending", combined: "Combined (+T)", reversed: "Combined (−T)" };
const MODEL = { FT: "fiber (warp) tension", FC: "fiber (warp) compression", MT: "matrix (fill) tension", MC: "matrix (fill) compression", S: "shear" };
const c = (k, cs) => RES[k].cases[cs];
const Rc = (k, cs, cr) => c(k, cs).crit[cr].R;
const minFam = (k, cs, fam) => Math.min(...fam.map(cr => Rc(k, cs, cr)));
const HF = ["hashin", "max_strain", "max_stress"], TF = ["tsai_wu", "tsai_hill"];
const W = k => RES[k].weight;
const rad = k => 4 - RES[k].regions[0].h / 2;      // regions sorted by plies: first is the thickest

// running loads of a uniform wall at the root
const runL = h => { const r = 4 - h / 2; return { r, Nxy_T: 275000 / (2 * Math.PI * r * r), Nx_P: 65000 / (2 * Math.PI * r),
  Nx_M: 8000 * 36 / (Math.PI * r * r), Nxy_V: 8000 / (Math.PI * r) }; };
const L30 = runL(0.191), L22 = runL(RES.torsion.regions[0].h), L6 = runL(RES.axial.regions[0].h), L20 = runL(RES.bending_u.regions[0].h);

const body = [];
const add = (...xs) => xs.forEach(x => Array.isArray(x) ? body.push(...x) : body.push(x));

// ============================================================ 1 Requirements, materials, approach
add(H1np("1 Design Requirements, Material Properties, and Method"));
add(T("The design project asked for the lightest buildable AS4/3501-6 composite tube that carried a fully reversible torque, an axial load, and a transverse tip load, first one at a time and then all together. This report presented the ply solution for each independent load case and for the combined case, including the region family, the buildable family, the stacking sequence by region, the ply extents and ply geometry (drop table), the critical border sketch, and the three-dimensional ply solution. It closed with the sensitivity of the combined design to load misalignment, nominal geometry, and boundary conditions, and with the weight, manufacturing, and cost drivers."));
add(T("Every design in this report was checked with two independent implementations of the same method: the author's composite analysis software (Crago's CLA, whose ply-drop tool drew the ply shapes on a flattened drawing of the tube) and a stand-alone MATLAB code written for this project (Appendix B). The two agreed to six or seven significant figures for every design, load case, and criterion (Section 1.5)."));

add(H2("1.1 Design Requirements"));
add(P("Geometry and loads.", "The tube was a cantilever 36 in long with an 8 in outer diameter, rigidly held at the root (x = 0). Three loads acted at the tip: a torque of 275,000 in-lb that was fully reversible, an axial tension of 65,000 lb, and a transverse load of 8,000 lb acting downward. The design sheet required each load to be analyzed alone and then all three combined. Because the torque reversed, the combined case was analyzed with both +T and −T, and the torsion case with both signs. Table 1:1 summarized the requirements."));
add(tableCaption(1, "Design Requirements (Design Project Sheet, Ref. 1)"));
add(table(["Item", "Requirement"], [
  ["Component", "Cantilever tube, OD = 8.0 in, L = 36.0 in, rigid root"],
  ["Material", "AS4/3501-6 carbon/epoxy, unidirectional tape and woven cloth, 350 °F cure"],
  ["Environment", "Room temperature, dry (RTD)"],
  ["Load case 1", "Torsion, T = 275,000 in-lb, fully reversible"],
  ["Load case 2", "Axial, P = 65,000 lb (tension)"],
  ["Load case 3", "Bending, tip load V = 8,000 lb downward (root moment 288,000 in-lb)"],
  ["Load case 4", "All three loads combined (analyzed with +T and −T)"],
  ["Each load case", "3-D ply solution: region family from local loads, buildable family, stacking sequence by region, ply extensions and ply geometry; component weight; expected manufacturing; recommendations"],
  ["Combined case", "Region boundaries and local laminates"],
  ["Report", "Drop table, 3-D ply solution, critical border sketch; sensitivity to load misalignment, nominal geometry and boundary conditions; weight, manufacturing and cost drivers"],
], [1.5, 5.0], { left: [1] }));
add(spacer());

add(H2("1.2 Material Properties at Room Temperature, Dry"));
add(P("Lamina properties.", "Table 1:2 listed the lamina properties used throughout. The stiffness, strength, and strain allowables of both forms came from the design sheet at room temperature, dry; no hot-wet knockdown applied because the environment was dry and at room temperature. The sheet listed a compression modulus E_{1c} = 17.6 Msi for the tape; classical lamination theory used the tension modulus E_{1} = 18.7 Msi, and the strain allowables already reflected the compression behavior. The sheet gave the in-plane shear strength as τ_{12} = G_{12}γ_{12}, so S = 19.55 ksi for the tape and 13.44 ksi for the cloth."));
add(P("Values not on the sheet.", "The sheet did not give the cloth ply thickness, the coefficients of thermal expansion, or the density. The cloth ply thickness was taken as 0.0077 in (Hexcel 3501-6 data for AS4 plain weave, Ref. 8), the tape CTEs as 0.4 and 15 µε/°F from the course homework, the cloth CTE as 1.17 µε/°F, and the density as 0.0578 lb/in^{3} for both forms (typical standard-modulus carbon/epoxy values, Ref. 9). Section 4.1 showed how a thinner cured cloth ply changed the results."));
add(P("Environment and residual stress.", "The plies were cured at 350 °F and used at 70 °F, so every analysis held a cure residual stress from ΔT = 70 − 350 = −280 °F fixed while it scaled the mechanical load. In a wall that mixed 0° tape with 0/90 cloth, the cloth's fill fibers resisted the tape's large transverse contraction, which left the tape in transverse tension of about 6.2 ksi before any load was applied (Appendix A). This residual stress was the reason the maximum-strain check of the tape governed several walls in this report. Moisture was not included (dry)."));
add(tableCaption(1, "AS4/3501-6 Lamina Properties, Room Temperature, Dry"));
add(table(["Property", "Tape (UD)", "Cloth (plain weave)", "Source"], [
  ["E_{1} / E_{2} (Msi)", "18.7 / 1.9", "10.2 / 10.2", "Sheet"],
  ["G_{12} (Msi) / ν_{12}", "0.85 / 0.30", "0.80 / 0.06", "Sheet"],
  ["X_{t} / X_{c} (ksi)", "274.0 / 279.6", "112.0 / 82.0", "Sheet"],
  ["Y_{t} / Y_{c} (ksi)", "9.5 / 38.9", "112.0 / 82.0", "Sheet"],
  ["S (ksi)", "19.55", "13.44", "Sheet (G_{12}γ_{12})"],
  ["ε_{1t} / ε_{1c}", "0.0098 / 0.0113", "0.0122 / 0.00975", "Sheet"],
  ["ε_{2t} / ε_{2c}", "0.00453 / 0.0113", "0.0122 / 0.00975", "Sheet"],
  ["γ_{12u}", "0.023", "0.0168", "Sheet"],
  ["Ply thickness (in)", "0.0052", "0.0077", "Sheet / Ref. 8"],
  ["α_{1} / α_{2} (µε/°F)", "0.4 / 15", "1.17 / 1.17", "Course HW / Ref. 9"],
  ["Density (lb/in^{3})", "0.0578", "0.0578", "Ref. 9"],
  ["ΔT, cure to service (°F)", "−280", "−280", "350 °F cure, 70 °F use"],
], [1.8, 1.5, 1.6, 1.6]));
add(spacer());

add(H2("1.3 Design Criteria"));
add(P("Strength.", "The first-ply failure load factor R was the factor on the applied loads at which the first ply reached its failure criterion, with the residual stress held fixed: σ(R) = σ_{res} + Rσ_{mech}. Every design required R ≥ 1.5 everywhere on the tube, which was equivalent to an ultimate factor of safety of 1.5 on the specified loads. Five criteria were evaluated at every point: maximum stress, maximum strain, Tsai–Hill, Tsai–Wu (F_{12}* = −0.5), and Hashin. The cloth used the fabric form of Hashin (Matzenmiller, Lubliner, and Taylor, Ref. 5), which treated warp and fill as fiber directions, each with a tension check (σ/X)^{2} + (τ/S)^{2} and a compression check (σ/X)^{2}."));
add(P("Two criterion families.", "The interactive Tsai criteria applied the tape's transverse interaction to the cloth and were far more conservative for the cloth plies than the mode-based criteria. A 30-ply wall met R ≥ 1.5 under Hashin, maximum strain, and maximum stress but reached only R = 1.04 under Tsai–Hill. A wall sized to the Tsai criteria needed 36 plies. Both were reported, as agreed for this project: the 30-ply wall under Hashin, maximum strain, and maximum stress, and the 36-ply wall under Tsai–Wu and Tsai–Hill."));
add(P("Stability, stiffness, and the root.", "The buckling load factor λ was required to be at least 1.5. There was no stiffness requirement on the sheet, so the tip deflection and twist were reported only. The rigid-clamp boundary layer at the root was checked for interlaminar shear."));
add(tableCaption(1, "Design Criteria and Analysis Assumptions"));
add(table(["Item", "Value or method"], [
  ["Strength", "First-ply failure, R ≥ 1.5 at every point, residual stress from ΔT = −280 °F held fixed"],
  ["Criteria, 30-ply family", "Hashin (fabric form for cloth), maximum strain, maximum stress"],
  ["Criteria, 36-ply family", "Tsai–Wu (F_{12}* = −0.5), Tsai–Hill"],
  ["Buckling", "λ ≥ 1.5: Donnell axial with NASA SP-8007 knockdowns, SP-8007 torsion (γ = 0.67), interaction R_{c} + R_{s}^{2} = 1"],
  ["Running loads", "Thin-walled beam theory with a wall that varies around and along the tube (Section 1.4)"],
  ["Root", "Rigid clamp: boundary-layer edge shear and interlaminar shear τ_{xz} ≤ S_{12}"],
  ["Wall symmetry", "Symmetric and balanced in every region; every drop is a symmetric pair about the mid-plane"],
  ["Not modeled", "Resin pockets and interlaminar stresses at the ply terminations, the root fitting, moisture"],
], [1.7, 4.8], { left: [1] }));
add(spacer());

add(H2("1.4 Analysis Method"));
add(P("Coordinates.", "Figure 1:1 defined the coordinates. The station x ran from the root (x = 0) to the tip (x = 36 in), and the angle θ was measured around the tube from the top, counterclockwise looking at the tip. The downward tip load put the top (θ = 0) in tension and the bottom (θ = 180°) in compression. Ply 1 was the outer surface, and the inner half of each wall mirrored the outer half."));
add(image(FIG("geometry"), 6.3));
add(figCaption(1, "Tube Geometry, Loads, and Coordinates"));
add(P("Running loads in a uniform wall.", "For a wall that was the same everywhere, thin-walled beam theory gave the axial and shear running loads at station x as functions of θ, with the mid-surface radius r = OD/2 − h/2 and the moment M(x) = V(L − x):"));
add(EQ("N_{x}(θ) = P/(2πr) + M cos θ/(πr^{2}),     N_{xy}(θ) = T/(2πr^{2}) + V sin θ/(πr)", 1));
add(T(`Figure 1:2 plotted these loads at the root of the 30-ply wall (r = ${f(L30.r, 4)} in). Torsion produced a uniform shear flow of ${fc(L30.Nxy_T, 0)} lb/in. The axial load produced a uniform ${fc(L30.Nx_P, 0)} lb/in. Bending produced ±${fc(L30.Nx_M, 0)} lb/in at the top and bottom of the root, falling linearly to zero at the tip, and a transverse shear flow of ±${fc(L30.Nxy_V, 0)} lb/in that peaked at the sides (θ = 90° and 270°) and was the same at every station. The torsion and transverse shear flows added on one side of the tube and subtracted on the other, and the side on which they added changed when the torque reversed.`));
add(image(FIG("running_loads"), 6.3));
add(figCaption(1, "Running Loads at the Root, 30-Ply Wall"));
add(P("Running loads in a tailored wall.", "Once plies were dropped, the wall changed around the circumference and along the length, and a stiffer region attracted more load. The ply map in both the software and the MATLAB code treated each ply as a rectangle on the flattened tube (x_{0} ≤ x < x_{1}, θ_{0} ≤ θ < θ_{1}); the local laminate at any point was the set of plies that covered it. With k = 1/a_{11} the axial membrane stiffness of the local laminate and z = r cos θ, the section was solved from"));
add(EQ("[K_{0}  K_{1}; K_{1}  K_{2}] {ε_{0}; κ} = {P; M},   K_{n} = ∮ k z^{n} ds,   N_{x}(θ) = k(θ)[ε_{0} + κ z(θ)]", 2));
add(EQ("N_{xy}(θ) = T/(2A_{m}) + V q(θ),   q(θ) = q_{0} − ∫ k (dε_{0} + dκ z) ds,   {dε_{0}; dκ} = K^{−1}{0; −1}", 3));
add(T("where A_{m} was the area enclosed by the mid-line (Bredt) and q_{0} made the transverse shear flow carry no torque about the axis, because the tip load acted through it. For a uniform wall, Equations 2 and 3 reduced exactly to Equation 1, which both codes confirmed to machine precision."));
add(P("Strength map.", "At every station (13 evenly spaced stations plus both sides of every ply termination) and every 5° around the tube, the local laminate was loaded with (N_{x}, 0, N_{xy}) and its first-ply failure load factor was found for each criterion. The lowest value over the tube was the design R, and the map of R over the flattened tube showed where the wall had margin to remove plies."));
add(P("Buckling.", "Buckling at each station was computed with the orthotropic hand method: the Donnell axial buckling load minimized over axial and circumferential wave numbers, the NASA SP-8007 knockdowns (γ_{axial}, γ_{bending}), the SP-8007 moderate-length torsion formula with γ_{t} = 0.67, and the interaction R_{c} + R_{s}^{2} = 1 with the largest shear on the tube (Ref. 6). A tailored wall was read two ways at every station, each treating the station's wall as a uniform tube over the full length. The first used the wall's [A], [D] and thickness averaged around the circumference (an equivalent orthotropic tube), which was the design value. The second used the weakest local laminate as if it covered the whole tube, a lower bound for a partial drop."));
add(P("Root boundary layer.", "Far from the root the wall changed radius by w = ε_{y}r under load, which the rigid clamp prevented. The resulting bending boundary layer decayed over a length π/β with β^{4} = 1/(4r^{2}D_{11}a_{22}), and its edge shear Q_{x0} = 4β^{3}D_{11}|w| drove an interlaminar shear stress τ_{xz} that was checked against S_{12} of each ply."));

add(H2("1.5 Software, MATLAB Code, and Verification"));
add(P("Ply-drop tool.", "The software's ply-drop tool drew the tube as a flattened rectangle (x along the length, θ around), with the strength map of the selected load case and criterion behind it. Each ply that did not cover the whole tube was drawn as a rectangle that could be dragged to new ends; the map, the buckling factor, and the weight updated after every change. The designs in this report were computed with the tool's own engine and saved as files that open in the tool (Appendix B), where every ply outline can be inspected and moved."));
add(P("MATLAB code.", "The MATLAB code (Appendix B) re-implemented the same method from the equations: lamina and laminate stiffness, the residual stress, the five criteria and the load factor with the residual held fixed, the ply map, the tailored section of Equations 2 and 3, buckling, the root clamp, stiffness, and weight, with the flattened maps and ply-drop diagrams as figures. It ran in MATLAB and in GNU Octave."));
add(P("Verification.", `Table 1:4 compared the MATLAB code with the software for every design in this report. The ${MC.n_R} strength checks (every design, load case, and criterion) agreed to a largest relative difference of ${(MC.max_R * 1e6).toFixed(2)} × 10^{−6}, and every critical location agreed except in the uniform walls under axial load alone, where R was the same all around the tube and the two codes reported different but equivalent points. The remaining difference came from the software's search for R, which stopped at a relative precision of about 10^{−7}. Earlier in the project the uniform 30-ply wall was also checked by hand (Appendix A) and with a laminated-shell finite element model of the tube, which agreed with beam theory away from the root (Section 4.1).`));
add(tableCaption(1, "MATLAB Code versus Software, All Designs and Load Cases"));
const oth = MC.other || {};
add(table(["Quantity", "Comparisons", "Largest relative difference"], [
  ["Load factor R (5 criteria)", String(MC.n_R), sci(MC.max_R)],
  ["Critical x and θ", String(MC.n_R), "identical (equal-R ties aside)"],
  ["Buckling factor, both readings", String(MC.n_other || 0), oth.buckling_smeared != null ? sci(Math.max(oth.buckling_smeared, oth.buckling_weakest)) : "—"],
  ["Tip deflection, twist, stretch", String(MC.n_other || 0), oth.tip_in != null ? sci(Math.max(oth.tip_in, oth.twist_deg, oth.stretch_in || 0)) : "—"],
  ["Weight", String(Object.keys(RES).length), oth.weight_lb != null ? sci(oth.weight_lb) : "—"],
  ["Root clamp load factor", String(MC.n_other || 0), oth.clamp_R != null ? sci(oth.clamp_R) : "—"],
], [2.6, 1.4, 2.5]));
add(spacer());

module.exports = { body, add, RES, SENS, EXTRA, TH, MC, FIG, CR, CRL, CASEL, MODEL, c, Rc, minFam, HF, TF, W, rad, L30, L22, L6, L20, runL };
if (require.main === module) require("./report2.js");
