# Third-party notices

Crago's CLA is MIT licensed (see [LICENSE](LICENSE)). It includes or loads the following open-source work,
each under its own license.

## Fonts (SIL Open Font License 1.1)

| Font | Copyright | Where | License text |
|---|---|---|---|
| CLA Sans and CLA Sans Condensed: a subset of IBM Plex Sans and IBM Plex Sans Condensed | © 2017 IBM Corp., with Reserved Font Name "Plex" | interface text | [ui/fonts/OFL-IBM-Plex.txt](ui/fonts/OFL-IBM-Plex.txt) |
| Red Hat Display and Red Hat Text, subset | © The Red Hat Project Authors | wordmark | [ui/fonts/OFL-Red-Hat.txt](ui/fonts/OFL-Red-Hat.txt) |
| Bodoni Moda, subset | © 2020 The Bodoni Moda Project Authors | startup screen | [ui/fonts/OFL-Bodoni-Moda.txt](ui/fonts/OFL-Bodoni-Moda.txt) |

The fonts are subset (cut down to the characters the app uses) and embedded in the page. Under the OFL a subset
is a modified version, and a modified version may not use a Reserved Font Name, so the IBM Plex subsets are named
CLA Sans inside the font files. The OFL lets the fonts be bundled with software, including commercial software,
as long as the license goes with them and the fonts are not sold on their own.

## OpenCascade (GNU LGPL 2.1)

STEP and IGES import uses [occt-import-js](https://github.com/kovacsv/occt-import-js) 0.0.23 by Viktor Kovacs,
a WebAssembly build of [Open CASCADE Technology](https://dev.opencascade.org/), both under the GNU Lesser General
Public License 2.1 (Open CASCADE adds an exception). It is used unmodified and as a separate module:

- the web app loads it from the jsDelivr CDN the first time a STEP or IGES file is opened;
- the desktop app ships the unmodified files in `vendor/occt/` next to the page, with the license
  (`vendor/occt/LICENSE.md`). They can be replaced with another build of the same library.

## Desktop app

The desktop app is built with [Tauri](https://tauri.app) 2 and its dialog, file-system and opener plugins
(MIT or Apache 2.0), and the Rust crates they depend on (mostly MIT or Apache 2.0). It shows the page in the
operating system's own web view: Microsoft Edge WebView2 on Windows, WKWebView on macOS, WebKitGTK on Linux.

## Development only (not shipped)

Python: NumPy, SciPy and Matplotlib (BSD); pytest (MIT). Node: Playwright for screenshots (Apache 2.0).
