function T = T_sigma(th)
%T_SIGMA  Stress transformation {s1;s2;t12} = T_sigma*{sx;sy;txy}, th in degrees.
c = cosd(th); s = sind(th);
T = [c^2, s^2, 2*c*s; s^2, c^2, -2*c*s; -c*s, c*s, c^2 - s^2];
end
