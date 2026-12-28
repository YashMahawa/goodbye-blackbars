// Runs the browser suites side by side. --firefox uses Firefox instead of Chrome. SERIAL=1 runs them one by one, for slow machines.
import { spawn } from "node:child_process";
const run = (s) => new Promise((ok) => spawn(process.execPath, [`test/browser.${s}.mjs`], { stdio: "inherit" }).on("close", ok));
if (process.argv.includes("--firefox")) process.env.BROWSER = "firefox";
const suites = ["install", "auto", "sites", "input", "ui"];
const codes = [];
if (process.env.SERIAL) for (const s of suites) codes.push(await run(s));
else codes.push(...(await Promise.all(suites.map(run))));
process.exit(codes.some(Boolean) ? 1 : 0);
