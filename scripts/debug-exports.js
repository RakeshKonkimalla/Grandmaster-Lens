const puppeteer = require("puppeteer-core");
const fs = require("fs");
const path = require("path");
const http = require("http");

const root = path.join(__dirname, "..");
const chrome =
  [process.env.LOCALAPPDATA + "\\Google\\Chrome\\Application\\chrome.exe",
   "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe"].find((p) => fs.existsSync(p));

const port = 9767;
const server = http.createServer((req, res) => {
  const file = path.normalize(path.join(root, req.url.replace(/^\//, "").split("?")[0]));
  if (!file.startsWith(root) || !fs.existsSync(file)) return res.writeHead(404).end();
  const ext = path.extname(file);
  res.writeHead(200, { "Content-Type": ext === ".js" ? "application/javascript" : "application/wasm" });
  fs.createReadStream(file).pipe(res);
});

server.listen(port, "127.0.0.1", async () => {
  const jsUrl = `http://127.0.0.1:${port}/lib/stockfish-18-lite-single.js`;
  const browser = await puppeteer.launch({ executablePath: chrome, headless: true, args: ["--no-sandbox"] });
  const page = await browser.newPage();
  await page.goto("about:blank");
  const info = await page.evaluate(async (url) => {
    await new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = url;
      s.onload = resolve;
      s.onerror = reject;
      document.head.appendChild(s);
    });
    const script = document.querySelector(`script[src="${url}"]`);
    const exp = script?._exports;
    return {
      type: typeof exp,
      keys: exp && typeof exp === "object" ? Object.keys(exp) : null,
      isFn: typeof exp === "function",
    };
  }, jsUrl);
  console.log(info);
  await browser.close();
  server.close();
});
