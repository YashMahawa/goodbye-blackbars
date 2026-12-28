// Makes the zip for a release or the Chrome Web Store from the last commit.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
const { version } = JSON.parse(fs.readFileSync("manifest.json"));
fs.mkdirSync("dist", { recursive: true });
const file = `dist/goodbye-blackbars-${version}.zip`;
execFileSync("git", ["archive", "--format=zip", "-o", file, "HEAD", "manifest.json", "src", "icons", "LICENSE"]);
console.log(file);
