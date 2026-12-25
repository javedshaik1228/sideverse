# Chrome Web Store listing

Upload: `dist/sideverse-chromium-<version>.zip`. The same file suits Microsoft Edge Add-ons. Brave installs from the Chrome Web Store.

**Name** and **summary** come from the manifest.

**Description**

> Sideverse puts lyrics right beside the video, moving line by line with the song.
>
> • Opens by itself when it recognises a song, and stays closed once you close it
> • Click a line to jump to that moment
> • Nudge the timing by half a second if the lyrics run early or late
> • Wrong lyrics? Search and pick another version. Your choice is remembered.
> • Lyric mode (Shift+L) fills the screen with the video and large lyrics, with a divider you can drag
>
> Lyrics come from LRCLIB, a free library run by its community. Not every song is there, and some have lyrics without timings, which are shown as plain text.
>
> To find lyrics, the song title and artist worked out from the video, or what you type in the search box, are sent to LRCLIB. There is no account, advertising, analytics or AI.
>
> Works on www.youtube.com video pages. Free and open source: https://github.com/javedshaik1228/sideverse
>
> Sideverse is an independent project, not affiliated with or endorsed by YouTube, Google or LRCLIB.

**Category:** Entertainment · **Language:** English

## Images

- Store icon: `extension/icons/icon-128.png`
- At least one screenshot, 1280×800 or 640×400, taken by the owner. Lyrics and artwork are copyrighted, so use a video and lyrics you have the right to show.
- Small promotional tile, 440×280

## Privacy tab

**Single purpose**

> Shows time-synced song lyrics next to the video on YouTube.

**Permission justifications**

> `storage`: remembers, on the user's device, the lyrics chosen for each video, timing adjustments, whether the panel opens by itself, and the lyric mode divider position.
>
> Host access to `https://www.youtube.com/*` (content scripts): needed to read the current video's title, channel, description, category and length, to add the lyrics panel to the page, and to follow and seek playback. It runs on no other site.

**Remote code:** No, I am not using remote code. All scripts are in the package. LRCLIB returns data, which is shown as text.

**Data usage**

| Type | Answer | Why |
|---|---|---|
| Website content | **Yes** | The song title and artist worked out from the video page, and text typed in the search box, are sent to LRCLIB |
| Web history | Owner to decide | No addresses or visit times are sent, but the titles sent reveal which music videos are watched. Ticking it is the cautious answer |
| Personally identifiable, health, financial, authentication, personal communications, location, user activity | No | Not collected. LRCLIB sees the IP address, as with any web request, but it isn't used to find a location |

Tick all three statements. They are true of this code:

- Data is not sold or transferred to third parties outside the approved use cases. Sending a song title to LRCLIB is the extension's single purpose.
- Data is not used or transferred for purposes unrelated to the single purpose.
- Data is not used or transferred to determine creditworthiness or for lending.

**Privacy policy URL:** <https://github.com/javedshaik1228/sideverse/blob/main/PRIVACY.md>

## Test instructions for the reviewer

> No account is needed. Open an official music video on www.youtube.com. The panel appears at the top of the right-hand column and follows the song. Press Shift+L for lyric mode.
