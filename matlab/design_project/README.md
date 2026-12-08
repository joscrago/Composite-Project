# Composite structures design project: MATLAB code

Reproduces the software's ply-drop tool for the tailored tube (OD 8 in, L 36 in, AS4/3501-6 tape and cloth).

**Run:** open this folder in MATLAB (R2016b or later; GNU Octave 6+ also works) and run `design_project_main`.
It prints, for every design and load case, the lowest load factor R under all five criteria (* marks the
criteria the design was sized to), the buckling load factor (weakest local wall / wall averaged around the
tube), tip deflection, tip twist and the rigid-clamp edge check, then the drop table. It writes
`results_matlab.csv`, `results_matlab_other.csv` and, in `figures/`, a flattened-tube map of R and a ply-drop
layup diagram for each design. A full run takes a few minutes in MATLAB.

| File | What it does |
|---|---|
| `design_project_main.m` | main script: inputs, loops over designs and load cases, tables, figures |
| `design_definitions.m` | the ply solutions (ply pieces with their extents on the flattened tube) |
| `project_materials.m` | tape and cloth properties (design sheet, US units) |
| `lamina_Q.m`, `T_sigma.m`, `T_eps.m`, `laminate_abd.m`, `ply_stresses.m` | CLT with residual thermal stress |
| `failure_index.m`, `strength_ratio.m`, `laminate_fpf.m` | five criteria, load factor with the residual held fixed |
| `plymap_build.m`, `plymap_mask.m`, `plymap_local.m`, `plymap_breakpoints.m`, `plymap_stations.m` | ply map: which plies cover each point |
| `tube_section.m`, `tube_section_loads.m` | running loads Nx, Nxy in a wall that varies around and along the tube |
| `plymap_strength.m` | R over the flattened tube for one load case and criterion |
| `buckling_from_stiffness.m`, `plymap_buckling.m` | tube buckling (Donnell + SP-8007), weakest and averaged wall |
| `plymap_stiffness.m`, `plymap_weight.m`, `clamp_edge.m`, `root_clamp.m` | deflection, twist, weight, root edge |
| `plot_flat_map.m`, `plot_ply_drops.m`, `ply_colors.m`, `print_drop_table.m` | figures and drop table |

Sign conventions: x from the clamped root, theta from the top of the tube; a downward tip load puts the top
in tension. Ply 1 is the outer surface; the inner half mirrors the outer half.
