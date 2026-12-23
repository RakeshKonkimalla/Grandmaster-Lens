# Grandmaster Lens

**See every best move on Chess.com — powered by local Stockfish.**

Grandmaster Lens reads the live chess.com board from the page, builds a FEN position, runs **Stockfish 18** entirely on your device (offline, no API keys), and overlays the best move as a green arrow with evaluation.

## Features

- **Real-time board reading** from chess.com DOM (live games, bots, analysis)
- **Local Stockfish WASM** — no cloud, no account, no data sent anywhere
- **5 play approaches** — Best Line, Aggressive, Solid, Alt Opening, Creative
- **4 strength levels** — Low through Very High (~2800+ Elo at max)
- **Toggle green arrow** — keep eval text only if you prefer
- **Draggable status badge** on the board

## How it works

```
Chess.com DOM  →  FEN builder (piece + square detection)
              →  Stockfish 18 (offscreen WASM worker)
              →  Multi-PV analysis + play style selection
              →  Green arrow overlay + eval badge
```

## Play approaches

| Approach | What it does |
|----------|--------------|
| **Best Line** | Strongest engine move every time |
| **Aggressive** | Favors attacks and complications (Contempt +24) |
| **Solid** | Safe positional play (Contempt −24) |
| **Alt Opening** | 2nd-best line when within 0.3 pawns — **more variety as White** |
| **Creative** | Explores sharp 3rd-best options for surprise |

## Install (developer mode)

```bash
npm install
npm run setup
npm run icons
```

1. Open Chrome → `chrome://extensions`
2. Enable **Developer mode**
3. Click **Load unpacked**
4. Select this folder

**After updating:** Reload the extension, then refresh your chess.com tab.

## Chrome Web Store launch

See [`store/CHROME_WEB_STORE.md`](store/CHROME_WEB_STORE.md) for the full publishing checklist, store listing copy, and privacy policy.

Presentation deck: run `python scripts/generate-presentation.py` → `store/Grandmaster_Lens_Presentation.pptx`

## Troubleshooting

| Issue | Fix |
|-------|-----|
| `Waiting for board…` | Open a page with a visible board (live game, vs computer) |
| Stuck on "Finish promotion…" | Reload extension — promotion detection was fixed in v2.0 |
| `Engine timed out` | Lower strength in popup |
| Same opening every game | Switch to **Alt Opening** or **Creative** approach |

## Files

| File | Purpose |
|------|---------|
| `src/fen-builder.js` | DOM → FEN |
| `src/approach.js` | Play style presets + Multi-PV selection |
| `src/strength.js` | Engine depth/time presets |
| `src/engine.js` | Offscreen Stockfish client |
| `src/overlay.js` | Arrow + badge UI |
| `src/content.js` | Orchestration loop |
| `offscreen/offscreen.js` | Stockfish WASM host |

## License

Stockfish is **GPLv3**. See `node_modules/stockfish/Copying.txt`.

Grandmaster Lens extension code: MIT (see LICENSE if present).
