// Makes the zips for a release and for the browser stores from the last commit.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildFirefox } from "./firefox.mjs";
const { version } = JSON.parse(fs.readFileSync("manifest.json"));
fs.mkdirSync("dist", { recursive: true });
const file = `dist/goodbye-blackbars-chrome-${version}.zip`;
execFileSync("git", ["archive", "--format=zip", "-o", file, "HEAD", "manifest.json", "src", "icons", "LICENSE"]);
console.log(file);

// Firefox: the same files with their own manifest. Fixed dates and order keep the zip reproducible.
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "gbb-package-"));
const git = (...args) => execFileSync("git", args, { maxBuffer: 1 << 28 });
execFileSync("tar", ["-x", "-C", temp], { input: git("archive", "HEAD", "manifest.json", "src", "icons", "LICENSE") });
const built = path.join(temp, "firefox"), index = path.join(temp, "index");
buildFirefox(temp, built);
const env = { ...process.env, GIT_INDEX_FILE: index, GIT_WORK_TREE: built, GIT_DIR: git("rev-parse", "--absolute-git-dir").toString().trim() };
const inBuilt = (...args) => execFileSync("git", args, { env, cwd: built }).toString().trim();
inBuilt("add", "-A", "-f", ".");
const tree = inBuilt("write-tree");
const forFirefox = `dist/goodbye-blackbars-firefox-${version}.zip`;
execFileSync("git", ["archive", "--format=zip", `--mtime=${git("log", "-1", "--format=%cI").toString().trim()}`, "-o", forFirefox, tree]);
fs.rmSync(temp, { recursive: true, force: true });
console.log(forFirefox);
