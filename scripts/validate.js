/**
 * Validates extension file layout and simulates FEN building logic.
 */
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
let failed = 0;

function check(label, ok) {
  if (!ok) {
    console.error("FAIL:", label);
    failed++;
  } else {
    console.log("OK:", label);
  }
}

const required = [
  "manifest.json",
  "src/background.js",
  "offscreen/offscreen.html",
  "offscreen/offscreen.js",
  "src/strength.js",
  "src/fen-builder.js",
  "src/engine.js",
  "src/content.js",
  "src/overlay.js",
  "lib/stockfish-18-lite-single.js",
  "lib/stockfish-18-lite-single.wasm",
  "popup/popup.html",
  "icons/icon16.png",
  "icons/icon48.png",
  "icons/icon128.png",
];

for (const file of required) {
  check(file, fs.existsSync(path.join(root, file)));
}

const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));
check("manifest has background service_worker", !!manifest.background?.service_worker);
check("manifest has offscreen permission", manifest.permissions?.includes("offscreen"));
check("manifest CSP allows wasm-unsafe-eval", manifest.content_security_policy?.extension_pages?.includes("'wasm-unsafe-eval'"));
check("manifest has valid semver version", typeof manifest.version === "string" && /^\d+\.\d+\.\d+$/.test(manifest.version));

// User color from board orientation
function getUserColorFromFlipped(flipped) {
  return flipped ? "b" : "w";
}
check("flipped board => user is black", getUserColorFromFlipped(true) === "b");
check("normal board => user is white", getUserColorFromFlipped(false) === "w");

// Simulate FEN builder with sample chess.com DOM classes
const PIECE_REGEX = /\b(w|b)(p|n|b|r|q|k)\b/;
const SQUARE_REGEX = /\bsquare-(\d)(\d)\b/;
const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"];

function parsePiece(className) {
  const pieceMatch = className.match(PIECE_REGEX);
  const squareMatch = className.match(SQUARE_REGEX);
  if (!pieceMatch || !squareMatch) return null;
  const square = `${FILES[Number(squareMatch[1]) - 1]}${squareMatch[2]}`;
  return { square, code: pieceMatch[1] + pieceMatch[2] };
}

const sample = parsePiece("piece wp square-52");
check("parses wp on e2", sample?.square === "e2" && sample?.code === "wp");

const sample2 = parsePiece("piece bk square-88");
check("parses bk on h8", sample2?.square === "h8" && sample2?.code === "bk");

const wasmSize = fs.statSync(path.join(root, "lib/stockfish-18-lite-single.wasm")).size;
check("wasm file > 1MB", wasmSize > 1_000_000);

console.log(failed ? `\n${failed} check(s) failed` : "\nAll checks passed");
process.exit(failed ? 1 : 0);
