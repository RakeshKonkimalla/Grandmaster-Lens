/**
 * Offscreen document — Stockfish with strength presets, play approaches, and Multi-PV.
 */
(() => {
  let worker = null;
  let bootPromise = null;
  let pendingResolve = null;
  let pendingReject = null;
  let engineName = "unknown";
  let engineConfigured = false;
  let activeMultipv = 1;
  let activeContempt = 0;

  /** @type {Record<number, { move: string, cp?: number, mate?: number, depth: number, evalText: string }>} */
  let pvLines = {};
  let bestDepth = 0;

  function send(cmd) {
    worker?.postMessage(cmd);
  }

  function formatCp(cp) {
    return `${cp >= 0 ? "+" : ""}${(cp / 100).toFixed(2)}`;
  }

  function formatMate(mate) {
    return mate > 0 ? `M${mate}` : `-M${Math.abs(mate)}`;
  }

  function parseInfoLine(line) {
    if (!line.startsWith("info ") || !line.includes(" pv ")) return;

    const depthMatch = line.match(/\bdepth (\d+)/);
    const pvMatch = line.match(/\bpv ([a-h][1-8][a-h][1-8][qrbn]?)/);
    const cpMatch = line.match(/\bscore cp (-?\d+)/);
    const mateMatch = line.match(/\bscore mate (-?\d+)/);
    const multipvMatch = line.match(/\bmultipv (\d+)/);

    if (!depthMatch || !pvMatch) return;

    const depth = Number(depthMatch[1]);
    const pvIndex = multipvMatch ? Number(multipvMatch[1]) : 1;
    const move = pvMatch[1].slice(0, 4);

    const existing = pvLines[pvIndex];
    if (existing && depth < existing.depth) return;

    let cp;
    let mate;
    let evalText = move;

    if (cpMatch) {
      cp = Number(cpMatch[1]);
      evalText = formatCp(cp);
    } else if (mateMatch) {
      mate = Number(mateMatch[1]);
      evalText = formatMate(mate);
    }

    pvLines[pvIndex] = { move, cp, mate, depth, evalText };
    if (depth >= bestDepth) bestDepth = depth;
  }

  function buildAnalysisResult() {
    const ranked = Object.keys(pvLines)
      .map(Number)
      .sort((a, b) => a - b)
      .map((index) => pvLines[index])
      .filter(Boolean);

    if (!ranked.length) return null;

    const primary = ranked[0];
    const alternatives = ranked.slice(1).map((line) => ({
      move: line.move,
      cp: line.cp,
      mate: line.mate,
      evalText: line.evalText,
    }));

    return {
      move: primary.move,
      cp: primary.cp,
      mate: primary.mate,
      evalText: primary.evalText,
      alternatives,
    };
  }

  function finishPending(result) {
    pendingResolve?.(result);
    pendingResolve = null;
    pendingReject = null;
    pvLines = {};
    bestDepth = 0;
  }

  function failPending(err) {
    pendingReject?.(err);
    pendingResolve = null;
    pendingReject = null;
    pvLines = {};
    bestDepth = 0;
  }

  function configureEngine(multipv = 1, contempt = 0) {
    if (engineConfigured && activeMultipv === multipv && activeContempt === contempt) return;

    send("setoption name Hash value 128");
    send("setoption name Skill Level value 20");
    send("setoption name UCI_LimitStrength value false");
    send("setoption name Move Overhead value 10");
    send(`setoption name MultiPV value ${Math.min(Math.max(multipv, 1), 5)}`);
    send(`setoption name Contempt value ${Math.max(-100, Math.min(100, contempt))}`);
    send("isready");

    activeMultipv = multipv;
    activeContempt = contempt;
    engineConfigured = true;
  }

  function attachHandlers(w, resolveBoot, rejectBoot, timeout) {
    w.onmessage = (event) => {
      const line = typeof event.data === "string" ? event.data : String(event.data);

      if (line === "uciok") {
        w.postMessage("isready");
        return;
      }

      if (line === "readyok") {
        clearTimeout(timeout);
        resolveBoot();
        return;
      }

      parseInfoLine(line);

      if (line.startsWith("bestmove ")) {
        const move = line.split(" ")[1];
        const built = buildAnalysisResult();

        if (move && move !== "(none)" && built) {
          if (built.move !== move.slice(0, 4)) {
            built.move = move.slice(0, 4);
          }
          finishPending(built);
        } else if (built) {
          finishPending(built);
        } else {
          failPending(new Error("No legal moves for this position"));
        }
      }
    };

    w.onerror = (err) => {
      clearTimeout(timeout);
      failPending(new Error(err.message || "Stockfish worker error"));
      rejectBoot(new Error(err.message || "Stockfish worker error"));
    };
  }

  function startEngine(path, label) {
    return new Promise((resolve, reject) => {
      const w = new Worker(chrome.runtime.getURL(path));
      const timeout = setTimeout(() => {
        w.terminate();
        reject(new Error(`${label} timed out`));
      }, 45000);

      attachHandlers(
        w,
        () => {
          worker = w;
          engineName = label;
          engineConfigured = false;
          resolve();
        },
        (err) => {
          w.terminate();
          reject(err);
        },
        timeout,
      );

      w.postMessage("uci");
    });
  }

  function initWorker() {
    if (bootPromise) return bootPromise;

    bootPromise = startEngine("lib/stockfish-18-lite-single.js", "Stockfish WASM")
      .catch((wasmErr) => {
        console.warn("[Grandmaster Lens] WASM fallback:", wasmErr.message);
        return startEngine("lib/stockfish-18-asm.js", "Stockfish ASM");
      })
      .catch((err) => {
        bootPromise = null;
        throw err;
      });

    return bootPromise;
  }

  function isValidFen(fen) {
    if (!fen || typeof fen !== "string") return false;
    const parts = fen.trim().split(/\s+/);
    if (parts.length < 2) return false;
    const board = parts[0];
    if (!/^[prnbqkPRNBQK1-8/]+$/.test(board)) return false;
    if (!/^(w|b)$/.test(parts[1])) return false;
    const wk = (board.match(/K/g) || []).length;
    const bk = (board.match(/k/g) || []).length;
    return wk === 1 && bk === 1;
  }

  function analyze(fen, depth, movetime, movetimeOnly = false, multipv = 1, contempt = 0) {
    const safeDepth = Math.min(Math.max(Number(depth) || 14, 6), 99);
    const safeTime = Math.min(Math.max(Number(movetime) || 6000, 1500), 30000);
    const safeMultipv = Math.min(Math.max(Number(multipv) || 1, 1), 5);

    return new Promise(async (resolve, reject) => {
      if (!isValidFen(fen)) {
        reject(new Error("Invalid board position"));
        return;
      }

      try {
        await initWorker();
      } catch (err) {
        reject(err);
        return;
      }

      configureEngine(safeMultipv, contempt);

      if (pendingResolve) send("stop");

      pendingResolve = resolve;
      pendingReject = reject;
      pvLines = {};
      bestDepth = 0;

      send("ucinewgame");
      send(`position fen ${fen}`);

      if (movetimeOnly || safeDepth >= 50) {
        send(`go movetime ${safeTime}`);
      } else {
        send(`go depth ${safeDepth} movetime ${safeTime}`);
      }

      setTimeout(() => {
        if (!pendingReject) return;
        send("stop");
        const built = buildAnalysisResult();
        if (built) {
          finishPending({
            ...built,
            evalText: `${built.evalText} (depth ${bestDepth})`,
          });
        } else {
          failPending(new Error("Analysis timed out — try a lower strength"));
        }
      }, safeTime + 6000);
    });
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type === "ping") {
      initWorker()
        .then(() => sendResponse({ ok: true, engine: engineName }))
        .catch((err) => sendResponse({ ok: false, error: err.message }));
      return true;
    }

    if (msg?.type === "analyze") {
      analyze(
        msg.fen,
        msg.depth ?? 14,
        msg.movetime ?? 6000,
        msg.movetimeOnly ?? false,
        msg.multipv ?? 1,
        msg.contempt ?? 0,
      )
        .then((result) => sendResponse({ ok: true, engine: engineName, ...result }))
        .catch((err) => sendResponse({ ok: false, error: err.message || String(err) }));
      return true;
    }

    return false;
  });

  console.log("[Grandmaster Lens] Offscreen engine ready");
})();
