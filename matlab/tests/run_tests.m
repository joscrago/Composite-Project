% Tests for the MATLAB helpers, run by .github/workflows/matlab.yml:
%   addpath("matlab/tests"); run_tests
% A local repository stands in for GitHub: it checks a fresh clone, an update, that local edits block an
% update, and that cla_install writes one startup block, keeps the user's own lines and removes cleanly.

src = string(fileparts(fileparts(fileparts(mfilename("fullpath")))));
tmp = string(tempname);
mkdir(tmp);
oldPath = path;
restorePath = onCleanup(@() path(oldPath));

% "GitHub": a repository with the helpers and pyproject.toml
up = fullfile(tmp, "upstream");
mkdir(up);
copyfile(fullfile(src, "matlab"), fullfile(up, "matlab"));
copyfile(fullfile(src, "pyproject.toml"), fullfile(up, "pyproject.toml"));
upRepo = gitinit(up);
add(upRepo, filesIn(up));
commit(upRepo, Message="First version");

% the user's copy
local = fullfile(tmp, "local");
gitclone(up, local);
addpath(fullfile(local, "matlab"));
assert(cla_root() == local, "cla_root should be the clone, got " + cla_root())

info = cla_update();
assert(info.status == "up-to-date", "a fresh clone should be up to date, got " + info.status)

% a new version is published
writelines("news", fullfile(up, "NEWS.txt"));
toml = fullfile(up, "pyproject.toml");
writelines(regexprep(readlines(toml), '^version = ".*"$', 'version = "99.0.0"'), toml);
add(upRepo, [fullfile(up, "NEWS.txt"), toml]);
commit(upRepo, Message="Version 99" + newline + newline + "details");

info = cla_update("quiet");
assert(info.status == "updated", "expected an update, got " + info.status)
assert(info.version == "99.0.0" && cla_version() == "99.0.0", "version after the update: " + info.version)
assert(info.message == "Version 99", "message: " + info.message)
assert(isfile(fullfile(local, "NEWS.txt")), "the new file should arrive")
assert(info.from ~= info.to)
again = cla_update("quiet");
assert(again.status == "up-to-date", "a second update should find nothing new, got " + again.status)

% an edit in the user's copy blocks the next update and is kept
writelines("my edit", fullfile(local, "NEWS.txt"));
writelines("more news", fullfile(up, "NEWS2.txt"));
add(upRepo, fullfile(up, "NEWS2.txt"));
commit(upRepo, Message="More news");
info = cla_update();
assert(info.status == "local-changes", "expected local-changes, got " + info.status)
assert(~isfile(fullfile(local, "NEWS2.txt")), "nothing should be pulled over local edits")
assert(strip(fileread(fullfile(local, "NEWS.txt"))) == "my edit", "the user's edit must survive")

% the startup block
userFolder = fullfile(tmp, "user");
mkdir(userFolder);
writelines(["% my startup"; "myStartupRan = true;"], fullfile(userFolder, "startup.m"));
cla_install(Folder=userFolder);
cla_install(Folder=userFolder);
txt = string(fileread(fullfile(userFolder, "startup.m")));
assert(count(txt, "% >>> Crago's CLA") == 1, "exactly one block after installing twice")
assert(contains(txt, "myStartupRan = true;"), "the user's own startup lines are kept")
assert(contains(txt, fullfile(local, "matlab")), "the block points at the repository")
clear cla_update
run(fullfile(userFolder, "startup.m"));       % the block runs without error (it reports the local edit)
assert(myStartupRan)
cla_install(Folder=userFolder, Remove=true);
txt = string(fileread(fullfile(userFolder, "startup.m")));
assert(~contains(txt, "Crago's CLA") && contains(txt, "myStartupRan = true;"), "remove takes out only the block")

disp("All MATLAB helper tests passed.")

function f = filesIn(folder)
d = dir(fullfile(folder, "**", "*"));
d = d(~[d.isdir]);
f = string(fullfile({d.folder}, {d.name}));
f = f(~contains(f, filesep + ".git" + filesep));
end
