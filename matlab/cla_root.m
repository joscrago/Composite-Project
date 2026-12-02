function root = cla_root()
%CLA_ROOT  Folder of this copy of the Crago's CLA repository (the folder above this matlab folder).
root = string(fileparts(fileparts(mfilename("fullpath"))));
end
