function T = T_eps(th)
%T_EPS  Strain transformation, engineering shear: {e1;e2;g12} = T_eps*{ex;ey;gxy}.
c = cosd(th); s = sind(th);
T = [c^2, s^2, c*s; s^2, c^2, -c*s; -2*c*s, 2*c*s, c^2 - s^2];
end
