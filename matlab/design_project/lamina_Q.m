function Q = lamina_Q(m)
%LAMINA_Q  Reduced (plane-stress) stiffness of a lamina in its 1-2 axes.
nu21 = m.nu12 * m.E2 / m.E1;
d = 1 - m.nu12 * nu21;
Q = [m.E1/d, m.nu12*m.E2/d, 0; m.nu12*m.E2/d, m.E2/d, 0; 0, 0, m.G12];
end
