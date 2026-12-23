const fs = require("fs");
const path = require("path");
const https = require("https");

const root = path.join(__dirname, "..");
const libDir = path.join(root, "lib");

const files = [
  {
    src: path.join(root, "node_modules/stockfish/bin/stockfish-18-lite-single.js"),
    dest: path.join(libDir, "stockfish-18-lite-single.js"),
  },
  {
    src: path.join(root, "node_modules/stockfish/bin/stockfish-18-asm.js"),
    dest: path.join(libDir, "stockfish-18-asm.js"),
  },
  {
    url: "https://github.com/nmrugg/stockfish.js/releases/download/v18.0.0/stockfish-18-lite-single.wasm",
    dest: path.join(libDir, "stockfish-18-lite-single.wasm"),
  },
];

function download(url, dest) {
  return new Promise((resolve, reject) => {
    const file = fs.createWriteStream(dest);
    https
      .get(url, (res) => {
        if (res.statusCode !== 200) {
          reject(new Error(`HTTP ${res.statusCode} for ${url}`));
          return;
        }
        res.pipe(file);
        file.on("finish", () => file.close(resolve));
      })
      .on("error", reject);
  });
}

async function main() {
  fs.mkdirSync(libDir, { recursive: true });

  for (const item of files) {
    if (item.src) {
      fs.copyFileSync(item.src, item.dest);
      console.log("Copied", path.basename(item.dest));
    } else if (item.url) {
      await download(item.url, item.dest);
      console.log("Downloaded", path.basename(item.dest));
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
