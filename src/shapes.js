import { BOARD_COLS } from "./config.js";

export const SHAPES = [
  {
    key: "trio",
    name: "Trio",
    color: "#edb458",
    weight: 2,
    cells: [
      [-1, 0],
      [0, 0],
      [1, 0],
    ],
  },
  {
    key: "corner",
    name: "Corner",
    color: "#5aa9e6",
    cells: [
      [0, 0],
      [1, 0],
      [0, 1],
    ],
  },
  {
    key: "bridge",
    name: "Bridge",
    color: "#7fc8a9",
    cells: [
      [-1, 0],
      [0, 0],
      [1, 0],
      [0, 1],
    ],
  },
  {
    key: "pillar",
    name: "Pillar",
    color: "#f4845f",
    cells: [
      [0, -1],
      [0, 0],
      [0, 1],
      [1, 1],
    ],
  },
  {
    key: "plus",
    name: "Plus",
    color: "#9d79d6",
    cells: [
      [0, -1],
      [-1, 0],
      [0, 0],
      [1, 0],
      [0, 1],
    ],
  },
];

export function rotateOffset([x, y], rotation) {
  let current = [x, y];
  for (let index = 0; index < rotation; index += 1) {
    current = [-current[1], current[0]];
  }
  return current;
}

export function createRandomPiece() {
  const weightedShapes = SHAPES.flatMap((shape) =>
    Array.from({ length: shape.weight ?? 1 }, () => shape)
  );
  const template = weightedShapes[Math.floor(Math.random() * weightedShapes.length)];
  return {
    shapeKey: template.key,
    name: template.name,
    color: template.color,
    cells: template.cells.map((cell) => [...cell]),
    rotation: 0,
    x: Math.floor(BOARD_COLS / 2),
    y: 1,
  };
}
