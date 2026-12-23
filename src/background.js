/**
 * Background service worker — creates the offscreen document that hosts Stockfish.
 * MV3 service workers cannot use `new Worker()`, so the engine runs offscreen.
 */
const OFFSCREEN_URL = "offscreen/offscreen.html";

async function hasOffscreenDocument() {
  if (chrome.runtime.getContexts) {
    const contexts = await chrome.runtime.getContexts({
      contextTypes: ["OFFSCREEN_DOCUMENT"],
      documentUrls: [chrome.runtime.getURL(OFFSCREEN_URL)],
    });
    return contexts.length > 0;
  }
  return false;
}

async function ensureOffscreenDocument() {
  if (await hasOffscreenDocument()) return;
  await chrome.offscreen.createDocument({
    url: OFFSCREEN_URL,
    reasons: ["WORKERS"],
    justification: "Run Stockfish WASM chess engine for move analysis",
  });
}

chrome.runtime.onInstalled.addListener(() => {
  ensureOffscreenDocument().catch(console.error);
});

chrome.runtime.onStartup.addListener(() => {
  ensureOffscreenDocument().catch(console.error);
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type !== "ensure-offscreen") return false;

  ensureOffscreenDocument()
    .then(() => sendResponse({ ok: true }))
    .catch((err) => sendResponse({ ok: false, error: err.message || String(err) }));

  return true;
});
