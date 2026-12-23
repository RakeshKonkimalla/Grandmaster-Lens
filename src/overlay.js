/**
 * Draws best-move arrows and a draggable status badge on the chess.com board.
 */
const ChessOverlay = (() => {
  let container = null;
  let badge = null;
  let svg = null;
  let mountedBoard = null;
  let dragInitialized = false;

  const DEFAULT_BADGE = { left: 8, top: 8 };

  function applyBadgePosition(left, top) {
    if (!badge) return;
    badge.style.left = `${left}px`;
    badge.style.top = `${top}px`;
  }

  function clampBadgePosition(left, top, boardEl) {
    if (!badge || !boardEl) return { left, top };
    const maxLeft = Math.max(0, boardEl.clientWidth - badge.offsetWidth);
    const maxTop = Math.max(0, boardEl.clientHeight - badge.offsetHeight);
    return {
      left: Math.min(Math.max(0, left), maxLeft),
      top: Math.min(Math.max(0, top), maxTop),
    };
  }

  function saveBadgePosition(left, top) {
    chrome.storage.local.set({ badgePosition: { left, top } });
  }

  function loadBadgePosition(boardEl) {
    chrome.storage.local.get({ badgePosition: DEFAULT_BADGE }, (data) => {
      const pos = clampBadgePosition(
        data.badgePosition?.left ?? DEFAULT_BADGE.left,
        data.badgePosition?.top ?? DEFAULT_BADGE.top,
        boardEl,
      );
      applyBadgePosition(pos.left, pos.top);
    });
  }

  function setupBadgeDrag(boardEl) {
    if (!badge || dragInitialized) return;
    dragInitialized = true;

    let dragging = false;
    let startX = 0;
    let startY = 0;
    let startLeft = 0;
    let startTop = 0;

    badge.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      dragging = true;
      badge.classList.add("cbm-dragging");
      startX = e.clientX;
      startY = e.clientY;
      startLeft = badge.offsetLeft;
      startTop = badge.offsetTop;
      badge.setPointerCapture(e.pointerId);
      e.preventDefault();
      e.stopPropagation();
    });

    badge.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      const next = clampBadgePosition(
        startLeft + (e.clientX - startX),
        startTop + (e.clientY - startY),
        boardEl,
      );
      applyBadgePosition(next.left, next.top);
    });

    const finishDrag = (e) => {
      if (!dragging) return;
      dragging = false;
      badge.classList.remove("cbm-dragging");
      if (e?.pointerId != null) {
        try {
          badge.releasePointerCapture(e.pointerId);
        } catch {
          /* ignore */
        }
      }
      saveBadgePosition(badge.offsetLeft, badge.offsetTop);
    };

    badge.addEventListener("pointerup", finishDrag);
    badge.addEventListener("pointercancel", finishDrag);

    badge.addEventListener("dblclick", (e) => {
      e.preventDefault();
      e.stopPropagation();
      applyBadgePosition(DEFAULT_BADGE.left, DEFAULT_BADGE.top);
      saveBadgePosition(DEFAULT_BADGE.left, DEFAULT_BADGE.top);
    });
  }

  function ensureOverlay(boardEl) {
    if (container && container.isConnected && mountedBoard === boardEl) {
      return container;
    }

    remove();

    mountedBoard = boardEl;
    const position = getComputedStyle(boardEl).position;
    if (position === "static") {
      boardEl.style.position = "relative";
    }

    container = document.createElement("div");
    container.id = "cbm-overlay-root";
    container.style.cssText =
      "position:absolute;inset:0;pointer-events:none;z-index:9999;overflow:visible;";

    svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 100 100");
    svg.setAttribute("preserveAspectRatio", "none");
    svg.setAttribute("width", "100%");
    svg.setAttribute("height", "100%");
    svg.style.overflow = "visible";
    container.appendChild(svg);

    badge = document.createElement("div");
    badge.className = "cbm-badge";
    badge.title = "Drag to move · double-click to reset";
    badge.innerHTML = '<span class="cbm-badge-grip" aria-hidden="true">⋮⋮</span><span class="cbm-badge-text"></span>';
    container.appendChild(badge);

    boardEl.appendChild(container);
    applyBadgePosition(DEFAULT_BADGE.left, DEFAULT_BADGE.top);
    loadBadgePosition(boardEl);
    setupBadgeDrag(boardEl);
    return container;
  }

  function badgeTextEl() {
    return badge?.querySelector(".cbm-badge-text") || badge;
  }

  function squareClass(square) {
    const fileIdx = ChessFenBuilder.FILES.indexOf(square[0]);
    const rank = square[1];
    if (fileIdx < 0 || !rank) return null;
    return `square-${fileIdx + 1}${rank}`;
  }

  /** Map algebraic square → center in 0–100 coords (matches chess.com layout). */
  function squareCenterPercent(square, flipped) {
    const fileIdx = ChessFenBuilder.FILES.indexOf(square[0]);
    const rank = Number(square[1]);
    if (fileIdx < 0 || rank < 1 || rank > 8) return null;

    const cell = 12.5; // 100 / 8
    if (flipped) {
      return {
        x: (7 - fileIdx + 0.5) * cell,
        y: (rank - 0.5) * cell,
      };
    }
    return {
      x: (fileIdx + 0.5) * cell,
      y: (8 - rank + 0.5) * cell,
    };
  }

  /** Prefer real piece DOM position; fall back to calculated square center. */
  function getSquareCenter(square, boardEl, flipped) {
    const sq = squareClass(square);
    if (sq) {
      const piece = boardEl.querySelector(`.piece.${sq}`);
      if (piece) {
        const boardRect = boardEl.getBoundingClientRect();
        const rect = piece.getBoundingClientRect();
        if (boardRect.width > 0 && boardRect.height > 0) {
          return {
            x: ((rect.left + rect.width / 2 - boardRect.left) / boardRect.width) * 100,
            y: ((rect.top + rect.height / 2 - boardRect.top) / boardRect.height) * 100,
          };
        }
      }
    }
    return squareCenterPercent(square, flipped);
  }

  function parseUciMove(uci) {
    if (!uci || uci.length < 4) return null;
    return {
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci[4] || null,
    };
  }

  function drawArrow(from, to, boardEl, flipped) {
    if (!svg) return;

    while (svg.firstChild) svg.removeChild(svg.firstChild);

    const start = getSquareCenter(from, boardEl, flipped);
    const end = getSquareCenter(to, boardEl, flipped);
    if (!start || !end) return;

    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const len = Math.hypot(dx, dy) || 1;
    const shrink = 1.1;
    const x1 = start.x + (dx / len) * shrink;
    const y1 = start.y + (dy / len) * shrink;
    const x2 = end.x - (dx / len) * shrink;
    const y2 = end.y - (dy / len) * shrink;

    const defs = document.createElementNS("http://www.w3.org/2000/svg", "defs");
    const marker = document.createElementNS("http://www.w3.org/2000/svg", "marker");
    marker.setAttribute("id", "cbm-arrowhead");
    marker.setAttribute("markerWidth", "4");
    marker.setAttribute("markerHeight", "4");
    marker.setAttribute("refX", "3.2");
    marker.setAttribute("refY", "2");
    marker.setAttribute("orient", "auto");
    const poly = document.createElementNS("http://www.w3.org/2000/svg", "polygon");
    poly.setAttribute("points", "0 0, 4 2, 0 4");
    poly.setAttribute("fill", "#00e676");
    marker.appendChild(poly);
    defs.appendChild(marker);
    svg.appendChild(defs);

    const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
    line.setAttribute("x1", String(x1));
    line.setAttribute("y1", String(y1));
    line.setAttribute("x2", String(x2));
    line.setAttribute("y2", String(y2));
    line.setAttribute("stroke", "#00e676");
    line.setAttribute("stroke-width", "1.4");
    line.setAttribute("stroke-linecap", "round");
    line.setAttribute("marker-end", "url(#cbm-arrowhead)");
    line.setAttribute("opacity", "0.95");
    svg.appendChild(line);

    const highlight = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    highlight.setAttribute("cx", String(end.x));
    highlight.setAttribute("cy", String(end.y));
    highlight.setAttribute("r", "2.2");
    highlight.setAttribute("fill", "none");
    highlight.setAttribute("stroke", "#00e676");
    highlight.setAttribute("stroke-width", "0.7");
    svg.appendChild(highlight);
  }

  function clearArrow() {
    if (svg) {
      while (svg.firstChild) svg.removeChild(svg.firstChild);
    }
  }

  function setStatus(text, kind = "info") {
    if (!badge) return;
    badgeTextEl().textContent = text;
    badge.dataset.kind = kind;
  }

  function showMove(uci, evalText, boardEl, flipped, drawArrowEnabled = true) {
    ensureOverlay(boardEl);
    const move = parseUciMove(uci);
    if (!move) {
      setStatus("No move", "warn");
      return;
    }
    if (drawArrowEnabled) {
      drawArrow(move.from, move.to, boardEl, flipped);
    } else {
      clearArrow();
    }
    setStatus(evalText || uci, "ok");
  }

  function remove() {
    if (container?.parentElement) container.parentElement.removeChild(container);
    container = null;
    badge = null;
    svg = null;
    mountedBoard = null;
    dragInitialized = false;
  }

  return { ensureOverlay, showMove, setStatus, clearArrow, remove };
})();
