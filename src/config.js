export const BOARD_COLS = 10;
export const BOARD_ROWS = 16;
export const CELL_SIZE = 50;
export const GAME_CANVAS_WIDTH = BOARD_COLS * CELL_SIZE;
export const GAME_CANVAS_HEIGHT = BOARD_ROWS * CELL_SIZE;

export const SESSION_MS = 3 * 60 * 1000;
export const DEFAULT_DROP_MS = 1850;
export const FAST_DROP_MS = 180;
export const LEVEL_DROP_STEP_MS = 60;
export const MIN_DROP_MS = 1000;

export const POSE_MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task";
export const HAND_MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

export const TILT_THRESHOLD = 0.038;
export const TILT_HOLD_MS = 460;
export const EDGE_HOLD_MS = 180;
export const ROTATE_HOLD_MS = 70;
export const MOVE_COOLDOWN_MS = 760;
export const ACTION_COOLDOWN_MS = 820;
export const DETECTION_INTERVAL_MS = 80;
export const HAND_RAISE_MARGIN = 0.03;
export const HAND_ASSIST_WINDOW_MS = 900;

export const DEFAULT_SYSTEM_STATUS = {
  camera: "カメラ待機",
  model: "モデル未初期化",
  session: "待機中",
};
