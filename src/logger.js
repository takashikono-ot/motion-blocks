export function createLogger({ getStance, getSessionDurationMs }) {
  const state = {
    startedAt: 0,
    playMs: 0,
    operations: 0,
    misinputs: 0,
    reactionSamples: [],
    events: [],
  };

  function reset() {
    state.startedAt = 0;
    state.playMs = 0;
    state.operations = 0;
    state.misinputs = 0;
    state.reactionSamples = [];
    state.events = [];
  }

  function start(now) {
    reset();
    state.startedAt = now;
    logEvent("session-start", {
      stance: getStance(),
      sessionDurationMs: getSessionDurationMs?.() ?? null,
    });
  }

  function markPlayTime(now) {
    if (!state.startedAt) {
      return;
    }
    state.playMs = now - state.startedAt;
  }

  function logEvent(type, payload = {}) {
    state.events.push({
      type,
      at: new Date().toISOString(),
      elapsedMs: Math.round(state.playMs),
      ...payload,
    });
  }

  function recordOperation(operation, source, reactionMs = null) {
    state.operations += 1;
    if (typeof reactionMs === "number") {
      state.reactionSamples.push(reactionMs);
    }
    logEvent("operation", { operation, source, reactionMs });
  }

  function recordMisinput(reason) {
    state.misinputs += 1;
    logEvent("misinput", { reason });
  }

  function getAverageReaction() {
    if (!state.reactionSamples.length) {
      return 0;
    }
    return (
      state.reactionSamples.reduce((total, value) => total + value, 0) /
      state.reactionSamples.length
    );
  }

  function buildExportPayload({ gameState, calibration }) {
    return {
      exportedAt: new Date().toISOString(),
      summary: {
        playTimeMs: Math.round(state.playMs),
        lines: gameState.lines,
        score: gameState.score,
        operations: state.operations,
        misinputs: state.misinputs,
        averageReactionMs: Math.round(getAverageReaction()),
        stance: getStance(),
        sessionDurationMs: gameState.sessionDurationMs,
        endReason: gameState.endReason,
      },
      calibration,
      events: state.events,
    };
  }

  return {
    state,
    reset,
    start,
    markPlayTime,
    logEvent,
    recordOperation,
    recordMisinput,
    getAverageReaction,
    buildExportPayload,
  };
}
