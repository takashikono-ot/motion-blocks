import { createAudioManager } from "./audio.js";
import { createGameEngine } from "./game.js";
import { createLogger } from "./logger.js";
import { initPWA } from "./pwa.js";
import { createUI } from "./ui.js";
import { createVisionController } from "./vision.js";

export function bootstrapApp() {
  const ui = createUI();
  const audio = createAudioManager();
  const logger = createLogger({
    getStance: () => ui.dom.stanceSelect.value,
    getSessionDurationMs: () => Number(ui.dom.sessionDurationSelect.value),
  });

  const game = createGameEngine({
    getSessionMs: () => Number(ui.dom.sessionDurationSelect.value),
    onFeedback: (label) => ui.showFeedback(label),
    onSound: (name, payload) => audio.playEffect(name, payload),
    onGameEvent: (type, payload) => logger.logEvent(type, payload),
  });

  const vision = createVisionController({
    video: ui.dom.cameraVideo,
    overlayCanvas: ui.dom.cameraOverlay,
    ui,
    getStance: () => ui.dom.stanceSelect.value,
    onAction: (action, reactionMs) => {
      const source =
        action === "rotate" ? "hands" : action === "fast-drop" ? "squat" : "pose";
      triggerAction(action, source, reactionMs);
    },
    onMisinput: (reason) => logger.recordMisinput(reason),
  });

  initPWA({
    installButton: ui.dom.installButton,
    onInstallAvailable: (visible) => ui.setInstallAvailable(visible),
    onInstalled: () => ui.showFeedback("アプリとして追加しました"),
  });

  let lastFrameTime = 0;

  function triggerAction(action, source, reactionMs = null) {
    let result = { ok: false, reason: "unknown" };
    const now = performance.now();

    if (action === "move-left") {
      result = game.move(-1);
    } else if (action === "move-right") {
      result = game.move(1);
    } else if (action === "rotate") {
      result = game.rotate();
    } else if (action === "fast-drop") {
      result = game.activateFastDrop(now);
    }

    if (result.ok) {
      logger.recordOperation(result.operation, source, reactionMs);
      return true;
    }

    if (result.reason && result.reason !== "inactive-session") {
      logger.recordMisinput(result.reason);
    }
    return false;
  }

  async function startSession() {
    audio.ensureReady();
    audio.playEffect("start");
    const { visionOk, cameraOk } = await vision.ensureReady();
    const now = performance.now();

    if (!visionOk) {
      ui.setSystemStatus({ model: "キーボード確認のみ" });
    }
    if (!cameraOk) {
      ui.setSystemStatus({ camera: "キーボード確認のみ" });
    }

    logger.start(now);
    vision.resetTrackers();
    game.start(now);

    if (visionOk && cameraOk && vision.state.calibration.status !== "ready") {
      vision.startCalibration();
    }

    ui.dom.startButton.textContent = "再スタート";
    ui.showFeedback("セッション開始");
  }

  async function startCalibration() {
    const { visionOk, cameraOk } = await vision.ensureReady();
    if (!visionOk || !cameraOk) {
      ui.showFeedback("校正にはカメラと MediaPipe が必要です");
      return;
    }
    vision.startCalibration();
  }

  function exportLogs() {
    const payload = logger.buildExportPayload({
      gameState: game.state,
      calibration: vision.getCalibrationSnapshot(),
    });
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const link = document.createElement("a");
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    link.href = URL.createObjectURL(blob);
    link.download = `balance-motion-blocks-log-${stamp}.json`;
    link.click();
    window.setTimeout(() => {
      URL.revokeObjectURL(link.href);
    }, 0);
  }

  function handleKeyboard(event) {
    if (!ui.dom.debugToggle.checked || !game.state.running) {
      return;
    }

    if (event.key === "ArrowLeft") {
      triggerAction("move-left", "keyboard", 0);
    } else if (event.key === "ArrowRight") {
      triggerAction("move-right", "keyboard", 0);
    } else if (event.key === "ArrowUp") {
      triggerAction("rotate", "keyboard", 0);
    } else if (event.key === "ArrowDown") {
      triggerAction("fast-drop", "keyboard", 0);
    }
  }

  function syncHud(now) {
    logger.markPlayTime(now);
    ui.renderBoard(game.state, now);
    ui.renderNextPiece(game.state.nextPiece);
    ui.renderHud({
      gameState: game.state,
      loggerState: logger.state,
      averageReaction: logger.getAverageReaction(),
      calibrationStatus: vision.state.calibration.status,
    });
    ui.setSystemStatus({
      session: game.state.running
        ? "プレイ中"
        : game.state.ended
          ? `終了: ${game.state.endReason}`
          : "待機中",
    });
  }

  function attachEvents() {
    ui.dom.startButton.addEventListener("click", startSession);
    ui.dom.calibrateButton.addEventListener("click", startCalibration);
    ui.dom.exportButton.addEventListener("click", exportLogs);
    ui.dom.debugToggle.addEventListener("change", () => {
      ui.setDebugVisible(ui.dom.debugToggle.checked);
    });
    window.addEventListener("keydown", handleKeyboard);
  }

  function loop(now) {
    const deltaMs = lastFrameTime ? now - lastFrameTime : 0;
    lastFrameTime = now;
    vision.tick(now, { gameRunning: game.state.running });
    game.update(now, deltaMs);
    syncHud(now);
    window.requestAnimationFrame(loop);
  }

  attachEvents();
  syncHud(performance.now());
  window.requestAnimationFrame(loop);
}
