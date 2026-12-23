/**
 * Loads the extension in Chrome, opens chess.com analysis, and waits for
 * a successful best-move overlay (proves offscreen engine + DOM + messaging work).
 */
const puppeteer = require("puppeteer-core");
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const chromePaths = [
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  process.env.LOCALAPPDATA + "\\Google\\Chrome\\Application\\chrome.exe",
];
const chrome = chromePaths.find((p) => p && fs.existsSync(p));

if (!chrome) {
  console.error("SKIP: Chrome not installed");
  process.exit(0);
}

(async () => {
  let browser;
  try {
    browser = await puppeteer.launch({
      executablePath: chrome,
      headless: false,
      args: [
        `--disable-extensions-except=${root}`,
        `--load-extension=${root}`,
        "--no-sandbox",
        "--disable-gpu",
      ],
    });

    // Allow extension service worker to start
    await new Promise((r) => setTimeout(r, 2000));

    const swTarget = browser
      .targets()
      .find((t) => t.type() === "service_worker" && t.url().includes("background.js"));

    if (!swTarget) {
      throw new Error("Extension service worker not found");
    }
    console.log("OK: background service worker loaded");

    const page = await browser.newPage();
    page.setDefaultTimeout(90000);

    console.log("Navigating to chess.com/analysis …");
    await page.goto("https://www.chess.com/analysis", {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });

    // Wait for board
    await page.waitForFunction(
      () => document.querySelector("wc-chess-board .piece"),
      { timeout: 30000 },
    );
    console.log("OK: chess board detected in DOM");

    // Wait for overlay with success state
    await page.waitForSelector("#cbm-overlay-root", { timeout: 45000 });
    console.log("OK: overlay injected");

    await page.waitForFunction(
      () => {
        const badge = document.querySelector("#cbm-overlay-root .cbm-badge");
        return badge && badge.dataset.kind === "ok" && badge.textContent.length > 0;
      },
      { timeout: 60000 },
    );

    const status = await page.evaluate(() => {
      const badge = document.querySelector("#cbm-overlay-root .cbm-badge");
      const svgLine = document.querySelector("#cbm-overlay-root line");
      return {
        text: badge?.textContent,
        hasArrow: !!svgLine,
      };
    });

    if (!status.hasArrow) {
      throw new Error("Overlay badge ok but no arrow drawn");
    }

    console.log("OK: best move shown ->", status.text);
    console.log("OK: arrow drawn on board");
    process.exit(0);
  } catch (err) {
    console.error("FAIL:", err.message);
    process.exit(1);
  } finally {
    if (browser) await browser.close();
  }
})();
