// Generates a range of levels and replays each one's planned solution with the
// real rules, to prove the generator only ships winnable levels.
//   node tools/check-levels.mjs [count]

import { generateLevel } from '../src/level.js';
import {
  SLOT_COUNT,
  LOT,
  DIRS,
  findBlocker,
  mulberry32,
  nextCollection,
  removeCells,
  truckCells,
} from '../src/logic.js';

const count = Number(process.argv[2] ?? 100);
const ARROWS = ['>', 'v', '<', '^'];

function replay(level) {
  const cols = level.board.map((col) => col.map((color) => ({ color })));
  const parked = level.trucks.map((t) => ({ ...t, load: 0 }));
  const docked = [];
  let peakSlots = 0;
  let waited = 0;

  for (const truck of [...parked]) {
    if (findBlocker(truck, parked)) return { ok: false, why: 'planned truck is blocked' };
    if (docked.length >= SLOT_COUNT) return { ok: false, why: 'no free slot' };
    parked.splice(parked.indexOf(truck), 1);
    docked.push(truck);
    peakSlots = Math.max(peakSlots, docked.length);
    let step;
    while ((step = nextCollection(cols, docked))) {
      removeCells(cols, step.cells);
      step.truck.load += step.cells.length;
      if (step.truck.load === step.truck.cap) docked.splice(docked.indexOf(step.truck), 1);
    }
    if (docked.includes(truck)) waited++;
  }
  if (cols.some((col) => col.length)) return { ok: false, why: 'bricks left over' };
  if (docked.length) return { ok: false, why: 'trucks left unfilled' };
  return { ok: true, peakSlots, waited };
}

/** Difficulty gauge: how often does pulling out random free trucks win? */
function randomWinRate(level, rng, plays = 40) {
  let wins = 0;
  for (let i = 0; i < plays; i++) {
    const cols = level.board.map((col) => col.map((color) => ({ color })));
    const parked = level.trucks.map((t) => ({ ...t, load: 0 }));
    const docked = [];
    while (docked.length < SLOT_COUNT && cols.some((col) => col.length)) {
      const free = parked.filter((t) => !findBlocker(t, parked));
      const truck = free[Math.floor(rng() * free.length)];
      parked.splice(parked.indexOf(truck), 1);
      docked.push(truck);
      let step;
      while ((step = nextCollection(cols, docked))) {
        removeCells(cols, step.cells);
        step.truck.load += step.cells.length;
        if (step.truck.load === step.truck.cap) docked.splice(docked.indexOf(step.truck), 1);
      }
    }
    if (cols.every((col) => col.length === 0)) wins++;
  }
  return wins / plays;
}

function drawLot(level) {
  const grid = Array.from({ length: LOT.h }, () => Array(LOT.w).fill(' .'));
  for (const truck of level.trucks) {
    const [head, tail] = truckCells(truck);
    grid[head.y][head.x] = ARROWS[truck.dir] + truck.color;
    grid[tail.y][tail.x] = (DIRS[truck.dir].x ? '-' : '|') + truck.color;
  }
  return grid.map((row) => row.join(' ')).join('\n');
}

const rng = mulberry32(1);
let failures = 0;
let slowest = 0;
const rows = [];
for (let n = 1; n <= count; n++) {
  const started = performance.now();
  const level = generateLevel(n);
  const ms = performance.now() - started;
  slowest = Math.max(slowest, ms);
  const result = replay(level);
  if (!result.ok) {
    failures++;
    console.log(`level ${n}: FAIL (${result.why})`);
    continue;
  }
  const freeAtStart = level.trucks.filter((t) => !findBlocker(t, level.trucks)).length;
  const randomWins = randomWinRate(level, rng);
  rows.push({ n, colors: level.colors, trucks: level.trucks.length, freeAtStart, randomWins, ...result, ms });
}

const avg = (key) => (rows.reduce((sum, row) => sum + row[key], 0) / rows.length).toFixed(1);
console.log(`${rows.length}/${count} levels verified winnable, ${failures} failed`);
console.log(
  `avg trucks ${avg('trucks')}, avg free at start ${avg('freeAtStart')}, ` +
    `avg trucks that had to wait ${avg('waited')}, avg peak slots ${avg('peakSlots')}, ` +
    `slowest generation ${slowest.toFixed(0)}ms`,
);
console.log('\nlevel  colours  trucks  free at start  random play wins');
for (const row of rows.slice(0, 10)) {
  console.log(
    `${String(row.n).padStart(5)}  ${String(row.colors).padStart(7)}  ${String(row.trucks).padStart(6)}  ` +
      `${String(row.freeAtStart).padStart(13)}  ${(row.randomWins * 100).toFixed(0).padStart(15)}%`,
  );
}
const late = rows.filter((row) => row.n >= 6);
if (late.length) {
  const rate = late.reduce((sum, row) => sum + row.randomWins, 0) / late.length;
  console.log(`levels 6+: random play wins ${(rate * 100).toFixed(0)}% on average`);
}
console.log('\nLevel 1 lot (arrow = truck front, digit = colour):');
console.log(drawLot(generateLevel(1)));
if (failures) process.exitCode = 1;
