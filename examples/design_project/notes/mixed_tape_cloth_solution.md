> **Exported from the design doc on 2026-12-08.** Second pass (2026-12-06): the uniform mixed tape/cloth walls (30-ply and 36-ply), with steps M1–M16, proofs, hand calculations and shell-FE checks. The final designs add ply drops to these walls; see `../README.md` and the report pipeline in `../report/`.

# Mixed tape and cloth solution

Dec 6, 2026 · @Joshua

## The answer

The recommended wall is 30 plies: 16 plies of tape, all at 0°, and 14 plies of cloth, 8 of them at 0/90 and 6 at 45°. The stacking is \[0₄c/45c/0₂/45c/0₄/45c/0₂\]s, where c marks a cloth ply. It is 0.1910 in thick and weighs 9.75 lb, 2 % more than the 36-ply all-tape wall. No ply fails below 1.57 times the design loads in any of the four load cases or with the torque reversed, cure residual stress included, while the all-tape wall cracks its 90° plies at 0.14 to 0.34 times the loads. Torsional buckling, which set the all-tape thickness, now has a factor of 1.73. The shell finite element model holds R ≥ 1.50 away from the root.

The price is a tube that twists more (4.43° at the tip against 3.05°) and fails all at once: the first ply failure is also the last, so there is no reserve after it. It is more sensitive to a few degrees of fiber misalignment, and it rests on an assumed cloth ply thickness of 0.0077 in, which the sheet does not give. The recommendation also depends on the failure criterion: the numbers above are Hashin and max strain (max stress gives 1.607), but Tsai–Wu and Tsai–Hill give only 1.12 and 1.04 because of how they treat cloth (Step M9). If the class requires one of those for cloth, the wall to use is a 36-ply mixed wall at 12.04 lb (Step M15). If the class accepts beam theory alone as the strength check, a 28-ply mixed wall at 9.23 lb also passes, 3.5 % lighter than all tape.

|  | All tape, re-stacked (previous tab) | Mixed, 28 plies (lightest) | Mixed, 30 plies (recommended) |
| --- | --- | --- | --- |
| Stacking | \[±45/90/0/±45/90/0/±45/0₂/±45/0₄\]s | \[0₄c/45c/0/45c/0₄/45c/0₂\]s | \[0₄c/45c/0₂/45c/0₄/45c/0₂\]s |
| Plies (tape + cloth) | 36 + 0 | 14 + 14 | 16 + 14 |
| Thickness / weight | 0.1872 in / 9.56 lb | 0.1806 in / 9.23 lb | 0.1910 in / 9.75 lb |
| Family 0/±45/90 (%) | 44/44/11 | 64/21/14 | 67/20/13 |
| First-ply R, no residual (Hashin / max strain) | 1.215 / 1.022 | 1.524 / 1.594 | 1.576 / 1.632 |
| First-ply R, with cure residual | 0.336 / 0.137 | 1.518 / 1.589 | 1.570 / 1.632 |
| Last-ply R, with cure residual | 2.95 / 2.07 | same as first ply | 1.570 / 1.632 |
| Shell FE R past 3 in from the root, with residual (48 × 36) | about 2.5 % below beam theory | 1.435 / 1.477 | 1.502 / 1.507 |
| Buckling λ (side shear / torsion only) | 1.51 / 1.81 | 1.54 / 1.84 | 1.73 / 2.06 |
| Tip deflection / tip twist | 0.387 in / 3.05° | 0.370 in / 4.53° | 0.345 in / 4.43° |

Strength values are the worst of five load cases: torsion alone, axial alone, bending alone, all three combined, and combined with the torque reversed. Steps M1 to M16 below follow the numbering of the previous tab, with the same layout: the result, the variables, the proof with numbers, and where to find it in the software. An independent hand-calculation script, written without any of the software's code, reproduces every number (see the software walkthrough).

## Why tape and cloth, and how a cloth ply counts

The all-tape wall has one problem no thickness fixes: cooling from the 350 °F cure, its 90° and ±45° plies try to shrink across their fibers 37 times more than along them (α₂ = 15 against α₁ = 0.4 × 10⁻⁶ /°F), the 0° plies stop them, and the locked-in transverse tension cracks them at a fraction of the load. Cloth is fiber-dominated in both of its directions (α = 1.17 × 10⁻⁶ /°F both ways, 112 ksi in tension both ways), so putting every off-axis ply in cloth removes the matrix-dominated plies from the directions that carry the torsion. Tape stays at 0°, where its stiffness (E₁ = 18.7 Msi against 10.2 for cloth) carries the bending and the axial load most efficiently.

**How a cloth ply counts in the family.** A cloth ply holds fibers in two directions, so it counts half to each. A 0/90 cloth ply (warp along the tube) counts half to 0° and half to 90°. A 45° cloth ply (warp at +45°, fill at −45°) counts entirely to ±45°. This is the course notes' convention: their all-cloth regions are 25/50/25, an alternating stack of 0° and 45° cloth. The recommended wall has 16 tape plies at 0°, 8 cloth plies at 0/90 and 6 at 45°, so its family is (16 + 8/2) / 30 = 66.7 % at 0°, 6/30 = 20.0 % at ±45° and (8/2)/30 = 13.3 % at 90°.

**A 45° cloth ply is balanced by itself.** Its warp and fill have the same properties, so it has no Q̄₁₆ or Q̄₂₆ (Step M3) and contributes no bend–twist coupling. The wall responds to a torque of either sign the same way, which matters because the sheet makes the torque fully reversible. A ±45° tape pair is balanced only as a pair, and its two plies sit at different depths, which leaves a D₁₆.

**What the mix costs.** Cloth has lower fiber strength (112 against 274 ksi) and a lower in-plane shear strength (13.44 against 19.55 ksi), and its crimp makes it less stiff. With no weak matrix plies left, the first ply to fail breaks fibers or fails in in-plane shear, so the wall loses its post-cracking reserve (Step M10). The 0° tape plies still carry some transverse residual tension of their own (Step M8), which is why the search kept enough of them to keep the laminate's hoop expansion up.

**Notation in the software.** Material row A is the tape and row B the cloth; a cloth ply is tagged @B. The recommended wall is `[0_4@B/45@B/0_2/45@B/0_4/45@B/0_2]s` in the app and on the command line (`-m "AS4/3501-6 tape (AE project)" --mat B="AS4/3501-6 cloth (AE project)"`).

## Step M1: Lamina properties and \[Q\] for tape and cloth

The tape's \[Q\] is the one from the previous tab. The cloth's \[Q\] is symmetric in its two directions, Q₁₁ = Q₂₂ = 10.237 Msi, because warp and fill have the same stiffness.

**Variables.** E₁, E₂ = moduli along warp (or fiber) and fill (or transverse); G₁₂ = in-plane shear modulus; ν₁₂ = major Poisson's ratio and ν₂₁ = ν₁₂E₂/E₁; F₁t, F₁c, F₂t, F₂c = strengths (X and Y in the software); S = in-plane shear strength; ε allowables in µε; t = cured ply thickness; α₁, α₂ = thermal expansion.

**Given data (design sheet, RT dry).**

|  | E₁ (Msi) | E₂ (Msi) | G₁₂ (Msi) | ν₁₂ | ε₁t / ε₁c | ε₂t / ε₂c | γ₁₂ | F₁t / F₁c (ksi) | F₂t / F₂c (ksi) | S = G₁₂γ₁₂ (ksi) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Tape | 18.7 | 1.9 | 0.85 | 0.30 | 9,800 / 11,300 | 4,530 / 11,300 | 23,000 | 274 / 279.6 | 9.5 / 38.9 | 19.55 |
| Cloth | 10.2 | 10.2 | 0.80 | 0.06 | 12,200 / 9,750 | 12,200 / 9,750 | 16,800 | 112 / 82 | 112 / 82 | 13.44 |

**Assumed, not on the sheet.** Tape t = 0.0052 in (sheet reference). Cloth t = 0.0077 in, from the Hexcel 3501-6 datasheet for AS4 plain weave; the sensitivity section shows what a different value does. Cloth α₁ = α₂ = 1.17 × 10⁻⁶ /°F, a typical standard-modulus carbon fabric value; tape α₁ = 0.4 and α₂ = 15 × 10⁻⁶ /°F from the course homework. Density 0.0578 lb/in³ for both.

**Proof.** For plane stress in material axes, σ = \[Q\]ε with

```latex
Q_{11}=\frac{E_1}{1-\nu_{12}\nu_{21}},\quad Q_{22}=\frac{E_2}{1-\nu_{12}\nu_{21}},\quad Q_{12}=\frac{\nu_{12}E_2}{1-\nu_{12}\nu_{21}},\quad Q_{66}=G_{12}
```

```latex
\begin{aligned}
\text{tape: }&\nu_{21}=\tfrac{0.30(1.9)}{18.7}=0.03048,\quad 1-\nu_{12}\nu_{21}=0.990856\\
&Q_{11}=\tfrac{18.7}{0.990856}=18.8726,\ Q_{22}=\tfrac{1.9}{0.990856}=1.9175,\ Q_{12}=\tfrac{0.57}{0.990856}=0.5753,\ Q_{66}=0.85\ \text{Msi}\\
\text{cloth: }&\nu_{21}=\tfrac{0.06(10.2)}{10.2}=0.06,\quad 1-\nu_{12}\nu_{21}=0.9964\\
&Q_{11}=Q_{22}=\tfrac{10.2}{0.9964}=10.2369,\ Q_{12}=\tfrac{0.612}{0.9964}=0.6142,\ Q_{66}=0.80\ \text{Msi}
\end{aligned}
```

**In the software.** Toolbar › Units › US. Sidebar › Materials: row A = AS4/3501-6 tape (AE project); Add a material gives row B, set to AS4/3501-6 cloth (AE project). Edit properties shows every property and the assumptions in the material's note. The Properties tab lists \[Q\] for each material in use. Command line: `crago-cla qbar -m "AS4/3501-6 cloth (AE project)" --angles 0,45 --units US`.

## Step M2: Laminate definition

The wall is 15 plies from the outer surface to the mid-plane, mirrored: four 0/90 cloth plies outside, then 45° cloth spread through the wall between blocks of 0° tape. With two ply thicknesses, the z coordinates are no longer multiples of one ply.

**Variables.** k = ply number (1 = outer surface); t\_k = ply thickness; h = Σt\_k; z\_k = depth of the bottom of ply k, positive inward, with z₀ = −h/2.

**Proof.**

```latex
h=16(0.0052)+14(0.0077)=0.0832+0.1078=0.1910\ \text{in},\qquad z_k=-\frac h2+\sum_{j\le k}t_j
```

| Ply (mirror) | Material | Angle | z from (in) | z to (in) |
| --- | --- | --- | --- | --- |
| 1 (30) | cloth | 0/90 | −0.09550 | −0.08780 |
| 2 (29) | cloth | 0/90 | −0.08780 | −0.08010 |
| 3 (28) | cloth | 0/90 | −0.08010 | −0.07240 |
| 4 (27) | cloth | 0/90 | −0.07240 | −0.06470 |
| 5 (26) | cloth | 45 | −0.06470 | −0.05700 |
| 6 (25) | tape | 0 | −0.05700 | −0.05180 |
| 7 (24) | tape | 0 | −0.05180 | −0.04660 |
| 8 (23) | cloth | 45 | −0.04660 | −0.03890 |
| 9 (22) | tape | 0 | −0.03890 | −0.03370 |
| 10 (21) | tape | 0 | −0.03370 | −0.02850 |
| 11 (20) | tape | 0 | −0.02850 | −0.02330 |
| 12 (19) | tape | 0 | −0.02330 | −0.01810 |
| 13 (18) | cloth | 45 | −0.01810 | −0.01040 |
| 14 (17) | tape | 0 | −0.01040 | −0.00520 |
| 15 (16) | tape | 0 | −0.00520 | 0 |

**Family.** 0°: 16 + 8/2 = 20 of 30 = 66.7 %. ±45°: 6 of 30 = 20.0 %. 90°: 8/2 = 4 of 30 = 13.3 %. Every family is above 10 %.

**Buildability.** Symmetric, so B = 0. Balanced: each 45° cloth ply is balanced on its own, and there are no ±45° tape plies to pair. No more than four identical plies are adjacent: plies 1–4 (0/90 cloth), plies 9–12 (0° tape) and plies 14–17 across the mid-plane. The outer surface is cloth, which resists handling damage and drilling breakout at the root. Putting a 45° cloth ply outside instead is possible at a small buckling cost (Step M13).

**In the software.** Sidebar › Stacking sequence: type `[0_4@B/45@B/0_2/45@B/0_4/45@B/0_2]s`. The line under it reads "30 plies, 0.191 in thick", the shorthand and "Family 0/±45/90: 66.7/20/13.3 %", counting cloth plies in both directions. The ply stack on the Failure sequence tab draws cloth with a weave. Command line: `crago-cla parse "[0_4@B/45@B/0_2/45@B/0_4/45@B/0_2]s" -m "as4 tape" --mat B="as4 cloth"`.

## Step M3: Transformed stiffness \[Q̄\] for each ply type

The wall has only three ply types. A 0/90 cloth ply and a 0° tape ply need no rotation, so their \[Q̄\] equals their \[Q\]. A 45° cloth ply has Q̄₁₁ = Q̄₂₂ = 6.226 Msi, a large Q̄₆₆ = 4.811 Msi, and Q̄₁₆ = Q̄₂₆ = 0.

**Variables.** θ = warp (or fiber) angle from the tube axis; c = cos θ, s = sin θ; \[Q̄\] = \[Q\] in laminate axes.

**Proof.** The standard transformation at θ = 45°, where c⁴ = s⁴ = c²s² = c³s = cs³ = 1/4:

```latex
\begin{aligned}
\bar Q_{11}&=Q_{11}c^4+2(Q_{12}+2Q_{66})c^2s^2+Q_{22}s^4=\tfrac14\,(10.2369+2(0.6142+1.60)+10.2369)=6.2255\\
\bar Q_{12}&=(Q_{11}+Q_{22}-4Q_{66})c^2s^2+Q_{12}(c^4+s^4)=\tfrac14(20.4737-3.20)+\tfrac12(0.6142)=4.6255\\
\bar Q_{66}&=(Q_{11}+Q_{22}-2Q_{12}-2Q_{66})c^2s^2+Q_{66}(c^4+s^4)=\tfrac14(20.4737-1.2284-1.60)+0.40=4.8113\ \text{Msi}
\end{aligned}
```

*Why a 45° cloth ply has no Q̄₁₆.* In general Q̄₁₆ = (Q₁₁ − Q₁₂ − 2Q₆₆)c³s − (Q₂₂ − Q₁₂ − 2Q₆₆)cs³. At 45° this is (Q₁₁ − Q₂₂)/4, which is zero for cloth because Q₁₁ = Q₂₂. A 45° tape ply has Q̄₁₆ = (18.8726 − 1.9175)/4 = 4.239 Msi, cancelled only by its −45° twin. The mixed wall therefore has A₁₆ = A₂₆ = D₁₆ = D₂₆ = 0 exactly, with no bend–twist coupling.

| Ply type | Q̄₁₁ | Q̄₂₂ | Q̄₁₂ | Q̄₆₆ | Q̄₁₆, Q̄₂₆ |
| --- | --- | --- | --- | --- | --- |
| 0° tape | 18.8726 | 1.9175 | 0.5753 | 0.8500 | 0 |
| 0/90 cloth | 10.2369 | 10.2369 | 0.6142 | 0.8000 | 0 |
| 45° cloth | 6.2255 | 6.2255 | 4.6255 | 4.8113 | 0 |

All in Msi. Note the hoop stiffness Q̄₂₂: 10.24 Msi for 0/90 cloth, 6.23 for 45° cloth and only 1.92 for 0° tape. It drives where the cloth goes in the stack (Step M13).

**In the software.** Properties tab, or command line `crago-cla qbar -m "AS4/3501-6 cloth (AE project)" --angles 0,45 --units US`; add `--errors 1.5,3` to see orientation errors.

## Step M4: \[A\], \[B\], \[D\] and the laminate moduli

The mixed wall is stiffer axially than the all-tape wall (E\_x = 12.59 against 10.43 Msi) and much softer in shear (G\_xy = 1.79 against 2.65 Msi), because only 20 % of it is ±45°. \[B\] = 0 (symmetric) and A₁₆ = A₂₆ = D₁₆ = D₂₆ = 0 (Step M3).

**Variables.** As in the previous tab: \[A\] (lb/in), \[B\] (lb), \[D\] (lb·in), \[a\] = \[A\]⁻¹, N\_T = thermal force resultant, ΔT = −280 °F.

**Proof.** \[A\] = Σ Q̄\_k t\_k does not care where a ply sits, so group by type. The total thicknesses are 16 × 0.0052 = 0.0832 in of 0° tape, 8 × 0.0077 = 0.0616 in of 0/90 cloth and 6 × 0.0077 = 0.0462 in of 45° cloth:

```latex
\begin{aligned}
A_{11}&=(0.0832\times18.8726+0.0616\times10.2369+0.0462\times6.2255)\times10^6=2.4884\times10^6\ \text{lb/in}\\
A_{22}&=(0.0832\times1.9175+0.0616\times10.2369+0.0462\times6.2255)\times10^6=1.0777\times10^6\\
A_{12}&=(0.0832\times0.5753+0.0616\times0.6142+0.0462\times4.6255)\times10^6=0.2994\times10^6\\
A_{66}&=(0.0832\times0.85+0.0616\times0.80+0.0462\times4.8113)\times10^6=0.3423\times10^6
\end{aligned}
```

&#91;D\] = ⅓ Σ Q̄\_k (z\_k³ − z\_{k−1}³) does care. From the z table of Step M2, the cubic terms of the top half (with the ⅓) sum to 200.048 × 10⁻⁶ in³ for the 0/90 cloth, 44.261 for the 45° cloth and 46.019 for the tape; doubling for the mirrored half:

```latex
\begin{aligned}
D_{11}&=10.2369(400.096)+6.2255(88.522)+18.8726(92.038)=4{,}095.7+551.1+1{,}737.0=6{,}383.8\ \text{lb·in}\\
D_{22}&=10.2369(400.096)+6.2255(88.522)+1.9175(92.038)=4{,}823.3\\
D_{12}&=0.6142(400.096)+4.6255(88.522)+0.5753(92.038)=708.1,\qquad D_{66}=0.80(400.096)+4.8113(88.522)+0.85(92.038)=824.2
\end{aligned}
```

The 0/90 cloth outside holds two thirds of the wall's bending stiffness: its 0.0308 in per side sits farthest from the mid-plane. D₂₂ = 4,823 lb·in is 14 % more than the re-stacked all-tape wall's 4,230, which is what buys the buckling margin of Step M13.

```latex
\det A=A_{11}A_{22}-A_{12}^2=2.5922\times10^{12},\quad a_{11}=\tfrac{A_{22}}{\det A}=4.1576\times10^{-7},\ a_{22}=\tfrac{A_{11}}{\det A}=9.5994\times10^{-7},\ a_{12}=-\tfrac{A_{12}}{\det A}=-1.1550\times10^{-7},\ a_{66}=\tfrac1{A_{66}}=2.9216\times10^{-6}\ \tfrac{\text{in}}{\text{lb}}
```

```latex
E_x=\frac1{h\,a_{11}}=12.593\ \text{Msi},\quad E_y=\frac1{h\,a_{22}}=5.454\ \text{Msi},\quad G_{xy}=\frac1{h\,a_{66}}=1.792\ \text{Msi},\quad \nu_{xy}=-\frac{a_{12}}{a_{11}}=0.278
```

**Thermal expansion.** Each ply's free thermal strain, rotated to laminate axes, gives N\_T = Σ Q̄\_k α\_k ΔT t\_k = (−760.1, −1,058.6, 0) lb/in for ΔT = −280 °F. The free laminate strain is ε\_T = \[a\]N\_T:

```latex
\varepsilon_x^T=a_{11}N_x^T+a_{12}N_y^T=-194\ \mu\varepsilon,\quad \varepsilon_y^T=a_{12}N_x^T+a_{22}N_y^T=-928\ \mu\varepsilon\ \Rightarrow\ \alpha_x=0.692,\ \alpha_y=3.316\times10^{-6}/^\circ\text{F}
```

**In the software.** Properties tab: \[A\], \[B\], \[D\], their inverse, the moduli and the CTEs. Export › Results workbook (Excel) writes the ABD and Constants sheets. Command line: `crago-cla analyze "[0_4@B/45@B/0_2/45@B/0_4/45@B/0_2]s" -m "AS4/3501-6 tape (AE project)" --mat B="AS4/3501-6 cloth (AE project)" --units US`.

## Step M5: Tube section properties and weight

R = 3.9045 in (R/h = 20.4). The tube is 23 % stiffer in bending than the all-tape tube and 31 % softer in torsion, and weighs 9.75 lb.

**Variables.** R = mid-surface radius; EA, EI, GJ = axial, bending and torsional stiffness; GA\_s = thin-tube shear stiffness with A\_s = πRh; W = weight.

**Proof.**

```latex
\begin{aligned}
R&=\tfrac{OD}2-\tfrac h2=4-0.0955=3.9045\ \text{in}\\
EA&=E_xh\,2\pi R=12.593\times10^6(0.191)(24.533)=5.901\times10^7\ \text{lb}\\
EI&=E_xh\,\pi R^3=12.593\times10^6(0.191)\,\pi(59.524)=4.498\times10^8\ \text{lb·in}^2\\
GJ&=G_{xy}h\,2\pi R^3=1.7921\times10^6(0.191)\,2\pi(59.524)=1.280\times10^8\ \text{lb·in}^2\\
GA_s&=G_{xy}h\,\pi R=4.199\times10^6\ \text{lb},\qquad W=\rho\,2\pi Rh\,L=0.0578(24.533)(0.191)(36)=9.75\ \text{lb}
\end{aligned}
```

The all-tape values are EI = 3.658 × 10⁸ and GJ = 1.861 × 10⁸ lb·in² at 9.56 lb.

**In the software.** Tools › Thin-walled tube with the design defaults (OD 8 in, L 36 in, T = 275,000 in·lb, P = 65,000 lb, V = 8,000 lb) shows the radius, thickness, EA, EI and GJ for the sidebar laminate. Command line: `crago-cla tube "[0_4@B/45@B/0_2/45@B/0_4/45@B/0_2]s" -m "AS4/3501-6 tape (AE project)" --mat B="AS4/3501-6 cloth (AE project)" --OD 8 --L 36 --T 275000 --P 65000 --V 8000 --units US`.

## Step M6: Root running loads for the four load cases

The sheet asks for each load first alone, then all three together. The combined case loads the top of the root hardest in tension (8,663 lb/in) and the sides hardest in shear (3,523 lb/in). Bending alone puts the most compression on the bottom (−6,013 lb/in), almost twice the combined case's −3,364, because the axial tension is missing.

**Variables.** θ = angle around the tube from the top; M(x) = V(L − x), so M(0) = 288,000 in·lb; N\_x, N\_xy = axial and shear running loads.

**Proof.** As in the previous tab, with R = 3.9045 in:

```latex
N_x(\theta)=\frac P{2\pi R}+\frac{M\cos\theta}{\pi R^2}=2{,}649.5\,\hat P+6{,}013.3\,\hat V\cos\theta,\qquad N_{xy}(\theta)=\frac T{2\pi R^2}+\frac{V\sin\theta}{\pi R}=2{,}870.9\,\hat T+652.2\,\hat V\sin\theta
```

where P̂, V̂ and T̂ are 1 when that load is applied and 0 when it is not (T̂ = −1 for the reversed torque).

| Case | N\_x range (lb/in) | N\_xy range (lb/in) | Where it peaks |
| --- | --- | --- | --- |
| 1. Torsion, T = 275,000 in·lb | 0 | 2,870.9 everywhere | uniform |
| 2. Axial, P = 65,000 lb | 2,649.5 everywhere | 0 | uniform |
| 3. Bending, V = 8,000 lb down | −6,013.3 to +6,013.3 | −652.2 to +652.2 | tension at the top, compression at the bottom, shear at the sides |
| 4. Combined | −3,363.8 to +8,662.8 | 2,218.7 to 3,523.1 | top: 8,662.8 with 2,870.9; side (θ = 90°): 2,649.5 with 3,523.1 |
| 4r. Combined, torque reversed | −3,363.8 to +8,662.8 | −3,523.1 to −2,218.7 | mirror image of case 4 (θ → −θ) |

**In the software.** Tools › Thin-walled tube: set the loads you want (for a single case, set the other two to zero) and read N\_x, N\_xy and R at every station. A negative torque gives case 4r. On the command line, drop the flags of the loads that are absent, for example `--T 275000` alone for case 1.

## Step M7: Mid-plane strains and ply stresses at the critical root point

The critical point is θ = 50° from the top of the root in the combined case (N\_x = 6,514.8, N\_xy = 3,370.5 lb/in), where the shear has grown and the bending has not yet fallen off. The outer 0/90 cloth plies carry the shear in their weakest mode: τ₁₂ = 7.88 ksi against S = 13.44 ksi.

**Variables.** ε⁰ = mid-plane strain; ε₁₂ = strain in ply axes, with ε₁ = (ε\_x + ε\_y)/2 + (γ\_xy/2) sin 2θ and so on; σ₁₂ = \[Q\]ε₁₂.

**Proof.** With B = 0 and no wall moments, ε⁰ = \[a\]N and κ = 0:

```latex
\varepsilon_x=a_{11}N_x=2{,}708.6,\quad \varepsilon_y=a_{12}N_x=-752.4,\quad \gamma_{xy}=a_{66}N_{xy}=9{,}847.2\ \mu\varepsilon
```

```latex
\begin{aligned}
\text{0/90 cloth: }&\sigma_1=10.2369(2{,}708.6)+0.6142(-752.4)=27.27,\ \sigma_2=0.6142(2{,}708.6)+10.2369(-752.4)=-6.04,\ \tau_{12}=0.80(9{,}847.2)=7.88\ \text{ksi}\\
\text{45° cloth: }&\varepsilon_1=978.1+4{,}923.6=5{,}901.7,\ \varepsilon_2=978.1-4{,}923.6=-3{,}945.5,\ \gamma_{12}=-(\varepsilon_x-\varepsilon_y)=-3{,}461.0\ \mu\varepsilon\\
&\sigma_1=57.99,\ \sigma_2=-36.76,\ \tau_{12}=-2.77\ \text{ksi}\\
\text{0° tape: }&\sigma_1=18.8726(2{,}708.6)+0.5753(-752.4)=50.69,\ \sigma_2=0.12,\ \tau_{12}=0.85(9{,}847.2)=8.37\ \text{ksi}
\end{aligned}
```

| Ply type | σ₁ / X (load) | σ₂ / Y (load) | τ₁₂ / S (load) | Residual σ₁₂ (ksi), Step M8 |
| --- | --- | --- | --- | --- |
| 0/90 cloth (plies 1–4) | 27.27 / 112 = 0.24 | −6.04 / 82 = 0.07 | 7.88 / 13.44 = 0.59 | (1.00, −6.07, 0) |
| 45° cloth (plies 5, 8, 13) | 57.99 / 112 = 0.52 | −36.76 / 82 = 0.45 | 2.77 / 13.44 = 0.21 | (−2.53, −2.53, −0.59) |
| 0° tape | 50.69 / 274 = 0.18 | 0.12 / 9.5 = 0.01 | 8.37 / 19.55 = 0.43 | (0.34, 6.23, 0) |

The 45° cloth carries the torsion along its fibers, as ±45° plies should, and is far from failure. The 0/90 cloth sees the full laminate shear strain across its tows, and its shear ratio of 0.59 is the highest in the wall. The 0° tape sees almost no transverse stress from the load: the hoop strain is compressive (−752 µε) under axial tension.

**In the software.** Put N\_x = 6514.8 and N\_xy = 3370.5 lbf/in in the sidebar (or load the example "HW: Design-project tube wall, 0° tape + cloth, at its critical root point"). The Ply stresses tab plots σ₁, σ₂ and τ₁₂ through the thickness, with the residual alone dashed.

## Step M8: Cure residual stresses in a mixed wall

The cloth no longer cracks under residual stress, but the 0° tape now carries the residual tension instead: 3,272 µε across its fibers, 72 % of its 4,530 µε allowable. The difference from the all-tape wall is that the loads barely add to it, because the tape's transverse direction is the hoop direction.

**Variables.** ΔT = 70 − 350 = −280 °F; ε\_T = free laminate strain (Step M4); ε\_mech = ε\_T − α\_ply ΔT = the part of a ply's strain that makes stress.

**Proof.** The laminate shrinks freely by ε\_T = (−194, −928, 0) µε. Each ply would like to shrink by α ΔT on its own: 0° tape by (−112, −4,200), cloth by (−328, −328) in its own axes. The bond forces a common strain, and the difference is the mechanical strain:

```latex
\begin{aligned}
\text{0° tape: }&\varepsilon_1=-194+112=-82,\quad \varepsilon_2=-928+4{,}200=+3{,}272\ \mu\varepsilon\ \Rightarrow\ \sigma_2=0.5753(-82)+1.9175(3{,}272)=+6.23\ \text{ksi}\\
\text{0/90 cloth: }&\varepsilon_1=-194+328=+134,\quad \varepsilon_2=-928+328=-600\ \mu\varepsilon\ \Rightarrow\ \sigma_1=+1.00,\ \sigma_2=-6.07\ \text{ksi}\\
\text{45° cloth: }&\varepsilon_1=\varepsilon_2=\tfrac{134-600}2=-233,\quad \gamma_{12}=-(134+600)=-734\ \mu\varepsilon\ \Rightarrow\ \sigma_1=\sigma_2=-2.53,\ \tau_{12}=-0.59\ \text{ksi}
\end{aligned}
```

The tape wants to shrink 4,200 µε around the tube, but the cloth, with only 328 µε of thermal shrinkage, lets the wall shrink 928, so the tape is left in transverse tension: 6.23 ksi, 66 % of Y\_t = 9.5 ksi. The cloth is left in mild compression. None of the residual stresses in the cloth is near a cloth strength.

The tape's residual matters only when a load stretches the wall around the hoop. Under the combined case the hoop strain is negative (Step M7), which relieves it. Under bending alone, the compression side expands in the hoop direction by Poisson's effect (ε\_y = +694.5 µε at the bottom), and that is the one case where the tape's residual governs (Step M9). The same holds at a rigid root clamp, which stops the wall from contracting around the hoop (Step M12).

**In the software.** Sidebar › Environment: Cure (stress-free) 350 °F, Service 70 °F. The Ply stresses tab dashes the residual stress alone; the Properties tab gives the laminate CTEs. Command line: add `--dT -280` to `analyze` or `tube`.

## Step M9: Failure criteria for cloth and tape, and the strength ratio R

With residual stress included, the lowest R over all five cases is 1.570 by Hashin and 1.632 by max strain, both in the outer 0/90 cloth plies under combined loading, and 1.607 by max stress, in the 45° cloth (fill compression). Residual stress changes R by 2 % or less, except for max strain in bending alone, where the 0° tape's transverse residual drops R from 3.90 to 1.81 (still not critical). The interactive criteria are lower: Tsai–Wu 1.115 and Tsai–Hill 1.038, also in the 45° cloth (see the end of this step).

**Variables.** R = factor on the mechanical load at which a ply reaches its criterion, with the residual stress held fixed: σ = σ\_res + R σ\_mech. X\_t, X\_c (Y\_t, Y\_c) = warp (fill) strengths for cloth, fiber (transverse) for tape.

**Hashin for cloth.** In a woven ply both directions are fiber-dominated, so warp and fill get the same check (the fabric form of Matzenmiller, Lubliner and Taylor, used in LS-DYNA's MAT\_058):

```latex
\text{warp: }\Big(\frac{\sigma_1}{X_t}\Big)^2+\Big(\frac{\tau_{12}}S\Big)^2\ (\sigma_1\ge0),\ \ \Big(\frac{\sigma_1}{X_c}\Big)^2\ (\sigma_1<0);\qquad \text{fill: the same with }\sigma_2,\ Y_t,\ Y_c
```

The tape keeps the Hashin forms of the previous tab (fiber modes in σ₁, matrix modes in σ₂ and τ₁₂ with S\_T = Y\_c/2). A note on the software: until this week it applied the tape's matrix formulas to the cloth's fill direction, so a balanced cloth gave different answers for +T and −T. That is fixed, and the software now returns the same R for either torque direction.

**Proof: Hashin, combined case, θ = 50°, ply 1 (0/90 cloth).** σ₁ = 1.00 + 27.27R and τ₁₂ = 0 + 7.88R (ksi):

```latex
\Big(\frac{1.00+27.265R}{112}\Big)^2+\Big(\frac{7.878R}{13.44}\Big)^2=1\ \Rightarrow\ 0.40284R^2+0.004351R+0.0000799=1\ \Rightarrow\ R=1.570
```

The shear term is 0.3436 of the 0.4028 coefficient, 85 %, so this is really in-plane shear failure of the 0/90 cloth; the software labels it warp tension because the fabric form puts the shear inside the warp-tension check.

**Proof: max strain, combined case, θ = 90° (the side), ply 1.** A 0/90 ply sees the laminate shear strain directly, and its residual shear strain is zero:

```latex
\gamma_{12}=\gamma_{xy}=a_{66}N_{xy}=2.9216\times10^{-6}(3{,}523.1)=10{,}293\ \mu\varepsilon\ \Rightarrow\ R=\frac{16{,}800}{10{,}293}=1.632
```

**Proof: max strain, bending alone, bottom, 0° tape.** ε₂ = 3,272 (residual) + 694.5R (load), so R = (4,530 − 3,272)/694.5 = 1.812.

| Case | Hashin, no residual | Hashin, residual | Max strain, no residual | Max strain, residual |
| --- | --- | --- | --- | --- |
| 1. Torsion | 2.003, 0/90 cloth | 1.969, 45° cloth fill compression | 2.003, 0/90 cloth shear | 2.003 |
| 2. Axial | 10.10, 0/90 cloth | 10.01 | 8.896, 0° tape fiber tension | 8.971 |
| 3. Bending | 3.258, 0/90 cloth warp compression (bottom) | 3.298 | 3.900, same | 1.812, 0° tape transverse (bottom) |
| 4. Combined | 1.576, 0/90 cloth at θ = 50° | 1.570 | 1.632, 0/90 cloth shear at θ = 90° | 1.632 |
| 4r. Torque reversed | 1.576 at θ = 310° | 1.570 | 1.632 at θ = 270° | 1.632 |

**The interactive criteria disagree, and the difference matters for the design.** Max stress gives 1.607 (combined case with residual, θ = 135°), close to Hashin and max strain. Tsai–Wu gives 1.115 and Tsai–Hill 1.038 (combined case, torque reversed), both in the 45° cloth plies, which carry warp tension and fill compression at once (σ₁ = 58.0 and σ₂ = −36.8 ksi in Step M7). The interaction terms of both criteria, −σ₁σ₂/X² in Tsai–Hill and 2F₁₂σ₁σ₂ with F₁₂ = −½√(F₁₁F₂₂) in Tsai–Wu, add to the index when the two stresses have opposite signs. Those terms come from a transversely isotropic tape, where the transverse and through-thickness strengths are equal (Y = Z). A woven ply has X = Y and a far lower Z; Hill's own coefficient for such a ply has the opposite sign, so the in-plane forms overstate the interaction for cloth. Read the Tsai values as a conservative bound. Tsai–Hill is also not symmetric for reversed torque here (1.149 forward, 1.038 reversed), because it picks X by the sign of σ₁ alone. For comparison, the all-tape wall gives 1.20 (Tsai–Hill) and 1.12 (Tsai–Wu) without residual and 0.33 and 0.28 with it. If the class requires Tsai–Wu or Tsai–Hill for cloth, the mixed wall has to be sized to them; Step M15 gives that wall.

**In the software.** Sidebar › Failure analysis › Failure criterion. The Criteria tab gives R for all five criteria at the sidebar loads; Tools › Thin-walled tube checks every station of the tube with the chosen criterion. For one case at a time, set the other loads to zero.

## Step M10: Progressive failure: the first ply failure is the last

In the mixed wall the first failure is also ultimate: R = 1.570 (Hashin) and 1.632 (max strain), with residual stress. The all-tape wall cracks at 0.14 to 0.34 but its fibers hold to 2.07 to 2.95. The mixed wall is far better below 1.5 times the loads and has no reserve above its first failure.

**Variables.** Ply discount as in the previous tab: a ply that fails in a fiber mode loses its stiffness; one that fails in a matrix mode loses E₂, G₁₂ and ν₁₂. Failed-ply stiffness factor 10⁻⁶.

**Proof (event sequence at the critical stations, residual included).**

| Criterion | Load factor | Plies | What happens |
| --- | --- | --- | --- |
| Hashin (θ = 50°) | 1.570 | 1–4, 27–30 (0/90 cloth) | in-plane shear failure (labelled warp tension) |
|  | 1.570, cascade | 5, 8, 13, 18, 23, 26 (45° cloth) | warp tension: the shear they pick up breaks them |
|  | 1.570, cascade | 0° tape | matrix tension; laminate compliance rises 628,000 times, collapse |
| Max strain (θ = 90°) | 1.632 | 1–4, 27–30 | shear |
|  | 1.632, cascade | 45° cloth, then 0° tape | fill compression, then shear; collapse |

Without residual stress, max strain shows a small reserve (ultimate 1.688 after first failure at 1.632). With it, none.

**What it means for the criterion.** The usual split, first-ply failure at limit load and last-ply failure at ultimate, does not apply when the two coincide. The mixed wall is judged on first-ply R ≥ 1.5 at the design (limit) loads with residual stress, which is the same as no failure of any kind below ultimate load. Step M14 uses that.

**In the software.** The Failure sequence tab replays the cascade and plots the load–strain curve; Export › Results workbook writes the Progressive sheet. Command line: `crago-cla analyze "[0_4@B/45@B/0_2/45@B/0_4/45@B/0_2]s" -m "AS4/3501-6 tape (AE project)" --mat B="AS4/3501-6 cloth (AE project)" --Nx 6514.8 --Nxy 3370.5 --dT -280 -c hashin --units US`.

## Step M11: Tip deflection and tip twist

The tip moves 0.345 in down, 11 % less than the all-tape tube, and twists 4.43°, 45 % more. The sheet sets no limit on either; if the class or the customer has a twist limit, it would push the design toward more ±45° (Step M15).

**Variables.** δ = tip deflection (bending plus shear); φ = tip twist.

**Proof.**

```latex
\delta=\frac{VL^3}{3EI}+\frac{VL}{GA_s}=\frac{8{,}000(36^3)}{3(4.498\times10^8)}+\frac{8{,}000(36)}{4.199\times10^6}=0.2766+0.0686=0.345\ \text{in},\qquad \varphi=\frac{TL}{GJ}=\frac{275{,}000(36)}{1.280\times10^8}=0.0773\ \text{rad}=4.43^\circ
```

Shear is 20 % of the deflection here, against 12 % for all tape, because G\_xy is lower. Axial stretch: PL/EA = 65,000(36)/5.901 × 10⁷ = 0.040 in.

**In the software.** Tools › Thin-walled tube lists the tip deflection (bending alone in brackets), tip twist and stretch; the shell model of Step M12 confirms them.

## Step M12: Finite element check with the shell model (two materials)

The shell model, now with one MAT8 for the tape and one for the cloth, reproduces the beam stiffness exactly and confirms the strength away from the root: R = 1.50 to 1.51 with residual stress on the 48 × 36 mesh, 5 to 8 % below beam theory. At the idealized rigid clamp, R falls to 1.25 (Hashin) in the 0° tape, a root-fitting matter as in the all-tape design.

**Variables.** As in the previous tab. A cloth MAT8 has the same stiffness and strengths in directions 1 and 2, and the solver reads such a MAT8 as woven fabric for the Hashin check (NASTRAN's MAT8 has no fabric flag).

| Mesh | Criterion | Residual | Root R (rigid clamp) | Lowest R past x = 3 in | Beam theory at x = 3 in | Tip deflection (in) | Tip twist (°) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 36 × 24 | Hashin | no | 1.528 | 1.528 | 1.585 | 0.3459 | 4.468 |
| 36 × 24 | Hashin | yes | 1.324 (0° tape, matrix tension) | 1.522 | 1.581 | 0.3459 | 4.468 |
| 48 × 36 | Hashin | no | 1.523 | 1.535 | 1.585 | 0.3452 | 4.451 |
| 48 × 36 | Hashin | yes | 1.245 (0° tape, matrix tension) | 1.502 | 1.581 | 0.3452 | 4.451 |
| 48 × 36 | Max strain | no | 1.519 | 1.553 | 1.632 | 0.3452 | 4.451 |
| 48 × 36 | Max strain | yes | 1.475 (45° cloth) | 1.507 | 1.632 | 0.3452 | 4.451 |
| Beam theory |  |  |  |  |  | 0.3452 | 4.431 |

**Why the shell is 5 to 8 % lower away from the root.** It is the wall-twist effect of the previous tab's Step 12: each section rotates, the wall picks up a twisting curvature κ\_xy of about 1.5 φ′, and the plies farthest from the mid-plane get extra shear strain κ\_xy z. Here φ′ = T/GJ = 2.15 × 10⁻³ rad/in, 45 % more than for all tape, and the plies that govern, the 0/90 cloth, are exactly the outermost ones, so the effect is two to three times larger than the all-tape 2.5 %. This is why the recommendation is the 30-ply wall: the 28-ply wall passes beam theory (1.52) but falls to 1.44 to 1.48 in the shell model.

**At the root.** The rigid clamp holds the wall's radius, so near x = 0 the hoop strain cannot follow the load (Step M16). That adds hoop tension to the 0° tape's transverse residual, and Hashin's matrix check drops to 1.25 on the finer mesh. A real root is a bonded sleeve or a fitting, which is flexible, and it is designed together with the joint (Step M16).

**In the software.** Tools › Shell model from PATRAN or NASTRAN › Sample model › Design-project tube, current laminate: the sample now writes one MAT8 per material with each ply's own thickness. Command line: write the deck from Python with `tube_bdf(layup="[0_4@B/45@B/0_2/45@B/0_4/45@B/0_2]s", materials={"B": "AS4/3501-6 cloth (AE project)"}, n_circ=48, n_len=36)` (from `layuplab.fem_models`), then `crago-cla fem tube.bdf -c hashin --dT -280 --units "lbf, in, psi"`.

## Step M13: Buckling check (hand method, now also in the software)

The load factor to buckling is 1.73 with the side shear and 2.06 with the torsion-only shear, against 1.51 and 1.81 for the re-stacked all-tape wall. Torsion still dominates: R\_s = 0.511 against R\_c = 0.127.

**Variables.** As in the previous tab's Step 13: N\_cr = classical axial buckling load (Donnell, orthotropic); φ, γ = NASA SP-8007 knockdown parameter and factors; T\_cr = classical torsional buckling torque (SP-8007, moderate length); γ\_t = 0.67; λ solves λR\_c + (λR\_s)² = 1.

**Proof.**

```latex
\begin{aligned}
N_{cr}&=\min_{m,n}\frac{D_{11}\alpha^4+2(D_{12}+2D_{66})\alpha^2\beta^2+D_{22}\beta^4+\alpha^4/\big(R^2(a_{22}\alpha^4+(2a_{12}+a_{66})\alpha^2\beta^2+a_{11}\beta^4)\big)}{\alpha^2}=32{,}067\ \text{lb/in}\ \ (m=12,\ n=4,\ \text{half-wave }3.0\ \text{in})\\
t_{eq}&=\Big(\frac{D_{11}D_{22}}{A_{11}A_{22}}\Big)^{1/4}=\Big(\frac{6{,}383.8(4{,}823.3)}{2.4884\times10^6(1.0777\times10^6)}\Big)^{1/4}=0.05821\ \text{in},\quad \phi=\frac{\sqrt{R/t_{eq}}}{29.8}=0.2748,\quad \gamma_b=1-0.731(1-e^{-\phi})=0.8243\\
T_{cr}&=21.75\,D_{22}^{5/8}\Big(\frac1{a_{11}}\Big)^{3/8}\frac{R^{5/4}}{L^{1/2}}=21.75(200.49)(247.14)\frac{5.4885}{6}=985{,}800\ \text{in·lb},\quad N_{xy,cr}=\frac{0.67\,T_{cr}}{2\pi R^2}=6{,}895\ \text{lb/in}\\
R_c&=\frac{6{,}013.3-2{,}649.5}{0.8243(32{,}067)}=0.1272,\quad R_s=\frac{3{,}523.1}{6{,}895}=0.5109\ \Rightarrow\ \lambda=\frac{-R_c+\sqrt{R_c^2+4R_s^2}}{2R_s^2}=1.729\quad(\text{torsion-only }R_s=0.4164:\ \lambda=2.063)
\end{aligned}
```

| Case | R\_c | R\_s (side / torsion only) | λ (side / torsion only) |
| --- | --- | --- | --- |
| 1. Torsion | 0 | 0.4164 / 0.4164 | 2.402 / 2.402 |
| 2. Axial (tension) | 0 | 0 | no buckling |
| 3. Bending | 0.2275 | 0.0946 / 0 | 3.822 / 4.396 |
| 4. Combined (either torque sign) | 0.1272 | 0.5109 / 0.4164 | 1.729 / 2.063 |

**Why the 0/90 cloth goes outside.** SP-8007's torsion formula depends on the wall's hoop bending stiffness D₂₂ and its axial membrane stiffness 1/a₁₁. D₂₂ grows with Q̄₂₂ times the cube of the distance from the mid-plane, and Q̄₂₂ is 10.24 Msi for 0/90 cloth, 6.23 for 45° cloth and 1.92 for 0° tape (Step M3). The order search therefore puts the 0/90 cloth outermost and the tape in the core; every passing wall in the search came out that way. A 45° cloth ply outside instead (`[45@B/0_4@B/0_2/45@B/0_4/45@B/0_2]s`) gives λ = 1.68. The formula does not credit D₆₆, which is one reason it is conservative for ±45°-rich walls; confirm the knockdowns against the class method.

**In the software.** Tools › Thin-walled tube now prints the buckling load factor with both shear readings and a "Buckling and the root edge" table (N\_cr with its m and n, γ factors, T\_cr, R\_c and R\_s). The command line prints the same block under the strength results. On the all-tape wall it reproduces the previous tab's Step 13 exactly (1.431 / 1.722 and 1.510 / 1.812).

## Step M14: Design criterion and margins

Criterion for the mixed wall, at the sheet's loads taken as limit loads with FS = 1.5: no ply failure of any kind below 1.5 times the loads, with cure residual stress, in every load case; buckling factor ≥ 1.5. Because first-ply and last-ply failure coincide (Step M10), this one check covers both. Margin MS = R/1.5 − 1.

| Check | Value | MS | Status |
| --- | --- | --- | --- |
| First-ply R, Hashin, worst of 5 cases, residual | 1.570 | +0.047 | passes |
| First-ply R, max strain | 1.632 | +0.088 | passes |
| First-ply R, max stress | 1.607 | +0.071 | passes |
| First-ply R, Tsai–Wu / Tsai–Hill | 1.115 / 1.038 | −0.26 / −0.31 | fails if the class requires them for cloth (Step M9); R > 1 at limit load |
| Shell FE, lowest R past x = 3 in, Hashin / max strain, residual | 1.502 / 1.507 | +0.001 / +0.005 | passes |
| Buckling λ, side shear / torsion only | 1.729 / 2.063 | +0.15 / +0.38 | passes |
| Interlaminar shear at a rigid clamp (Step M16) | R = 7.88 | +4.3 | passes |
| Shell FE at the rigid clamp, Hashin with residual | 1.245 | −0.17 | root fitting item (Steps M12, M16) |
| Tip deflection 0.345 in, twist 4.43° | — | — | no limit given |

The margins on strength are thin by design: the wall was sized so that the shell model, not just beam theory, holds 1.5. Misalignment eats into them quickly (sensitivity section), so the layup tolerance has to be tight.

## Step M15: Sizing: the search, each load case, along the length, and regions

The software searched every mix of 0° tape, 45° cloth and 0/90 cloth between 0.17 and 0.22 in thick (102 ply sets, symmetric, at least 10 % of each family, no more than four identical plies together). For each set it checked strength in all five load cases with residual, then hill-climbed the stacking order for buckling with the exact Donnell search. Strength does not depend on ply order here (the wall carries running loads only, so ε⁰ = \[a\]N with \[A\] order-free), so order is free for buckling.

| Ply set per half (tape 0 / cloth 45 / cloth 0/90) | Plies | Weight (lb) | R Hashin / max strain, residual | λ side | Twist | Note |
| --- | --- | --- | --- | --- | --- | --- |
| 7 / 3 / 4 | 28 | 9.23 | 1.519 / 1.589 | 1.54 | 4.53° | lightest passing on beam theory; shell model 1.44 to 1.48 |
| 6 / 3 / 5 | 28 | 9.48 | 1.526 / 1.556 | 1.66 | 4.49° | shell model 1.39 to 1.50 |
| **8 / 3 / 4** | **30** | **9.75** | **1.570 / 1.632** | **1.73** | **4.43°** | **recommended: shell model 1.50 to 1.51** |
| 8 / 4 / 4 | 32 | 10.52 | 1.839 / 1.578 | 2.03 | 3.66° | stiffer in torsion; shell model 1.78 to 1.82 |
| 8 / 5 / 5 | 36 | 12.04 | 2.139 / 1.574 | 2.77 | 3.07° | lightest passing all five criteria (Tsai–Wu 1.622, Tsai–Hill 1.513) |

The last row, `[0_4@B/45@B/0@B/45_2@B/0_2/45@B/0_4/45@B/0_2]s`, is the wall to use if the class requires Tsai–Wu or Tsai–Hill for cloth: 0.2372 in, 12.04 lb, max stress 2.317, tip twist 3.07°, the same as all tape. Adding 45° cloth raises the Tsai values but leaves less tape to set the hoop expansion, so the tape's transverse residual (max strain) limits how far that goes.

**Each load case alone** (the sheet's first three cases; same rules, strength ≥ 1.5 with residual and λ ≥ 1.5):

| Case | Lightest mixed wall found | Plies / thickness / weight | Family | Set by |
| --- | --- | --- | --- | --- |
| 1. Torsion | \[0₄c/45c/0c/45c/0/45c/0₂\]s | 22 / 0.154 in / 7.92 lb | 50/27/23 | torsional buckling (λ = 1.52), R = 1.72 |
| 2. Axial | \[0/45c/0c\]s | 6 / 0.041 in / 2.14 lb | 50/33/17 | strength (R = 1.59); the 10 % rule sets the cloth |
| 3. Bending | \[45c/0₃c/0₃/0c/0₂\]s | 20 / 0.129 in / 6.64 lb | 70/10/20 | strength at the root (R = 1.92) and compression buckling (λ = 1.58) |
| 4. Combined | recommended wall | 30 / 0.191 in / 9.75 lb | 67/20/13 | strength in the shell model, then buckling |

Torsion alone is buckling-driven and wants 0/90 cloth outside for hoop stiffness; bending alone wants 0° plies and only varies along the length and around the tube; axial alone needs very little. The combined wall is close to the torsion wall plus the bending wall's 0° tape, which is why its 0° tape sits in the core.

**Along the length (combined case, residual).** Only the bending term falls off, and torsion sets most of the wall, so R barely rises:

| Wall | x = 0 | x = 12 in | x = 24 in | x = 36 in | λ side / torsion only |
| --- | --- | --- | --- | --- | --- |
| 30 plies (recommended) | 1.570 / 1.632 | 1.599 / 1.632 | 1.607 / 1.632 | 1.609 / 1.632 | 1.729 / 2.063 |
| 28 plies (two core tape plies dropped) | 1.518 / 1.594 | 1.555 / 1.594 | 1.566 / 1.594 | 1.569 / 1.594 | 1.533 / 1.830 |
| 26 plies (four dropped) | 1.462 / 1.555 | 1.510 / 1.555 | 1.524 / 1.555 | 1.528 / 1.555 | 1.349 / 1.612 |
| 24 plies (dropped further) | 1.329 / 1.478 | 1.405 / 1.478 | 1.406 / 1.478 | 1.407 / 1.478 | 1.012 / 1.212 |

(Hashin / max strain.) Torsional buckling rejects the 26-ply section outright. The 28-ply section passes beam theory and buckling past x = 12 in but not the shell model's 5 to 8 % knockdown, so the recommendation keeps 30 plies full length, as the all-tape design kept 36. If the class accepts beam theory for strength, dropping plies 15 and 16 (the mid-plane tape pair) at x = 12 in saves 0.35 lb (3.6 %).

**Regions and drop table (recommended).**

| Region | x (in) | Laminate | Plies | Notes |
| --- | --- | --- | --- | --- |
| Root pad-up | 0 to about 3 | 30-ply wall plus a stepped stack of 45° cloth sized with the joint | 30 + pad | carries the fitting; ramp down at about 20 times the dropped thickness (0.15 in per cloth ply) |
| Main wall | full length | \[0₄c/45c/0₂/45c/0₄/45c/0₂\]s | 30 | no drops |
| Optional, beam theory only | 12 to 36 | drop plies 15 and 16 | 28 | interior drop under continuous outer plies; re-check strength and buckling there |

The critical borders are at the root, where the pad-up ends inside the clamp boundary layer (about 2.5 in), and, only with the optional drop, at x = 12 in.

## Step M16: Interlaminar shear at the root and the root joint

Interlaminar shear at a rigid clamp peaks at 1.74 ksi and governs nowhere (R = 7.9). The root joint is the real question again: 9,126 lb/in at the top of the root. For a bonded joint the outer interface is cloth on cloth, which is weaker in shear than tape, so the lap gets longer than for all tape.

**Variables.** As in the previous tab's Step 16. S₁₃ is taken as each ply's S₁₂: 13.44 ksi for cloth, 19.55 ksi for tape.

**Proof.**

```latex
\begin{aligned}
w_\infty&=\varepsilon_yR=(-1{,}001\ \mu\varepsilon)(3.9045)=-0.00391\ \text{in (top of the root)},\qquad \beta=\Big(\frac1{4R^2D_{11}a_{22}}\Big)^{1/4}=1.279\ \text{in}^{-1},\quad \frac\pi\beta=2.46\ \text{in}\\
Q_x(0)&=4\beta^3D_{11}|w_\infty|=4(1.279)^3(6{,}383.8)(0.00391)=208.7\ \text{lb/in},\qquad \tau_{xz,\max}=1.592\,\frac{Q_x}h=1.592\,\frac{208.7}{0.191}=1{,}740\ \text{psi}
\end{aligned}
```

The peak sits in the 0° tape core (R = 19,550/1,740 = 11.2); the lowest ratio is in the 45° cloth ply 13, at about 1,706 psi against 13.44 ksi, R = 7.88. The edge shear is 40 % lower than in the all-tape wall (350 lb/in), because the mixed wall contracts less around the hoop under the axial load (ε\_y = −1,001 against −1,829 µε).

**Root joint.** The line load at the top of the root is √(8,662.8² + 2,870.9²) = 9,126 lb/in, the same as for all tape.

- *Bonded (recommended).* The bond is limited by the interface between plies 1 and 2, both 0/90 cloth here, so size on S₁₃ ≈ 13.44 ksi. A perfectly uniform bond needs 9,126/13,440 = 0.68 in of lap; with end peaks of about four times the average, as in the notes' example, about 2.7 in, against 1.9 in for the all-tape wall. Use a scarfed or stepped sleeve that runs past the 2.5 in boundary layer, about 3 in.
- *Bolted.* The wall's 67/20/13 family is far from the notes' 40/50/10 bolted-joint start, so a bolted root needs a large ±45° pad-up (45° cloth is the natural choice: it adds balanced ±45° in one ply and resists breakout). The bearing check of the previous tab (195 ksi on one row of 3/16 in bolts) applies unchanged: several rows and larger fasteners.

**In the software.** The "Root edge (rigid clamp)" row of Tools › Thin-walled tube and the last line of `crago-cla tube` give w∞, the decay length, Q\_x(0), the peak τ\_xz and R. The Interlaminar tab gives τ\_xz through the thickness for any Q\_x. Design checks lists the joint guidance.

## Sensitivity: misalignment, cloth thickness, geometry and boundary conditions

The mixed wall is most sensitive to fiber misalignment and to the cloth thickness assumption; geometry hardly matters.

**Misalignment.** Rotating the whole laminate by φ relative to the tube axis (a layup or mandrel error, or equivalently a misaligned load) moves part of the axial load into shear of the 0/90 cloth, which already governs. Because the torque reverses, both signs of φ occur in service, so the worst sign counts.

| φ | −5° | −3° | −2° | 0° | +2° | +3° | +5° |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Mixed, Hashin with residual | 1.493 | 1.535 | 1.558 | 1.570 | 1.465 | 1.367 | 1.190 |
| Mixed, max strain with residual | 1.679 | 1.673 | 1.665 | 1.632 | 1.580 | 1.548 | 1.385 |
| Mixed, buckling λ | 1.705 | 1.720 | 1.725 | 1.729 | 1.725 | 1.720 | 1.705 |
| All tape, Hashin without residual | 1.198 | 1.204 | — | 1.215 | — | 1.136 | 1.078 |

A ±3° error costs the mixed wall 13 % of its Hashin strength (±5° costs 24 %), against 6.5 % (11 %) for all tape. Holding ±2° keeps it at 1.47, just under 1.5. The 32-ply wall of Step M15 (Hashin 1.84) would cover ±3° with margin if the shop cannot hold ±2°.

**Cloth ply thickness (assumed 0.0077 in).** With 30 plies, a thinner cloth makes a thinner, weaker wall:

| Cloth t (in) | 0.0070 | 0.0075 | 0.0077 | 0.0080 | 0.0085 |
| --- | --- | --- | --- | --- | --- |
| Wall h (in) / weight (lb) | 0.1812 / 9.26 | 0.1882 / 9.61 | 0.1910 / 9.75 | 0.1952 / 9.96 | 0.2022 / 10.31 |
| R Hashin / max strain, residual | 1.469 / 1.518 | 1.541 / 1.600 | 1.570 / 1.632 | 1.613 / 1.681 | 1.683 / 1.762 |
| Buckling λ (side) | 1.532 | 1.671 | 1.729 | 1.817 | 1.968 |

Confirm the cured cloth thickness with the class or the prepreg supplier before finalizing; below about 0.0075 in the ply count has to go up.

**Geometry.** OD 7.9 / 8.0 / 8.1 in gives R = 1.534 / 1.570 / 1.607 and λ = 1.703 / 1.729 / 1.754. Length 35 / 36 / 37 in gives R = 1.574 / 1.570 / 1.566 and λ = 1.761 / 1.729 / 1.698.

**Boundary conditions.** A rigid clamp lowers the root R to 1.25 in the shell model (Step M12) and puts 209 lb/in of edge shear into the wall (Step M16). A real sleeve or fitting is more flexible, which lowers both; the root has to be designed and checked with the joint. Away from the root the wall-twist effect costs 5 to 8 % compared with beam theory.

## Manufacturing, weight and cost

**Weight.** 9.75 lb for the recommended wall, 2 % more than all tape (9.56 lb). The 28-ply wall is 9.23 lb (3.5 % less) if beam theory is the accepted strength check; the five-criteria wall is 12.04 lb (26 % more).

**Manufacturing.**

- 30 plies to lay instead of 36, and 14 of them cloth. One 45° cloth ply replaces a ±45° tape pair, so the off-axis layup is half the ply count, and cloth drapes on an 8 in mandrel more easily than tape at ±45° and 90°.
- The 0° tape plies run the full 36 in along the mandrel, the simplest tape cut there is.
- Cloth surfaces on both faces resist handling damage and drilling or machining breakout at the root.
- Fiber alignment is the critical tolerance (sensitivity section): ±2° or better on the tape and the 0/90 cloth.
- Cure at 350 °F as for all tape. The mixed wall does not microcrack at cool-down, which also keeps moisture paths out of the laminate.

**Cost drivers.** Woven prepreg usually costs more per pound than unidirectional tape, and 56 % of the wall's weight is cloth. Against that, the mixed wall has six fewer plies, half as many off-axis plies to orient, and no microcracking to inspect for or accept. The root joint (a bonded sleeve of about 3 in) and the fiber alignment tooling are the other cost items, the same as for all tape.

## Software walkthrough and the hand-calculation script

**In the app** (the browser page, the installed web app or the desktop app, from the `hybrid-tube` branch once it is merged):

1. Toolbar › Example › "HW: Design-project tube wall, 0° tape + cloth, at its critical root point (θ = 50°)". This loads the tape as material A, the cloth as material B, the wall, the critical-point loads, 350 °F cure and 70 °F service, Hashin, US units.
2. Check the stacking line: 30 plies, 0.191 in, family 66.7/20/13.3 %.
3. Properties: \[Q\] of each material, \[A\], \[B\], \[D\], moduli, CTEs (Steps M1–M4).
4. Ply stresses and Criteria: the ply stresses of Step M7 with the residual dashed, and R for all five criteria (Step M9).
5. Failure sequence: the cascade at R = 1.57 (Step M10).
6. Tools › Thin-walled tube (design defaults): R at every station, EA, EI, GJ, tip deflection and twist, the buckling factor and the root edge (Steps M5, M6, M11, M13, M16). Set loads to zero for the single cases, or a negative torque for case 4r. Change Station from root for R(x).
7. Tools › Shell model from PATRAN or NASTRAN › Sample model › Design-project tube, current laminate, with Temperatures set to the cure residual (Step M12).

**Command line.**

```bash
LAM="[0_4@B/45@B/0_2/45@B/0_4/45@B/0_2]s"
MAT=(-m "AS4/3501-6 tape (AE project)" --mat B="AS4/3501-6 cloth (AE project)")
TUBE="--OD 8 --L 36 --T 275000 --P 65000 --V 8000 --units US"

crago-cla parse "$LAM" "${MAT[@]}"                                  # Step M2: plies and family
crago-cla qbar -m "AS4/3501-6 cloth (AE project)" --angles 0,45 --units US   # Steps M1, M3
crago-cla analyze "$LAM" "${MAT[@]}" --units US                     # Step M4: ABD, moduli
crago-cla tube "$LAM" "${MAT[@]}" $TUBE --dT -280 -c hashin         # Steps M5-M9, M11, M13, M16
crago-cla tube "$LAM" "${MAT[@]}" $TUBE --dT -280 -c max_strain
crago-cla tube "$LAM" "${MAT[@]}" --OD 8 --L 36 --V 8000 --units US --dT -280 -c max_strain   # case 3 alone
crago-cla analyze "$LAM" "${MAT[@]}" --Nx 6514.8 --Nxy 3370.5 --dT -280 -c hashin --units US   # Step M10
```

**Hand-calculation script.** `hand_calcs_mixed.py` (sent in the chat on 6 December) does every step above with NumPy only: no Crago's CLA code. It builds \[Q\], \[Q̄\], \[A\], \[B\], \[D\] from the sheet's properties, the running loads for all five cases, the residual and mechanical ply strains, R for Hashin (with the cloth form) and max strain by solving the quadratic or linear equation for each mode, the tip response, the buckling search and the clamp edge. Run `python hand_calcs_mixed.py` for the recommended wall, or pass another wall from the outer ply to the mid-plane, for example `python hand_calcs_mixed.py C0,C0,C0,C0,C45,T0,C45,T0,T0,T0,T0,C45,T0,T0` for the 28-ply wall. Its output matches the software to every printed digit: R = 1.570 / 1.632, λ = 1.729 / 2.063, tip 0.3452 in, twist 4.431°, Q\_x(0) = 208.7 lb/in.

## Results summary and open decisions

**Recommended design.** \[0₄c/45c/0₂/45c/0₄/45c/0₂\]s: 16 plies of AS4/3501-6 tape at 0°, 8 plies of AS4/3501-6 cloth at 0/90 and 6 at 45°; 0.1910 in thick, 9.75 lb, full length with no drops, a bonded root sleeve of about 3 in.

| Quantity | Value |
| --- | --- |
| Family 0/±45/90 | 66.7 / 20.0 / 13.3 % |
| EA / EI / GJ | 5.90 × 10⁷ lb / 4.50 × 10⁸ / 1.28 × 10⁸ lb·in² |
| Worst first-ply R, residual (Hashin / max strain / max stress) | 1.570 / 1.632 / 1.607, combined case; equal for reversed torque |
| Tsai–Wu / Tsai–Hill, residual | 1.115 / 1.038 (45° cloth; see Step M9) |
| Last-ply R | equal to first-ply R (no reserve) |
| Single cases (Hashin, residual): torsion / axial / bending | 1.969 / 10.01 / 3.298 |
| Shell FE past 3 in, residual (48 × 36) | 1.502 / 1.507; rigid-clamp root 1.245 |
| Buckling λ, side / torsion only | 1.729 / 2.063 |
| Tip deflection / twist / stretch | 0.345 in / 4.43° / 0.040 in |
| Clamp edge Q\_x(0) / peak τ\_xz / R | 208.7 lb/in / 1,740 psi / 7.9 |
| Root line load | 9,126 lb/in |

**What to hand in.** The four-case results (Steps M6, M9, M13), the family and stacking choice (Steps M2, M15), the drop table and regions (Step M15), the root joint (Step M16), the sensitivity and manufacturing sections, and the comparison with all tape (the answer's table).

**Open decisions for Josh.**

- Which failure criterion the class wants for cloth. Hashin, max strain or max stress: the 30-ply wall. Tsai–Wu or Tsai–Hill: the 36-ply, 12.04 lb wall of Step M15.
- Whether beam theory alone may be used for strength. If yes, the 28-ply wall (9.23 lb), or the 30-ply wall with the optional drop at x = 12 in.
- The cured cloth ply thickness (0.0077 in assumed).
- The layup tolerance (±2° needed for this wall), or the 32-ply wall for more margin.
- Any limit on tip twist (4.43° here, 3.05° for all tape).
- The class buckling method and knockdowns, and which shear reading to use (both pass here).
- The root attachment and its allowables.
