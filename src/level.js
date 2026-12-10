// The opening campaign is hand-designed. Endless and custom boards are
// generated from a known winning order:
//   1. paint a board of chunky colour regions,
//   2. play it forward to decide which trucks (colour + capacity) clear it,
//   3. park those trucks so that the winning order can actually drive out.

import {
  BOARD,
  LOT,
  DIRS,
  mulberry32,
  nextCollection,
  removeCells,
  truckCells,
} from './logic.js';
import { campaignLevel } from './campaign.js';

const MAX_ATTEMPTS = 500;

// Keep the generator's seeded presets; the endless run starts at preset six.
function levelConfig(n) {
  const step = Math.min(n, 6) - 1;
  return {
    colors: Math.min(8, 4 + step),
    regions: 14 + 4 * step,
    minCap: 4,
    maxCap: 12,
    // Slots the planned solution needs; the player gets one more as margin.
    planSlots: 4,
  };
}

function pickWeighted(rng, items, weight) {
  let total = 0;
  for (const item of items) total += weight(item);
  let roll = rng() * total;
  for (const item of items) {
    roll -= weight(item);
    if (roll <= 0) return item;
  }
  return items[items.length - 1];
}

/** board[c][r] = colour index, r = 0 is the bottom row. */
function makeBoard(rng, { colors, regions }) {
  const points = [];
  for (let i = 0; i < regions; i++) {
    points.push({ x: rng() * BOARD.cols, y: rng() * BOARD.rows, color: i % colors });
  }
  const board = [];
  for (let c = 0; c < BOARD.cols; c++) {
    const col = [];
    for (let r = 0; r < BOARD.rows; r++) {
      let best = points[0];
      let bestDist = Infinity;
      for (const p of points) {
        const dist = Math.hypot(p.x - c - 0.5, p.y - r - 0.5) + rng() * 0.6;
        if (dist < bestDist) {
          bestDist = dist;
          best = p;
        }
      }
      col.push(best.color);
    }
    board.push(col);
  }
  return board;
}

function countColors(cols) {
  const counts = new Map();
  for (const col of cols) {
    for (const brick of col) counts.set(brick.color, (counts.get(brick.color) ?? 0) + 1);
  }
  return counts;
}

/** Let the docked trucks collect until nothing more can be picked up. */
function settle(cols, docked) {
  let step;
  while ((step = nextCollection(cols, docked))) {
    removeCells(cols, step.cells);
    step.truck.load += step.cells.length;
    if (step.truck.load === step.truck.cap) docked.splice(docked.indexOf(step.truck), 1);
  }
}

/**
 * Plays the board forward and returns the trucks, in an order that wins, or
 * null if this board painted itself into a corner.
 */
function planTrucks(board, rng, { minCap, maxCap, planSlots }) {
  let cols = board.map((col) => col.map((color) => ({ color })));
  let docked = [];
  const plan = [];

  for (const count of countColors(cols).values()) {
    if (count < minCap) return null;
  }

  for (;;) {
    const left = countColors(cols);
    if (left.size === 0) return plan;

    // After settling, a colour touching the bottom has no truck waiting for
    // it, so all of its remaining bricks are still unassigned.
    const exposed = new Set(cols.filter((col) => col.length).map((col) => col[0].color));
    const options = [];
    for (const color of exposed) {
      const total = left.get(color);
      for (let cap = minCap; cap <= Math.min(maxCap, total); cap++) {
        const rest = total - cap;
        if (rest !== 0 && rest < minCap) continue; // would strand a too-small remainder
        const simCols = cols.map((col) => col.slice());
        const simDocked = docked.map((truck) => ({ ...truck }));
        const truck = { color, cap, load: 0 };
        simDocked.push(truck);
        settle(simCols, simDocked);
        // Always keep one planned slot free for a truck that fills at once.
        if (simDocked.length >= planSlots) continue;
        options.push({ color, cap, fills: truck.load === cap, cols: simCols, docked: simDocked });
      }
    }
    if (options.length === 0) return null;

    // Bigger trucks keep the lot from overflowing; trucks that have to wait
    // in a slot are what make the puzzle interesting.
    const choice = pickWeighted(rng, options, (o) => o.cap * (o.fills ? 1 : 2));
    plan.push({ color: choice.color, cap: choice.cap });
    cols = choice.cols;
    docked = choice.docked;
  }
}

/**
 * Parks the trucks in reverse exit order: each new truck must be able to
 * drive straight out past everything parked before it (which leaves later).
 */
function parkTrucks(plan, rng) {
  const occupied = new Uint8Array(LOT.w * LOT.h);
  const inLot = (x, y) => x >= 0 && y >= 0 && x < LOT.w && y < LOT.h;
  const exitLane = (spot) => {
    const d = DIRS[spot.dir];
    const lane = [];
    for (let x = spot.x + d.x, y = spot.y + d.y; inLot(x, y); x += d.x, y += d.y) {
      lane.push(y * LOT.w + x);
    }
    return lane;
  };
  const isFree = (spot) => exitLane(spot).every((cell) => !occupied[cell]);
  const parked = [];

  for (let i = plan.length - 1; i >= 0; i--) {
    const openLanes = parked.filter(isFree).map(exitLane);
    const options = [];
    for (let dir = 0; dir < DIRS.length; dir++) {
      for (let y = 0; y < LOT.h; y++) {
        for (let x = 0; x < LOT.w; x++) {
          const spot = { x, y, dir };
          const cells = truckCells(spot);
          if (!cells.every((c) => inLot(c.x, c.y) && !occupied[c.y * LOT.w + c.x])) continue;
          if (!isFree(spot)) continue;
          const own = cells.map((c) => c.y * LOT.w + c.x);
          // How many trucks that could currently drive out this one would trap.
          spot.traps = openLanes.filter((lane) => own.some((cell) => lane.includes(cell))).length;
          spot.laneLength = exitLane(spot).length;
          options.push(spot);
        }
      }
    }
    if (options.length === 0) return null;

    // Favour spots that trap other trucks, and avoid parking nose-to-the-edge
    // where nothing can ever trap this one; otherwise half the lot starts free.
    const spot = pickWeighted(
      rng,
      options,
      (o) => (1 + 200 * o.traps * o.traps) * (o.laneLength || 0.02),
    );
    for (const c of truckCells(spot)) occupied[c.y * LOT.w + c.x] = 1;
    parked.push({ ...plan[i], x: spot.x, y: spot.y, dir: spot.dir });
  }
  return parked.reverse();
}

/**
 * Returns { board, trucks, colors }, plus { title, hint } for the campaign.
 * `trucks` is listed in one winning order. A custom config always selects
 * the seeded generator, even if its level number is in the campaign.
 */
export function generateLevel(levelNumber, config) {
  if (config === undefined) {
    const level = campaignLevel(levelNumber);
    if (level) return level;
    config = levelConfig(levelNumber);
  }
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const rng = mulberry32(levelNumber * 100003 + attempt);
    const board = makeBoard(rng, config);
    const plan = planTrucks(board, rng, config);
    if (!plan) continue;
    const trucks = parkTrucks(plan, rng);
    if (!trucks) continue;
    return { board, trucks, colors: config.colors };
  }
  throw new Error(`Could not generate level ${levelNumber}`);
}
