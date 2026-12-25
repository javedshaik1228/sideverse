# Firefox Add-ons listing

Upload: `dist/sideverse-firefox-<version>.zip`

**Name:** Sideverse: synced lyrics beside videos

**Summary**

> Shows time-synced song lyrics in a panel next to the video on YouTube. Free, open source, no account and no tracking.

**Description**

> Sideverse puts lyrics right beside the video, moving line by line with the song.
>
> - Opens by itself when it recognises a song, and stays closed once you close it
> - Click a line to jump to that moment
> - Nudge the timing by half a second if the lyrics run early or late
> - Wrong lyrics? Search and pick another version. Your choice is remembered.
> - Lyric mode (Shift+L) fills the screen with the video and large lyrics, with a divider you can drag
>
> Lyrics come from LRCLIB, a free library run by its community. Not every song is there, and some have lyrics without timings, which are shown as plain text.
>
> To find lyrics, the song title and artist worked out from the video, or what you type in the search box, are sent to LRCLIB. There is no account, advertising, analytics or AI.
>
> Works on www.youtube.com video pages. Sideverse is an independent project, not affiliated with or endorsed by YouTube, Google or LRCLIB.

**Categories:** Photos, Music & Videos

**Tags:** lyrics, music, youtube (choose from those offered)

**License:** MIT

**Homepage:** https://github.com/javedshaik1228/sideverse · **Support:** https://github.com/javedshaik1228/sideverse/issues

**Privacy policy:** paste `PRIVACY.md`

## Submission answers

- **Does it need source code submitted?** No. Nothing is minified, bundled or generated from other code; the package holds the source files as they are.
- **Data collection:** already declared in the manifest as required `websiteContent`, because song titles and artists taken from the page are sent to LRCLIB. Firefox shows this when installing.
- **Android:** not tested, so leave Firefox for Android unticked.

## Notes for the reviewer

> Open a music video on www.youtube.com, for example any official music video. The panel appears at the top of the right-hand column. No account is needed.
>
> `storage` keeps the chosen lyrics, timing adjustments and panel settings on the device. The content script on www.youtube.com reads the current video's title, channel, description, category and length, and adds the panel. `src/page.js` runs in the page's own world because those details are only available from YouTube's player object; it reads them and passes them on, nothing else.
>
> The only server contacted by script is https://lrclib.net (`src/lrclib.js`). The panel background is the video's thumbnail from i.ytimg.com. No remote code is loaded.
