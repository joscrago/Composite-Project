function mats = project_materials()
%PROJECT_MATERIALS  AS4/3501-6 tape and cloth, room temperature dry, 350 F cure (design sheet values).
%   mats(1) = unidirectional tape, mats(2) = plain-weave cloth (1 = warp, 2 = fill).
%   Units: psi, in, 1/F, lb/in^3.  Strain allowables are from the design sheet.
%   CTEs and density are not on the sheet: typical standard-modulus carbon values (see the report).

rho = 1.5998984922497406 * 0.0361272920;    % 1.60 g/cm^3 -> lb/in^3

t.name = 'AS4/3501-6 tape';   t.fabric = false;
t.E1 = 18.7e6;  t.E2 = 1.9e6;  t.G12 = 0.85e6;  t.nu12 = 0.30;
t.Xt = 274e3;   t.Xc = 279.6e3; t.Yt = 9.5e3;   t.Yc = 38.9e3;  t.S = 19.55e3;
t.ST = 0.5 * t.Yc;               % transverse shear strength for the Hashin matrix-compression mode
t.e1t = 0.0098; t.e1c = 0.0113; t.e2t = 0.00453; t.e2c = 0.0113; t.g12u = 0.023;
t.a1 = 0.4e-6;  t.a2 = 15e-6;    % CTE, 1/F
t.t = 0.0052;   t.rho = rho;

c.name = 'AS4/3501-6 cloth';  c.fabric = true;
c.E1 = 10.2e6;  c.E2 = 10.2e6; c.G12 = 0.80e6; c.nu12 = 0.06;
c.Xt = 112e3;   c.Xc = 82e3;   c.Yt = 112e3;   c.Yc = 82e3;    c.S = 13.44e3;
c.ST = 0.5 * c.Yc;
c.e1t = 0.0122; c.e1c = 0.00975; c.e2t = 0.0122; c.e2c = 0.00975; c.g12u = 0.0168;
c.a1 = 1.17e-6; c.a2 = 1.17e-6;
c.t = 0.0077;   c.rho = rho;

mats = [t, c];
end
