# Publishing Crago's CLA

A plain-language guide to how the app reaches people, what each piece does, and what to do for a release.
Nothing here needs to be done all at once: the app is usable today, and the later steps (code signing,
auto-update, app stores) only matter once other people rely on it.

## The three ways to use it

| | What it is | Where it comes from | Works offline | Updates |
|---|---|---|---|---|
| **Single file** | `ui/crago-cla.html`, the whole app in one HTML file | the repository, or email it to someone | yes (STEP import needs the internet once) | copy the new file |
| **Web app** | the same page served by GitHub Pages | `https://joscrago.github.io/Composite-Project/` | yes, after the first visit | automatic, the next time it is opened online |
| **Desktop app** | the same page in a native window, with installers for Windows, macOS and Linux | the GitHub Releases page | yes, fully (OpenCascade is included) | download the new installer (auto-update is a later step) |

All three run the same code from `ui/src/`. `python ui/build.py` builds the single file and the web app;
the desktop build adds a native shell around the same page.

### The web app, and "installing" it

The web app is a *progressive web app* (PWA). Two small files make that work:

- `docs/manifest.webmanifest` tells the browser the app's name, icons and colors, so Chrome and Edge offer
  **Install** in the address bar, Safari on a Mac offers **File › Add to Dock**, and phones offer **Add to Home
  Screen**. An installed web app opens in its own window with its own icon.
- `docs/sw.js` is a *service worker*: a script the browser keeps that saves a copy of the page, so it opens
  even with no connection. When a new version is published it is picked up the next time the app is opened online.

Both are written by `ui/build.py`; never edit them by hand.

**One-time setup:** in the repository on GitHub, go to **Settings › Pages**, set **Source** to *Deploy from a
branch*, choose branch **main** and folder **/docs**, and save. After a minute or two the app is live at the
address above. GitHub Pages is free for public repositories (this one is public).

### The desktop app

The desktop app uses [Tauri](https://tauri.app). Tauri does not ship its own browser: it opens a native window
and shows the page in the web engine the operating system already has (Edge WebView2 on Windows, Safari's
WebKit on macOS, WebKitGTK on Linux). That keeps the installers small (a few MB instead of the 100+ MB of an
Electron app).

The pieces, in `src-tauri/`:

| File | What it does |
|---|---|
| `tauri.conf.json` | the app's name, window size, icons, security policy and installer settings |
| `tauri.linux.conf.json` | Linux-only overrides (package names cannot contain an apostrophe, so the Linux package is `crago-cla`) |

The app's name is written with a typographic apostrophe, **Crago’s CLA**: the plain `'` breaks the Windows installer script.
| `src/main.rs` | the few lines of Rust that open the window and switch on three plugins |
| `capabilities/default.json` | what the page may ask the computer to do: show a Save dialog, write the file you picked, open web links in your browser. Nothing else |
| `icons/` | app icons, drawn by `ui/brand.py --app-icons` |
| `Cargo.toml`, `Cargo.lock` | the Rust packages and their exact versions |

The desktop app differs from the web page in three small ways, all handled in `ui/src/app.js`: exports go through
a native Save dialog (web views do not do browser downloads), web links open in your default browser, and
**Copy link** copies a link to the web version.

To run it on your own computer you need [Rust](https://rustup.rs) and Node.js, plus on Linux the WebKitGTK
development libraries (see the Tauri prerequisites page). Then:

```
npm install            # the Tauri command-line tool and OpenCascade
npm run desktop        # opens the app in a window for testing
npm run desktop:build  # makes an installer for this computer in src-tauri/target/release/bundle/
```

You never need to build installers for other systems yourself: GitHub Actions does it (below).

## Making a release

A release is a numbered version with installers attached. Version numbers follow
[semantic versioning](https://semver.org): `MAJOR.MINOR.PATCH`. While the major number is 0 the app is
"pre-1.0" and anything can change. Bump MINOR for new features (0.10.0 → 0.11.0) and PATCH for fixes only
(0.11.0 → 0.11.1). Go to 1.0.0 when you are confident in the results and the file formats.

1. **Set the version everywhere at once:** `python scripts/bump_version.py 0.11.0`. It updates the Python
   package, `package.json`, the Rust crate and the version shown in the app, then rebuilds the pages.
   `tests/test_versions.py` fails if they ever disagree.
2. **Note what changed** in `ROADMAP.md` (and the README if features changed).
3. **Commit, open a pull request, check that CI passes, merge it.**
4. **Tag the release** on main and push the tag:
   ```
   git checkout main && git pull
   git tag v0.11.0
   git push origin v0.11.0
   ```
5. **Wait about 15–25 minutes.** The `desktop` workflow builds Windows, macOS (Apple silicon and Intel) and Linux
   installers and attaches them to a **draft** release. Watch it on the Actions tab.
6. **Publish:** on the Releases page, open the draft, edit the notes if you like, and press **Publish release**.

To try the installers before a release, open the Actions tab, choose **desktop**, and **Run workflow**. A pull
request that changes `src-tauri/` does the same. The installers appear as downloadable *artifacts* at the bottom
of the run page; nothing is published.

## Code signing: why the first launch shows a warning

Windows and macOS check who made a program before they run it. A program carries that proof in a *code
signature*, made with a certificate tied to a verified identity. These releases are not signed yet, so:

- **Windows** shows "Windows protected your PC" (SmartScreen). Users click **More info › Run anyway**.
- **macOS** says it cannot check the app for malicious software. Since macOS 15 (Sequoia) the old right-click
  › Open trick is gone: users open **System Settings › Privacy & Security** and click **Open Anyway** after the
  first attempt. (The build is "ad-hoc" signed, which Apple silicon requires to run at all, but that does not
  identify you.)
- **Linux** does not check. The AppImage needs to be marked executable (`chmod +x`, or Properties › Allow
  executing).

That is acceptable for a portfolio or class project; say so in the release notes (the workflow already does).
When other people start depending on the app, signing removes the warnings:

**macOS:** join the [Apple Developer Program](https://developer.apple.com/programs/) (99 USD a year, identity
verification required). It includes a *Developer ID* certificate and *notarization*, Apple's automated malware
scan that lets the app open without warnings. To switch it on, export the certificate as a .p12 file and add these
repository secrets (**Settings › Secrets and variables › Actions**); the workflow already passes them through:

| Secret | Value |
|---|---|
| `APPLE_CERTIFICATE` | the .p12 file, base64-encoded (`base64 -i cert.p12`) |
| `APPLE_CERTIFICATE_PASSWORD` | the password you set when exporting it |
| `APPLE_SIGNING_IDENTITY` | e.g. `Developer ID Application: Joshua Crago (TEAMID)` |
| `APPLE_ID`, `APPLE_PASSWORD`, `APPLE_TEAM_ID` | your Apple ID, an app-specific password for it, and your team ID, used for notarization |

Then remove `"signingIdentity": "-"` from `tauri.conf.json` (the secret replaces it).

**Windows:** the cheapest route is Microsoft's
[Azure Artifact Signing](https://learn.microsoft.com/windows/apps/package-and-deploy/code-signing-options)
(formerly Trusted Signing), about 10 USD a month, open to individual developers in the USA and Canada. A
traditional certificate from a certificate authority costs a few hundred dollars a year. Either way SmartScreen
builds "reputation" for a new signer over time, so early downloads may still see a milder warning. Tauri's
documentation on Windows code signing covers the workflow step to add.

Never commit a certificate or password to the repository; secrets live only in the repository settings.

## Automatic updates (later)

Tauri has an updater plugin: the app checks a small `latest.json` on the Releases page and offers to install a
newer version. It needs its own key pair (free, made with `npx tauri signer generate`) so the app only accepts
updates you built. The private key goes in the `TAURI_SIGNING_PRIVATE_KEY` secret and the public key in
`tauri.conf.json`; `tauri-action` then publishes `latest.json` with each release. Worth doing once people use
the desktop app regularly. Until then, the About box links to the Releases page.

## Licenses, in plain terms

*This is a summary, not legal advice.*

- **Your code is MIT licensed** (`LICENSE`). Anyone may use, copy, change and share it, including commercially,
  as long as your copyright notice and the license come along. It also says the software comes with no
  warranty, which matters for engineering software.
- **The fonts** are under the SIL Open Font License. They may be bundled in the app as long as their license
  goes with them (`ui/fonts/OFL-*.txt`). IBM reserves the name "Plex", and the app embeds a cut-down subset,
  which counts as a modified version, so the subset is renamed **CLA Sans**.
- **OpenCascade** (STEP and IGES import) is under the LGPL 2.1. The LGPL allows using it in an MIT app if it
  stays a separate, replaceable piece and its license is included. The web app loads it from a CDN; the desktop
  app ships the unmodified files with their license in `vendor/occt/`. If you ever change OpenCascade itself,
  those changes must be published under the LGPL.
- **Tauri** and its plugins are MIT or Apache 2.0.

All of this is listed in `THIRD_PARTY_NOTICES.md` and in the app's **About** box (click the face mark at the
top left).

## Privacy

The app does not collect anything: no accounts, analytics, cookies or crash reports, and files never leave the
computer. Settings and My materials stay in the browser's local storage (or the desktop app's own storage). The
About box says so. If you ever add analytics, crash reporting or sign-in, you will need a privacy policy and,
in some places, the user's consent first.

## The engineering disclaimer

The About box says the app is a study and preliminary design tool, that library materials are typical values
rather than design allowables, and that results need independent checks and the user's own review process. Keep
that wording (and the MIT no-warranty clause) with every way the app is distributed. If the app is ever used
for paid or certified work, ask a lawyer about anything more you need.

## App stores (optional, later)

Not needed: GitHub Releases and the web app reach everyone. If you want the extra visibility later:

- **Microsoft Store**: a one-time developer registration; the Store signs the app for you, which also removes
  the SmartScreen warning for Store installs.
- **Mac App Store**: needs the Apple Developer Program and app sandboxing; more review and setup than
  Developer ID.
- **Flathub** (Linux) and **Snapcraft**: free; each needs its own packaging manifest.

## Before every release

- [ ] `pytest -q` and the two cross-validations (`node ui/tests/validate_engine.js`, `node ui/tests/validate_fem.js`) pass
- [ ] `python ui/build.py` run after the last change to `ui/src/` (CI checks this)
- [ ] The version is bumped with `scripts/bump_version.py`
- [ ] ROADMAP.md and README describe the new features
- [ ] Open the web app and the desktop test build, load an example, export a file, open the About box
- [ ] The tag matches the version (`v0.11.0` for 0.11.0)

## Words you'll see

- **CI (continuous integration):** GitHub Actions running the tests and builds on every push.
- **Artifact:** a file a workflow run keeps for download, such as a test installer.
- **PWA, manifest, service worker:** see *The web app* above.
- **Web view:** the browser engine an operating system lets apps embed.
- **Code signing, notarization, SmartScreen, Gatekeeper:** see *Code signing* above. Gatekeeper is macOS's
  checker; SmartScreen is Windows'.
- **Semantic versioning:** the MAJOR.MINOR.PATCH numbering described under *Making a release*.
