import {
  ACTION_COOLDOWN_MS,
  DETECTION_INTERVAL_MS,
  EDGE_HOLD_MS,
  HAND_ASSIST_WINDOW_MS,
  HAND_MODEL_URL,
  HAND_RAISE_MARGIN,
  HIP_DROP_THRESHOLD_SEATED,
  HIP_DROP_THRESHOLD_STANDING,
  MOVE_COOLDOWN_MS,
  POSE_MODEL_URL,
  ROTATE_HOLD_MS,
  SHOULDER_DROP_THRESHOLD,
  SQUAT_COMPRESSION_THRESHOLD_SEATED,
  SQUAT_COMPRESSION_THRESHOLD_STANDING,
  SQUAT_MIN_COMPRESSION_SCORE,
  SQUAT_MIN_HIP_SCORE_SEATED,
  SQUAT_MIN_HIP_SCORE_STANDING,
  SQUAT_SIGNAL_SMOOTHING,
  SQUAT_TRIGGER_SCORE,
  TILT_HOLD_MS,
  TILT_THRESHOLD,
} from "./config.js";

function createGestureTrackers() {
  return {
    moveLeft: { startedAt: null, cooldownUntil: 0 },
    moveRight: { startedAt: null, cooldownUntil: 0 },
    rotate: { active: false, startedAt: null, triggered: false, cooldownUntil: 0 },
    drop: { active: false, startedAt: null, triggered: false, cooldownUntil: 0 },
  };
}

function getPosePoints(result) {
  const landmarks = result?.landmarks?.[0];
  if (!landmarks) {
    return null;
  }

  return {
    leftShoulder: landmarks[11],
    rightShoulder: landmarks[12],
    leftWrist: landmarks[15],
    rightWrist: landmarks[16],
    leftHip: landmarks[23],
    rightHip: landmarks[24],
    leftKnee: landmarks[25],
    rightKnee: landmarks[26],
  };
}

function smoothValue(current, target, factor) {
  return current + (target - current) * factor;
}

function createSquatSignalState() {
  return {
    shoulder: 0,
    hip: 0,
    compression: 0,
    combined: 0,
  };
}

function getMedian(values) {
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[middle];
  }
  return (sorted[middle - 1] + sorted[middle]) / 2;
}

const CALIBRATION_TARGET_SAMPLES = 10;
const CALIBRATION_MIN_SAMPLES = 5;
const CALIBRATION_MIN_DURATION_MS = 700;
const CALIBRATION_MAX_DURATION_MS = 1800;
const BASELINE_ADAPT_FACTOR = 0.06;

function createCalibrationSample(points) {
  return {
    hipY: (points.leftHip.y + points.rightHip.y) / 2,
    kneeY: (points.leftKnee.y + points.rightKnee.y) / 2,
    shoulderY: (points.leftShoulder.y + points.rightShoulder.y) / 2,
  };
}

export function createVisionController({
  video,
  overlayCanvas,
  ui,
  getStance,
  onAction,
  onMisinput,
}) {
  const state = {
    available: true,
    ready: false,
    poseLandmarker: null,
    handLandmarker: null,
    lastVideoTime: -1,
    lastDetectionAt: 0,
    latestPose: null,
    latestHands: null,
    recentHandSeenAt: 0,
    modelStatus: "モデル未初期化",
    cameraStatus: "カメラ待機",
    bodyState: {
      tiltText: "未検出",
      handsText: "未検出",
      squatText: "未検出",
    },
    squatSignal: createSquatSignalState(),
    calibration: {
      status: "idle",
      startedAt: 0,
      samples: [],
      baseline: null,
    },
  };

  let trackers = createGestureTrackers();

  function resetTrackers() {
    trackers = createGestureTrackers();
    state.squatSignal = createSquatSignalState();
  }

  async function ensureReady() {
    const [visionOk, cameraOk] = await Promise.all([ensureVisionModels(), ensureCameraStream()]);
    return { visionOk, cameraOk };
  }

  async function ensureVisionModels() {
    if (!state.available || state.ready) {
      return state.ready;
    }

    try {
      state.modelStatus = "モデル読込中";
      ui.setSystemStatus({ model: state.modelStatus });

      const module = await import(
        "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/vision_bundle.mjs"
      );

      const fileset = await module.FilesetResolver.forVisionTasks(
        "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm"
      );

      const createPose = (delegate) =>
        module.PoseLandmarker.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: POSE_MODEL_URL,
            ...(delegate ? { delegate } : {}),
          },
          runningMode: "VIDEO",
          numPoses: 1,
          minPoseDetectionConfidence: 0.55,
          minPosePresenceConfidence: 0.55,
          minTrackingConfidence: 0.5,
        });

      const createHands = (delegate) =>
        module.HandLandmarker.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: HAND_MODEL_URL,
            ...(delegate ? { delegate } : {}),
          },
          runningMode: "VIDEO",
          numHands: 2,
          minHandDetectionConfidence: 0.35,
          minHandPresenceConfidence: 0.35,
          minTrackingConfidence: 0.35,
        });

      try {
        state.poseLandmarker = await createPose("GPU");
        state.handLandmarker = await createHands("GPU");
      } catch (gpuError) {
        console.warn("GPU delegate failed, retrying on CPU.", gpuError);
        state.poseLandmarker = await createPose(null);
        state.handLandmarker = await createHands(null);
      }

      state.ready = true;
      state.modelStatus = "モデル準備完了";
      ui.setSystemStatus({ model: state.modelStatus });
      return true;
    } catch (error) {
      console.error(error);
      state.available = false;
      state.modelStatus = "MediaPipe 読込失敗";
      ui.setSystemStatus({ model: state.modelStatus });
      ui.showFeedback("MediaPipe の読込に失敗しました");
      return false;
    }
  }

  async function ensureCameraStream() {
    if (video.srcObject) {
      return true;
    }

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("getUserMedia is not available in this browser.");
      }

      state.cameraStatus = "カメラ起動中";
      ui.setSystemStatus({ camera: state.cameraStatus });

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: "user",
          width: { ideal: 960 },
          height: { ideal: 720 },
        },
      });

      video.srcObject = stream;
      await video.play();
      await waitForVideoMetadata();
      resizeOverlayToVideo();
      state.cameraStatus = "カメラ接続中";
      ui.setSystemStatus({ camera: state.cameraStatus });
      return true;
    } catch (error) {
      console.error(error);
      state.cameraStatus = "カメラ起動失敗";
      ui.setSystemStatus({ camera: state.cameraStatus });
      ui.showFeedback("カメラが使えません");
      return false;
    }
  }

  function waitForVideoMetadata() {
    if (video.readyState >= 1) {
      return Promise.resolve();
    }

    return new Promise((resolve) => {
      video.onloadedmetadata = () => resolve();
    });
  }

  function resizeOverlayToVideo() {
    overlayCanvas.width = video.videoWidth || 640;
    overlayCanvas.height = video.videoHeight || 480;
  }

  function startCalibration() {
    state.calibration.status = "collecting";
    state.calibration.startedAt = performance.now();
    state.calibration.samples = [];
    state.calibration.baseline = null;
    state.squatSignal = createSquatSignalState();
    ui.showFeedback("1秒ほどまっすぐ立ってください");
  }

  function finalizeCalibration(fallbackSample = null) {
    if (!state.calibration.samples.length && fallbackSample) {
      state.calibration.samples.push(fallbackSample);
    }

    if (!state.calibration.samples.length) {
      state.calibration.status = "idle";
      ui.showFeedback("姿勢が検出できませんでした");
      return;
    }

    const hipSamples = state.calibration.samples.map((sample) => sample.hipY);
    const kneeSamples = state.calibration.samples.map((sample) => sample.kneeY);
    const shoulderSamples = state.calibration.samples.map((sample) => sample.shoulderY);

    state.calibration.baseline = {
      hipY: getMedian(hipSamples),
      kneeY: getMedian(kneeSamples),
      shoulderY: getMedian(shoulderSamples),
    };
    state.calibration.status = "ready";
    state.squatSignal = createSquatSignalState();
    ui.showFeedback("校正が完了しました");
  }

  function maybeCollectCalibrationSample(points) {
    if (state.calibration.status !== "collecting") {
      return;
    }

    const sample = createCalibrationSample(points);
    const shoulderDiff = Math.abs(points.leftShoulder.y - points.rightShoulder.y);
    const handsRaised =
      points.leftWrist.y < points.leftShoulder.y + HAND_RAISE_MARGIN &&
      points.rightWrist.y < points.rightShoulder.y + HAND_RAISE_MARGIN;
    const legGap = sample.kneeY - sample.hipY;
    const minGap = getStance() === "standing" ? 0.06 : 0.035;
    const neutralPose = shoulderDiff <= TILT_THRESHOLD * 1.8 && !handsRaised && legGap >= minGap;

    if (neutralPose) {
      state.calibration.samples.push(sample);
    }

    const elapsed = performance.now() - state.calibration.startedAt;
    if (
      state.calibration.samples.length >= CALIBRATION_TARGET_SAMPLES &&
      elapsed >= CALIBRATION_MIN_DURATION_MS
    ) {
      finalizeCalibration();
      return;
    }

    if (elapsed >= CALIBRATION_MAX_DURATION_MS) {
      if (state.calibration.samples.length >= CALIBRATION_MIN_SAMPLES) {
        finalizeCalibration();
      } else {
        finalizeCalibration(sample);
      }
    }
  }

  function adaptBaseline(points, { handsUp, shoulderDiff, squatScore, squatActive }) {
    if (!state.calibration.baseline || state.calibration.status !== "ready") {
      return;
    }

    if (handsUp || squatActive || squatScore > 0.3 || Math.abs(shoulderDiff) > TILT_THRESHOLD * 1.4) {
      return;
    }

    const sample = createCalibrationSample(points);
    state.calibration.baseline.hipY = smoothValue(
      state.calibration.baseline.hipY,
      sample.hipY,
      BASELINE_ADAPT_FACTOR
    );
    state.calibration.baseline.kneeY = smoothValue(
      state.calibration.baseline.kneeY,
      sample.kneeY,
      BASELINE_ADAPT_FACTOR
    );
    state.calibration.baseline.shoulderY = smoothValue(
      state.calibration.baseline.shoulderY,
      sample.shoulderY,
      BASELINE_ADAPT_FACTOR
    );
  }

  function processSustainedGesture(name, active, holdMs, cooldownMs, onTrigger, reason) {
    const tracker = trackers[name];
    const now = performance.now();

    if (active) {
      if (tracker.startedAt === null) {
        tracker.startedAt = now;
      }

      if (now >= tracker.cooldownUntil && now - tracker.startedAt >= holdMs) {
        const reactionMs = now - tracker.startedAt;
        onTrigger(reactionMs);
        tracker.cooldownUntil = now + cooldownMs;
        tracker.startedAt = null;
      }
      return;
    }

    if (tracker.startedAt !== null && now - tracker.startedAt > 80 && now - tracker.startedAt < holdMs) {
      onMisinput(reason);
    }
    tracker.startedAt = null;
  }

  function processEdgeGesture(name, active, holdMs, cooldownMs, onTrigger, reason) {
    const tracker = trackers[name];
    const now = performance.now();

    if (active) {
      if (!tracker.active) {
        tracker.active = true;
        tracker.startedAt = now;
        tracker.triggered = false;
      }

      if (
        !tracker.triggered &&
        now >= tracker.cooldownUntil &&
        now - tracker.startedAt + DETECTION_INTERVAL_MS >= holdMs
      ) {
        const reactionMs = now - tracker.startedAt;
        onTrigger(reactionMs);
        tracker.triggered = true;
        tracker.cooldownUntil = now + cooldownMs;
      }
      return;
    }

    if (
      tracker.active &&
      !tracker.triggered &&
      tracker.startedAt !== null &&
      now - tracker.startedAt > 80
    ) {
      onMisinput(reason);
    }

    tracker.active = false;
    tracker.startedAt = null;
    tracker.triggered = false;
  }

  function evaluateInputs({ gameRunning }) {
    const points = getPosePoints(state.latestPose);
    if (!points) {
      state.squatSignal = createSquatSignalState();
      state.bodyState = {
        tiltText: "未検出",
        handsText: state.latestHands?.landmarks?.length
          ? `${state.latestHands.landmarks.length} 本検出`
          : "未検出",
        squatText: "未検出",
      };
      ui.renderBodyState(state.bodyState);
      ui.clearOverlay();
      return;
    }

    maybeCollectCalibrationSample(points);
    ui.drawPoseOverlay(points);

    const shoulderDiff = points.leftShoulder.y - points.rightShoulder.y;
    const leftTilt = shoulderDiff > TILT_THRESHOLD;
    const rightTilt = shoulderDiff < -TILT_THRESHOLD;
    const tiltText = leftTilt ? "左傾き" : rightTilt ? "右傾き" : "中央";

    const handsUp =
      points.leftWrist.y < points.leftShoulder.y + HAND_RAISE_MARGIN &&
      points.rightWrist.y < points.rightShoulder.y + HAND_RAISE_MARGIN;
    const detectedHands = state.latestHands?.landmarks?.length ?? 0;

    if (detectedHands > 0) {
      state.recentHandSeenAt = performance.now();
    }

    const handAssistActive =
      performance.now() - state.recentHandSeenAt < HAND_ASSIST_WINDOW_MS;
    const handsText = handsUp
      ? detectedHands >= 2
        ? "両手挙上 (2本検出)"
        : "両手挙上 (姿勢推定)"
      : detectedHands >= 2 || handAssistActive
        ? `${detectedHands || 1} 本検出`
        : "未検出";

    let squatActive = false;
    let squatRatio = 0;
    if (state.calibration.baseline) {
      const hipY = (points.leftHip.y + points.rightHip.y) / 2;
      const kneeY = (points.leftKnee.y + points.rightKnee.y) / 2;
      const shoulderY = (points.leftShoulder.y + points.rightShoulder.y) / 2;

      const shoulderDrop = Math.max(0, shoulderY - state.calibration.baseline.shoulderY);
      const hipDrop = Math.max(0, hipY - state.calibration.baseline.hipY);
      const baselineGap = Math.max(0.03, state.calibration.baseline.kneeY - state.calibration.baseline.hipY);
      const currentGap = Math.max(0.01, kneeY - hipY);
      const compression = Math.max(0, baselineGap - currentGap);

      const standing = getStance() === "standing";
      const hipThreshold = standing ? HIP_DROP_THRESHOLD_STANDING : HIP_DROP_THRESHOLD_SEATED;
      const compressionThreshold = standing
        ? SQUAT_COMPRESSION_THRESHOLD_STANDING
        : SQUAT_COMPRESSION_THRESHOLD_SEATED;
      const minHipScore = standing ? SQUAT_MIN_HIP_SCORE_STANDING : SQUAT_MIN_HIP_SCORE_SEATED;

      const shoulderScore = Math.max(0, shoulderDrop / SHOULDER_DROP_THRESHOLD);
      const hipScore = Math.max(0, hipDrop / hipThreshold);
      const compressionScore = Math.max(0, compression / compressionThreshold);

      state.squatSignal.shoulder = smoothValue(
        state.squatSignal.shoulder,
        shoulderScore,
        SQUAT_SIGNAL_SMOOTHING
      );
      state.squatSignal.hip = smoothValue(
        state.squatSignal.hip,
        hipScore,
        SQUAT_SIGNAL_SMOOTHING
      );
      state.squatSignal.compression = smoothValue(
        state.squatSignal.compression,
        compressionScore,
        SQUAT_SIGNAL_SMOOTHING
      );
      state.squatSignal.combined =
        state.squatSignal.shoulder * 0.16 +
        state.squatSignal.hip * 0.28 +
        state.squatSignal.compression * 0.56;

      squatRatio = Math.min(2, state.squatSignal.combined);
      const strongCompression =
        state.squatSignal.compression >= 0.95 &&
        state.squatSignal.hip >= minHipScore * 0.7;
      squatActive =
        ((state.squatSignal.combined >= SQUAT_TRIGGER_SCORE &&
          (state.squatSignal.hip >= minHipScore ||
            state.squatSignal.compression >= SQUAT_MIN_COMPRESSION_SCORE)) ||
          strongCompression);
    } else {
      state.squatSignal = createSquatSignalState();
    }

    adaptBaseline(points, {
      handsUp,
      shoulderDiff,
      squatScore: squatRatio,
      squatActive,
    });

    const squatText =
      state.calibration.status === "collecting"
        ? "校正中"
        : state.calibration.baseline
          ? squatActive
            ? `下降 ${Math.round(squatRatio * 100)}%`
            : `待機 ${Math.round(Math.max(0, squatRatio) * 100)}%`
          : "校正待ち";

    state.bodyState = { tiltText, handsText, squatText };
    ui.renderBodyState(state.bodyState);

    if (!gameRunning || state.calibration.status === "collecting") {
      return;
    }

    processSustainedGesture(
      "moveLeft",
      leftTilt,
      TILT_HOLD_MS,
      MOVE_COOLDOWN_MS,
      (reactionMs) => onAction("move-left", reactionMs),
      "left-tilt-cancelled"
    );
    processSustainedGesture(
      "moveRight",
      rightTilt,
      TILT_HOLD_MS,
      MOVE_COOLDOWN_MS,
      (reactionMs) => onAction("move-right", reactionMs),
      "right-tilt-cancelled"
    );
    processEdgeGesture(
      "rotate",
      handsUp,
      ROTATE_HOLD_MS,
      ACTION_COOLDOWN_MS,
      (reactionMs) => onAction("rotate", reactionMs),
      "hands-up-cancelled"
    );
    processEdgeGesture(
      "drop",
      squatActive,
      EDGE_HOLD_MS,
      ACTION_COOLDOWN_MS,
      (reactionMs) => onAction("fast-drop", reactionMs),
      "squat-cancelled"
    );
  }

  function detectFrame(now) {
    if (!state.ready || !video.srcObject || video.readyState < 2) {
      return;
    }
    if (now - state.lastDetectionAt < DETECTION_INTERVAL_MS) {
      return;
    }

    const videoTime = video.currentTime;
    if (videoTime === state.lastVideoTime) {
      return;
    }

    state.lastDetectionAt = now;
    state.lastVideoTime = videoTime;

    try {
      state.latestPose = state.poseLandmarker.detectForVideo(video, now);
      state.latestHands = state.handLandmarker.detectForVideo(video, now);
      state.cameraStatus = "カメラ追跡中";
      ui.setSystemStatus({ camera: state.cameraStatus });
    } catch (error) {
      console.error(error);
      state.cameraStatus = "推定停止";
      ui.setSystemStatus({ camera: state.cameraStatus });
    }
  }

  function tick(now, { gameRunning }) {
    detectFrame(now);
    evaluateInputs({ gameRunning });
  }

  function getCalibrationSnapshot() {
    return state.calibration.baseline;
  }

  return {
    state,
    ensureReady,
    startCalibration,
    resetTrackers,
    tick,
    resizeOverlayToVideo,
    getCalibrationSnapshot,
  };
}
