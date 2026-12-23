const puppeteer = require("puppeteer-core");
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const chrome =
  [process.env.LOCALAPPDATA + "\\Google\\Chrome\\Application\\chrome.exe",
   "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe"].find((p) => fs.existsSync(p));

(async () => {
  const browser = await puppeteer.launch({
    executablePath: chrome,
    headless: false,
    args: [
      `--disable-extensions-except=${root}`,
      `--load-extension=${root}`,
      "--no-sandbox",
    ],
  });
  for (let i = 0; i < 10; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    console.log("--- targets", i, "---");
    for (const t of browser.targets()) {
      console.log(t.type(), t.url());
    }
  }
  await browser.close();
})();
