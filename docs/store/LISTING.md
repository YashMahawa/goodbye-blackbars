# Store listing

Text and pictures for Firefox Add-ons and the Chrome Web Store. `npm run package` makes the files to upload.

## Both stores

**Name:** Goodbye Blackbars: Crop and Zoom Any Video

**Summary:** Remove black bars from any video. One-click crop, live auto-crop and free zoom on every site. Free and open source.

**Description:**

Goodbye Blackbars crops the black bars out of videos so the picture fills your screen. It works on YouTube and other sites that play video in the browser.

What it does:

- Auto-crop. Finds black bars while the video plays and zooms in to fill the screen. When a film switches between full frame and letterbox, the crop follows.
- One-click crop. Press Alt+C or the button. Press again to see the original.
- Zoom by any amount. Hold Alt and scroll over the video. Hold Alt and drag to move around.
- Picture shapes. Pick 2.39:1, 2.20:1, 2:1, 1.85:1 or 4:3 for videos where the bars can't be detected.
- Buttons in fullscreen. They appear when you move the mouse.
- Your own shortcuts. Change every key in settings.
- Ultrawide mode. Removes the bars without cutting anything off the sides.

Good to know:

- Streaming services encrypt their video. There, the extension looks for bars in a picture of the visible tab instead. On some computers that picture is black, and then you can still zoom or pick a shape by hand.
- Filling the screen with a wider film moves its far left and right edges off screen. Choose "Keep whole picture" in settings if you'd rather see everything.

Free, with no account, no ads and no tracking. Everything happens on your computer and nothing is sent anywhere.

Source code: https://github.com/YashMahawa/goodbye-blackbars

**Screenshots:** the five PNG files in this folder, in order.

**Homepage:** https://github.com/YashMahawa/goodbye-blackbars
**Support:** https://github.com/YashMahawa/goodbye-blackbars/issues
**Privacy policy:** https://github.com/YashMahawa/goodbye-blackbars/blob/main/docs/PRIVACY.md

## Firefox Add-ons

- **Upload:** `goodbye-blackbars-firefox-<version>.zip`, "On this site"
- **Works on:** Firefox for desktop only
- **Is the code minified or built by a tool?** No
- **Category:** Photos, Music & Videos
- **License:** MIT
- **Tags:** video, youtube, zoom
- **Notes for reviewers:**

> Plain JavaScript, not minified, no libraries. The source is at https://github.com/YashMahawa/goodbye-blackbars. The Firefox build is the same code with a different manifest (scripts/firefox.mjs).
>
> To test: the settings page opens after installing and plays a clip whose black bars come and go. The picture should fill the frame. Alt+C switches between cropped and original.
>
> Access to all sites is needed because videos can be on any site. tabs.captureVisibleTab is only used for playing videos whose pixels a page may not read (cross-origin or DRM). The picture is checked for black bars in memory and discarded. The extension makes no network requests.
>
> The linter's warning about dom.openOrClosedShadowRoot is Chrome's version of element.openOrClosedShadowRoot. It is only called if it exists.

## Chrome Web Store

- **Upload:** `goodbye-blackbars-chrome-<version>.zip`
- **Category:** Entertainment
- **Single purpose:** Crop black bars out of videos and zoom them to fill the screen.
- **Host access:** Videos can be on any site. The extension finds the video on the page, checks it for black bars and zooms it.
- **storage:** Saves settings and shortcuts.
- **scripting:** Starts the extension in tabs that were already open when it was installed or updated.
- **Remote code:** No
- **Data use:** Nothing is collected. Tick none of the boxes, then confirm the three statements.
