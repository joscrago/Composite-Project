function [W, area] = plymap_weight(pm)
%PLYMAP_WEIGHT  Weight (lb) from each ply's area at its own radius: the outer mold line less the plies
%   above it that cover the middle of its extent.  area(k) in in^2.
L = pm.geom.L; e = pm.ext; area = zeros(1, pm.n); W = 0;
for k = 1:pm.n
    x0 = max(e(k,1), 0); x1 = min(e(k,2), L);
    arc = plyarc(e(k,:));
    xm = 0.5 * (x0 + x1); tm = mod(e(k,3) + 0.5 * arc, 360);
    above = plymap_mask(pm, xm, tm); above(k:end) = false;
    depth = sum(arrayfun(@(i) pm.mats(i).t, pm.matid(above)));
    m = pm.mats(pm.matid(k));
    Rk = pm.geom.OD / 2 - depth - m.t / 2;
    area(k) = max(x1 - x0, 0) * arc * pi / 180 * Rk;
    W = W + m.rho * area(k) * m.t;
end
end

function a = plyarc(e)
if e(4) - e(3) >= 360 - 1e-9, a = 360; else, a = mod(e(4) - e(3), 360); end
end
