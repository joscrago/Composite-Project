function m = plymap_mask(pm, x, th)
%PLYMAP_MASK  Logical vector: which plies cover the point (x, th) of the flattened tube.
L = pm.geom.L; e = pm.ext;
x1 = min(e(:,2), L);
cx = (e(:,1) <= x & x < e(:,2)) | (x == L & x1 >= L & e(:,1) < L);
full = e(:,4) - e(:,3) >= 360 - 1e-9;
a = mod(e(:,3), 360); b = mod(e(:,4), 360); t = mod(th, 360);
ct = full | (a < b & a <= t & t < b) | (a >= b & (t >= a | t < b));
m = (cx & ct)';
end
