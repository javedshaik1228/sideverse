# Sideverse

Time-synced song lyrics in a panel beside YouTube videos, for Firefox, Chrome, Edge, Brave and other Chromium browsers.
Lyrics come from [LRCLIB](https://lrclib.net), a free, community-run library. No AI, accounts, ads or analytics.

Sideverse is an independent project. It is not affiliated with or endorsed by YouTube, Google or LRCLIB.

## Install

Store versions aren't available yet. The packages are on the [Releases page](https://github.com/javedshaik1228/sideverse/releases):

- **Chrome, Edge, Brave:** download `sideverse-chromium-1.0.0.zip`, unzip it, then follow the Chromium steps below with the unzipped folder.
- **Firefox:** `sideverse-firefox-1.0.0.zip` isn't signed by Mozilla yet, so normal Firefox can only load it temporarily. Follow the Firefox steps below and pick the `.zip` itself.

## Install from source

You need [Node.js](https://nodejs.org) 22.13 or later. There is nothing else to install.

```
npm run build
```

This creates `build/firefox` and `build/chromium` for loading by hand, and a `.zip` of each in `dist` for the stores.

**Chrome, Edge, Brave (version 120 or later)**

1. Open `chrome://extensions`, `edge://extensions` or `brave://extensions`.
2. Turn on **Developer mode**.
3. Choose **Load unpacked** and pick the `build/chromium` folder. Keep the folder, as the browser runs the extension from it.

**Firefox (version 142 or later)**

1. Open `about:debugging#/runtime/this-firefox`.
2. Choose **Load Temporary Add-on…** and pick `build/firefox/manifest.json`.

Firefox removes a temporary add-on when it closes. Keeping it needs a copy signed by Mozilla, which is free and doesn't need a public listing: submit the Firefox `.zip` at <https://addons.mozilla.org/developers/>.

Refresh any YouTube tab that was already open.

## Using it

- The panel opens by itself when a song is matched. Closing it keeps it closed until you press the lyrics button in the player controls.
- Click a line to jump there. Scrolling pauses sync until you press **Resume sync**.
- **Timing − / +** shifts lyrics by half a second; hold to go faster. It is remembered per video.
- The magnifier finds different lyrics when the match is wrong. Your pick is remembered too.
- **Lyric mode** fills the screen with the video and large lyrics. Press `Shift+L` or the expand button in the panel; `Esc` leaves.
  Drag the bar between the two sides to resize them, or double-click it to reset. The split is remembered.
- Lyrics without timings, or timed for a different version, are shown as plain text.

It works on `www.youtube.com` video pages, not on YouTube Music, Shorts or videos embedded in other sites.

## Privacy

Song and artist names worked out from the video, or whatever you type in the search box, are sent to LRCLIB to find lyrics.
Sideverse's developers receive nothing. [PRIVACY.md](PRIVACY.md) has the details.

## Code

| File | Job |
|---|---|
| `extension/manifest.json` | The Firefox manifest, and the only place the version is written |
| `extension/src/page.js` | Reads the current video's details from YouTube |
| `extension/src/match.js` | Guesses the song and chooses the best lyrics |
| `extension/src/lrc.js` | Parses timed lyrics |
| `extension/src/lrclib.js` | Talks to LRCLIB |
| `extension/src/panel.js`, `panel.css` | The panel |
| `extension/src/stage.js` | Lyric mode and its divider |
| `extension/src/content.js` | Ties it together and follows the video |
| `extension/src/store.js` | Local storage |
| `scripts/build.mjs` | Makes both packages, deriving the Chromium manifest |
| `tests/` | Logic and package tests; `tests/browser/` drives real browsers |

[CONTRIBUTING.md](CONTRIBUTING.md) explains how to test and release changes.

## Licence

[MIT](LICENSE). The bundled Figtree typeface has its own licence; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
The licence covers this code, not the lyrics, which belong to their rights holders.
