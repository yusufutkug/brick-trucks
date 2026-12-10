// Running game state: turns taps into truck moves and plays the pickups out
// over time. Rules live in logic.js; this file only sequences and animates.

import {
  BOARD,
  LOT,
  SLOT_COUNT,
  DIRS,
  findBlocker,
  nextCollection,
  removeCells,
  truckCells,
} from './logic.js';
import { generateLevel } from './level.js';

// Everything is laid out in a fixed 540x960 portrait space; main.js scales it.
const VIEW_W = 540;
const VIEW_H = 960;
const CELL = 34;
const LOT_CELL = 40;
const SLOT_W = 54;
const SLOT_H = 84;
const SLOT_GAP = 10;
const BOARD_TOP = 82;
const BOARD_BOTTOM = BOARD_TOP + BOARD.rows * CELL;
const SLOT_Y = BOARD_BOTTOM + 16 + SLOT_H / 2;
const ROAD_Y = SLOT_Y + SLOT_H / 2 + 24;
const LOT_X = (VIEW_W - LOT.w * LOT_CELL) / 2;
const LOT_Y = ROAD_Y + 26;

export const L = {
  w: VIEW_W,
  h: VIEW_H,
  cell: CELL,
  boardX: (VIEW_W - BOARD.cols * CELL) / 2,
  boardTop: BOARD_TOP,
  boardBottom: BOARD_BOTTOM,
  slotW: SLOT_W,
  slotH: SLOT_H,
  slotY: SLOT_Y,
  slotX: (i) => (VIEW_W - SLOT_COUNT * SLOT_W - (SLOT_COUNT - 1) * SLOT_GAP) / 2 + SLOT_W / 2 + i * (SLOT_W + SLOT_GAP),
  roadY: ROAD_Y,
  lotCell: LOT_CELL,
  lotX: LOT_X,
  lotY: LOT_Y,
  // The road trucks take around the lot on their way up to the slots.
  ring: {
    left: LOT_X - 26,
    right: LOT_X + LOT.w * LOT_CELL + 26,
    top: ROAD_Y,
    bottom: LOT_Y + LOT.h * LOT_CELL + 24,
  },
};

const TRUCK_SPEED = 1100; // px/s
const TURN_RATE = 18;
// One clock for the whole connected shape, independent of how many bricks fly.
export const PICKUP_MARK = 0.22;
export const PICKUP_FLIGHT = 0.38;
export const LANDING_TIME = 0.45;
const GRAVITY = 70; // rows/s^2
const BUMP_TIME = 0.22;
const SHAKE_TIME = 0.35;

const dirAngle = (dir) => Math.atan2(DIRS[dir].y, DIRS[dir].x);

function lotCenter(truck) {
  const d = DIRS[truck.dir];
  return {
    x: L.lotX + (truck.x - d.x / 2 + 0.5) * L.lotCell,
    y: L.lotY + (truck.y - d.y / 2 + 0.5) * L.lotCell,
  };
}

export function createGame(levelNumber) {
  const level = generateLevel(levelNumber);
  // vy is the row a brick is drawn at; it trails the real row while falling.
  const cols = level.board.map((col) => col.map((color, r) => ({ color, vy: r, vv: 0 })));
  const trucks = level.trucks.map((spec, id) => {
    const truck = {
      id,
      ...spec,
      load: 0, // bricks claimed (rules)
      shown: 0, // bricks that have visibly landed
      state: 'lot', // lot -> driving -> docked -> leaving -> gone
      slot: -1,
      arrival: 0,
      path: [],
      bump: 0,
      flash: 0,
    };
    const p = lotCenter(truck);
    truck.px = p.x;
    truck.py = p.y;
    truck.angle = truck.heading = dirAngle(truck.dir);
    return truck;
  });
  return {
    levelNumber,
    title: level.title,
    hint: level.hint,
    cols,
    trucks,
    slots: Array(SLOT_COUNT).fill(null),
    pickup: null,
    landing: null,
    chainCandidates: new Set(),
    chainLength: 0,
    phase: 'idle', // idle -> collecting -> falling -> idle
    arrivals: 0,
    slotShake: 0,
    status: 'playing', // playing | won | lost
  };
}

function pathToSlot(truck, slot) {
  const { ring } = L;
  const d = DIRS[truck.dir];
  const path = [];
  if (d.x) {
    const side = d.x > 0 ? ring.right : ring.left;
    path.push({ x: side, y: truck.py }, { x: side, y: ring.top });
  } else if (d.y < 0) {
    path.push({ x: truck.px, y: ring.top });
  } else {
    const side = truck.px < L.w / 2 ? ring.left : ring.right;
    path.push({ x: truck.px, y: ring.bottom }, { x: side, y: ring.bottom }, { x: side, y: ring.top });
  }
  path.push({ x: L.slotX(slot), y: ring.top }, { x: L.slotX(slot), y: L.slotY });
  return path;
}

export function tap(game, x, y) {
  if (game.status !== 'playing') return;
  const cx = Math.floor((x - L.lotX) / L.lotCell);
  const cy = Math.floor((y - L.lotY) / L.lotCell);
  const parked = game.trucks.filter((t) => t.state === 'lot');
  const truck = parked.find((t) => truckCells(t).some((c) => c.x === cx && c.y === cy));
  if (!truck) return;

  const blocker = findBlocker(truck, parked);
  if (blocker) {
    truck.bump = 1;
    blocker.flash = 1;
    return;
  }
  const slot = game.slots.indexOf(null);
  if (slot < 0) {
    game.slotShake = 1;
    return;
  }
  game.slots[slot] = truck;
  truck.slot = slot;
  truck.state = 'driving';
  truck.path = pathToSlot(truck, slot);
}

/** Moves a truck along its path; returns true once the path is finished. */
function drive(truck, dt) {
  let budget = TRUCK_SPEED * dt;
  while (budget > 0 && truck.path.length) {
    const target = truck.path[0];
    const dx = target.x - truck.px;
    const dy = target.y - truck.py;
    const dist = Math.hypot(dx, dy);
    if (dist > 0.01) truck.heading = Math.atan2(dy, dx) + (target.reverse ? Math.PI : 0);
    if (dist <= budget) {
      truck.px = target.x;
      truck.py = target.y;
      truck.path.shift();
      budget -= dist;
    } else {
      truck.px += (dx / dist) * budget;
      truck.py += (dy / dist) * budget;
      budget = 0;
    }
  }
  return truck.path.length === 0;
}

function updateTrucks(game, dt) {
  for (const truck of game.trucks) {
    if (truck.state === 'driving' && drive(truck, dt)) {
      truck.state = 'docked';
      truck.arrival = ++game.arrivals;
    } else if (truck.state === 'leaving' && drive(truck, dt)) {
      truck.state = 'gone';
    }
    const turn = Math.atan2(Math.sin(truck.heading - truck.angle), Math.cos(truck.heading - truck.angle));
    truck.angle += turn * Math.min(1, dt * TURN_RATE);
    truck.bump = Math.max(0, truck.bump - dt / BUMP_TIME);
    truck.flash = Math.max(0, truck.flash - dt / BUMP_TIME);
  }
}

function landGroup(game) {
  const { cells, truck } = game.pickup;
  truck.shown += cells.length;
  game.landing = {
    x: truck.px, y: truck.py + 10, color: truck.color, count: cells.length,
    chain: game.chainLength, elapsed: 0,
  };
  if (truck.shown === truck.cap) {
    game.slots[truck.slot] = null;
    truck.state = 'leaving';
    truck.path = [
      { x: truck.px, y: L.roadY, reverse: true },
      { x: L.w + 80, y: L.roadY },
    ];
  }
  game.pickup = null;
  game.phase = 'falling';
}

function startNextCollection(game) {
  const docked = game.trucks
    .filter((t) => t.state === 'docked')
    .sort((a, b) => a.arrival - b.arrival);
  const step = nextCollection(game.cols, docked);

  if (!step) {
    game.chainCandidates.clear();
    game.chainLength = 0;
    if (game.cols.every((col) => col.length === 0)) {
      game.status = 'won';
    } else if (game.slots.every((t) => t && t.state === 'docked')) {
      // Every slot holds a truck that cannot reach its colour, and no new
      // truck can come in to change the board: nothing can ever fill.
      game.status = 'lost';
    }
    return;
  }

  game.chainLength = game.chainCandidates.has(step.truck) ? game.chainLength + 1 : 1;
  // Continue a chain for another group on this truck, or when this collapse
  // feeds a truck that was already waiting with no accessible colour.
  // An unrelated ready truck or a new arrival starts at one, even on rapid taps.
  const exposed = new Set(game.cols.filter(col => col.length).map(col => col[0].color));
  game.chainCandidates = new Set(docked.filter(t => t === step.truck || !exposed.has(t.color)));
  game.pickup = { ...step, elapsed: 0 };
  removeCells(game.cols, step.cells);
  step.truck.load += step.cells.length;
  game.phase = 'collecting';
}

function updateBoard(game, dt) {
  if (game.phase === 'idle') {
    startNextCollection(game);
  } else if (game.phase === 'collecting') {
    // No rescan, gravity, slot release or second pickup during this flight.
    game.pickup.elapsed += dt;
    if (game.pickup.elapsed >= PICKUP_MARK + PICKUP_FLIGHT) landGroup(game);
  } else {
    let falling = false;
    for (const col of game.cols) {
      col.forEach((brick, r) => {
        if (brick.vy <= r) return;
        brick.vv += GRAVITY * dt;
        brick.vy = Math.max(r, brick.vy - brick.vv * dt);
        if (brick.vy > r) falling = true;
        else brick.vv = 0;
      });
    }
    if (!falling) game.phase = 'idle';
  }
}

export function update(game, dt) {
  updateTrucks(game, dt);
  if (game.landing) {
    game.landing.elapsed += dt;
    if (game.landing.elapsed >= LANDING_TIME) game.landing = null;
  }
  game.slotShake = Math.max(0, game.slotShake - dt / SHAKE_TIME);
  if (game.status === 'playing') updateBoard(game, dt);
}
