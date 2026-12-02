function v = cla_version()
%CLA_VERSION  Version of this copy of Crago's CLA, e.g. "0.10.0", read from pyproject.toml.
txt = fileread(fullfile(cla_root(), "pyproject.toml"));
tok = regexp(txt, '^version\s*=\s*"([^"]+)"', "tokens", "once", "lineanchors");
if isempty(tok)
    v = "unknown";
else
    v = string(tok{1});
end
end
