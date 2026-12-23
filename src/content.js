/**
 * Content script — FEN → Stockfish → overlay (your turn only).
 */
(() => {
  const POLL_MS = 800;
  const STABLE_MS = 500;

  let enabled = true;
  let showArrow = true;
  let strength = ChessStrength.DEFAULT;
  let approach = ChessApproach.DEFAULT;
  let preset = ChessStrength.resolve(strength);
  let approachPreset = ChessApproach.resolve(approach);
  let analyzing = false;
  let analyzeWatchdog = null;
  let pollTimer = null;
  let observer = null;
  let debounceTimer = null;

  let lockedFen = null;
  let cachedSuggestion = null;
  let fenStableKey = "";
  let fenStableSince = 0;
  let retryCount = 0;

  function watchdogMs() {
    return (preset.movetime || 6000) + 12000;
  }

  async function loadSettings() {
    return new Promise((resolve) => {
      chrome.storage.local.get(
        {
          enabled: true,
          showArrow: true,
          strength: ChessStrength.DEFAULT,
          approach: ChessApproach.DEFAULT,
          depth: null,
        },
        (data) => {
          enabled = data.enabled;
          showArrow = data.showArrow !== false;
          if (data.strength && ChessStrength.PRESETS[data.strength]) {
            strength = data.strength;
          } else if (data.depth != null) {
            strength = ChessStrength.fromLegacyDepth(data.depth);
            chrome.storage.local.set({ strength, depth: null });
          }
          if (data.approach && ChessApproach.PRESETS[data.approach]) {
            approach = data.approach;
          }
          preset = ChessStrength.resolve(strength);
          approachPreset = ChessApproach.resolve(approach);
          resolve();
        },
      );
    });
  }

  function opponentLabel(userColor) {
    return userColor === "w" ? "Black" : "White";
  }

  function resetSuggestion() {
    lockedFen = null;
    cachedSuggestion = null;
    retryCount = 0;
  }

  function positionKey(fen) {
    const p = fen.split(/\s+/);
    return `${p[0]}|${p[1]}|${p[2]}|${p[3]}|${approach}`;
  }

  function isPositionStable(fen) {
    const key = positionKey(fen);
    const now = Date.now();
    if (key !== fenStableKey) {
      fenStableKey = key;
      fenStableSince = now;
      return false;
    }
    return now - fenStableSince >= STABLE_MS;
  }

  function clearWatchdog() {
    if (analyzeWatchdog) clearTimeout(analyzeWatchdog);
    analyzeWatchdog = null;
  }

  function startWatchdog() {
    clearWatchdog();
    analyzeWatchdog = setTimeout(() => {
      if (!analyzing) return;
      console.warn("[Grandmaster Lens] analysis watchdog fired");
      analyzing = false;
      lockedFen = null;
      fenStableKey = "";
      ChessOverlay.setStatus("Still thinking… retrying", "warn");
      scheduleAnalyze();
    }, watchdogMs());
  }

  function showCachedSuggestion(state) {
    if (!cachedSuggestion || cachedSuggestion.fen !== state.fen) return false;
    if (cachedSuggestion.approach !== approach) return false;
    ChessOverlay.showMove(
      cachedSuggestion.move,
      cachedSuggestion.label,
      state.board,
      state.flipped,
      showArrow,
    );
    return true;
  }

  function buildLabel(picked, state) {
    const from = picked.move.slice(0, 2);
    const to = picked.move.slice(2, 4);
    const style = approachPreset.label !== "Best Line" ? `${approachPreset.label}: ` : "";
    return `${style}${from}→${to} ${picked.evalText || ""}`.trim();
  }

  function requestAnalyze() {
    if (!enabled) return;

    const state = ChessFenBuilder.buildFen();

    if (!state) {
      ChessOverlay.setStatus("Waiting for board…", "warn");
      return;
    }

    if (state.pending) {
      ChessOverlay.ensureOverlay(state.board);
      ChessOverlay.clearArrow();
      ChessOverlay.setStatus("Finish promotion…", "info");
      return;
    }

    ChessOverlay.ensureOverlay(state.board);

    if (!state.isMyTurn) {
      stableReset();
      ChessOverlay.clearArrow();
      ChessOverlay.setStatus(
        `Waiting — ${opponentLabel(state.userColor)} to move`,
        "info",
      );
      if (lockedFen && state.fen !== lockedFen) resetSuggestion();
      return;
    }

    const cacheKey = `${state.fen}|${approach}`;
    if (lockedFen === cacheKey && showCachedSuggestion(state)) return;

    if (!isPositionStable(state.fen)) {
      ChessOverlay.setStatus(`Your turn — ${approachPreset.label}…`, "info");
      return;
    }

    if (analyzing) return;

    analyzing = true;
    ChessOverlay.setStatus(`Analyzing — ${approachPreset.label} · ${preset.label}…`, "info");

    const analyzeFen = state.fen;
    startWatchdog();

    ChessEngine.analyze(analyzeFen, preset, approachPreset)
      .then((result) => {
        const now = ChessFenBuilder.buildFen();
        if (!now || now.pending || !now.isMyTurn || now.fen !== analyzeFen) {
          resetSuggestion();
          return;
        }

        const picked = ChessApproach.pickMove(result, approachPreset);
        const label = buildLabel(picked, now);
        cachedSuggestion = { fen: analyzeFen, approach, move: picked.move, label };
        lockedFen = cacheKey;
        retryCount = 0;
        ChessOverlay.showMove(picked.move, label, now.board, now.flipped, showArrow);
      })
      .catch((err) => {
        console.error("[Grandmaster Lens]", err);
        lockedFen = null;
        retryCount++;
        const msg = err.message || "Engine error";
        ChessOverlay.setStatus(retryCount > 2 ? msg : `${msg} — retrying…`, "warn");
        fenStableKey = "";
      })
      .finally(() => {
        analyzing = false;
        clearWatchdog();
      });
  }

  function stableReset() {
    fenStableKey = "";
    fenStableSince = 0;
  }

  function scheduleAnalyze() {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(requestAnalyze, 200);
  }

  function startWatching() {
    stopWatching();
    pollTimer = setInterval(scheduleAnalyze, POLL_MS);

    const board = ChessFenBuilder.findBoard();
    if (board) {
      observer = new MutationObserver(scheduleAnalyze);
      observer.observe(board, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["class"],
      });
    }

    scheduleAnalyze();
  }

  function stopWatching() {
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = null;
    clearTimeout(debounceTimer);
    debounceTimer = null;
    clearWatchdog();
    if (observer) observer.disconnect();
    observer = null;
  }

  function onToggle(nextEnabled) {
    enabled = nextEnabled;
    if (enabled) {
      resetSuggestion();
      stableReset();
      startWatching();
    } else {
      stopWatching();
      ChessOverlay.remove();
    }
  }

  function applyStrength(nextStrength) {
    strength = nextStrength;
    preset = ChessStrength.resolve(strength);
    resetSuggestion();
    stableReset();
    scheduleAnalyze();
  }

  function applyApproach(nextApproach) {
    approach = nextApproach;
    approachPreset = ChessApproach.resolve(approach);
    resetSuggestion();
    stableReset();
    scheduleAnalyze();
  }

  function applyShowArrow(nextShowArrow) {
    showArrow = nextShowArrow !== false;
    if (!showArrow) ChessOverlay.clearArrow();
    else scheduleAnalyze();
  }

  chrome.storage.onChanged.addListener((changes) => {
    if (changes.enabled) onToggle(changes.enabled.newValue);
    if (changes.strength) applyStrength(changes.strength.newValue);
    if (changes.approach) applyApproach(changes.approach.newValue);
    if (changes.showArrow) applyShowArrow(changes.showArrow.newValue);
  });

  loadSettings().then(() => {
    if (!enabled) return;
    ChessEngine.ping()
      .then(startWatching)
      .catch((err) => {
        console.error("[Grandmaster Lens]", err);
        ChessOverlay.setStatus(err.message || "Engine unavailable", "error");
      });
  });
})();
