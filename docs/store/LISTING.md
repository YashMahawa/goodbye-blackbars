# Store listing

Text and pictures for Firefox Add-ons and the Chrome Web Store. `npm run package` makes the files to upload.

## Both stores

**Name:** Goodbye Blackbars: Black Bar Remover & Auto-Crop

**Summary:** Black bar remover for YouTube and other video sites. Live auto-crop finds black bars while you watch, fills your screen and follows scene by scene. Plus one-click crop and zoom for widescreen and ultrawide (21:9) monitors. Free and open source.

(Chrome takes its summary from `manifest.json`, which has a 132 character limit.)

**Description:**

Black bars, gone while you watch.

Goodbye Blackbars has live auto-crop. It watches for black bars as the video plays and zooms in so the picture fills your screen. Some films switch between full frame and black bars from scene to scene. The crop follows by itself: in when the bars appear, out when they go. You don't have to press anything.

Use it to remove black bars on YouTube and other video sites, make widescreen films fit your screen, or fill an ultrawide 21:9 monitor. It handles bars at the top and bottom (letterbox) and at the sides (pillarbox), whatever the aspect ratio.

You can also take over at any time:

- One-click crop. Press Alt+C or the button. Press again to see the original.
- Zoom by any amount. Hold Alt and scroll over the video. Hold Alt and drag to move around.
- Picture shapes. Pick 2.39:1, 2.20:1, 2:1, 1.85:1 or 4:3 for videos where the bars can't be detected.
- Subtitles stay in view (experimental). If subtitles are part of the video and sit in the bottom bar, it crops only as far as the text.
- Stretch. Fill the screen by changing the picture's proportions, if you prefer that. Off unless you pick it.
- Buttons in fullscreen. They appear when you move the mouse.
- Your own shortcuts. Change every key in settings.
- Ultrawide mode. Removes the bars without cutting anything off the sides.
- Your choice. Turn auto-crop off, use it only in fullscreen, or switch the extension off for a site.

Good to know:

- Streaming services encrypt their video. There, auto-crop finds the bars once per video, from a picture of the visible tab, and doesn't follow them from scene to scene. On some computers that picture is black, and then you can still zoom or pick a shape by hand.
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
- **Tags:** youtube, streaming, zoom (Mozilla has a fixed list)
- **Notes for reviewers:**

> Plain JavaScript, not minified, no libraries. The source is at https://github.com/YashMahawa/goodbye-blackbars. The Firefox build is the same code with a different manifest (scripts/firefox.mjs).
>
> To test: the settings page opens after installing and plays a clip whose black bars come and go. The picture should fill the frame. Alt+C switches between cropped and original.
>
> Access to all sites is needed because videos can be on any site. tabs.captureVisibleTab is only used for videos whose pixels a page may not read (cross-origin or DRM), while they play or when the user presses crop. The picture is checked for black bars in memory and discarded. The extension makes no network requests. The one fetch() in background.js only decodes that picture's data: URL.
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
