// Opens a preview page (see ../tests/preview.js) in headless
// Chrome, waits in real time, optionally clicks, and saves a screenshot. Chrome is driven
// over a pipe, so no port is opened, and it uses a throwaway profile.
//   node scripts/shot.mjs <file-url> <out.png> [--size 1440x900] [--wait 3500] [--click "<selector>"]... [--type "<selector>=text"] [--full]
import puppeteer from "puppeteer-core";

const args = process.argv.slice(2);
const [url, out] = args;
const opt = (name, fallback) => { const i = args.indexOf(name); return i > 0 ? args[i + 1] : fallback; };
const all = (name) => args.flatMap((a, i) => (a === name ? [args[i + 1]] : []));
const [width, height] = opt("--size", "1440x900").split("x").map(Number);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
  pipe: true,
  userDataDir: "/tmp/xbm-chrome-profile",
  args: ["--allow-file-access-from-files", "--hide-scrollbars"],
});
try {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await page.setViewport({ width, height, deviceScaleFactor: 1 });
  await page.goto(url);
  await sleep(Number(opt("--wait", 3500)));
  for (const sel of all("--click")) {
    await page.click(sel);
    await sleep(900);
  }
  for (const pair of all("--type")) {
    const i = pair.indexOf("=");
    await page.type(pair.slice(0, i), pair.slice(i + 1));
    await sleep(600);
  }
  await page.screenshot({ path: out, fullPage: args.includes("--full") });
  if (errors.length) console.log("page errors:\n" + errors.join("\n"));
  console.log("saved", out);
} finally {
  await browser.close();
}
