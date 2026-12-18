// Loads the real unpacked extension into a throwaway headless Chrome (driven over a pipe, no
// port) and reports whether its service worker, dashboard and popup start without errors.
// Nothing is configured, so the pages show their "no API key" state: this checks wiring, not data.
//   node scripts/load-check.mjs [out-dir]
import puppeteer from "puppeteer-core";
import path from "node:path";
import fs from "node:fs";

const ext = path.resolve(import.meta.dirname, "../../extension");
const out = process.argv[2] || "/tmp";
const profile = fs.mkdtempSync("/tmp/xbm-load-");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
  pipe: true,
  userDataDir: profile,
  enableExtensions: [ext],
  args: ["--hide-scrollbars", "--disable-features=DisableLoadExtensionCommandLineSwitch"],
});
try {
  const worker = await browser.waitForTarget((t) => t.type() === "service_worker" && t.url().endsWith("background.js"), { timeout: 15000 });
  const id = new URL(worker.url()).host;
  console.log("service worker started:", worker.url());
  const sw = await worker.worker();
  const manifest = await sw.evaluate(() => chrome.runtime.getManifest());
  console.log("version", manifest.version, "| permissions", manifest.permissions.join(","), "| popup", manifest.action.default_popup);
  console.log("alarms:", (await sw.evaluate(() => chrome.alarms.getAll())).map((a) => a.name).join(", ") || "none");
  console.log("status reply keys:", Object.keys(await sw.evaluate(() => new Promise((done) => chrome.storage.local.get(null, (s) => done(s))))).join(", "));

  for (const [name, file, size] of [["dashboard", "ui/dashboard.html", [1440, 900]], ["popup", "ui/popup.html", [360, 520]], ["options", "options.html", [1100, 800]]]) {
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push("pageerror: " + e));
    page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });
    page.on("requestfailed", (r) => errors.push("failed: " + r.url() + " " + (r.failure()?.errorText ?? "")));
    await page.setViewport({ width: size[0], height: size[1] });
    await page.goto(`chrome-extension://${id}/${file}`);
    await sleep(3000);
    const text = await page.evaluate(() => document.body.innerText.replace(/\s+/g, " ").slice(0, 160));
    await page.screenshot({ path: `${out}/load-${name}.png` });
    console.log(`${name}: ${errors.length ? "ERRORS\n  " + errors.join("\n  ") : "no errors"} | "${text}"`);
    if (name === "dashboard") {
      const status = await page.evaluate(() => chrome.runtime.sendMessage({ kind: "status" }));
      console.log("  status from worker: cleanup", JSON.stringify({ enabled: status.cleanup.enabled, hour: status.cleanup.hour, minute: status.cleanup.minute }), "| feed", JSON.stringify(status.feed.enabled), "| notices", status.notices.length);
      const test = await page.evaluate(() => chrome.runtime.sendMessage({ kind: "notify-test" }));
      console.log("  notify-test:", JSON.stringify(test));
    }
    await page.close();
  }
  // With an API key set, the cleanup schedules itself (the key here is fake and nothing listens on that port).
  await sw.evaluate(() => chrome.storage.local.set({ apiKey: "load-check", baseUrl: "http://127.0.0.1:9" }));
  await sleep(1500);
  const alarms = await sw.evaluate(() => chrome.alarms.getAll());
  console.log("alarms after a key is set:", alarms.map((a) => `${a.name} at ${new Date(a.scheduledTime).toTimeString().slice(0, 5)}`).join(", ") || "none");
  console.log("cleanup state:", JSON.stringify((await sw.evaluate(() => chrome.storage.local.get("cleanup"))).cleanup ?? null));
} finally {
  await browser.close();
  fs.rmSync(profile, { recursive: true, force: true });
}
