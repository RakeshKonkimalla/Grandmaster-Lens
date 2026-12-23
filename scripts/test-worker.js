/**
 * Simulates the offscreen document environment (has Worker API) and verifies
 * Stockfish worker + WASM load correctly from extension paths.
 */
const puppeteer = require("puppeteer-core");
const fs = require("fs");
const path = require("path");
const http = require("http");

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

const port = 9765;
const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent(req.url.split("?")[0]);
  if (urlPath === "/" || urlPath === "/test") {
    res.writeHead(200, { "Content-Type": "text/html" });
    res.end(fs.readFileSync(path.join(__dirname, "test-worker-page.html")));
    return;
  }
  const rel = urlPath.replace(/^\//, "");
  const file = path.normalize(path.join(root, rel));
  if (!file.startsWith(root) || !fs.existsSync(file)) {
    res.writeHead(404);
    res.end("404");
    return;
  }
  const ext = path.extname(file);
  const type =
    ext === ".js" ? "application/javascript" :
    ext === ".wasm" ? "application/wasm" :
    "application/octet-stream";
  res.writeHead(200, { "Content-Type": type });
  fs.createReadStream(file).pipe(res);
});

server.listen(port, "127.0.0.1", async () => {
  const jsUrl = `http://127.0.0.1:${port}/lib/stockfish-18-lite-single.js`;
  let browser;
  try {
    browser = await puppeteer.launch({
      executablePath: chrome,
      headless: true,
      args: ["--no-sandbox", "--disable-gpu"],
    });
    const page = await browser.newPage();
    await page.goto(`http://127.0.0.1:${port}/test`, { waitUntil: "domcontentloaded" });

    const result = await page.evaluate(async (url) => window.runWorkerTest(url), jsUrl);

    if (!result.workerDefined) {
      console.error("FAIL: Worker not defined in page context");
      process.exit(1);
    }
    if (!result.ok) {
      console.error("FAIL:", result.error || "unknown");
      process.exit(1);
    }
    console.log("OK: Stockfish worker in page context ->", result.bestmove);
    process.exit(0);
  } catch (err) {
    console.error("FAIL:", err.message);
    process.exit(1);
  } finally {
    if (browser) await browser.close();
    server.close();
  }
});
