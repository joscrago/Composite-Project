function pm = plymap_build(half, mats, geom, name)
%PLYMAP_BUILD  Ply map of a tube wall with ply drops.
%   half: one row per ply of the outer half of a symmetric stack, ply 1 = outer surface:
%         [angle, material (1 tape, 2 cloth), x0, x1, th0, th1, layer]   (layer optional)
%   Each ply covers the rectangle x0 <= x < x1 (in, x = 0 at the clamped root; x1 = Inf runs to the tip)
%   and th0 <= theta < th1 (deg from the top of the tube; th0 > th1 wraps through 0, th1 - th0 = 360 is the
%   whole circumference) of the flattened tube.  The inner half mirrors the outer half (symmetric drops).
%   Two rows with the same angle and material that do not overlap are two pieces of one layer.
%   geom: struct with OD and L (in).
if nargin < 4, name = ''; end
if size(half, 2) < 7, half(:,7) = (1:size(half,1))'; end
nl = max(half(:,7));
full = [half; flipud(half)];
full(end/2+1:end, 7) = 2 * nl + 1 - full(end/2+1:end, 7);     % mirror layer numbers
pm.name = name;
pm.angles = full(:,1)'; pm.matid = full(:,2)';
pm.ext = full(:,3:6);
pm.layer = full(:,7)'; pm.nlayers = 2 * nl;
pm.n = size(full, 1);
pm.geom = geom; pm.mats = mats;
pm.lam = laminate_abd(pm.angles, pm.matid, mats);          % every ply (for numbering only)
pm.cache = containers.Map('KeyType', 'char', 'ValueType', 'any');
end
