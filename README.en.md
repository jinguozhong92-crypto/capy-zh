# capy-zh — Simplified Chinese patch for the Capy desktop app

| Settings · General | Settings · Skills |
|---|---|
| ![Settings](assets/screenshots/settings.png) | ![Skills](assets/screenshots/skills.png) |

[简体中文](README.md) | **English**

This is the English version of the README; `README.md` is the primary document and takes precedence if the two differ.

An unofficial on-disk localization patch for the Capy desktop client (Electron, Windows). It is **not** a plugin, **not** a modified installer, and it does **not** ship Capy itself. Install = patch your existing installation; uninstall = restore the original files from a backup.

Verified on exactly one combination: **Windows 10/11 x64 + Capy 0.14.0.0**.

## What you get

- The UI opens in Simplified Chinese, no launcher and no toggle to flip.
- 3,284 dictionary entries plus 91 regex templates, all plain JSON you can edit. Runtime coverage includes Explore marketplace listings, detail pages for plugins, MCP servers, skills, and themes, page titles for all 257 marketplace detail entries, and the account-status and sign-in screens.
- One-command install (~20 seconds) and one-command full restore to English.
- No telemetry, no network calls, no background service, no credential access.

## Install (30 seconds)

1. Install Capy and make sure it has started at least once.
2. Install **Node.js 18 LTS or newer** (`node -v` must work). There is no `npm install` step — the tools use Node built-ins only.
3. Quit Capy completely, including the tray icon.
4. Open PowerShell in this folder and run:

```powershell
powershell -ExecutionPolicy Bypass -File .\install.ps1
```

The script closes Capy, backs up the original files, patches both layers, and starts Capy again. Administrator rights are only needed if Capy lives under `Program Files`.

Useful flags: `-CapyPath <dir>` for a custom install location, `-DryRun` to report what would change without writing, `-NoLaunch` to skip the restart, `-Force` to skip version confirmation.

Check the result with data, not with your eyes:

```powershell
powershell -ExecutionPolicy Bypass -File .\verify.ps1
```

Healthy output looks like `asar=5137244`, `hook=yes`, `assets 248/1047`, `zh-runtime.js 671.7 KB`, and `3066` active dictionary entries. See `docs/compatibility.md` for the full state table.

## Uninstall

```powershell
powershell -ExecutionPolicy Bypass -File .\uninstall.ps1
```

Restores `app.asar` and every patched `assets\*.js` from `%LOCALAPPDATA%\CapyZh\backup\<version>\`, deletes `renderer\zh-runtime.js`, then restarts Capy. The backup is the only rollback path — delete it and you must reinstall Capy.

## After a Capy update

Capy ships `app-update.yml`, so an update overwrites the patch. Just run `install.ps1` again: it creates a fresh backup per version number and never reuses a patched file as a backup.

## Change a translation

Dictionary files are flat `"English": "中文"` objects in UTF-8, loaded in filename order where later files win:

| File | Content |
| --- | --- |
| `dict\01-core.json` | common UI, buttons, menus |
| `dict\02-settings.json` | settings page |
| `dict\03-ui.json` | settings supplements |
| `dict\04-ssr.json` | server-delivered strings |
| `dict\05-extra.json` | fallback common words |
| `dict\06-ssr-a.json`, `dict\07-ssr-b.json` | batched server strings |
| `dict\08-common.json` | quick UI fixes (safest place for your own overrides) |
| `dict\08-marketplace.json` | Explore marketplace tabs, filters, sorting, search, and empty states |
| `dict\09-listings.json` | marketplace cards for captains, plugins, skills, and themes |
| `dict\10-embedded-skills.json` | skill names and descriptions embedded in plugin details |
| `dict\11-preview-variants.json` | truncated and punctuation variants of marketplace previews |
| `dict\12-detail-dynamics.json` | detail-page automations, prerequisites, setup inputs, and release notes |
| `dict\13-display-titles.json` | marketplace detail page titles (generic names and descriptive titles across 257 plugin, skill, and MCP entries) |
| `dict\rules.json` | templated patterns, e.g. `^Edit shortcut for (.+)$` |

Runtime-only strings take effect after regenerating the runtime dictionary (seconds, no asar repack):

```powershell
node tools\build-runtime.mjs --renderer "$env:LOCALAPPDATA\Programs\Capy\resources\renderer" --dict dict
```

Strings baked into the front-end bundles require a full run of `install.ps1`.

## Find untranslated text

```powershell
node tools\scan-ui.mjs --out work\ui-scan.json
```

Capy must be started with `--remote-debugging-port=9222`; the script discovers `/settings*` routes from the sidebar links and walks each page. Add the real gaps to `dict\08-common.json`, rerun `build-runtime.mjs`, restart Capy. Brand names, model names, people, repository and workspace names are intentionally left in English.

## How it works

Capy's text comes from two places, so the patch has two layers:

1. **Front-end bundles** (`resources\renderer\assets\*.js`, 1047 files scanned, 248 hit, 4860 occurrences): static string replacement. It always restores to English first, then applies Chinese, which keeps repeated installs idempotent.
2. **Server-rendered and marketplace text** (sidebar, general settings, Explore listings and detail pages — not present in the local bundle at all): a hook injected into the main process entry (`out\main\main.js`) loads `renderer\zh-runtime.js` (about 671.7 KB) on `dom-ready`, walks the DOM text nodes and attributes, and follows later renders with a `MutationObserver` on `childList`/`subtree`/`characterData`, plus extra sweeps for late-mounted `<title>` and tooltips. It also handles `<title>` changes during marketplace navigation while preserving the ` | Capy` suffix.

Backup layout: `%LOCALAPPDATA%\CapyZh\backup\<version>\app.asar.orig` and per-file originals under `...\<version>\assets\`. Details, flow diagrams and the six install steps: `docs/how-it-works.md`.

## Intentionally left in English

Vendor and model names (`Anthropic`, `OpenAI`, `AWS`, `Azure`), third-party integrations (`GitHub Actions`, `Linear`, `Notion`), colour-theme names (`Catppuccin`), units and code fragments. Full list with the routes where each appears: [docs/coverage.md](docs/coverage.md).

Current scan: **zero sentence-level UI strings left untranslated**.

## Known limitations

- Brand names, model names, people, repository/workspace names and code snippets stay in English on purpose.
- Sentences split across several text nodes (e.g. `Worked for 1s` rendered as three nodes) can only be translated fragment by fragment, so they may read awkwardly.
- Text added by the server after this release is not in the dictionary and will stay English until you add it.
- Only tested on Windows with Capy 0.14.0.0. Other versions usually still work but may leave patches of English.
- If the backup directory is deleted, restore is impossible without reinstalling Capy.
- macOS and Linux are not supported.

## Troubleshooting

| Symptom | First move |
| --- | --- |
| White screen or Capy will not start | `uninstall.ps1` to restore, then check `work\install.out` |
| Mojibake or boxes | re-save the offending `dict\*.json` as UTF-8 |
| Some English remains | `apply.mjs --coverage`, then add entries to `08-common.json` |
| `node` not found | install Node.js 18 LTS+, reopen PowerShell |
| "Capy install directory not found" | pass `-CapyPath "D:\Apps\Capy"` |
| Packaging fails, asar busy | quit Capy from the tray, confirm no `Capy` process, retry |
| Antivirus interference | read the scripts, then exclude the Capy folder and this folder |
| Still Chinese after uninstall | check the backup exists and matches the version number |
| `ECONNREFUSED 127.0.0.1:9222` | the probe is not connected, not a patch failure — start Capy with the debug port |

Full symptom → diagnosis → fix matrix: `docs/troubleshooting.md`.

## Layout

```text
capy-zh\
  install.ps1      install / update
  uninstall.ps1    restore original files
  verify.ps1       patch-state check (asar bytes, hook flag, asset hits)
  dict\            translation dictionaries
  tools\           patch tools (asar read/write, injection, dictionary build, front-end rewrite)
  docs\            compatibility, mechanism, troubleshooting
  work\            unpacked asar, logs, screenshots — safe to delete
```

## Compliance

This project contains no Capy binary and no decompiled Capy source; it downloads nothing and redistributes nothing from Capy. It only modifies files already installed on your own machine, does not bypass licensing or payment, performs no online validation, and has no telemetry. "Capy" is a trademark of its respective owner; this project is unofficial and unaffiliated. Scripts are MIT licensed, dictionaries are CC0-1.0. Use at your own risk and keep your backup.
