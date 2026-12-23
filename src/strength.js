/**
 * Engine strength presets — shared by popup and content script.
 */
const ChessStrength = (() => {
  const PRESETS = {
    low: {
      label: "Low",
      depth: 10,
      movetime: 2500,
      hint: "Beats casual players (~1600)",
    },
    median: {
      label: "Median",
      depth: 14,
      movetime: 5000,
      hint: "Beats club players (~2200)",
    },
    high: {
      label: "High",
      depth: 18,
      movetime: 10000,
      hint: "Beats strong bots like Mr. Blakey (~2800)",
    },
    veryHigh: {
      label: "Very High",
      depth: 22,
      movetime: 5000,
      movetimeOnly: false,
      hint: "Max strength — ~5s/move, good for 10 min games",
    },
  };

  const DEFAULT = "high";
  const ORDER = ["low", "median", "high", "veryHigh"];

  function resolve(strength) {
    return PRESETS[strength] || PRESETS[DEFAULT];
  }

  /** Map legacy numeric depth (8–20) to a preset. */
  function fromLegacyDepth(depth) {
    const n = Number(depth) || 14;
    if (n <= 10) return "low";
    if (n <= 14) return "median";
    if (n <= 18) return "high";
    return "veryHigh";
  }

  return { PRESETS, DEFAULT, ORDER, resolve, fromLegacyDepth };
})();
