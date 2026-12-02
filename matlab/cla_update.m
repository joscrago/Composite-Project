function info = cla_update(mode)
%CLA_UPDATE  Get the latest Crago's CLA from GitHub.
%   CLA_UPDATE pulls the latest version into this copy of the repository and says what changed.
%   CLA_UPDATE("quiet") prints only when something changed or needs your attention. The startup block that
%   CLA_INSTALL adds to startup.m uses it, so MATLAB updates the project every time it starts.
%
%   INFO = CLA_UPDATE(...) also returns a struct:
%       status   "updated", "up-to-date", "local-changes", "detached", "offline" or "no-git"
%       version  the version after the update, e.g. "0.10.0"
%       from,to  the commit IDs before and after
%       message  the first line of the newest commit's message
%
%   It never overwrites your own edits. If files inside the repository folder were changed, it pulls nothing
%   and lists them. Keep your own work in a folder outside the repository.
%
%   Uses MATLAB's built-in Git (R2023b or later); older releases use command-line Git if it is installed.
%   See also CLA_INSTALL, CLA_APP.

arguments
    mode (1,1) string {mustBeMember(mode, ["normal", "quiet"])} = "normal"
end
root = cla_root();
quiet = mode == "quiet";
info = struct("status", "", "version", "", "from", "", "to", "", "message", "");

if isempty(which("gitrepo"))
    info = updateWithCommandLineGit(root, quiet, info);
    return
end

try
    repo = gitrepo(root);
catch err
    info.status = "no-git";
    say(true, "Crago's CLA: %s is not a Git repository, so it cannot update itself (%s).\n", root, err.message);
    return
end
if repo.IsDetached
    info.status = "detached";
    say(true, "Crago's CLA: the repository is not on a branch, so there is nothing to pull. Switch it to main to get updates.\n");
    return
end
changed = repo.ModifiedFiles;
if ~isempty(changed)
    info.status = "local-changes";
    listChanged(root, changed);
    return
end

info.from = repo.LastCommit.ID;
try
    pull(repo);
catch err
    info.status = "offline";
    say(~quiet, "Crago's CLA: could not get updates from GitHub (%s). Your copy is unchanged.\n", err.message);
    return
end
repo = gitrepo(root);
info.to = repo.LastCommit.ID;
info.message = firstLine(repo.LastCommit.Message);
info = finish(info, quiet);
end


function info = updateWithCommandLineGit(root, quiet, info)
% MATLAB before R2023b has no Git functions: use the git command if it is installed
[status, ~] = system("git --version");
if status ~= 0
    info.status = "no-git";
    say(true, "Crago's CLA: updating needs MATLAB R2023b or later, or Git (https://git-scm.com).\n");
    return
end
git = @(args) system(sprintf('git -C "%s" %s', root, args));
[~, dirty] = git("status --porcelain --untracked-files=no");
dirty = strip(splitlines(string(dirty)));
dirty = dirty(dirty ~= "");
if ~isempty(dirty)
    info.status = "local-changes";
    listChanged(root, extractAfter(dirty, 3));
    return
end
[~, before] = git("rev-parse HEAD");
[status, out] = git("pull --ff-only");
if status ~= 0
    info.status = "offline";
    say(~quiet, "Crago's CLA: could not get updates from GitHub (%s). Your copy is unchanged.\n", strip(string(out)));
    return
end
[~, after] = git("rev-parse HEAD");
[~, msg] = git("log -1 --format=%s");
info.from = strip(string(before));
info.to = strip(string(after));
info.message = strip(string(msg));
info = finish(info, quiet);
end


function info = finish(info, quiet)
info.version = cla_version();
short = @(id) extractBefore(id + "       ", 8);
if info.to == info.from
    info.status = "up-to-date";
    say(~quiet, "Crago's CLA is up to date: v%s (%s).\n", info.version, short(info.to));
else
    info.status = "updated";
    rehash                                     % pick up changed .m files
    fprintf("Crago's CLA updated to v%s (%s -> %s): %s\n", info.version, short(info.from), short(info.to), info.message);
end
end


function listChanged(root, changed)
rel = erase(string(changed(:)), root + filesep);
more = "";
if numel(rel) > 8
    more = sprintf("\n    ...and %d more", numel(rel) - 8);
    rel = rel(1:8);
end
fprintf("Crago's CLA was not updated, because files in %s were changed:\n%s%s\n" + ...
    "Move your own work outside the repository folder, or undo the changes, then run cla_update.\n", ...
    root, join("    " + rel, newline), more);
end


function s = firstLine(msg)
s = strip(extractBefore(string(msg) + newline, newline));
end


function say(show, varargin)
if show
    fprintf(varargin{:});
end
end
