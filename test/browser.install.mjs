import assert from "node:assert/strict";
import { start, sleep } from "./harness.mjs";
// A tab that was open before the extension was installed must work without a reload.
const T = await start({ openFirst: "/letterbox" });
let code = 0;
try {
  const pages = await T.browser.pages();
  assert.ok((await T.urls()).some((u) => u.includes("options.html")), "welcome page opens");
  const p = pages.find((x) => x.url().includes("/letterbox"));
  await p.bringToFront();
  await T.barsGone(p);
  // A second copy (as after an update) replaces the first instead of fighting it.
  await T.install();
  await sleep(300);
  await T.barsGone(p);
  await p.keyboard.down("Alt"); await p.keyboard.press("KeyC"); await p.keyboard.up("Alt");
  await T.barsShown(p);
  console.log("ok   install: works in tabs that were already open, and after an update");
} catch (e) { code = 1; console.log("FAIL install: " + e.message); }
await T.close();
process.exit(code);
