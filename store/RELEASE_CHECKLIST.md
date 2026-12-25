# Release checklist

Only the owner can do these steps.

## Once, before the first release

- [ ] Confirm the add-on id `sideverse@sideverse.extension` in `extension/manifest.json`. It can't change after the first Firefox release.
- [ ] Decide the "Web history" answer in `store/chrome.md`.
- [ ] Take screenshots with a video and lyrics you have the right to show.
- [ ] Create a [Firefox developer account](https://addons.mozilla.org/developers/) (free).
- [ ] Register a [Chrome Web Store developer account](https://chrome.google.com/webstore/devconsole) (one-time fee), verify its contact email and complete the trader declaration.
- [ ] Optional: register for [Microsoft Edge Add-ons](https://partner.microsoft.com/dashboard/microsoftedge) (free).

## Every release

- [ ] `version` in `extension/manifest.json` is higher than the last one, and `CHANGELOG.md` describes it.
- [ ] CI passes.
- [ ] `npm run smoke:firefox` and `npm run smoke:chromium` pass.
- [ ] Load both builds in a normal browser window. Listen to one song to the end, use lyric mode, and leave it with `Esc`.
- [ ] Firefox: upload `dist/sideverse-firefox-<version>.zip` under **Submit a New Add-on**, choose **On this site**, untick Android, and use the text in `store/firefox.md`.
- [ ] Chrome: upload `dist/sideverse-chromium-<version>.zip` under **New item**, fill in the listing and privacy tabs from `store/chrome.md`, and submit for review.
- [ ] Edge, if used: upload the same Chromium file.
- [ ] Once approved, install each from its store and check it on one video.
- [ ] Tag the version in the repository and attach both files.
