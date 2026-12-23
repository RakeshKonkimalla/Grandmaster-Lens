/**
 * Content-script engine client.
 */
const ChessEngine = (() => {
  function ensureOffscreen() {
    return new Promise((resolve, reject) => {
      chrome.runtime.sendMessage({ type: "ensure-offscreen" }, (response) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        if (!response?.ok) {
          reject(new Error(response?.error || "Could not start engine"));
          return;
        }
        resolve();
      });
    });
  }

  function send(type, payload = {}, attempt = 0) {
    const maxAttempts = 6;
    const timeoutMs = (payload.movetime || 6000) + 12000;

    return ensureOffscreen()
      .then(
        () =>
          new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
              reject(new Error("Engine response timed out"));
            }, timeoutMs);

            chrome.runtime.sendMessage({ type, ...payload }, (response) => {
              clearTimeout(timer);
              if (chrome.runtime.lastError) {
                reject(new Error(chrome.runtime.lastError.message));
                return;
              }
              if (!response?.ok) {
                reject(new Error(response?.error || "Engine failed"));
                return;
              }
              resolve(response);
            });
          }),
      )
      .catch((err) => {
        if (attempt >= maxAttempts - 1) throw err;
        return new Promise((r) => setTimeout(r, 400)).then(() =>
          send(type, payload, attempt + 1),
        );
      });
  }

  function analyze(fen, strengthPreset, approachPreset) {
    const { depth, movetime, movetimeOnly } = strengthPreset;
    const { multipv, contempt } = approachPreset;
    return send("analyze", { fen, depth, movetime, movetimeOnly, multipv, contempt }).then(
      (response) => ({
        move: response.move,
        cp: response.cp,
        mate: response.mate,
        evalText: response.evalText,
        alternatives: response.alternatives || [],
      }),
    );
  }

  function ping() {
    return send("ping", {});
  }

  return { analyze, ping };
})();
