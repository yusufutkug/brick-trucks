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
const CELL = 36;
const LOT_CELL = 40;
const SLOT_W = 54;
const SLOT_H = 84;
const SLOT_GAP = 10;
const BOARD_TOP = 56;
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
const FLY_STAGGER = 0.045; // s between bricks leaving the board
const FLY_TIME = 0.3;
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
    cols,
    trucks,
    slots: Array(SLOT_COUNT).fill(null),
    flyers: [],
    phase: 'idle', // idle -> collecting -> falling -> idle
    phaseT: 0,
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

function updateFlyers(game, dt) {
  for (const flyer of game.flyers) {
    if (flyer.delay > 0) {
      flyer.delay -= dt;
      continue;
    }
    flyer.t += dt / FLY_TIME;
    if (flyer.t < 1) continue;
    const truck = flyer.truck;
    truck.shown++;
    if (truck.shown === truck.cap) {
      // Full: back out onto the road and drive off, freeing the slot.
      game.slots[truck.slot] = null;
      truck.state = 'leaving';
      truck.path = [
        { x: truck.px, y: L.roadY, reverse: true },
        { x: L.w + 80, y: L.roadY },
      ];
    }
  }
  game.flyers = game.flyers.filter((flyer) => flyer.t < 1);
}

function startNextCollection(game) {
  const docked = game.trucks
    .filter((t) => t.state === 'docked')
    .sort((a, b) => a.arrival - b.arrival);
  const step = nextCollection(game.cols, docked);

  if (!step) {
    if (game.flyers.length) return; // wait for bricks in the air to land
    if (game.cols.every((col) => col.length === 0)) {
      game.status = 'won';
    } else if (game.slots.every((t) => t && t.state === 'docked')) {
      // Every slot holds a truck that cannot reach its colour, and no new
      // truck can come in to change the board: nothing can ever fill.
      game.status = 'lost';
    }
    return;
  }

  step.cells.forEach(({ c, r }, i) => {
    game.flyers.push({
      color: step.truck.color,
      x: L.boardX + c * L.cell,
      y: L.boardBottom - (r + 1) * L.cell,
      delay: i * FLY_STAGGER,
      t: 0,
      truck: step.truck,
    });
  });
  removeCells(game.cols, step.cells);
  step.truck.load += step.cells.length;
  game.phase = 'collecting';
  game.phaseT = step.cells.length * FLY_STAGGER + 0.06;
}

function updateBoard(game, dt) {
  if (game.phase === 'idle') {
    startNextCollection(game);
  } else if (game.phase === 'collecting') {
    // Hold the bricks above in place until the collected ones have lifted off.
    game.phaseT -= dt;
    if (game.phaseT <= 0) game.phase = 'falling';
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
  updateFlyers(game, dt);
  game.slotShake = Math.max(0, game.slotShake - dt / SHAKE_TIME);
  if (game.status === 'playing') updateBoard(game, dt);
}
