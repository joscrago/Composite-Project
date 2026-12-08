%% Composite Structures Design Project - tailored composite tube with ply drops (main script)
%  Joshua Crago, University of Kansas, Fall 2026.  Instructor: Richard Hale.
%
%  Cantilever tube, OD 8 in, L 36 in, AS4/3501-6 tape and cloth (350 F cure), room temperature dry.
%  Loads: torque 275,000 in-lb (fully reversible), axial 65,000 lb, tip load 8,000 lb down, and all
%  three combined.  This script reproduces the software's ply-drop tool for every design:
%    - classical lamination theory with tape and cloth plies; cure residual stress held fixed (dT = -280 F)
%      while the mechanical load is scaled (load factor R);
%    - five failure criteria (max stress, max strain, Tsai-Hill, Tsai-Wu, Hashin with the fabric form for cloth);
%    - running loads in a tube whose wall changes along the length and around the circumference
%      (thin-walled beam theory: Nx from the section stiffness, Bredt torsion, transverse shear flow);
%    - tube buckling (Donnell axial, SP-8007 torsion and knockdowns, interaction), rigid-clamp edge,
%      tip deflection and twist, weight;
%    - flattened-tube maps of R and ply-drop layup diagrams (critical border sketch).
%  Files: design_definitions.m holds the ply solutions; every function has its own help text.
%  Runs in MATLAB R2016b or later and in GNU Octave 6 or later.

clear; close all; clc;
mats = project_materials();
geom = struct('OD', 8, 'L', 36);                   % in
dT = 70 - 350;                                     % F
T = 275000; P = 65000; V = 8000;                   % in-lb; lb, tension +; lb, downward +
CASES = struct('torsion', [T 0 0], 'torsion_rev', [-T 0 0], 'axial', [0 P 0], 'bending', [0 0 V], ...
               'combined', [T P V], 'reversed', [-T P V]);
CRITS = {'max_stress', 'max_strain', 'tsai_hill', 'tsai_wu', 'hashin'};
SHORT = {'MaxStress', 'MaxStrain', 'TsaiHill', 'TsaiWu', 'Hashin'};
NX = 13;                                           % evenly spaced stations (plus both sides of every drop)
NTH = 72;                                          % points around the circumference (5 deg)
make_figures = true;
outdir = 'figures';
if make_figures && ~exist(outdir, 'dir'), mkdir(outdir); end

D = design_definitions();
fid = fopen('results_matlab.csv', 'w');
fprintf(fid, 'design,case,criterion,R,x_in,theta_deg,mode,ply,plies_in_wall\n');
fid2 = fopen('results_matlab_other.csv', 'w');
fprintf(fid2, 'design,case,weight_lb,buckling_weakest,buckling_smeared,tip_in,twist_deg,stretch_in,clamp_R\n');
tic;
for d = 1:numel(D)
    pm = plymap_build(D(d).half, mats, geom, D(d).title);
    W = plymap_weight(pm);
    fprintf('\n=== %s  (%d-ply wall, %d ply pieces per half, %.3f lb) ===\n', D(d).title, pm.nlayers, pm.n / 2, W);
    fprintf('  designed to: %s (R >= 1.5), buckling lambda >= 1.5\n', strjoin(D(d).crits, ', '));
    fprintf('  %-12s %9s %9s %9s %9s %9s | %7s %7s | %7s %7s %6s\n', 'case', SHORT{:}, 'lam_wk', 'lam_av', ...
            'tip in', 'twist', 'clamp');
    worst = struct('R', Inf);
    for c = 1:numel(D(d).cases)
        cname = D(d).cases{c}; v = CASES.(cname);
        loads = struct('T', v(1), 'P', v(2), 'V', v(3));
        Rs = zeros(1, 5);
        for k = 1:5
            r = plymap_strength(pm, loads, CRITS{k}, dT, NX, NTH);
            Rs(k) = r.crit.R;
            fprintf(fid, '%s,%s,%s,%.10g,%.6g,%g,%s,%d,%d\n', D(d).key, cname, CRITS{k}, r.crit.R, r.crit.x, ...
                    r.crit.theta, r.crit.mode, r.crit.ply, r.crit.nplies);
            if any(strcmp(CRITS{k}, D(d).crits)) && r.crit.R < worst.R
                worst = r.crit; worst.res = r; worst.loads = loads; worst.case = cname;
            end
        end
        b = plymap_buckling(pm, loads, NTH, NX);
        s = plymap_stiffness(pm, loads, NTH);
        cl = root_clamp(pm, mats, geom, loads);
        fprintf(fid2, '%s,%s,%.10g,%.10g,%.10g,%.10g,%.10g,%.10g,%.10g\n', D(d).key, cname, W, b.lambda_weakest, ...
                b.lambda_smeared, s.tip_deflection, s.tip_twist_deg, s.stretch, cl.R);
        mark = repmat(' ', 1, 5); mark(ismember(CRITS, D(d).crits)) = '*';
        fprintf('  %-12s', cname);
        for k = 1:5, fprintf(' %8.3f%c', Rs(k), mark(k)); end
        fprintf(' | %7.3f %7.3f | %7.4f %6.3f %6.2f\n', b.lambda_weakest, b.lambda_smeared, ...
                s.tip_deflection, s.tip_twist_deg, cl.R);
    end
    fprintf('  * design criteria.  Lowest design R = %.3f (%s, %s) at x = %.2f in, theta = %g deg, %d-ply wall\n', ...
            worst.R, worst.case, worst.res.crit_name, worst.x, worst.theta, worst.nplies);
    if make_figures
        f1 = plot_flat_map(pm, worst.res, sprintf('%s, %s, %s', D(d).title, worst.case, worst.res.crit_name));
        print(f1, fullfile(outdir, sprintf('map_%s.png', D(d).key)), '-dpng', '-r110'); close(f1);
        f2 = plot_ply_drops(pm, D(d).title, [0 90 180]);
        print(f2, fullfile(outdir, sprintf('drops_%s.png', D(d).key)), '-dpng', '-r110'); close(f2);
    end
    print_drop_table(pm);
end
fclose(fid); fclose(fid2);
fprintf('\nDone in %.0f s. Results in results_matlab.csv and results_matlab_other.csv', toc);
if make_figures, fprintf('; figures in %s/', outdir); end
fprintf('\n');
