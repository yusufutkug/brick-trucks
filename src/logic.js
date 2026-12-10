// Pure game rules, shared by the level generator and the running game.

export const BOARD = { cols: 11, rows: 12 };
export const LOT = { w: 7, h: 7 };
export const SLOT_COUNT = 5;

// Screen-space unit vectors: right, down, left, up.
export const DIRS = [
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
  { x: 0, y: -1 },
];

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The board is an array of columns, each listing its bricks bottom-to-top.
// Removing a brick from a column therefore drops everything above it.

/**
 * The first bottom-touching component of this colour, scanning left to right.
 * A BFS prefix stays connected even when the truck only has room for part of it.
 */
export function collectable(cols, color) {
  const seen = new Set();
  const queue = [];
  const visit = (c, r) => {
    const key = c * 1000 + r;
    if (seen.has(key) || cols[c]?.[r]?.color !== color) return;
    seen.add(key);
    queue.push({ c, r });
  };
  const first = cols.findIndex((col) => col[0]?.color === color);
  if (first === -1) return [];
  visit(first, 0);
  for (let i = 0; i < queue.length; i++) {
    const { c, r } = queue[i];
    visit(c + 1, r);
    visit(c - 1, r);
    visit(c, r + 1);
    visit(c, r - 1);
  }
  return queue;
}

export function removeCells(cols, cells) {
  const bricks = cells.map(({ c, r }) => cols[c][r]);
  const gone = new Set(bricks);
  for (const c of new Set(cells.map((cell) => cell.c))) {
    cols[c] = cols[c].filter((brick) => !gone.has(brick));
  }
  return bricks;
}

/**
 * The next pickup: the earliest-docked truck that still has room and can
 * reach bricks of its colour. `docked` must be in arrival order.
 */
export function nextCollection(cols, docked) {
  for (const truck of docked) {
    if (truck.load >= truck.cap) continue;
    const component = collectable(cols, truck.color);
    if (component.length) {
      const room = truck.cap - truck.load;
      const cells = component.length > room ? component.slice(0, room) : component;
      return { truck, cells, component };
    }
  }
  return null;
}

/** A truck sits on its head cell (x, y) and the cell directly behind it. */
export function truckCells(truck) {
  const d = DIRS[truck.dir];
  return [
    { x: truck.x, y: truck.y },
    { x: truck.x - d.x, y: truck.y - d.y },
  ];
}

/** First parked truck in front of `truck`, or null if its way out is clear. */
export function findBlocker(truck, parked) {
  const occupied = new Map();
  for (const other of parked) {
    if (other === truck) continue;
    for (const cell of truckCells(other)) occupied.set(cell.y * LOT.w + cell.x, other);
  }
  const d = DIRS[truck.dir];
  let x = truck.x + d.x;
  let y = truck.y + d.y;
  while (x >= 0 && y >= 0 && x < LOT.w && y < LOT.h) {
    const hit = occupied.get(y * LOT.w + x);
    if (hit) return hit;
    x += d.x;
    y += d.y;
  }
  return null;
}
