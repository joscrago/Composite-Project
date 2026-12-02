# Crago's CLA in MATLAB

These functions keep a copy of this repository on your computer up to date from GitHub, using MATLAB's
built-in Git (R2023b or later; older releases use command-line Git if it is installed).

## One-time setup

Paste this into the MATLAB Command Window. It downloads the project into your MATLAB folder and sets MATLAB to
get the latest version every time it starts:

```matlab
repo = gitclone("https://github.com/joscrago/Composite-Project.git", fullfile(userpath, "Composite-Project"));
addpath(fullfile(repo.WorkingFolder, "matlab")); cla_install
```

To keep it somewhere else, change the second argument of `gitclone` (for example a folder in your Documents).
The repository is public, so no GitHub sign-in is needed.

## Commands

| Command | What it does |
|---|---|
| `cla_update` | get the latest version now and say what changed |
| `cla_app` | open the app from your copy (works offline); `cla_app("web")` opens the web version |
| `cla_version` | the version you have |
| `cla_install(Remove=true)` | stop updating at startup |

`cla_install` adds a short, labeled block to `startup.m` in your MATLAB folder (`userpath`). Your own lines in
`startup.m` stay as they are. At each start the block runs `cla_update("quiet")`, which prints one line when a
new version arrived and nothing otherwise. Without an internet connection MATLAB starts as usual.

## Your own files

The updater never overwrites your edits. If a file inside the repository folder was changed, it skips the update
and lists the file. Keep your own scripts, the `.m` result files the app exports, and models in a folder outside
the repository, or undo the change (Current Folder › right-click › Source Control › Discard Changes) and run
`cla_update` again.

MATLAB's own Git tools also work on this folder: right-click in the Current Folder browser › Source Control ›
Pull does the same as `cla_update`.
