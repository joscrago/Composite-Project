// Chapter 5, references, appendices, front matter and assembly
const fs = require("fs");
const path = require("path");
const L = require("./rep_lib.js");
const { d, R, rich, P, T, H1, H1np, H2, bullet, numbered, EQ, tableCaption, figCaption, table, spacer, image, f, fc, sci, FONT, noBorders } = L;
const M = require("./report.js");
const { body, add, RES, TH, MC, CR, CRL, c, Rc, minFam, HF, TF, W } = M;
const { Document, Packer, Paragraph, TextRun, AlignmentType, HeadingLevel, Footer, PageNumber, NumberFormat, TableOfContents,
        StyleLevel, LevelFormat, PageBreak, Table, TableRow, TableCell, WidthType, BorderStyle, ShadingType, VerticalAlign } = d;
// title-page details: author.local.json (not committed; the repository is public) overrides these
const AUTHOR = Object.assign({ name: "Joshua Crago", aiaa_id: "________", student_id: "________",
  school: "University of Kansas, School of Engineering", instructor: "Richard Hale", date: "10 December 2026" },
  fs.existsSync(path.join(__dirname, "author.local.json")) ? JSON.parse(fs.readFileSync(path.join(__dirname, "author.local.json"))) : {});
const stackStr = st => "[" + st.map(([lab, n]) => lab + (n > 1 ? `_{${n}}` : "")).join("/") + "]_{s}";

// ============================================================ 5 Conclusions
add(H1("5 Conclusions and Recommendations"));
add(H2("5.1 Conclusions"));
[
  `The torsion-only wall needed 22 plies (${f(W("torsion"), 2)} lb) and was governed by torsional buckling (λ = ${f(c("torsion", "torsion").buckling.smeared)}). Its shear flow was the same everywhere, so it was a single region.`,
  `The axial-only wall needed only 6 plies (${f(W("axial"), 2)} lb, R = ${f(Rc("axial", "axial", "max_strain"))}); a real part would be set by minimum gauge rather than strength.`,
  `Bending was the only independent case whose local loads varied along and around the tube. Terminating three tape layers (a top and bottom root pad to 6 in and full drops at 15 and 24 in) saved ${f(100 * (1 - W("bending") / W("bending_u")), 0)}% of the uniform wall's weight (${f(W("bending"), 2)} lb against ${f(W("bending_u"), 2)} lb) with R = ${f(Rc("bending", "bending", "max_strain"))}; buckling set the drop stations.`,
  `The combined case sized the tube. The tailored 30-ply wall (30 plies on the top and bottom quadrants to 12 in, 28 plies to 21 in, 26 plies to the tip) met R ≥ 1.5 under Hashin (${f(Rc("c30", "reversed", "hashin"))}), maximum strain and maximum stress (${f(Rc("c30", "combined", "max_strain"))}) with λ = ${f(c("c30", "reversed").buckling.smeared)}, and weighed ${f(W("c30"), 2)} lb, ${f(100 * (1 - W("c30") / W("c30_u")), 1)}% less than the uniform wall.`,
  `The tailored 36-ply wall met R ≥ 1.5 under Tsai–Hill (${f(Rc("c36", "reversed", "tsai_hill"))}) and Tsai–Wu (${f(Rc("c36", "combined", "tsai_wu"))}) and weighed ${f(W("c36"), 2)} lb. The shear-dominated sides governed it over the whole length, so tailoring saved only ${f(100 * (1 - W("c36") / W("c36_u")), 1)}%.`,
  `The choice of failure criterion for the cloth changed the weight by about ${f(100 * (W("c36") / W("c30") - 1), 0)}%, more than any tailoring.`,
  `The 30-ply design was sensitive to ply misalignment (−16% in R at 3°) and both the 30-ply and bending designs to a thinner cured ply (buckling −11% for −5% thickness).`,
  `The MATLAB code reproduced the software for every design, load case and criterion to a largest relative difference of ${sci(MC.max_R)} in R and about 3 × 10^{−10} in buckling, stiffness and weight.`,
].forEach(s => add(bullet(s)));
add(H2("5.2 Recommendations"));
[
  "Settle the failure criterion for the woven cloth with the instructor or customer first; it decides between the 30-ply and 36-ply walls.",
  "Hold the layup angle to ±2° or better and the cured ply thickness to nominal for the 30-ply design, or add one 0/90 cloth layer per half to restore the buckling and misalignment margins.",
  "Design the root fitting to relieve the rigid-clamp boundary layer (tapered cloth pad-up or gradual load introduction), and confirm the tailored designs with a laminated-shell model and a linear and nonlinear buckling analysis of the tailored shell.",
  "Keep every drop internal, symmetric, and at least 6 in from the next, with butt splices on the quadrant lines; C-scan the drop stations and the root.",
  "In a further revision, allow polygonal (tapered) ply edges in the ply-drop tool, so band pieces can follow the cos θ shape of the bending load instead of a step at ±45°.",
].forEach(s => add(bullet(s)));
add(H2("5.3 Master Design Summary"));
add(tableCaption(5, "Master Design Summary"));
const ms = (k, famc) => Math.min(minFam(k, "combined", famc), minFam(k, "reversed", famc));
add(table(["Item", "30-ply design (Hashin family)", "36-ply design (Tsai criteria)"], [
  ["Design criteria", "Hashin, maximum strain, maximum stress", "Tsai–Wu, Tsai–Hill"],
  ["Root laminate", stackStr(RES.c30.regions[0].stack), stackStr(RES.c36.regions[0].stack)],
  ["Regions", "30 (top/bottom quadrants, x 0–12 in), 28 (sides x 0–12 in; all around 12–21 in), 26 (21–36 in)", "36 (sides full length; top/bottom x 0–12 in), 32 (top/bottom quadrants, 12–36 in)"],
  ["Drops", "Layer 15/16 on quadrants to 12 in; layer 14/17 to 21 in", "Layers 17–20 on top/bottom quadrants end at 12 in"],
  ["Root thickness (in)", f(RES.c30.regions[0].h, 4), f(RES.c36.regions[0].h, 4)],
  ["Weight (lb)", f(W("c30"), 3), f(W("c36"), 3)],
  ["Lowest R, design criteria (combined ±T)", f(ms("c30", HF)), f(ms("c36", TF))],
  ["Buckling λ (averaged / weakest wall)", `${f(c("c30", "reversed").buckling.smeared)} / ${f(c("c30", "reversed").buckling.weakest)}`, `${f(c("c36", "reversed").buckling.smeared)} / ${f(c("c36", "reversed").buckling.weakest)}`],
  ["Tip deflection (in) / twist (deg)", `${f(c("c30", "combined").stiffness.tip, 3)} / ${f(c("c30", "combined").stiffness.twist, 2)}`, `${f(c("c36", "combined").stiffness.tip, 3)} / ${f(c("c36", "combined").stiffness.twist, 2)}`],
  ["Root clamp, interlaminar R", f(c("c30", "combined").clamp.R, 2), f(c("c36", "combined").clamp.R, 2)],
  ["Ply pieces (full stack)", String(RES.c30.n_entries), String(RES.c36.n_entries)],
  ["Independent cases", `Torsion 22 plies (${f(W("torsion"), 2)} lb); axial 6 plies (${f(W("axial"), 2)} lb); bending 20–14 plies (${f(W("bending"), 2)} lb)`, "—"],
], [2.0, 2.3, 2.2], { align: [AlignmentType.LEFT, AlignmentType.CENTER, AlignmentType.CENTER] }));
add(spacer());

// ============================================================ References
add(H1("References"));
[
  "Hale, R., Composite Structures Design Project: AS4/3501-6 Cantilever Tube under Torsion, Axial and Bending Loads (design sheet), University of Kansas, Lawrence, KS, Fall 2026.",
  "Hale, R., Course notes: Laminate Macromechanics, Failure Criteria, Global Laminate Design, Interlaminar Stresses, and Joints, University of Kansas, Lawrence, KS, 2026.",
  "Jones, R. M., Mechanics of Composite Materials, 2nd ed., Taylor & Francis, Philadelphia, PA, 1999.",
  "Hashin, Z., “Failure Criteria for Unidirectional Fiber Composites,” Journal of Applied Mechanics, Vol. 47, No. 2, 1980, pp. 329–334.",
  "Matzenmiller, A., Lubliner, J., and Taylor, R. L., “A Constitutive Model for Anisotropic Damage in Fiber-Composites,” Mechanics of Materials, Vol. 20, No. 2, 1995, pp. 125–152.",
  "Seide, P., Weingarten, V. I., and Peterson, J. P., Buckling of Thin-Walled Circular Cylinders, NASA SP-8007, revised 1968.",
  "Tsai, S. W., and Wu, E. M., “A General Theory of Strength for Anisotropic Materials,” Journal of Composite Materials, Vol. 5, No. 1, 1971, pp. 58–80.",
  "Hexcel Corporation, HexPly 3501-6 Epoxy Matrix Product Data Sheet, Stamford, CT.",
  "ACP Composites, Mechanical Properties of Carbon Fiber Composite Materials (reference table), Livermore, CA.",
  "Composite Materials Handbook (CMH-17), Vol. 3: Polymer Matrix Composites, Materials Usage, Design, and Analysis, SAE International, 2012.",
  "Megson, T. H. G., Aircraft Structures for Engineering Students, 6th ed., Butterworth-Heinemann, Oxford, 2017.",
  "Crago, J., Crago’s CLA (Composite Layer Analysis) software, version on branch hybrid-tube, github.com/joscrago/Composite-Project, 2026.",
].forEach((s, i) => add(new Paragraph({ children: [R(`${i + 1}.  `), ...rich(s)], indent: { left: 540, hanging: 540 }, spacing: { after: 100 } })));

// ============================================================ Appendix A
const appA = [];
const A = (...xs) => xs.forEach(x => appA.push(x));
A(H1np("Appendix A: Hand Calculations"));
A(T("These steps reproduced the software's numbers for the uniform 30-ply wall at the root by hand (an independent NumPy script, examples/design_project_hand_calcs_mixed.py, carried the arithmetic), then for the tailored section of the 30-ply design at x = 6 in. Units were lb, in, psi, and °F; ply 1 was the outer surface and z was measured from the mid-plane."));
A(H2("A.1 Lamina and Laminate Stiffness"));
A(P("Step 1, reduced stiffness.", "Q_{11} = E_{1}/(1 − ν_{12}ν_{21}), Q_{12} = ν_{12}E_{2}/(1 − ν_{12}ν_{21}), Q_{22} = E_{2}/(1 − ν_{12}ν_{21}), Q_{66} = G_{12}. Tape: ν_{21} = 0.30(1.9/18.7) = 0.03048, Q_{11} = 18,872,578, Q_{12} = 575,260, Q_{22} = 1,917,535, Q_{66} = 850,000 psi. Cloth: ν_{21} = 0.06, Q_{11} = Q_{22} = 10,236,853, Q_{12} = 614,211, Q_{66} = 800,000 psi."));
A(P("Step 2, wall.", "[0C_{4}/45C/0_{2}/45C/0_{4}/45C/0_{2}]_{s}: 16 tape and 14 cloth plies, h = 16(0.0052) + 14(0.0077) = 0.1910 in, family 66.7/20.0/13.3 (0/±45/90)."));
A(P("Step 3, rotated cloth.", "Q̄ = T_{σ}^{−1} Q T_{ε} at 45°: Q̄_{11} = Q̄_{22} = 6,225,532, Q̄_{12} = 4,625,532, Q̄_{66} = 4,811,321 psi."));
A(P("Step 4, laminate stiffness.", "A = Σ Q̄_{k}(z_{k} − z_{k−1}), D = Σ Q̄_{k}(z_{k}^{3} − z_{k−1}^{3})/3: A_{11} = 2,488,408, A_{12} = 299,397, A_{22} = 1,077,749, A_{66} = 342,283 lb/in; B = 0 (symmetric); D_{11} = 6,383.8, D_{12} = 708.1, D_{22} = 4,823.3, D_{66} = 824.2 lb·in. From a = A^{−1}: E_{x} = 1/(ha_{11}) = 12.593 Msi, E_{y} = 5.454 Msi, G_{xy} = 1.792 Msi, ν_{xy} = 0.2778."));
A(P("Step 5, section.", "r = 4 − 0.1910/2 = 3.9045 in; EA = E_{x}h(2πr) = 5.9007 × 10^{7} lb; EI = E_{x}hπr^{3} = 4.4978 × 10^{8} lb·in^{2}; GJ = G_{xy}h(2πr^{3}) = 1.2802 × 10^{8} lb·in^{2}; weight = 9.75 lb."));
A(H2("A.2 Running Loads and Strength at the Root"));
A(P("Step 6, root running loads (Equation 1).", "Torsion: N_{xy} = 275,000/(2π·3.9045^{2}) = 2,870.9 lb/in. Axial: N_{x} = 65,000/(2π·3.9045) = 2,649.5 lb/in. Bending: N_{x} = ±288,000/(π·3.9045^{2}) = ±6,013.3 lb/in and N_{xy} = ±8,000/(π·3.9045) = ±652.2 lb/in. Combined: N_{x} = −3,363.8 to 8,662.8 lb/in, N_{xy} = 2,218.7 to 3,523.1 lb/in."));
A(P("Step 7, ply stresses at the top of the root, combined case.", "With N_{x} = 8,662.8 and N_{xy} = 2,870.9 lb/in, ε^{0} = a N gave ε_{x} = 3,602, ε_{y} = −1,001, γ_{xy} = 8,388 µε. The free cure strains for ΔT = −280 °F were ε_{x} = −194 and ε_{y} = −928 µε. The mechanical ply stresses (σ_{1}, σ_{2}, τ_{12}) were (36.25, −8.03, 6.71) ksi in the 0/90 cloth, (54.47, −26.24, −3.68) ksi in the 45° cloth, and (67.40, 0.15, 7.13) ksi in the 0° tape; the residual stresses were (1.00, −6.07, 0) ksi, (−2.53, −2.53, −0.59) ksi, and (0.34, 6.23, 0) ksi. The tape's residual transverse tension of 6.23 ksi was 66% of Y_{t} before any load was applied."));
A(P("Step 8, load factor.", "For each ply and criterion, R was the smallest root of FI(σ_{res} + Rσ_{mech}) = 1, which was found by bracketing on a logarithmic grid and bisecting (every criterion was convex along the load ray, so there was one crossing)."));
A(P("Step 9, around the root.", "Repeating Step 7 every 5° gave the combined-case minimum Hashin R = 1.570 at θ = 50° (N_{x} = 6,514.8, N_{xy} = 3,370.5 lb/in, outer 0/90 cloth, shear-dominated) and maximum strain R = 1.632 at θ = 90° (cloth shear), matching the software (Table 3:8)."));
A(H2("A.3 Stiffness, Buckling, and the Root Clamp"));
A(P("Step 10, tip deflection and twist.", "δ = VL^{3}/(3EI) + VL/(GA_{s}) = 0.2766 + 0.0686 = 0.3452 in with A_{s} = πrh; φ = TL/GJ = 4.431°."));
A(P("Step 11, buckling.", "The Donnell search gave N_{cr} = 32,067 lb/in (m = 12, n = 4). t_{eq} = (D_{11}D_{22}/(A_{11}A_{22}))^{1/4} = 0.05821 in, φ = √(r/t_{eq})/29.8 = 0.2748, γ_{b} = 1 − 0.731(1 − e^{−φ}) = 0.8243. T_{cr} = 21.75 D_{22}^{5/8}(1/a_{11})^{3/8} r^{5/4}/L^{1/2} = 985,801 in-lb and N_{xy,cr} = 0.67T_{cr}/(2πr^{2}) = 6,895 lb/in. Combined: R_{c} = (6,013.3 − 2,649.5)/(0.8243 × 32,067) = 0.1272, R_{s} = 3,523.1/6,895 = 0.5109, and λR_{c} + (λR_{s})^{2} = 1 gave λ = 1.729."));
A(P("Step 12, root clamp.", "At θ = 0 the hoop strain was −1,001 µε, so w = ε_{y}r = −0.00391 in. β = (1/(4r^{2}D_{11}a_{22}))^{1/4} = 1.2790 in^{−1}, decay length π/β = 2.456 in, Q_{x0} = 4β^{3}D_{11}|w| = 208.7 lb/in. The peak interlaminar shear was 1.592Q_{x0}/h = 1,740 psi, R = 13,440/1,740 = 7.88 (cloth S_{12})."));
A(H2("A.4 Tailored Section of the 30-Ply Design at x = 6 in"));
A(P("Step 13, local walls.", `The top and bottom quadrants had the 30-ply wall (h = 0.1910 in, k = 1/a_{11} = ${fc(TH.k[1])} lb/in, r = 3.9045 in) and the sides the 28-ply wall (h = 0.1806 in, k = ${fc(TH.k[0])} lb/in, r = 3.9097 in).`));
A(P("Step 14, section stiffness (Equation 2).", `Summing over 72 cells of 5°: K_{0} = ∮k ds = ${fc(TH.K0)} lb, K_{1} = ∮kz ds ≈ 0 (the wall was symmetric top to bottom), K_{2} = ∮kz^{2} ds = ${fc(TH.K2)} lb·in^{2}. A_{m} = ½∮r^{2}dθ = ${f(TH.Am, 3)} in^{2}.`));
A(P("Step 15, strains and running loads.", `With P = 65,000 lb and M = 8,000(36 − 6) = 240,000 in-lb: ε_{0} = P/K_{0} = ${fc(TH.e0 * 1e6)} µε and κ = M/K_{2} = ${f(TH.kappa * 1e6, 1)} × 10^{−6} in^{−1}. Top: N_{x} = k(ε_{0} + κr) = ${fc(TH.k[1])}(${f(TH.e0, 7)} + ${f(TH.kappa, 7)} × 3.9045) = ${fc(TH.Nx_0)} lb/in, against ${fc(TH.Nx_0_uniform)} lb/in for the uniform wall. Side (θ = 90°): N_{x} = ${fc(TH.k[0])} × ${f(TH.e0, 7)} = ${fc(TH.Nx_90)} lb/in, against ${fc(TH.Nx_90_uniform)} lb/in. Torsion: T/(2A_{m}) = ${fc(TH.Nxy_T)} lb/in; with the transverse shear flow, N_{xy} = ${fc(TH.Nxy_90)} lb/in at the side. The stiffer quadrants attracted ${f(100 * (TH.Nx_0 / TH.Nx_0_uniform - 1), 1)}% more axial load than in a uniform wall, which the strength check of the tailored design included.`));

// ============================================================ Appendix B: MATLAB
const appB = [];
const B = (...xs) => xs.forEach(x => appB.push(x));
B(H1np("Appendix B: MATLAB Code"));
B(T("The MATLAB code that accompanied this report reproduced the software for every design. To run it, open the folder in MATLAB (R2016b or later; GNU Octave 6 or later also works) and run design_project_main. The script printed, for every design and load case, the load factor under all five criteria, the buckling factor with both readings, the tip deflection and twist, the root-clamp check, and the drop table, and it wrote the results to CSV files and the flattened-tube map and ply-drop diagram of every design to a figures folder. The software's design files (examples/design_project/plymap_*.json) opened the same designs in the software's ply-drop tool."));
const MD = path.resolve(__dirname, "../../../matlab/design_project");
const order = ["design_project_main.m", "design_definitions.m", "project_materials.m", "lamina_Q.m", "T_sigma.m", "T_eps.m", "laminate_abd.m", "ply_stresses.m",
  "failure_index.m", "strength_ratio.m", "laminate_fpf.m", "plymap_build.m", "plymap_mask.m", "plymap_local.m", "plymap_breakpoints.m", "plymap_stations.m",
  "tube_section.m", "tube_section_loads.m", "plymap_strength.m", "buckling_from_stiffness.m", "plymap_buckling.m", "plymap_stiffness.m", "plymap_weight.m",
  "clamp_edge.m", "root_clamp.m", "print_drop_table.m", "plot_flat_map.m", "plot_ply_drops.m", "ply_colors.m"];
const desc = { "design_project_main.m": "Main script: inputs, loop over designs and load cases, tables, figures", "design_definitions.m": "The ply solutions (ply pieces and their extents)",
  "project_materials.m": "Tape and cloth properties", "lamina_Q.m": "Reduced stiffness", "T_sigma.m": "Stress transformation", "T_eps.m": "Strain transformation",
  "laminate_abd.m": "A, B, D and thermal resultants", "ply_stresses.m": "Ply stresses and mechanical strains", "failure_index.m": "Five failure criteria",
  "strength_ratio.m": "Load factor with the residual held fixed", "laminate_fpf.m": "First-ply failure of a laminate", "plymap_build.m": "Ply map of a tailored wall",
  "plymap_mask.m": "Plies covering a point", "plymap_local.m": "Local laminate (cached)", "plymap_breakpoints.m": "Ply ends along the length", "plymap_stations.m": "Analysis stations",
  "tube_section.m": "Tailored section: K matrix and shear flow", "tube_section_loads.m": "Running loads around the tube", "plymap_strength.m": "Strength map over the flattened tube",
  "buckling_from_stiffness.m": "Tube buckling hand method", "plymap_buckling.m": "Buckling of a tailored tube, two readings", "plymap_stiffness.m": "Tip deflection, twist, stretch",
  "plymap_weight.m": "Weight from ply areas", "clamp_edge.m": "Rigid-clamp boundary layer", "root_clamp.m": "Clamp check of every root wall", "print_drop_table.m": "Drop table",
  "plot_flat_map.m": "Flattened-tube map of R", "plot_ply_drops.m": "Ply-drop layup diagram", "ply_colors.m": "Ply colors" };
B(tableCaption("B", "MATLAB Files"));
B(table(["File", "Purpose", "Lines"], order.map(fn => [fn, desc[fn], String(fs.readFileSync(path.join(MD, fn), "utf8").trimEnd().split("\n").length)]), [2.2, 3.6, 0.7], { left: [1] }));
B(spacer());
for (const fn of order) {
  B(new Paragraph({ children: [R(fn, { bold: true, font: "Consolas", size: 18 })], spacing: { before: 200, after: 60 }, keepNext: true,
    border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: "999999", space: 1 } } }));
  for (const line of fs.readFileSync(path.join(MD, fn), "utf8").trimEnd().split("\n"))
    B(new Paragraph({ children: [new TextRun({ text: line.length ? line : " ", font: "Consolas", size: 14 })], spacing: { after: 0, line: 200 } }));
}

// ============================================================ front matter
const front = [];
const FR = (...xs) => xs.forEach(x => front.push(x));
// title page
const titlePage = [
  spacer(1400),
  new Paragraph({ alignment: AlignmentType.CENTER, children: [R("Composite Structures Design Project", { size: 40, bold: true })], spacing: { after: 160 } }),
  new Paragraph({ alignment: AlignmentType.CENTER, children: [R("Tailored AS4/3501-6 Tape and Cloth Cantilever Tube:", { size: 30 })], spacing: { after: 60 } }),
  new Paragraph({ alignment: AlignmentType.CENTER, children: [R("Ply Solutions, Ply Drops, and Verification", { size: 30 })], spacing: { after: 1600 } }),
  table(null, [
    [`Report Author: ${AUTHOR.name}`, ""],
    [`AIAA ID: ${AUTHOR.aiaa_id}\nStudent ID: ${AUTHOR.student_id}`, AUTHOR.school],
    [`Instructor: ${AUTHOR.instructor}`, AUTHOR.date],
  ], [3.25, 3.25], { size: 24, noBorders: true, center0: true }),
];
FR(H1np("Acknowledgments"));
FR(T("The author thanks Richard Hale of the University of Kansas Department of Aerospace Engineering for his instruction in the mechanics, failure, and design of composite structures, and for the design project that this report answers. The lamina properties came from the design project sheet, and the laminate design methods, including the region family, buildable family, ply drops, and critical border sketch, followed the course notes on global laminate design. The analysis software used here (Crago's CLA, including its ply-drop tool) and the accompanying MATLAB code were written by the author with AI-assisted programming (Anthropic's Claude) and were verified against hand calculations, a shell finite element model, and each other."));
FR(new Paragraph({ children: [R("Table of Contents", { bold: true, size: 32 })], spacing: { after: 200 }, pageBreakBefore: true }));
FR(new TableOfContents("Table of Contents", { hyperlink: true, headingStyleRange: "1-2" }));
FR(H1("List of Figures"));
FR(new TableOfContents("List of Figures", { hyperlink: true, stylesWithLevels: [new StyleLevel("FigureCaption", 1)] }));
FR(H1("List of Tables"));
FR(new TableOfContents("List of Tables", { hyperlink: true, stylesWithLevels: [new StyleLevel("TableCaption", 1)] }));
FR(H1("List of Symbols"));
const sym = (title, rows) => {
  FR(table([title, "Description", "Units"], rows, [1.3, 4.0, 1.2], { size: 20, noBorders: true, align: [AlignmentType.LEFT, AlignmentType.LEFT, AlignmentType.LEFT] }));
  FR(spacer(160));
};
sym("Symbol", [
  ["*A*, *B*, *D*", "laminate extensional, coupling, and bending stiffness matrices", "lb/in, lb, lb·in"],
  ["*a*", "extensional compliance matrix, A^{−1}", "in/lb"],
  ["*A_{m}*", "area enclosed by the wall mid-line", "in^{2}"],
  ["*E_{1}*, *E_{2}*, *G_{12}*", "lamina moduli", "psi"],
  ["*E_{x}*, *E_{y}*, *G_{xy}*", "laminate in-plane moduli", "psi"],
  ["*FI*", "failure index", "[~]"],
  ["*h*", "wall (laminate) thickness", "in"],
  ["*K_{0}*, *K_{1}*, *K_{2}*", "section stiffness integrals of k, kz, kz^{2}", "lb, lb·in, lb·in^{2}"],
  ["*k*", "axial membrane stiffness of the local wall, 1/a_{11}", "lb/in"],
  ["*L*", "tube length", "in"],
  ["*M*", "bending moment, V(L − x)", "in-lb"],
  ["*N_{x}*, *N_{xy}*", "axial and shear running loads", "lb/in"],
  ["*N_{cr}*", "classical axial buckling running load", "lb/in"],
  ["*OD*", "outer diameter", "in"],
  ["*P*", "axial load, tension positive", "lb"],
  ["*Q*, *Q̄*", "reduced and transformed reduced stiffness", "psi"],
  ["*Q_{x0}*", "edge shear of the root boundary layer", "lb/in"],
  ["*q*", "transverse shear flow per unit tip load", "1/in"],
  ["*R*", "first-ply failure load factor (strength ratio)", "[~]"],
  ["*R_{c}*, *R_{s}*", "buckling compression and shear ratios", "[~]"],
  ["*r*", "mid-surface radius, OD/2 − h/2", "in"],
  ["*S*", "lamina in-plane shear strength", "psi"],
  ["*T*", "torque", "in-lb"],
  ["*T_{cr}*", "classical torsional buckling torque", "in-lb"],
  ["*V*", "transverse tip load, downward positive", "lb"],
  ["*W*", "weight", "lb"],
  ["*X*, *Y*", "lamina strengths along and across the fibers (warp and fill for cloth)", "psi"],
  ["*x*", "station from the root", "in"],
  ["*z*", "distance from the laminate mid-plane; r cos θ in the section", "in"],
]);
sym("Greek Symbol", [
  ["*α*", "coefficient of thermal expansion", "1/°F"],
  ["*β*", "boundary-layer wave number", "1/in"],
  ["*γ*", "buckling knockdown factor; engineering shear strain", "[~]"],
  ["*ΔT*", "service minus cure temperature", "°F"],
  ["*ε*, *ε_{0}*", "strain; axial strain of the section", "[~]"],
  ["*θ*", "angle around the tube from the top", "deg"],
  ["*κ*", "bending curvature of the section", "1/in"],
  ["*λ*", "buckling load factor", "[~]"],
  ["*ν*", "Poisson's ratio", "[~]"],
  ["*σ*, *τ*", "normal and shear stress", "psi"],
  ["*φ*", "SP-8007 knockdown parameter", "[~]"],
]);
sym("Subscripts", [["1, 2", "lamina axes (warp and fill for cloth)", ""], ["x, y", "tube axis and hoop direction", ""], ["t, c", "tension, compression", ""], ["cr", "critical (buckling)", ""], ["res, mech", "residual (thermal), mechanical", ""], ["s", "symmetric laminate (notation)", ""]]);
sym("Abbreviations", [["C", "woven cloth ply (in stacking sequences)", ""], ["CLT", "classical lamination theory", ""], ["FE", "finite element", ""], ["RTD", "room temperature, dry", ""], ["UD", "unidirectional (tape)", ""]]);

// ============================================================ document
const footer = (prefix = "") => new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER,
  children: [R(prefix, { size: 20 }), new TextRun({ children: [PageNumber.CURRENT], font: FONT, size: 20 })] })] });
const page = { size: { width: 12240, height: 15840 }, margin: { top: 1440, right: 1440, bottom: 1440, left: 1440 } };
const doc = new Document({
  creator: "Joshua Crago", title: "Composite Structures Design Project: Tailored AS4/3501-6 Cantilever Tube",
  features: { updateFields: true },
  styles: {
    default: { document: { run: { font: FONT, size: 24 } } },
    paragraphStyles: [
      { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { font: FONT, size: 32, bold: true }, paragraph: { spacing: { before: 240, after: 200 }, keepNext: true, outlineLevel: 0 } },
      { id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { font: FONT, size: 26, bold: true }, paragraph: { spacing: { before: 240, after: 120 }, keepNext: true, outlineLevel: 1 } },
      { id: "Heading3", name: "Heading 3", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { font: FONT, size: 24, bold: true, italics: true }, paragraph: { spacing: { before: 160, after: 80 }, keepNext: true, outlineLevel: 2 } },
      { id: "TableCaption", name: "TableCaption", basedOn: "Normal", next: "Normal",
        run: { font: FONT, size: 22, italics: true }, paragraph: { alignment: AlignmentType.CENTER, spacing: { before: 120, after: 80 }, keepNext: true } },
      { id: "FigureCaption", name: "FigureCaption", basedOn: "Normal", next: "Normal",
        run: { font: FONT, size: 22, italics: true }, paragraph: { alignment: AlignmentType.CENTER, spacing: { before: 40, after: 200 } } },
    ],
  },
  numbering: { config: [
    { reference: "bullets", levels: [{ level: 0, format: LevelFormat.BULLET, text: "•", alignment: AlignmentType.LEFT,
      style: { paragraph: { indent: { left: 540, hanging: 300 } } } }, { level: 1, format: LevelFormat.BULLET, text: "–", alignment: AlignmentType.LEFT,
      style: { paragraph: { indent: { left: 1080, hanging: 300 } } } }] },
    { reference: "steps", levels: [{ level: 0, format: LevelFormat.DECIMAL, text: "%1.", alignment: AlignmentType.LEFT,
      style: { paragraph: { indent: { left: 540, hanging: 360 } } } }] },
  ] },
  sections: [
    { properties: { page: Object.assign({}, page, { pageNumbers: { start: 1, formatType: NumberFormat.LOWER_ROMAN } }) }, children: titlePage },
    { properties: { page: Object.assign({}, page, { pageNumbers: { start: 2, formatType: NumberFormat.LOWER_ROMAN } }) }, footers: { default: footer() }, children: front },
    { properties: { page: Object.assign({}, page, { pageNumbers: { start: 1, formatType: NumberFormat.DECIMAL } }) }, footers: { default: footer() }, children: body },
    { properties: { page: Object.assign({}, page, { pageNumbers: { start: 1, formatType: NumberFormat.DECIMAL } }) }, footers: { default: footer("A-") }, children: appA },
    { properties: { page: Object.assign({}, page, { pageNumbers: { start: 1, formatType: NumberFormat.DECIMAL } }) }, footers: { default: footer("B-") }, children: appB },
  ],
});
Packer.toBuffer(doc).then(buf => { fs.writeFileSync("Design_Project_Report.docx", buf); console.log("wrote Design_Project_Report.docx"); });
