function [th, Nx, Nxy, s] = tube_section_loads(pm, loads, x, n)
%TUBE_SECTION_LOADS  Running loads around the tube at station x (lb/in).
%   loads: T torque (in-lb), P axial (lb, tension +), V tip load (lb, down +); M = V (L - x).
%   Nx = k (e0 + kappa R cos(theta)) with [K0 K1; K1 K2][e0; kappa] = [P; M]
%   Nxy = T / (2 Am) (Bredt) + V q_unit
s = tube_section(pm, x, n);
M = loads.V * (pm.geom.L - x);
v = s.K \ [loads.P; M];
Nx = s.k .* (v(1) + v(2) * s.R .* cosd(s.theta));
Nxy = loads.T / (2 * s.Am) + loads.V * s.q_unit;
th = s.theta;
end
