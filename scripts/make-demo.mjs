// Draws the demo clip in Chrome and encodes it with ffmpeg.
import { spawn } from "node:child_process";
import puppeteer from "puppeteer-core";
const FPS = 24, SECONDS = 14;
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || "/opt/google/chrome/google-chrome", headless: true });
const page = await browser.newPage();
await page.setContent("<canvas id=c width=1280 height=720></canvas>");
await page.evaluate(() => {
  const x = c.getContext("2d", { willReadFrequently: true });
  const ridge = (px, f, s) => Math.sin(px * f + s) * 0.55 + Math.sin(px * f * 2.3 + s * 2) * 0.3 + Math.sin(px * f * 5.1 + s) * 0.15;
  window.draw = (t, end) => {
    const boxed = (t >= 4 && t < 8) || t >= 11;
    const sky = x.createLinearGradient(0, 0, 0, 520);
    sky.addColorStop(0, "#1f4e79"); sky.addColorStop(0.55, "#e9826a"); sky.addColorStop(1, "#ffd27a");
    x.fillStyle = sky; x.fillRect(0, 0, 1280, 720);
    x.fillStyle = "#fff1c4"; x.beginPath(); x.arc(860, 330 + t * 3, 78, 0, 7); x.fill();
    x.fillStyle = "rgba(255,240,215,.5)";
    for (let i = 0; i < 7; i++) {
      const cx = ((i * 263 - t * (9 + i * 2)) % 1700 + 1700) % 1700 - 200, cy = 70 + (i * 71) % 210;
      x.beginPath(); x.roundRect(cx, cy, 170 + (i * 37) % 120, 14 + (i % 3) * 6, 14); x.fill();
    }
    [["#b5617a", 400, 90, 0.0022, 10], ["#74446f", 470, 80, 0.0034, 26], ["#3d2f59", 545, 60, 0.005, 52]].forEach(([col, y, h, f, v], n) => {
      x.fillStyle = col; x.beginPath(); x.moveTo(0, 720);
      for (let px = 0; px <= 1280; px += 6) x.lineTo(px, y + ridge(px + t * v, f, n * 2.1 + 1) * h);
      x.lineTo(1280, 720); x.fill();
    });
    x.fillStyle = "#231a33"; x.fillRect(0, 612, 1280, 108);
    x.fillStyle = "#57406b"; x.fillRect(0, 606, 1280, 6);
    for (let i = 0; i < 8; i++) {
      const px = ((i * 200 - t * 130) % 1600 + 1600) % 1600 - 120;
      x.fillStyle = "#231a33"; x.fillRect(px, 430, 8, 180); x.fillRect(px - 26, 446, 60, 6);
    }
    for (let i = 0; i < 6; i++) {
      const bx = 120 + t * 14 + i * 176;
      x.fillStyle = i === 5 ? "#ffc531" : "#f4ead6"; x.beginPath(); x.roundRect(bx, 540, 168, 62, i === 5 ? [8, 34, 6, 6] : 8); x.fill();
      x.fillStyle = "#c4473a"; x.fillRect(bx, 584, 168, 8);
      x.fillStyle = "#2f2547"; for (let k = 0; k < 4; k++) { x.beginPath(); x.roundRect(bx + 14 + k * 37, 552, 26, 22, 4); x.fill(); }
      x.beginPath(); x.arc(bx + 34, 604, 9, 0, 7); x.arc(bx + 134, 604, 9, 0, 7); x.fill();
    }
    if (boxed) { x.fillStyle = "#000"; x.fillRect(0, 0, 1280, 92); x.fillRect(0, 628, 1280, 92); }
    return c.toDataURL("image/jpeg", 0.95).slice(23);
  };
});
const ff = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-c:v", "mjpeg", "-r", String(FPS), "-i", "-",
  "-c:v", "libvpx-vp9", "-crf", "36", "-b:v", "0", "-row-mt", "1", "-cpu-used", "4", "-g", "48", "-pix_fmt", "yuv420p", "src/options/demo.webm"], { stdio: ["pipe", "inherit", "inherit"] });
for (let i = 0; i < FPS * SECONDS; i++) ff.stdin.write(Buffer.from(await page.evaluate((t) => draw(t), i / FPS), "base64"));
ff.stdin.end();
await new Promise((r) => ff.on("close", r));
await browser.close();
