import {
  ACTION_COOLDOWN_MS,
  BOARD_COLS,
  BOARD_ROWS,
  DEFAULT_DROP_MS,
  FAST_DROP_MS,
  LEVEL_DROP_STEP_MS,
  MIN_DROP_MS,
  SESSION_MS,
} from "./config.js";
import { createRandomPiece, rotateOffset } from "./shapes.js";

const LINE_CLEAR_EFFECT_MS = 420;

function createBoard() {
  return Array.from({ length: BOARD_ROWS }, () => Array(BOARD_COLS).fill(null));
}

function getAbsoluteCells(piece) {
  return piece.cells.map((cell) => {
    const [x, y] = rotateOffset(cell, piece.rotation);
    return [piece.x + x, piece.y + y];
  });
}

function isValidPosition(board, piece) {
  return getAbsoluteCells(piece).every(([x, y]) => {
    if (x < 0 || x >= BOARD_COLS || y >= BOARD_ROWS) {
      return false;
    }
    if (y < 0) {
      return true;
    }
    return !board[y][x];
  });
}

function mergePiece(board, piece) {
  getAbsoluteCells(piece).forEach(([x, y]) => {
    if (y >= 0 && y < BOARD_ROWS && x >= 0 && x < BOARD_COLS) {
      board[y][x] = piece.color;
    }
  });
}

function clearLines(board) {
  const clearedRows = [];
  for (let row = BOARD_ROWS - 1; row >= 0; row -= 1) {
    if (board[row].every(Boolean)) {
      clearedRows.push(row);
      board.splice(row, 1);
      board.unshift(Array(BOARD_COLS).fill(null));
      row += 1;
    }
  }

  return {
    count: clearedRows.length,
    rows: clearedRows.sort((left, right) => left - right),
  };
}

export function createGameEngine({ onFeedback, onSound, onGameEvent, getSessionMs }) {
  const state = {
    board: createBoard(),
    activePiece: null,
    nextPiece: createRandomPiece(),
    score: 0,
    lines: 0,
    level: 1,
    running: false,
    ended: false,
    endReason: "",
    sessionStartedAt: 0,
    sessionDurationMs: SESSION_MS,
    remainingMs: SESSION_MS,
    dropAccumulator: 0,
    lastTick: 0,
    fastDropUntil: 0,
    lineClearEffects: [],
  };

  function updateEffects(now) {
    state.lineClearEffects = state.lineClearEffects.filter(
      (effect) => now - effect.startedAt <= LINE_CLEAR_EFFECT_MS
    );
  }

  function addGarbageRows(levelIncrease = 1) {
    for (let count = 0; count < levelIncrease; count += 1) {
      state.board.shift();
      const gapCount = state.level <= 2 ? 2 : 1;
      const gapPositions = new Set();
      while (gapPositions.size < gapCount) {
        gapPositions.add(Math.floor(Math.random() * BOARD_COLS));
      }
      const newRow = Array.from({ length: BOARD_COLS }, (_, index) =>
        gapPositions.has(index) ? null : "#6a5a47"
      );
      state.board.push(newRow);
    }

    if (state.activePiece && !isValidPosition(state.board, state.activePiece)) {
      end("下段ブロックがせり上がりました");
    }
  }

  function updateLevel() {
    const nextLevel = Math.floor(state.lines / 5) + 1;
    if (nextLevel > state.level) {
      const diff = nextLevel - state.level;
      state.level = nextLevel;
      addGarbageRows(diff);
      onFeedback?.(`レベル ${state.level}`);
      onSound?.("level-up", { level: state.level });
      onGameEvent?.("level-up", { level: state.level });
    }
  }

  function spawnNextPiece() {
    // Fast drop should only affect the current piece, not the next spawn.
    state.fastDropUntil = 0;
    state.dropAccumulator = 0;
    state.activePiece = state.nextPiece;
    state.activePiece.x = Math.floor(BOARD_COLS / 2);
    state.activePiece.y = 1;
    state.activePiece.rotation = 0;
    state.nextPiece = createRandomPiece();
    if (!isValidPosition(state.board, state.activePiece)) {
      end("上端に到達しました");
    }
  }

  function reset() {
    state.board = createBoard();
    state.activePiece = null;
    state.nextPiece = createRandomPiece();
    state.score = 0;
    state.lines = 0;
    state.level = 1;
    state.running = false;
    state.ended = false;
    state.endReason = "";
    state.sessionStartedAt = 0;
    state.sessionDurationMs = SESSION_MS;
    state.remainingMs = SESSION_MS;
    state.dropAccumulator = 0;
    state.lastTick = 0;
    state.fastDropUntil = 0;
    state.lineClearEffects = [];
  }

  function start(now) {
    reset();
    const sessionMs = Math.max(60 * 1000, Number(getSessionMs?.() ?? SESSION_MS) || SESSION_MS);
    state.running = true;
    state.sessionStartedAt = now;
    state.sessionDurationMs = sessionMs;
    state.remainingMs = sessionMs;
    spawnNextPiece();
  }

  function end(reason) {
    if (state.ended) {
      return;
    }
    state.running = false;
    state.ended = true;
    state.endReason = reason;
    onFeedback?.(reason);
    onSound?.("session-end", { reason });
    onGameEvent?.("session-end", { reason });
  }

  function stepDrop(now) {
    if (!state.activePiece) {
      spawnNextPiece();
      return;
    }

    const candidate = { ...state.activePiece, y: state.activePiece.y + 1 };
    if (isValidPosition(state.board, candidate)) {
      state.activePiece = candidate;
      return;
    }

    mergePiece(state.board, state.activePiece);
    const clearResult = clearLines(state.board);
    if (clearResult.count > 0) {
      state.lines += clearResult.count;
      state.score += clearResult.count * 100 * state.level;
      state.lineClearEffects.push({
        rows: clearResult.rows,
        startedAt: now,
        cleared: clearResult.count,
      });
      onFeedback?.(`${clearResult.count} ライン消去`);
      onSound?.("line-clear", { cleared: clearResult.count });
      onGameEvent?.("line-clear", {
        cleared: clearResult.count,
        rows: clearResult.rows,
        level: state.level,
      });
      updateLevel();
    }
    spawnNextPiece();
  }

  function update(now, deltaMs) {
    updateEffects(now);
    if (!state.running) {
      return;
    }

    state.remainingMs = state.sessionDurationMs - (now - state.sessionStartedAt);
    if (state.remainingMs <= 0) {
      end("セッション時間が終了しました");
      return;
    }

    const effectiveDropMs =
      now < state.fastDropUntil
        ? FAST_DROP_MS
        : Math.max(MIN_DROP_MS, DEFAULT_DROP_MS - (state.level - 1) * LEVEL_DROP_STEP_MS);

    state.dropAccumulator += deltaMs;
    while (state.dropAccumulator >= effectiveDropMs && state.running) {
      state.dropAccumulator -= effectiveDropMs;
      stepDrop(now);
    }
  }

  function move(deltaX) {
    if (!state.activePiece || !state.running) {
      return { ok: false, reason: "inactive-session" };
    }

    const candidate = { ...state.activePiece, x: state.activePiece.x + deltaX };
    if (!isValidPosition(state.board, candidate)) {
      return { ok: false, reason: deltaX < 0 ? "left-blocked" : "right-blocked" };
    }

    state.activePiece = candidate;
    onFeedback?.(deltaX < 0 ? "← 移動" : "→ 移動");
    onSound?.("move", { direction: deltaX < 0 ? "left" : "right" });
    return { ok: true, operation: deltaX < 0 ? "move-left" : "move-right" };
  }

  function rotate() {
    if (!state.activePiece || !state.running) {
      return { ok: false, reason: "inactive-session" };
    }

    const tests = [0, -1, 1, -2, 2];
    for (const kick of tests) {
      const candidate = {
        ...state.activePiece,
        rotation: (state.activePiece.rotation + 1) % 4,
        x: state.activePiece.x + kick,
      };
      if (isValidPosition(state.board, candidate)) {
        state.activePiece = candidate;
        onFeedback?.("回転");
        onSound?.("rotate");
        return { ok: true, operation: "rotate" };
      }
    }

    return { ok: false, reason: "rotate-blocked" };
  }

  function activateFastDrop(now) {
    if (!state.activePiece || !state.running) {
      return { ok: false, reason: "inactive-session" };
    }

    state.fastDropUntil = now + ACTION_COOLDOWN_MS + 280;
    stepDrop(now);
    state.dropAccumulator = 0;
    onFeedback?.("高速落下");
    onSound?.("fast-drop");
    return { ok: true, operation: "fast-drop" };
  }

  return {
    state,
    start,
    reset,
    end,
    update,
    move,
    rotate,
    activateFastDrop,
  };
}
