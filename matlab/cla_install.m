function cla_install(opts)
%CLA_INSTALL  Keep Crago's CLA up to date: get the latest from GitHub every time MATLAB starts.
%   CLA_INSTALL adds a short block to startup.m in your MATLAB user folder (userpath). Each time MATLAB
%   starts, the block puts this repository's matlab folder on the path and runs cla_update("quiet"), which
%   prints a line only when something changed. Your own lines in startup.m are kept. Run CLA_INSTALL again
%   if you move the repository folder; it replaces the block rather than adding a second one.
%
%   CLA_INSTALL(Remove=true) takes the block out again.
%   CLA_INSTALL(Folder=F) writes startup.m in folder F instead of userpath.
%
%   See also CLA_UPDATE, CLA_APP.

arguments
    opts.Folder (1,1) string = ""
    opts.Remove (1,1) logical = false
end
folder = opts.Folder;
if folder == ""
    folder = strip(extractBefore(string(userpath) + pathsep, pathsep));
end
if folder == ""
    error("cla:install:noUserFolder", ...
        "MATLAB has no user folder (userpath is empty). Run userpath(""reset""), or give one: cla_install(Folder=""..."").");
end
if ~isfolder(folder)
    mkdir(folder);
end
startupFile = fullfile(folder, "startup.m");
startTag = "% >>> Crago's CLA";
endTag = "% <<< Crago's CLA";

lines = strings(0, 1);
if isfile(startupFile)
    lines = readlines(startupFile);
end
s = find(startsWith(lines, startTag), 1);
e = find(startsWith(lines, endTag), 1);
if ~isempty(s) && ~isempty(e) && e >= s
    lines(s:e) = [];
end
while ~isempty(lines) && strip(lines(end)) == ""
    lines(end) = [];
end

here = fullfile(cla_root(), "matlab");
if ~opts.Remove
    block = [
        startTag + ": get the latest version from GitHub when MATLAB starts (added by cla_install; cla_install(Remove=true) removes it)"
        "try"
        "    addpath(""" + replace(here, """", """""") + """);"
        "    cla_update(""quiet"");"
        "catch claErr"
        "    fprintf(2, ""Crago's CLA: update skipped (%s)\n"", claErr.message);"
        "end"
        endTag];
    if ~isempty(lines)
        lines(end + 1) = "";
    end
    lines = [lines; block];
end
writelines(lines, startupFile);

if opts.Remove
    fprintf("Removed the Crago's CLA block from %s. MATLAB will no longer update it at startup.\n", startupFile);
    return
end
addpath(here);
fprintf("Done. Each time MATLAB starts it will get the latest Crago's CLA from GitHub.\n");
fprintf("  repository: %s\n  startup file: %s\n", cla_root(), startupFile);
fprintf("Commands: cla_update (update now), cla_app (open the app), cla_version.\n");
cla_update();
end
