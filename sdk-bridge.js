(() => {
  "use strict";

  const listeners = {
    pause: new Set(),
    resume: new Set(),
    audio: new Set(),
  };

  const sdk = () => (typeof window.ytgame !== "undefined" ? window.ytgame : null);
  const inPlayables = () => Boolean(sdk() && sdk().IN_PLAYABLES_ENV);
  let audioEnabled = true;
  let loadCompleted = false;
  let lastSave = null;

  function safeHealth(kind) {
    try {
      const y = sdk();
      if (!y || !y.health) return;
      if (kind === "error" && typeof y.health.logError === "function") y.health.logError();
      if (kind === "warning" && typeof y.health.logWarning === "function") y.health.logWarning();
    } catch (_) {}
  }

  function firstFrameReady() {
    try {
      const y = sdk();
      if (y && y.game && typeof y.game.firstFrameReady === "function") y.game.firstFrameReady();
    } catch (_) { safeHealth("warning"); }
  }

  function gameReady() {
    try {
      const y = sdk();
      if (y && y.game && typeof y.game.gameReady === "function") y.game.gameReady();
    } catch (_) { safeHealth("warning"); }
  }

  async function loadData() {
    const y = sdk();
    if (!inPlayables() || !y.game || typeof y.game.loadData !== "function") {
      loadCompleted = true;
      return null;
    }
    try {
      const raw = await y.game.loadData();
      loadCompleted = true;
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : null;
    } catch (_) {
      loadCompleted = true;
      safeHealth("warning");
      return null;
    }
  }

  async function saveData(data) {
    if (!loadCompleted) return false;
    const y = sdk();
    if (!inPlayables() || !y.game || typeof y.game.saveData !== "function") return true;
    try {
      const raw = JSON.stringify(data);
      if (raw === lastSave) return true;
      await y.game.saveData(raw);
      lastSave = raw;
      return true;
    } catch (_) {
      safeHealth("warning");
      return false;
    }
  }

  async function sendScore(value) {
    const y = sdk();
    if (!inPlayables() || !y.engagement || typeof y.engagement.sendScore !== "function") return true;
    try {
      await y.engagement.sendScore({ value: Math.max(0, Math.floor(value)) });
      return true;
    } catch (_) {
      safeHealth("warning");
      return false;
    }
  }

  function bindSystemEvents() {
    const y = sdk();
    if (!y || !y.system) return;

    try {
      if (typeof y.system.isAudioEnabled === "function") audioEnabled = Boolean(y.system.isAudioEnabled());
    } catch (_) { audioEnabled = true; }

    try {
      if (typeof y.system.onAudioEnabledChange === "function") {
        y.system.onAudioEnabledChange((enabled) => {
          audioEnabled = Boolean(enabled);
          listeners.audio.forEach((fn) => { try { fn(audioEnabled); } catch (_) {} });
        });
      }
    } catch (_) { safeHealth("warning"); }

    try {
      if (typeof y.system.onPause === "function") {
        y.system.onPause(() => listeners.pause.forEach((fn) => { try { fn(); } catch (_) {} }));
      }
      if (typeof y.system.onResume === "function") {
        y.system.onResume(() => listeners.resume.forEach((fn) => { try { fn(); } catch (_) {} }));
      }
    } catch (_) { safeHealth("warning"); }
  }

  function on(type, fn) {
    if (!listeners[type]) return () => {};
    listeners[type].add(fn);
    return () => listeners[type].delete(fn);
  }

  window.PlayablesBridge = Object.freeze({
    inPlayables,
    firstFrameReady,
    gameReady,
    loadData,
    saveData,
    sendScore,
    getAudioEnabled: () => audioEnabled,
    onPause: (fn) => on("pause", fn),
    onResume: (fn) => on("resume", fn),
    onAudioChanged: (fn) => on("audio", fn),
  });

  bindSystemEvents();
  firstFrameReady();
})();
