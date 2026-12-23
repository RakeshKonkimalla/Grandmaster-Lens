/**
 * Renders icons/icon.svg to icon48.png and icon128.png.
 * Requires: npm install sharp (devDependency)
 */
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const svgPath = path.join(root, "icons", "icon.svg");
const outDir = path.join(root, "icons");

async function main() {
  let sharp;
  try {
    sharp = require("sharp");
  } catch {
    console.error("Run: npm install --save-dev sharp");
    process.exit(1);
  }

  let source;
  if (fs.existsSync(svgPath)) {
    source = fs.readFileSync(svgPath);
  } else if (fs.existsSync(path.join(outDir, "icon128.png"))) {
    source = path.join(outDir, "icon128.png");
  } else if (fs.existsSync(path.join(outDir, "icon48.png"))) {
    source = path.join(outDir, "icon48.png");
  } else {
    console.error("No source icon found (icon.svg or icon128.png)");
    process.exit(1);
  }

  for (const size of [16, 48, 128]) {
    const dest = path.join(outDir, `icon${size}.png`);
    // Avoid writing to same file directly if input is that file
    if (typeof source === "string" && path.resolve(source) === path.resolve(dest)) {
      continue;
    }
    await sharp(source).resize(size, size).png().toFile(dest);
    console.log("Wrote", path.basename(dest));
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
