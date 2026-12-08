function D = design_definitions()
%DESIGN_DEFINITIONS  The ply solutions of the design project (generated from the software's design file).
%   Each design: outer half of a symmetric wall, ply 1 = outer surface, one row per ply piece:
%       [angle  material(1 tape, 2 cloth)  x0  x1(in, Inf = tip)  th0  th1(deg)  layer]
%   A layer split into pieces (top band, sides, bottom band) has one row per piece; the pieces do not overlap.
%   cases: load cases the design is checked for; crits: the criteria it was designed to (R >= 1.5).

% Torsion only: the shear flow is the same everywhere, so one region (no drops).
D(1).key = 'torsion';
D(1).title = 'Torsion-only wall';
D(1).cases = {'torsion', 'torsion_rev'};
D(1).crits = {'hashin', 'max_strain', 'max_stress'};
D(1).half = [
      0 2  0  Inf    0  360   1   % cloth 0
      0 2  0  Inf    0  360   2   % cloth 0
      0 2  0  Inf    0  360   3   % cloth 0
      0 2  0  Inf    0  360   4   % cloth 0
     45 2  0  Inf    0  360   5   % cloth 45
      0 2  0  Inf    0  360   6   % cloth 0
     45 2  0  Inf    0  360   7   % cloth 45
      0 1  0  Inf    0  360   8   % tape  0
     45 2  0  Inf    0  360   9   % cloth 45
      0 1  0  Inf    0  360  10   % tape  0
      0 1  0  Inf    0  360  11   % tape  0
];

% Axial only: Nx is the same everywhere, so one region (no drops).
D(2).key = 'axial';
D(2).title = 'Axial-only wall';
D(2).cases = {'axial'};
D(2).crits = {'hashin', 'max_strain', 'max_stress'};
D(2).half = [
      0 1  0  Inf    0  360   1   % tape  0
     45 2  0  Inf    0  360   2   % cloth 45
      0 2  0  Inf    0  360   3   % cloth 0
];

% Bending only, uniform wall (the starting point for the drops).
D(3).key = 'bending_u';
D(3).title = 'Bending-only wall, no drops';
D(3).cases = {'bending'};
D(3).crits = {'hashin', 'max_strain', 'max_stress'};
D(3).half = [
     45 2  0  Inf    0  360   1   % cloth 45
      0 2  0  Inf    0  360   2   % cloth 0
      0 2  0  Inf    0  360   3   % cloth 0
      0 2  0  Inf    0  360   4   % cloth 0
      0 1  0  Inf    0  360   5   % tape  0
      0 1  0  Inf    0  360   6   % tape  0
      0 1  0  Inf    0  360   7   % tape  0
      0 2  0  Inf    0  360   8   % cloth 0
      0 1  0  Inf    0  360   9   % tape  0
      0 1  0  Inf    0  360  10   % tape  0
];

% Bending only: root pad of layer 10 on the top and bottom bands (+/-60 deg) to 6 in;
%   layer 9 stops at 15 in and layer 7 at 24 in (whole circumference).
D(4).key = 'bending';
D(4).title = 'Bending-only wall with drops';
D(4).cases = {'bending'};
D(4).crits = {'hashin', 'max_strain', 'max_stress'};
D(4).half = [
     45 2  0  Inf    0  360   1   % cloth 45
      0 2  0  Inf    0  360   2   % cloth 0
      0 2  0  Inf    0  360   3   % cloth 0
      0 2  0  Inf    0  360   4   % cloth 0
      0 1  0  Inf    0  360   5   % tape  0
      0 1  0  Inf    0  360   6   % tape  0
      0 1  0   24    0  360   7   % tape  0, layer 7
      0 2  0  Inf    0  360   8   % cloth 0
      0 1  0   15    0  360   9   % tape  0, layer 9
      0 1  0    6  300   60  10   % tape  0, layer 10a
      0 1  0    6  120  240  10   % tape  0, layer 10b
];

% Combined loads, 30-ply wall (Hashin, max strain, max stress), uniform.
D(5).key = 'c30_u';
D(5).title = 'Combined, 30-ply wall, no drops';
D(5).cases = {'torsion', 'torsion_rev', 'axial', 'bending', 'combined', 'reversed'};
D(5).crits = {'hashin', 'max_strain', 'max_stress'};
D(5).half = [
      0 2  0  Inf    0  360   1   % cloth 0
      0 2  0  Inf    0  360   2   % cloth 0
      0 2  0  Inf    0  360   3   % cloth 0
      0 2  0  Inf    0  360   4   % cloth 0
     45 2  0  Inf    0  360   5   % cloth 45
      0 1  0  Inf    0  360   6   % tape  0
      0 1  0  Inf    0  360   7   % tape  0
     45 2  0  Inf    0  360   8   % cloth 45
      0 1  0  Inf    0  360   9   % tape  0
      0 1  0  Inf    0  360  10   % tape  0
      0 1  0  Inf    0  360  11   % tape  0
      0 1  0  Inf    0  360  12   % tape  0
     45 2  0  Inf    0  360  13   % cloth 45
      0 1  0  Inf    0  360  14   % tape  0
      0 1  0  Inf    0  360  15   % tape  0
];

% Combined loads, 30-ply wall: layer 15 (center tape) only on the top and bottom bands (+/-45 deg)
%   to 12 in; layer 14 stops at 21 in.
D(6).key = 'c30';
D(6).title = 'Combined, 30-ply wall with drops';
D(6).cases = {'torsion', 'torsion_rev', 'axial', 'bending', 'combined', 'reversed'};
D(6).crits = {'hashin', 'max_strain', 'max_stress'};
D(6).half = [
      0 2  0  Inf    0  360   1   % cloth 0
      0 2  0  Inf    0  360   2   % cloth 0
      0 2  0  Inf    0  360   3   % cloth 0
      0 2  0  Inf    0  360   4   % cloth 0
     45 2  0  Inf    0  360   5   % cloth 45
      0 1  0  Inf    0  360   6   % tape  0
      0 1  0  Inf    0  360   7   % tape  0
     45 2  0  Inf    0  360   8   % cloth 45
      0 1  0  Inf    0  360   9   % tape  0
      0 1  0  Inf    0  360  10   % tape  0
      0 1  0  Inf    0  360  11   % tape  0
      0 1  0  Inf    0  360  12   % tape  0
     45 2  0  Inf    0  360  13   % cloth 45
      0 1  0   21    0  360  14   % tape  0, layer 14
      0 1  0   12  315   45  15   % tape  0, layer 15a
      0 1  0   12  135  225  15   % tape  0, layer 15b
];

% Combined loads, 36-ply wall (Tsai-Wu, Tsai-Hill), uniform.
D(7).key = 'c36_u';
D(7).title = 'Combined, 36-ply wall, no drops';
D(7).cases = {'torsion', 'torsion_rev', 'axial', 'bending', 'combined', 'reversed'};
D(7).crits = {'tsai_wu', 'tsai_hill'};
D(7).half = [
      0 2  0  Inf    0  360   1   % cloth 0
      0 2  0  Inf    0  360   2   % cloth 0
      0 2  0  Inf    0  360   3   % cloth 0
      0 2  0  Inf    0  360   4   % cloth 0
     45 2  0  Inf    0  360   5   % cloth 45
      0 2  0  Inf    0  360   6   % cloth 0
     45 2  0  Inf    0  360   7   % cloth 45
     45 2  0  Inf    0  360   8   % cloth 45
      0 1  0  Inf    0  360   9   % tape  0
      0 1  0  Inf    0  360  10   % tape  0
     45 2  0  Inf    0  360  11   % cloth 45
      0 1  0  Inf    0  360  12   % tape  0
      0 1  0  Inf    0  360  13   % tape  0
      0 1  0  Inf    0  360  14   % tape  0
      0 1  0  Inf    0  360  15   % tape  0
     45 2  0  Inf    0  360  16   % cloth 45
      0 1  0  Inf    0  360  17   % tape  0
      0 1  0  Inf    0  360  18   % tape  0
];

% Combined loads, 36-ply wall: layers 17 and 18 (the four center tape plies) run full length on the
%   sides (45-135 and 225-315 deg) and stop at 12 in on the top and bottom quadrants.
D(8).key = 'c36';
D(8).title = 'Combined, 36-ply wall with drops';
D(8).cases = {'torsion', 'torsion_rev', 'axial', 'bending', 'combined', 'reversed'};
D(8).crits = {'tsai_wu', 'tsai_hill'};
D(8).half = [
      0 2  0  Inf    0  360   1   % cloth 0
      0 2  0  Inf    0  360   2   % cloth 0
      0 2  0  Inf    0  360   3   % cloth 0
      0 2  0  Inf    0  360   4   % cloth 0
     45 2  0  Inf    0  360   5   % cloth 45
      0 2  0  Inf    0  360   6   % cloth 0
     45 2  0  Inf    0  360   7   % cloth 45
     45 2  0  Inf    0  360   8   % cloth 45
      0 1  0  Inf    0  360   9   % tape  0
      0 1  0  Inf    0  360  10   % tape  0
     45 2  0  Inf    0  360  11   % cloth 45
      0 1  0  Inf    0  360  12   % tape  0
      0 1  0  Inf    0  360  13   % tape  0
      0 1  0  Inf    0  360  14   % tape  0
      0 1  0  Inf    0  360  15   % tape  0
     45 2  0  Inf    0  360  16   % cloth 45
      0 1  0   12  315   45  17   % tape  0, layer 17a
      0 1  0  Inf   45  135  17   % tape  0, layer 17b
      0 1  0   12  135  225  17   % tape  0, layer 17c
      0 1  0  Inf  225  315  17   % tape  0, layer 17d
      0 1  0   12  315   45  18   % tape  0, layer 18a
      0 1  0  Inf   45  135  18   % tape  0, layer 18b
      0 1  0   12  135  225  18   % tape  0, layer 18c
      0 1  0  Inf  225  315  18   % tape  0, layer 18d
];

end
