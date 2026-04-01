import {
  BOARD_COLS,
  BOARD_ROWS,
  CELL_SIZE,
  DEFAULT_SYSTEM_STATUS,
  GAME_CANVAS_HEIGHT,
  GAME_CANVAS_WIDTH,
} from "./config.js";
import { rotateOffset } from "./shapes.js";

function formatDuration(ms) {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const minutes = String(Math.floor(totalSeconds / 60)).padStart(2, "0");
  const seconds = String(totalSeconds % 60).padStart(2, "0");
  return `${minutes}:${seconds}`;
}

function drawCell(ctx, x, y, color, size) {
  const inner = size - 6;
  ctx.fillStyle = color;
  ctx.fillRect(x * size + 3, y * size + 3, inner, inner);
  ctx.fillStyle = "rgba(255, 255, 255, 0.24)";
  ctx.fillRect(x * size + 7, y * size + 7, inner - 12, 10);
}

function renderLineClearEffects(ctx, effects, now) {
  effects.forEach((effect) => {
    const progress = Math.min(1, (now - effect.startedAt) / 420);
    const fade = 1 - progress;
    const sweepWidth = GAME_CANVAS_WIDTH * progress;

    effect.rows.forEach((row, rowIndex) => {
      const rowTop = row * CELL_SIZE;
      const alpha = fade * (0.32 + effect.cleared * 0.08);

      ctx.save();
      ctx.fillStyle = `rgba(255, 248, 200, ${alpha})`;
      ctx.fillRect(0, rowTop, GAME_CANVAS_WIDTH, CELL_SIZE);

      ctx.fillStyle = `rgba(255, 184, 92, ${fade * 0.7})`;
      ctx.fillRect(
        (GAME_CANVAS_WIDTH - sweepWidth) / 2,
        rowTop + CELL_SIZE * 0.22,
        sweepWidth,
        CELL_SIZE * 0.56
      );

      for (let col = 0; col < BOARD_COLS; col += 1) {
        const x = col * CELL_SIZE + CELL_SIZE * 0.5;
        const spread = (col - (BOARD_COLS - 1) / 2) * 5;
        const y = rowTop + CELL_SIZE * (0.5 - progress * 0.18 + rowIndex * 0.02);
        const radius = Math.max(1.5, 5 - progress * 3);
        ctx.beginPath();
        ctx.fillStyle = `rgba(255, 250, 236, ${fade * 0.8})`;
        ctx.arc(x + spread, y, radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    });
  });
}

export function createUI() {
  const dom = {
    gameCanvas: document.getElementById("gameCanvas"),
    nextCanvas: document.getElementById("nextCanvas"),
    cameraVideo: document.getElementById("cameraVideo"),
    cameraOverlay: document.getElementById("cameraOverlay"),
    floatingFeedback: document.getElementById("floatingFeedback"),
    startButton: document.getElementById("startButton"),
    calibrateButton: document.getElementById("calibrateButton"),
    exportButton: document.getElementById("exportButton"),
    installButton: document.getElementById("installButton"),
    stanceSelect: document.getElementById("stanceSelect"),
    sessionDurationSelect: document.getElementById("sessionDurationSelect"),
    debugToggle: document.getElementById("debugToggle"),
    scoreValue: document.getElementById("scoreValue"),
    linesValue: document.getElementById("linesValue"),
    levelValue: document.getElementById("levelValue"),
    timerValue: document.getElementById("timerValue"),
    operationsValue: document.getElementById("operationsValue"),
    misinputsValue: document.getElementById("misinputsValue"),
    reactionValue: document.getElementById("reactionValue"),
    playTimeValue: document.getElementById("playTimeValue"),
    cameraStatus: document.getElementById("cameraStatus"),
    modelStatus: document.getElementById("modelStatus"),
    sessionStatus: document.getElementById("sessionStatus"),
    tiltState: document.getElementById("tiltState"),
    handsState: document.getElementById("handsState"),
    squatState: document.getElementById("squatState"),
    calibrationState: document.getElementById("calibrationState"),
  };

  dom.gameCanvas.width = GAME_CANVAS_WIDTH;
  dom.gameCanvas.height = GAME_CANVAS_HEIGHT;

  const gameCtx = dom.gameCanvas.getContext("2d");
  const nextCtx = dom.nextCanvas.getContext("2d");
  const overlayCtx = dom.cameraOverlay.getContext("2d");

  const systemStatus = { ...DEFAULT_SYSTEM_STATUS };

  function setDebugVisible(visible) {
    document.body.dataset.debugVisible = visible ? "true" : "false";
  }

  function showFeedback(label) {
    dom.floatingFeedback.textContent = label;
    dom.floatingFeedback.classList.remove("active");
    window.requestAnimationFrame(() => {
      dom.floatingFeedback.classList.add("active");
    });
  }

  function setInstallAvailable(visible) {
    dom.installButton.hidden = !visible;
  }

  function setSystemStatus(patch) {
    Object.assign(systemStatus, patch);
    dom.cameraStatus.textContent = systemStatus.camera;
    dom.modelStatus.textContent = systemStatus.model;
    dom.sessionStatus.textContent = systemStatus.session;
  }

  function renderHud({ gameState, loggerState, averageReaction, calibrationStatus }) {
    dom.scoreValue.textContent = String(gameState.score);
    dom.linesValue.textContent = String(gameState.lines);
    dom.levelValue.textContent = String(gameState.level);
    dom.timerValue.textContent = formatDuration(gameState.remainingMs);
    dom.operationsValue.textContent = String(loggerState.operations);
    dom.misinputsValue.textContent = String(loggerState.misinputs);
    dom.reactionValue.textContent = `${Math.round(averageReaction)} ms`;
    dom.playTimeValue.textContent = `${Math.round(loggerState.playMs / 1000)} s`;
    dom.calibrationState.textContent =
      calibrationStatus === "ready"
        ? "校正済み"
        : calibrationStatus === "collecting"
          ? "校正中"
          : "未校正";
  }

  function renderBodyState({ tiltText, handsText, squatText }) {
    dom.tiltState.textContent = tiltText;
    dom.handsState.textContent = handsText;
    dom.squatState.textContent = squatText;
  }

  function renderBoard(gameState, now = performance.now()) {
    gameCtx.clearRect(0, 0, dom.gameCanvas.width, dom.gameCanvas.height);

    for (let row = 0; row < BOARD_ROWS; row += 1) {
      for (let col = 0; col < BOARD_COLS; col += 1) {
        gameCtx.fillStyle =
          row % 2 === 0 ? "rgba(255,255,255,0.035)" : "rgba(0,0,0,0.05)";
        gameCtx.fillRect(col * CELL_SIZE, row * CELL_SIZE, CELL_SIZE, CELL_SIZE);
        gameCtx.strokeStyle = "rgba(255,255,255,0.08)";
        gameCtx.strokeRect(col * CELL_SIZE, row * CELL_SIZE, CELL_SIZE, CELL_SIZE);

        if (gameState.board[row][col]) {
          drawCell(gameCtx, col, row, gameState.board[row][col], CELL_SIZE);
        }
      }
    }

    if (gameState.activePiece) {
      gameState.activePiece.cells
        .map((cell) => rotateOffset(cell, gameState.activePiece.rotation))
        .forEach(([offsetX, offsetY]) => {
          const x = gameState.activePiece.x + offsetX;
          const y = gameState.activePiece.y + offsetY;
          if (y >= 0) {
            drawCell(gameCtx, x, y, gameState.activePiece.color, CELL_SIZE);
          }
        });
    }

    if (gameState.lineClearEffects.length > 0) {
      renderLineClearEffects(gameCtx, gameState.lineClearEffects, now);
    }

    if (!gameState.running) {
      gameCtx.save();
      gameCtx.fillStyle = "rgba(9, 18, 24, 0.58)";
      gameCtx.fillRect(0, 0, dom.gameCanvas.width, dom.gameCanvas.height);
      gameCtx.fillStyle = "#fff8ec";
      gameCtx.textAlign = "center";
      gameCtx.font = "700 36px 'Yu Gothic', sans-serif";
      gameCtx.fillText(
        gameState.ended ? "セッション終了" : "セッション開始待ち",
        dom.gameCanvas.width / 2,
        dom.gameCanvas.height / 2 - 20
      );
      gameCtx.font = "500 22px 'Yu Gothic', sans-serif";
      gameCtx.fillText(
        gameState.ended ? gameState.endReason : "開始ボタンでカメラとゲームを起動",
        dom.gameCanvas.width / 2,
        dom.gameCanvas.height / 2 + 28
      );
      gameCtx.restore();
    }
  }

  function renderNextPiece(piece) {
    nextCtx.clearRect(0, 0, dom.nextCanvas.width, dom.nextCanvas.height);
    nextCtx.fillStyle = "rgba(255,255,255,0.06)";
    nextCtx.fillRect(0, 0, dom.nextCanvas.width, dom.nextCanvas.height);

    if (!piece) {
      return;
    }

    const size = 26;
    const previewCells = piece.cells.map((cell) => rotateOffset(cell, 0));
    const xs = previewCells.map(([x]) => x);
    const ys = previewCells.map(([, y]) => y);
    const minX = Math.min(...xs);
    const minY = Math.min(...ys);
    const maxX = Math.max(...xs);
    const maxY = Math.max(...ys);
    const width = (maxX - minX + 1) * size;
    const height = (maxY - minY + 1) * size;
    const offsetX = (dom.nextCanvas.width - width) / 2 - minX * size;
    const offsetY = (dom.nextCanvas.height - height) / 2 - minY * size;

    previewCells.forEach(([x, y]) => {
      nextCtx.fillStyle = piece.color;
      nextCtx.fillRect(offsetX + x * size + 2, offsetY + y * size + 2, size - 4, size - 4);
    });
  }

  function clearOverlay() {
    overlayCtx.clearRect(0, 0, dom.cameraOverlay.width, dom.cameraOverlay.height);
  }

  function drawPoseOverlay(points) {
    clearOverlay();
    const width = dom.cameraOverlay.width;
    const height = dom.cameraOverlay.height;
    const pairs = [
      ["leftShoulder", "rightShoulder"],
      ["leftShoulder", "leftWrist"],
      ["rightShoulder", "rightWrist"],
      ["leftShoulder", "leftHip"],
      ["rightShoulder", "rightHip"],
      ["leftHip", "leftKnee"],
      ["rightHip", "rightKnee"],
      ["leftHip", "rightHip"],
    ];

    overlayCtx.lineWidth = 4;
    overlayCtx.strokeStyle = "rgba(14, 86, 72, 0.92)";
    pairs.forEach(([fromKey, toKey]) => {
      const from = points[fromKey];
      const to = points[toKey];
      overlayCtx.beginPath();
      overlayCtx.moveTo(from.x * width, from.y * height);
      overlayCtx.lineTo(to.x * width, to.y * height);
      overlayCtx.stroke();
    });

    Object.values(points).forEach((point) => {
      overlayCtx.beginPath();
      overlayCtx.fillStyle = "rgba(255, 246, 214, 0.95)";
      overlayCtx.arc(point.x * width, point.y * height, 7, 0, Math.PI * 2);
      overlayCtx.fill();
      overlayCtx.beginPath();
      overlayCtx.strokeStyle = "rgba(14, 86, 72, 0.9)";
      overlayCtx.lineWidth = 3;
      overlayCtx.arc(point.x * width, point.y * height, 10, 0, Math.PI * 2);
      overlayCtx.stroke();
    });
  }

  setDebugVisible(false);
  setSystemStatus(DEFAULT_SYSTEM_STATUS);

  return {
    dom,
    showFeedback,
    setDebugVisible,
    setInstallAvailable,
    setSystemStatus,
    renderHud,
    renderBodyState,
    renderBoard,
    renderNextPiece,
    clearOverlay,
    drawPoseOverlay,
  };
}
