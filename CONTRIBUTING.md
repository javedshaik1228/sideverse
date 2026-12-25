# Contributing

Report problems and suggest changes at https://github.com/javedshaik1228/sideverse/issues. For a wrong match, include the video's address and its length; please don't paste lyrics.

## Working on the code

The extension is plain JavaScript and CSS with no dependencies and no compile step. The content scripts share one scope and load in the order listed in `extension/manifest.json`.

1. Edit files in `extension/`.
2. Run `npm run build`, then load `build/chromium` or `build/firefox` as described in the [README](README.md).
3. After another change, build again, press reload on the browser's extensions page and refresh the YouTube tab.

| Command | What it does |
|---|---|
| `npm test` | Logic, network, storage and package tests, all offline |
| `npm run lint` | Mozilla's add-on checks on the Firefox build |
| `npm run smoke:firefox`, `npm run smoke:chromium` | Uses the built package in a real, headless browser on YouTube |
| `npm run icons` | Redraws the PNG icons after `icon.svg` changes |

The smoke tests use an installed browser with a temporary profile, never your own. Set `FIREFOX_PATH` or `CHROMIUM_PATH` to choose one. They need a network connection, and an advert or a change at YouTube can fail them, so CI doesn't run them. Run both before a release.

## Please keep

- No new permissions, network destinations or remote code without discussing it first. Any change to what is sent or stored must also update [PRIVACY.md](PRIVACY.md) and `store/`.
- Remote text is only ever added to the page as text, never as HTML.
- No real lyrics in code, tests, issues or screenshots. Make up lines instead.

By contributing you agree that your work is released under the [MIT licence](LICENSE).

## Releasing

1. Raise `version` in `extension/manifest.json` and describe the changes in `CHANGELOG.md`.
2. Run `npm test`, `npm run lint` and both smoke tests.
3. Follow [store/RELEASE_CHECKLIST.md](store/RELEASE_CHECKLIST.md).
