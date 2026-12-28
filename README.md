<p align="center"><img src="icons/128.png" width="96" height="96" alt="Goodbye Blackbars icon"></p>
<h1 align="center">Goodbye Blackbars</h1>
<p align="center"><b>Remove black bars from any video in Chrome.</b><br>One-click crop, live auto-crop and free zoom, on YouTube and other video sites.<br>Free and open source. No account, no ads, no paid version.</p>
<p align="center">
  <a href="https://github.com/YashMahawa/goodbye-blackbars/releases/latest"><b>Download</b></a> ·
  <a href="#install">Install</a> ·
  <a href="#shortcuts">Shortcuts</a> ·
  <a href="#questions">Questions</a>
</p>

![The same video side by side: with black bars, and filling the player with Goodbye Blackbars](docs/media/remove-black-bars-demo.webp)

Goodbye Blackbars is a Chrome extension that crops the black bars out of videos so the picture fills your screen. It works on macOS, Windows and Linux, on 16:9, 16:10 and ultrawide 21:9 monitors.

## What it does

- **Auto-crop.** Finds black bars while the video plays and zooms in to fill the screen. When a film switches between full frame and letterbox (IMAX scenes, for example), the crop follows.
- **One-click crop.** Press <kbd>Alt</kbd>+<kbd>C</kbd> or the button. Press again to see the original.
- **Zoom by any amount.** Hold <kbd>Alt</kbd> and scroll over the video, like in mpv. Hold <kbd>Alt</kbd> and drag to move around.
- **Picture shapes.** Pick 2.39:1, 2.20:1, 2:1, 1.85:1 or 4:3 for videos where the bars can't be detected.
- **Works in fullscreen.** Small buttons appear on the video when you move the mouse.
- **Your own shortcuts.** Change every key in settings.
- **Ultrawide mode.** "Keep whole picture" removes the bars without cutting anything off the sides.

It handles bars on the top and bottom (letterbox), on the sides (pillarbox), and all around (windowbox).

<img src="docs/media/popup.webp" width="680" alt="Goodbye Blackbars popup in light and dark: live preview, zoom slider, crop button, auto-crop switch and picture shapes">

The yellow frame in the popup shows the part of the video you see. Drag it to look somewhere else.

![Video filling the whole screen, with crop, auto-crop and zoom buttons at the right edge](docs/media/fullscreen.webp)

## Install

It isn't in the Chrome Web Store yet. Installing it by hand takes a minute:

1. Download `goodbye-blackbars-1.0.0.zip` from the [latest release](https://github.com/YashMahawa/goodbye-blackbars/releases/latest) and unzip it into a folder you'll keep.
2. Open `chrome://extensions` and turn on **Developer mode** (top right).
3. Click **Load unpacked** and choose the unzipped folder.
4. Click the puzzle icon in the toolbar and pin **Goodbye Blackbars**.

Tabs that are already open work straight away. Needs Chrome 116 or newer. Edge, Brave, Vivaldi and Opera are built on the same engine and should work too, but only Chrome is tested.

## Shortcuts

| Action | Windows and Linux | macOS |
| --- | --- | --- |
| Crop black bars, or show the original | <kbd>Alt</kbd>+<kbd>C</kbd> | <kbd>⌥</kbd><kbd>C</kbd> |
| Turn auto-crop on or off | <kbd>Alt</kbd>+<kbd>A</kbd> | <kbd>⌥</kbd><kbd>A</kbd> |
| Switch picture shape | <kbd>Alt</kbd>+<kbd>V</kbd> | <kbd>⌥</kbd><kbd>V</kbd> |
| Zoom in, zoom out | <kbd>Alt</kbd>+<kbd>+</kbd>, <kbd>Alt</kbd>+<kbd>−</kbd> | <kbd>⌥</kbd><kbd>+</kbd>, <kbd>⌥</kbd><kbd>−</kbd> |
| Zoom at the pointer | <kbd>Alt</kbd>+scroll | <kbd>⌥</kbd>+scroll |
| Move the picture | <kbd>Alt</kbd>+drag, or <kbd>Alt</kbd>+<kbd>Shift</kbd>+arrows | <kbd>⌥</kbd>+drag, or <kbd>⌥</kbd><kbd>⇧</kbd>+arrows |
| Back to original | <kbd>Alt</kbd>+<kbd>Backspace</kbd> | <kbd>⌥</kbd><kbd>⌫</kbd> |

Change any key in the extension's settings. Shortcuts pause while you type in a text box.

## Which sites work?

Any site that plays video in a normal HTML5 player, including players inside frames.

| Kind of site | One-click crop | Auto-crop | Zoom and shapes |
| --- | --- | --- | --- |
| Most sites, such as YouTube | Yes | Yes, follows scene by scene | Yes |
| Sites that block reading the video | Yes | Finds the bars once per video | Yes |
| DRM streaming, such as Netflix, Prime Video and Disney+ | Depends on your computer | Depends on your computer, once per video | Yes |

**About DRM.** Streaming services encrypt their video, and extensions can't read it. Goodbye Blackbars looks at the visible tab instead. That worked with a Widevine test video in Chrome on Linux. On computers where the graphics hardware hides protected video, it sees only black and tells you so. Zoom and picture shapes don't need to see the video, so press <kbd>Alt</kbd>+<kbd>V</kbd> and pick 2.39:1 for most films. I haven't tested with paid streaming accounts yet, so [reports](https://github.com/YashMahawa/goodbye-blackbars/issues) are welcome.

## Questions

### How do I remove black bars on YouTube?

Install the extension and play the video. If it has black bars, they're cropped within about a second. To do it yourself, turn off auto-crop and press <kbd>Alt</kbd>+<kbd>C</kbd>.

### Does cropping cut off part of the picture?

Filling a 16:9 screen with a wider film means the far left and right edges go off screen, about a quarter of the width for a 2.39:1 film. If you'd rather see everything, choose **Keep whole picture** in settings. On an ultrawide monitor, that mode removes the bars and loses nothing.

### Will it zoom in on vertical videos?

No. Auto-crop stops at 175% zoom, so vertical and square videos stay whole on a normal screen. You can change the limit.

### What about subtitles?

Subtitles from the site's own player usually stay where they are. Subtitles that are part of the picture and sit on a black bar get cropped with it. Press <kbd>Alt</kbd>+<kbd>C</kbd> to bring them back.

### Does it slow down the video?

It looks at a tiny copy of the picture a few times a second, and only while auto-crop is on. Measured on a laptop with Intel graphics, that takes about 2 ms of the page's time per look, even for 4K video.

### Why does it need access to all sites?

Videos can be on any site. Everything happens on your computer and nothing is sent anywhere. See the [privacy policy](docs/PRIVACY.md). You can turn it off for any site in the popup.

### It doesn't work on a site I use

[Open an issue](https://github.com/YashMahawa/goodbye-blackbars/issues/new) with the page's address and what you see.

## For developers

Plain JavaScript, no build step. Clone the repo and load the folder as an unpacked extension.

```sh
pnpm install
npm test              # detection and zoom maths
npm run test:browser  # loads the extension in real Chrome and checks the pixels on screen
npm run package       # makes the zip
```

| File | What it does |
| --- | --- |
| `src/core/detect.js` | Finds black bars and decides when to change the crop |
| `src/core/geometry.js` | Zoom and crop maths |
| `src/content/stage.js` | Applies the zoom without touching the site's own styles |
| `src/content/main.js` | Picks the video, handles keys, mouse and messages |

## License

[MIT](LICENSE)
