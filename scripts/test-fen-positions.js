/**
 * Test Stockfish on simple + complex FENs at various depths (Node).
 */
const init = require("stockfish");

const POSITIONS = [
  {
    name: "Starting position",
    fen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
  },
  {
    name: "Italian game middlegame",
    fen: "r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4",
  },
  {
    name: "Complex tactical (puzzle-like)",
    fen: "6k1/5ppp/8/8/8/5Q2/5PPP/6K1 w - - 0 1",
  },
  {
    name: "Many pieces endgame",
    fen: "2r3k1/1p3ppp/p1p1q3/3p4/3P4/P1P1Q3/1P3PPP/2R3K1 w - - 0 24",
  },
  {
    name: "Invalid-ish (wrong turn)",
    fen: "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1",
  },
];

function analyzeFen(engine, fen, depth) {
  return new Promise((resolve, reject) => {
    const lines = [];
    let bestmove = null;
    let lastPv = null;
    let lastDepth = 0;
    const start = Date.now();

    const timer = setTimeout(() => {
      reject(new Error(`timeout ${Date.now() - start}ms, last depth ${lastDepth}, pv ${lastPv}`));
    }, 60000);

    engine.listener = (line) => {
      const s = String(line);
      lines.push(s);
      if (s.startsWith("info ") && s.includes(" pv ")) {
        const dm = s.match(/\bdepth (\d+)/);
        const pv = s.match(/\bpv ([a-h][1-8][a-h][1-8])/);
        if (dm) lastDepth = Number(dm[1]);
        if (pv) lastPv = pv[1];
      }
      if (s.startsWith("bestmove ")) {
        clearTimeout(timer);
        bestmove = s.split(" ")[1];
        resolve({
          ms: Date.now() - start,
          bestmove,
          lastDepth,
          lastPv,
          lines: lines.filter((l) => l.startsWith("info depth") || l.startsWith("bestmove")).slice(-3),
        });
      }
    };

    engine.sendCommand("ucinewgame");
    engine.sendCommand(`position fen ${fen}`);
    engine.sendCommand(`go depth ${depth}`);
  });
}

init("lite-single", async (err, engine) => {
  if (err) {
    console.error(err);
    process.exit(1);
  }

  engine.sendCommand("uci");
  engine.sendCommand("isready");
  await new Promise((r) => setTimeout(r, 500));

  const depth = 14;
  console.log(`Testing depth ${depth}...\n`);

  for (const pos of POSITIONS) {
    try {
      const r = await analyzeFen(engine, pos.fen, depth);
      console.log(`OK  ${pos.name}`);
      console.log(`    bestmove=${r.bestmove} in ${r.ms}ms (depth ${r.lastDepth})\n`);
    } catch (e) {
      console.log(`FAIL ${pos.name}`);
      console.log(`    ${e.message}\n`);
    }
  }

  process.exit(0);
});
