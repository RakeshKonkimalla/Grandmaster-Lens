/**
 * Play approach presets — different strategic styles and line variety.
 * Shared by popup and content script.
 */
const ChessApproach = (() => {
  const PRESETS = {
    best: {
      label: "Best Line",
      multipv: 1,
      contempt: 0,
      pickRank: 1,
      maxCpGap: 0,
      hint: "Strongest engine move — maximum accuracy",
    },
    aggressive: {
      label: "Aggressive",
      multipv: 1,
      contempt: 24,
      pickRank: 1,
      maxCpGap: 0,
      hint: "Favors attacks, sacrifices, and complications",
    },
    solid: {
      label: "Solid",
      multipv: 1,
      contempt: -24,
      pickRank: 1,
      maxCpGap: 0,
      hint: "Safe, positional play — fewer risks",
    },
    alternative: {
      label: "Alt Opening",
      multipv: 3,
      contempt: 0,
      pickRank: 2,
      maxCpGap: 30,
      hint: "2nd-best line when within 0.3 pawns — more variety as White",
    },
    creative: {
      label: "Creative",
      multipv: 3,
      contempt: 12,
      pickRank: 3,
      maxCpGap: 40,
      hint: "Explores sharp 3rd-best options for surprise attacks",
    },
  };

  const DEFAULT = "best";
  const ORDER = ["best", "aggressive", "solid", "alternative", "creative"];

  function resolve(approach) {
    return PRESETS[approach] || PRESETS[DEFAULT];
  }

  /**
   * Pick the move to show from engine results based on approach preset.
   * @param {{ move: string, cp?: number, alternatives?: Array<{move:string,cp?:number,evalText?:string}> }} result
   * @param {object} preset
   */
  function pickMove(result, preset) {
    const lines = buildRankedLines(result);
    if (!lines.length) return { move: result.move, evalText: result.evalText || result.move };

    const best = lines[0];
    const rank = Math.min(Math.max(preset.pickRank || 1, 1), lines.length);
    let chosen = lines[rank - 1] || best;

    if (preset.maxCpGap > 0 && rank > 1) {
      const gap = scoreGap(best, chosen);
      if (gap > preset.maxCpGap) chosen = best;
    }

    const altText = lines
      .slice(1, 3)
      .map((line) => `${line.move.slice(0, 2)}→${line.move.slice(2, 4)}`)
      .join(", ");

    let evalText = chosen.evalText || formatEval(chosen);
    if (altText && lines.length > 1) {
      evalText = `${evalText} · alt: ${altText}`;
    }

    return { move: chosen.move, evalText, approachLabel: preset.label };
  }

  function buildRankedLines(result) {
    const lines = [];
    if (result.move) {
      lines.push({
        move: result.move,
        cp: result.cp,
        mate: result.mate,
        evalText: result.evalText,
      });
    }
    for (const alt of result.alternatives || []) {
      if (!alt?.move || lines.some((line) => line.move === alt.move)) continue;
      lines.push(alt);
    }
    return lines;
  }

  function scoreGap(a, b) {
    if (a.mate != null || b.mate != null) return 9999;
    return Math.abs((a.cp ?? 0) - (b.cp ?? 0));
  }

  function formatEval(line) {
    if (line.mate != null) {
      return line.mate > 0 ? `M${line.mate}` : `-M${Math.abs(line.mate)}`;
    }
    if (line.cp == null) return "";
    const pawns = line.cp / 100;
    return `${pawns >= 0 ? "+" : ""}${pawns.toFixed(2)}`;
  }

  return { PRESETS, DEFAULT, ORDER, resolve, pickMove };
})();
