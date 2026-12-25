# Sideverse privacy policy

Effective: 25 December 2026

Sideverse shows lyrics beside YouTube videos. Its developers run no server and receive no data from it. It has no accounts, analytics, advertising or tracking.

## What is sent to LRCLIB

To find lyrics, Sideverse contacts [LRCLIB](https://lrclib.net), an independent lyrics library. It sends:

- **The likely song title and artist** of the video you are watching. These are worked out in your browser from the video's title, channel name and description, so they can contain words from any of those. The video's address, ID and full description are not sent.
- **What you type** in the panel's search box, when you press Search.

Titles are looked up automatically, for videos that look like songs, until you close the panel. While it stays closed, nothing is looked up. Lyrics already found for a video are kept, so they aren't requested again.

As with any web request, LRCLIB and its hosting providers also receive your IP address, browser version and language settings, and can see that the request came from a page on `www.youtube.com`. No cookies are sent. LRCLIB handles this information under its own practices, which Sideverse doesn't control.

## What is requested from YouTube

The panel's background is the video's thumbnail, loaded from YouTube's image server (`i.ytimg.com`). YouTube already knows which video you are watching, as you are on its page.

Nothing else is sent anywhere. The typeface is included in the extension.

## What is stored in your browser

Kept in the extension's local storage, on your device only:

- For up to about 500 videos: the video's ID, the lyrics shown for it with their title, artist, album and length, your timing adjustment, whether you picked the lyrics yourself, and when this was saved. The oldest are removed first.
- Whether the panel opens by itself, and the position of the divider in lyric mode.

This amounts to a partial list of music videos you have watched. Anyone who can use your browser profile could read it. In private or incognito windows, where the extension runs only if you allow it, videos are not stored.

Removing the extension deletes everything it stored.

## How data is used

The data above is used only to find and show lyrics. It is not sold, not used for advertising or credit decisions, and not shared with anyone except as described here. Sideverse's use of data complies with the Chrome Web Store User Data Policy, including the Limited Use requirements.

## Changes and contact

Changes to this policy are published with the source code at <https://github.com/javedshaik1228/sideverse>. Questions: <https://github.com/javedshaik1228/sideverse/issues>. Issues are public, so please leave out anything private.
