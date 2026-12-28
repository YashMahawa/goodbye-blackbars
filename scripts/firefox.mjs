// Writes a folder that Firefox can load. Same code, different manifest.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const FIREFOX_ID = "goodbye-blackbars@yashmahawa.github.io";

export function firefoxManifest(chrome) {
  const { minimum_chrome_version, background, ...m } = chrome;
  return {
    ...m,
    action: { ...m.action, default_area: "navbar" }, // next to the address bar, not hidden in a menu
    browser_specific_settings: {
      gecko: { id: FIREFOX_ID, strict_min_version: "153.0", data_collection_permissions: { required: ["none"] } },
    },
    background: { scripts: ["src/core/settings.js", "src/core/detect.js", "src/content/sampler.js", "src/background.js"] },
  };
}

export function buildFirefox(from, to, { keepManifest } = {}) {
  fs.rmSync(to, { recursive: true, force: true });
  for (const f of ["src", "icons", "LICENSE"]) fs.cpSync(path.join(from, f), path.join(to, f), { recursive: true });
  if (keepManifest) return fs.copyFileSync(path.join(from, "manifest.json"), path.join(to, "manifest.json"));
  const manifest = JSON.parse(fs.readFileSync(path.join(from, "manifest.json")));
  fs.writeFileSync(path.join(to, "manifest.json"), JSON.stringify(firefoxManifest(manifest), null, 2) + "\n");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  buildFirefox(".", "dist/firefox");
  console.log("dist/firefox");
}
