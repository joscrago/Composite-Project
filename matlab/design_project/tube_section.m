function s = tube_section(pm, x, n)
%TUBE_SECTION  Cross-section of a tailored tube at station x, n points around the circumference.
%   Thin-walled beam theory with a wall that varies around the circumference (Ny = 0):
%     k = 1/a11 of the local laminate (axial membrane stiffness per unit length)
%     K = [K0 K1; K1 K2], K0 = int k ds, K1 = int k z ds, K2 = int k z^2 ds, z = R cos(theta)
%     transverse shear flow per unit V: q = q0 - int k (de0 + dk z) ds with [de0; dk] = K \ [0; -1],
%     and q0 chosen so the shear flow has no torque about the axis (V acts through the axis).
%   Each point j owns the cell theta_j +/- dtheta/2; the cell integrals of cos and cos^2 are exact,
%   so a uniform wall gives the textbook results exactly.
th = (0:n-1) * 360 / n; d = 2*pi/n;
h = zeros(1,n); k = zeros(1,n); a66 = zeros(1,n); masks = false(n, pm.n);
for j = 1:n
    masks(j,:) = plymap_mask(pm, x, th(j));
    lam = plymap_local(pm, masks(j,:));
    a = inv(lam.A);
    h(j) = lam.h; k(j) = 1 / a(1,1); a66(j) = a(3,3);
end
R = pm.geom.OD / 2 - h / 2;
t = th * pi / 180; lo = t - d/2; hi = t + d/2;
I1 = sin(hi) - sin(lo);
I2 = d/2 + (sin(2*hi) - sin(2*lo)) / 4;
K = [sum(k .* R * d), sum(k .* R.^2 .* I1); sum(k .* R.^2 .* I1), sum(k .* R.^3 .* I2)];
Am = 0.5 * sum(R.^2 * d);
v = K \ [0; -1]; de0 = v(1); dk = v(2);
lowhalf = k .* R .* (de0 * d/2 + dk * R .* (sin(t) - sin(lo)));
cellint = k .* R .* (de0 * d + dk * R .* I1);
acc = k(1) * R(1) * (de0 * d/2 + dk * R(1) * (sin(hi(1)) - sin(t(1))));
cum = zeros(1, n);
for j = 2:n
    cum(j) = acc + lowhalf(j);
    acc = acc + cellint(j);
end
qo = -cum;
q0 = -sum(qo .* R.^2) / sum(R.^2);
s.x = x; s.theta = th; s.masks = masks; s.h = h; s.R = R; s.k = k; s.a66 = a66;
s.K = K; s.Am = Am; s.q_unit = qo + q0;
end
