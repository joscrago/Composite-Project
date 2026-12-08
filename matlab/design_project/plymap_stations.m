function xs = plymap_stations(pm, nx)
%PLYMAP_STATIONS  Evenly spaced stations plus each side of every ply boundary.
L = pm.geom.L;
xs = L * (0:nx-1) / (nx - 1); xs(end) = L;
b = plymap_breakpoints(pm); b = b(b > 0 & b < L);
xs = unique([xs, b, b - 1e-6 * L]);
end
