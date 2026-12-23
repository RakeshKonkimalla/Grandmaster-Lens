/**
 * Reads the live chess.com board from the DOM and builds a FEN string.
 *
 * Chess.com renders each piece as a div with classes like:
 *   "piece wp square-52"  → white pawn on e2
 * square-XY: X = file (1-8 → a-h), Y = rank (1-8)
 */
const ChessFenBuilder = (() => {
  const PIECE_REGEX = /\b(w|b)(p|n|b|r|q|k)\b/;
  const SQUARE_REGEX = /\bsquare-(\d)(\d)\b/;
  const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"];

  const BOARD_SELECTORS = [
    "wc-chess-board",
    "chess-board",
    ".board",
    "#board-single",
    "#board-play-computer",
  ].join(", ");

  const CLOCK_TURN_SELECTORS = [
    ".clock-bottom.clock-player-turn",
    ".clock-bottom-player.clock-player-turn",
    ".player-clock-bottom.clock-player-turn",
    ".clock-component.clock-bottom.clock-player-turn",
    ".clock-component-bottom.clock-player-turn",
    '[data-testid="clock-bottom"].clock-player-turn',
    ".clock-bottom .clock-player-turn",
  ].join(", ");

  const CLOCK_TOP_TURN_SELECTORS = [
    ".clock-top.clock-player-turn",
    ".clock-top-player.clock-player-turn",
    ".player-clock-top.clock-player-turn",
    ".clock-component.clock-top.clock-player-turn",
    ".clock-component-top.clock-player-turn",
    '[data-testid="clock-top"].clock-player-turn',
    ".clock-top .clock-player-turn",
  ].join(", ");

  function findBoard() {
    return document.querySelector(BOARD_SELECTORS);
  }

  function squareToAlgebraic(fileDigit, rankDigit) {
    const file = FILES[Number(fileDigit) - 1];
    return `${file}${rankDigit}`;
  }

  function classToSquare(classes) {
    const squareMatch = classes.match(SQUARE_REGEX);
    if (!squareMatch) return null;
    return squareToAlgebraic(squareMatch[1], squareMatch[2]);
  }

  function readPiecePositions(board) {
    const pieceEls = board.querySelectorAll(".piece");
    if (!pieceEls.length) return null;

    const positions = {};
    for (const el of pieceEls) {
      const classes = typeof el.className === "string" ? el.className : "";
      const pieceMatch = classes.match(PIECE_REGEX);
      const squareMatch = classes.match(SQUARE_REGEX);
      if (!pieceMatch || !squareMatch) continue;

      const square = squareToAlgebraic(squareMatch[1], squareMatch[2]);
      positions[square] = pieceMatch[1] + pieceMatch[2];
    }

    return Object.keys(positions).length >= 2 ? positions : null;
  }

  function positionsToBoardFen(positions) {
    const rows = [];
    for (let rank = 8; rank >= 1; rank--) {
      let empty = 0;
      let row = "";
      for (let fileIdx = 0; fileIdx < 8; fileIdx++) {
        const square = `${FILES[fileIdx]}${rank}`;
        const piece = positions[square];
        if (piece) {
          if (empty) {
            row += empty;
            empty = 0;
          }
          const char = piece[1] === "p" ? "p" : piece[1];
          row += piece[0] === "w" ? char.toUpperCase() : char;
        } else {
          empty++;
        }
      }
      if (empty) row += empty;
      rows.push(row);
    }
    return rows.join("/");
  }

  function getMoveNodes() {
    const list =
      document.querySelector(".vertical-move-list") ||
      document.querySelector("wc-move-list") ||
      document.querySelector(".move-list");
    if (!list) return [];
    return [...list.querySelectorAll(".node")];
  }

  function inferActiveColor(moveNodes, board) {
    const fromClock = inferActiveColorFromClock(board);
    if (fromClock) return fromClock;
    return moveNodes.length % 2 === 0 ? "w" : "b";
  }

  function inferActiveColorFromClock(board) {
    const bottomTurn = document.querySelector(CLOCK_TURN_SELECTORS);
    const topTurn = document.querySelector(CLOCK_TOP_TURN_SELECTORS);
    if (!bottomTurn && !topTurn) return null;

    const flipped = isBoardFlipped(board);
    if (bottomTurn) return flipped ? "b" : "w";
    if (topTurn) return flipped ? "w" : "b";
    return null;
  }

  function moveTextHasCastling(moveText) {
    return /\b(?:O-O-O|0-0-0|O-O|0-0)\b/i.test(moveText);
  }

  function moveTextHasKingside(moveText) {
    return /\b(?:O-O(?!-O)|0-0(?!-0))\b/i.test(moveText);
  }

  function moveTextHasQueenside(moveText) {
    return /\b(?:O-O-O|0-0-0)\b/i.test(moveText);
  }

  function inferCastlingRights(positions, moveNodes) {
    let rights = "";
    const moveText = moveNodes.map((n) => n.textContent || "").join(" ");

    const whiteKingHome = positions["e1"] === "wk";
    const blackKingHome = positions["e8"] === "bk";

    if (whiteKingHome && !moveTextHasCastling(moveText)) {
      if (positions["h1"] === "wr") rights += "K";
      if (positions["a1"] === "wr") rights += "Q";
    } else if (whiteKingHome) {
      if (positions["h1"] === "wr" && !moveTextHasKingside(moveText)) rights += "K";
      if (positions["a1"] === "wr" && !moveTextHasQueenside(moveText)) rights += "Q";
    }

    if (blackKingHome && !moveTextHasCastling(moveText)) {
      if (positions["h8"] === "br") rights += "k";
      if (positions["a8"] === "br") rights += "q";
    } else if (blackKingHome) {
      if (positions["h8"] === "br" && !moveTextHasKingside(moveText)) rights += "k";
      if (positions["a8"] === "br" && !moveTextHasQueenside(moveText)) rights += "q";
    }

    return rights || "-";
  }

  /** Read last-move highlight squares from the board DOM. */
  function getHighlightedSquares(board) {
    const squares = new Set();
    const selectors = [
      ".highlight",
      ".last-move",
      ".move-dest",
      ".move-source",
      '[class*="last-move"]',
      '[class*="highlight"]',
    ];

    for (const sel of selectors) {
      for (const el of board.querySelectorAll(sel)) {
        const classes = typeof el.className === "string" ? el.className : "";
        const sq = classToSquare(classes);
        if (sq) squares.add(sq);
      }
    }

    for (const el of board.querySelectorAll(".piece")) {
      const classes = typeof el.className === "string" ? el.className : "";
      if (!/\bhighlight\b/.test(classes) && !/\blast-move\b/.test(classes)) continue;
      const sq = classToSquare(classes);
      if (sq) squares.add(sq);
    }

    return [...squares];
  }

  function inferEnPassant(positions, board, activeColor) {
    const highlights = getHighlightedSquares(board);
    if (highlights.length !== 2) return "-";

    const [a, b] = highlights;
    const fileA = a[0];
    const fileB = b[0];
    const rankA = Number(a[1]);
    const rankB = Number(b[1]);

    if (fileA !== fileB) return "-";

    const pawnColor = activeColor === "w" ? "b" : "w";
    const pawnCode = pawnColor + "p";
    const fromRank = Math.min(rankA, rankB);
    const toRank = Math.max(rankA, rankB);

    if (toRank - fromRank !== 2) return "-";

    const pawnSquare = `${fileA}${toRank}`;
    if (positions[pawnSquare] !== pawnCode) return "-";

    const epRank = activeColor === "w" ? fromRank + 1 : toRank - 1;
    return `${fileA}${epRank}`;
  }

  function isVisible(el) {
    if (!el?.isConnected) return false;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    const style = getComputedStyle(el);
    return style.display !== "none" && style.visibility !== "hidden" && style.opacity !== "0";
  }

  /** True while chess.com promotion UI is open (not generic piece drags). */
  function hasUnpromotedPawn(positions) {
    for (const [sq, piece] of Object.entries(positions)) {
      if (piece === "wp" && sq[1] === "8") return true;
      if (piece === "bp" && sq[1] === "1") return true;
    }
    return false;
  }

  function isInteractivePending(board, positions) {
    if (!board) return false;

    const promotionSelectors = [
      ".promotion-window",
      ".promotion-dialog",
      ".promotion-piece",
      ".promotion-piece-selector",
      "wc-promotion-modal",
      "chess-promotion-modal",
    ];

    for (const sel of promotionSelectors) {
      for (const el of board.querySelectorAll(sel)) {
        if (isVisible(el)) return true;
      }
    }

    if (board.classList.contains("promotion") && hasUnpromotedPawn(positions)) {
      return true;
    }

    return false;
  }

  function isValidBoard(positions) {
    let wk = 0;
    let bk = 0;
    for (const code of Object.values(positions)) {
      if (code === "wk") wk++;
      if (code === "bk") bk++;
    }
    return wk === 1 && bk === 1;
  }

  function isBoardFlipped(board) {
    return (
      board.classList.contains("flipped") ||
      board.getAttribute("orientation") === "black" ||
      board.classList.contains("orientation-black")
    );
  }

  /** chess.com orients the board so your pieces are at the bottom. */
  function getUserColor(board) {
    return isBoardFlipped(board) ? "b" : "w";
  }

  function buildFen() {
    const board = findBoard();
    if (!board) return null;

    const positions = readPiecePositions(board);
    if (!positions || !isValidBoard(positions)) return null;

    if (isInteractivePending(board, positions)) {
      return { pending: true, board, flipped: isBoardFlipped(board) };
    }

    const moveNodes = getMoveNodes();
    const activeColor = inferActiveColor(moveNodes, board);
    const boardFen = positionsToBoardFen(positions);
    const castling = inferCastlingRights(positions, moveNodes);
    const enPassant = inferEnPassant(positions, board, activeColor);

    const fen = `${boardFen} ${activeColor} ${castling} ${enPassant} 0 1`;
    const userColor = getUserColor(board);

    return {
      fen,
      board,
      flipped: isBoardFlipped(board),
      activeColor,
      userColor,
      isMyTurn: activeColor === userColor,
    };
  }

  return {
    findBoard,
    buildFen,
    getUserColor,
    squareToAlgebraic,
    FILES,
  };
})();
