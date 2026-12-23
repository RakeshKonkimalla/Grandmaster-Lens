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

const port = 9766;
const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent(req.url.split("?")[0]);
  if (urlPath === "/test") {
    res.writeHead(200, { "Content-Type": "text/html" });
    res.end(fs.readFileSync(path.join(__dirname, "test-direct-page.html")));
    return;
  }
  const file = path.normalize(path.join(root, urlPath.replace(/^\//, "")));
  if (!file.startsWith(root) || !fs.existsSync(file)) {
    res.writeHead(404).end("404");
    return;
  }
  const ext = path.extname(file);
  const type = ext === ".js" ? "application/javascript" : ext === ".wasm" ? "application/wasm" : "application/octet-stream";
  res.writeHead(200, { "Content-Type": type });
  fs.createReadStream(file).pipe(res);
});

server.listen(port, "127.0.0.1", async () => {
  const jsUrl = `http://127.0.0.1:${port}/lib/stockfish-18-lite-single.js`;
  const wasmUrl = `http://127.0.0.1:${port}/lib/stockfish-18-lite-single.wasm`;
  let browser;
  try {
    browser = await puppeteer.launch({ executablePath: chrome, headless: true, args: ["--no-sandbox"] });
    const page = await browser.newPage();
    await page.goto(`http://127.0.0.1:${port}/test`);
    const result = await page.evaluate(
      (js, wasm) => window.runDirectTest(js, wasm),
      jsUrl,
      wasmUrl,
    );
    if (!result.ok) {
      console.error("FAIL:", result.error, result.lines?.slice(-3));
      process.exit(1);
    }
    console.log("OK: direct Stockfish (no Worker) ->", result.bestmove);
    process.exit(0);
  } catch (e) {
    console.error("FAIL:", e.message);
    process.exit(1);
  } finally {
    if (browser) await browser.close();
    server.close();
  }
});
