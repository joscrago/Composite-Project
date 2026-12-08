function out = laminate_fpf(lam, mats, Nxy, crit, dT)
%LAMINATE_FPF  First-ply failure load factor of a laminate for several membrane load cases.
%   Nxy is 3xn: columns (Nx; Ny; Nxy) in lb/in.  The residual thermal stress from dT is held fixed
%   and the mechanical load is scaled by R.  Returns out.R (1xn), out.ply (governing ply of each
%   column, 1 = outer) and out.mode (cell of mode names).
%   Membrane loads on a symmetric laminate give the same stress through each ply and in every ply
%   of the same material and angle, so those are evaluated once.
n = size(Nxy, 2);
[s0, e0] = ply_stresses(lam, zeros(3,1), zeros(3,1), dT);       % residual
[sx, ex] = ply_stresses(lam, [1;0;0], zeros(3,1), 0);             % per unit Nx, Ny, Nxy
[sy, ey] = ply_stresses(lam, [0;1;0], zeros(3,1), 0);
[ss, es] = ply_stresses(lam, [0;0;1], zeros(3,1), 0);
membrane = all(lam.B(:) == 0);
if membrane
    [rep, grp] = ply_types(lam);                                               % one ply per type
    pts = 2;                                                                   % mid-ply
else
    rep = (1:lam.n)'; grp = rep; pts = 1:3;
end
Rbest = inf(1, n); pbest = ones(1, n); mbest = repmat({''}, 1, n);
for r = 1:numel(rep)
    k = rep(r); m = mats(lam.matid(k));
    for p = pts
        S1 = sx(:,p,k) * Nxy(1,:) + sy(:,p,k) * Nxy(2,:) + ss(:,p,k) * Nxy(3,:);
        E1 = ex(:,p,k) * Nxy(1,:) + ey(:,p,k) * Nxy(2,:) + es(:,p,k) * Nxy(3,:);
        R = strength_ratio(crit, s0(:,p,k), S1, e0(:,p,k), E1, m);
        better = R < Rbest * (1 - 1e-9);
        if any(better)
            Rbest(better) = R(better); pbest(better) = k;
            for j = find(better & isfinite(R))
                mbest{j} = governing_mode(crit, s0(:,p,k) + R(j) * S1(:,j), e0(:,p,k) + R(j) * E1(:,j), m);
            end
        end
    end
end
out.R = Rbest; out.ply = pbest; out.mode = mbest;
if membrane
    out.plies_of_type = arrayfun(@(k) find(grp == grp(k))', pbest, 'UniformOutput', false);
end
end

function mode = governing_mode(crit, s, e, m)
if any(strcmp(crit, {'tsai_hill', 'tsai_wu'}))        % interactive: largest stress/strength ratio
    tol = 1e-9 * max(abs(s)); s(abs(s) < tol) = 0;
    r = [abs(s(1)) / (m.Xt * (s(1) >= 0) + m.Xc * (s(1) < 0)), ...
         abs(s(2)) / (m.Yt * (s(2) >= 0) + m.Yc * (s(2) < 0)), abs(s(3)) / m.S];
    nm = {ifelse(s(1) >= 0, 'FT', 'FC'), ifelse(s(2) >= 0, 'MT', 'MC'), 'S'};
    [~, i] = max(r); mode = nm{i};
else
    [~, idx, names] = failure_index(crit, s, e, m);
    [~, i] = max(idx); mode = names{i};
end
end

function [rep, grp] = ply_types(lam)
% rep: first ply of each (angle, material) type; grp(k): type of ply k
rep = []; grp = zeros(lam.n, 1);
for k = 1:lam.n
    j = find(lam.angles(rep) == lam.angles(k) & lam.matid(rep) == lam.matid(k), 1);
    if isempty(j), rep(end+1, 1) = k; j = numel(rep); end %#ok<AGROW>
    grp(k) = j;
end
end

function v = ifelse(c, a, b)
if c, v = a; else, v = b; end
end
