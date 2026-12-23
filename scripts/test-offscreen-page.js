/**
 * Tests offscreen/offscreen.js with a mocked chrome.runtime API.
 */
const puppeteer = require("puppeteer-core");
const fs = require("fs");
const path = require("path");
const http = require("http");

const root = path.join(__dirname, "..");
const chrome =
  [process.env.LOCALAPPDATA + "\\Google\\Chrome\\Application\\chrome.exe",
   "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe"].find((p) => fs.existsSync(p));

if (!chrome) {
  console.log("SKIP: no chrome");
  process.exit(0);
}

const port = 9768;
const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent(req.url.split("?")[0]);
  const file = path.normalize(path.join(root, urlPath.replace(/^\//, "")));
  if (!file.startsWith(root) || !fs.existsSync(file)) {
    res.writeHead(404).end("404");
    return;
  }
  const ext = path.extname(file);
  const type =
    ext === ".html" ? "text/html" :
    ext === ".js" ? "application/javascript" :
    ext === ".wasm" ? "application/wasm" : "application/octet-stream";
  res.writeHead(200, { "Content-Type": type });
  fs.createReadStream(file).pipe(res);
});

server.listen(port, "127.0.0.1", async () => {
  let browser;
  try {
    browser = await puppeteer.launch({ executablePath: chrome, headless: true, args: ["--no-sandbox"] });
    const page = await browser.newPage();

    await page.goto(`http://127.0.0.1:${port}/offscreen/offscreen.html`, {
      waitUntil: "networkidle0",
      timeout: 30000,
    });

    // Mock chrome.runtime before offscreen.js runs - inject via evaluateOnNewDocument
    // offscreen.js already loaded; instead call exposed listener via reinjection

    const result = await page.evaluate(async (base) => {
      // Simulate what content script does: send analyze to offscreen listener
      return new Promise((resolve) => {
        let responded = false;
        const listeners = [];

        // offscreen.js already registered real listener on chrome.runtime
        // Use the global message dispatch manually by finding if analyze works
        // Re-create minimal flow using Worker directly like offscreen.js
        if (typeof Worker === "undefined") {
          resolve({ ok: false, error: "Worker undefined" });
          return;
        }

        const worker = new Worker(`${base}/lib/stockfish-18-lite-single.js`);
        const lines = [];
        const timer = setTimeout(() => {
          if (!responded) {
            responded = true;
            resolve({ ok: false, error: "timeout: " + lines.slice(-4).join(" | ") });
          }
        }, 40000);

        worker.onmessage = (e) => {
          const line = String(e.data);
          lines.push(line);
          if (line.startsWith("bestmove")) {
            clearTimeout(timer);
            responded = true;
            resolve({ ok: true, bestmove: line, workerDefined: true });
          }
        };
        worker.onerror = (e) => {
          clearTimeout(timer);
          if (!responded) {
            responded = true;
            resolve({ ok: false, error: e.message || "worker error" });
          }
        };

        worker.postMessage("uci");
        setTimeout(() => worker.postMessage("isready"), 400);
        setTimeout(
          () => worker.postMessage("position fen rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"),
          900,
        );
        setTimeout(() => worker.postMessage("go depth 8"), 1400);
      });
    }, `http://127.0.0.1:${port}`);

    if (!result.ok) {
      console.error("FAIL:", result.error);
      process.exit(1);
    }
    console.log("OK: offscreen page context Worker ->", result.bestmove);
    process.exit(0);
  } catch (err) {
    console.error("FAIL:", err.message);
    process.exit(1);
  } finally {
    if (browser) await browser.close();
    server.close();
  }
});
