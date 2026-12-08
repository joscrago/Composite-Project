function res = plymap_strength(pm, loads, crit, dT, nx, n)
%PLYMAP_STRENGTH  First-ply failure load factor R over the flattened tube for one load case.
%   res.R(i, j) at station res.xs(i) and angle res.theta(j); res.crit: the lowest R with its place,
%   mode, governing ply (full-stack number) and the number of plies in the local wall.
if nargin < 5, nx = 13; end
if nargin < 6, n = 72; end
xs = plymap_stations(pm, nx);
R = inf(numel(xs), n); P = zeros(numel(xs), n); MODE = cell(numel(xs), n); NP = zeros(numel(xs), n);
NX = zeros(numel(xs), n); NXY = zeros(numel(xs), n);
for i = 1:numel(xs)
    [th, Nx, Nxy, s] = tube_section_loads(pm, loads, xs(i), n);
    NX(i,:) = Nx; NXY(i,:) = Nxy; NP(i,:) = sum(s.masks, 2)';
    [keys, ~, grp] = unique(char('0' + s.masks), 'rows');
    for g = 1:size(keys, 1)
        j = find(grp == g)';
        j = j(Nx(j) ~= 0 | Nxy(j) ~= 0);
        if isempty(j), continue; end
        lam = plymap_local(pm, keys(g,:) == '1');
        o = laminate_fpf(lam, pm.mats, [Nx(j); zeros(size(j)); Nxy(j)], crit, dT);
        R(i,j) = o.R; P(i,j) = lam.plies(o.ply); MODE(i,j) = o.mode;
    end
end
res.xs = xs; res.theta = th; res.R = R; res.ply = P; res.mode = MODE; res.nplies = NP;
res.Nx = NX; res.Nxy = NXY; res.crit_name = crit;
Rt = R'; [~, q] = min(Rt(:));                        % first lowest point, row by row
[j, i] = ind2sub(size(Rt), q);
res.crit = struct('R', R(i,j), 'x', xs(i), 'theta', th(j), 'mode', MODE{i,j}, 'ply', P(i,j), ...
                  'nplies', NP(i,j), 'Nx', NX(i,j), 'Nxy', NXY(i,j));
end
