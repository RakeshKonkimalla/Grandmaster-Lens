const enabledEl = document.getElementById("enabled");
const showArrowEl = document.getElementById("showArrow");
const approachEl = document.getElementById("approach");
const strengthEl = document.getElementById("strength");
const approachHintEl = document.getElementById("approach-hint");
const strengthHintEl = document.getElementById("strength-hint");

function save(partial) {
  chrome.storage.local.set(partial);
}

function updateApproachHint() {
  const preset = ChessApproach.resolve(approachEl.value);
  approachHintEl.textContent = preset.hint;
}

function updateStrengthHint() {
  const preset = ChessStrength.resolve(strengthEl.value);
  strengthHintEl.textContent = preset.hint;
}

chrome.storage.local.get(
  {
    enabled: true,
    showArrow: true,
    approach: ChessApproach.DEFAULT,
    strength: ChessStrength.DEFAULT,
    depth: null,
  },
  (data) => {
    enabledEl.checked = data.enabled;
    showArrowEl.checked = data.showArrow !== false;

    let strength = data.strength;
    if (!ChessStrength.PRESETS[strength] && data.depth != null) {
      strength = ChessStrength.fromLegacyDepth(data.depth);
      save({ strength, depth: null });
    }

    approachEl.value = ChessApproach.PRESETS[data.approach]
      ? data.approach
      : ChessApproach.DEFAULT;
    strengthEl.value = ChessStrength.PRESETS[strength] ? strength : ChessStrength.DEFAULT;
    updateApproachHint();
    updateStrengthHint();
  },
);

enabledEl.addEventListener("change", () => {
  save({ enabled: enabledEl.checked });
});

showArrowEl.addEventListener("change", () => {
  save({ showArrow: showArrowEl.checked });
});

approachEl.addEventListener("change", () => {
  save({ approach: approachEl.value });
  updateApproachHint();
});

strengthEl.addEventListener("change", () => {
  save({ strength: strengthEl.value });
  updateStrengthHint();
});
