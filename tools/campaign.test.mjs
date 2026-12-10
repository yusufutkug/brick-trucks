import assert from 'node:assert/strict';
import test from 'node:test';
import { generateLevel } from '../src/level.js';
import { BOARD, LOT, SLOT_COUNT, findBlocker, nextCollection, removeCells, truckCells } from '../src/logic.js';

// Letter IDs match the cabs in each authored yard. Keep every individual
// batch: the same tap can feed multiple waiting trucks as the picture falls.
function play(level) {
  const cols = level.board.map((col) => col.map((color) => ({ color })));
  const parked = level.trucks.map((t, i) => ({ ...t, id: String.fromCharCode(65 + i), load: 0 }));
  const docked = [];
  const moves = [];
  function send(id) {
    const truck = parked.find((t) => t.id === id);
    assert.ok(truck, `missing ${id}`);
    assert.equal(findBlocker(truck, parked), null, `exit blocked: ${id}`);
    assert.ok(docked.length < SLOT_COUNT, `no room for ${id}`);
    parked.splice(parked.indexOf(truck), 1);
    docked.push(truck);
    const move = { slots: docked.length, batches: [] };
    for (let step; (step = nextCollection(cols, docked));) {
      move.batches.push(step.truck.id + step.cells.length);
      removeCells(cols, step.cells);
      step.truck.load += step.cells.length;
      if (step.truck.load === step.truck.cap) docked.splice(docked.indexOf(step.truck), 1);
    }
    moves.push(move);
    return move.batches;
  }
  return { cols, parked, docked, moves, send };
}

for (const [i, peak] of [2, 3, 4, 4, 5].entries()) {
  test(`campaign ${i + 1}: full picture, legal parking and winning ${peak}-slot trace`, () => {
    const level = generateLevel(i + 1);
    assert.ok(level.title && level.hint);
    assert.equal(level.board.length, BOARD.cols);
    for (const col of level.board) {
      assert.equal(col.length, BOARD.rows);
      assert.ok(col.every((color) => Number.isInteger(color) && color >= 0 && color < level.colors));
    }
    const cells = new Set();
    for (const t of level.trucks) {
      assert.ok(Number.isInteger(t.cap) && t.cap > 0);
      for (const { x, y } of truckCells(t)) {
        assert.ok(x >= 0 && x < LOT.w && y >= 0 && y < LOT.h);
        const key = `${x},${y}`;
        assert.ok(!cells.has(key), `overlapping trucks at ${key}`);
        cells.add(key);
      }
    }
    const run = play(level);
    for (const { id } of [...run.parked]) run.send(id);
    assert.equal(Math.max(...run.moves.map((move) => move.slots)), peak);
    assert.equal(run.cols.flat().length, 0);
    assert.equal(run.docked.length, 0);
  });
}

test('İkiz İskele: forced red opening picks just the five-brick left pier', () => {
  const run = play(generateLevel(1));
  assert.deepEqual(run.parked.filter((t) => !findBlocker(t, run.parked)).map((t) => t.id), ['A']);
  const rightPier = run.cols.slice(7).map((col) => col.slice());
  assert.equal(rightPier.flat().filter((brick) => brick.color === 0).length, 7);
  assert.deepEqual(run.send('A'), ['A5']);
  assert.equal(run.cols.slice(0, 7).flat().filter((brick) => brick.color === 0).length, 0);
  assert.deepEqual(run.cols.slice(7), rightPier);
});

test('Çifte Yelken: removing the green wave fills the waiting hull truck', () => {
  const run = play(generateLevel(2));
  run.send('A');
  assert.deepEqual(run.send('B'), []);
  assert.deepEqual(run.send('C'), ['C15', 'B12']);
});

test('Kemerli Köprü and Fener Nöbeti: one dispatch feeds multiple earlier arrivals', () => {
  const bridge = play(generateLevel(3));
  // The same eight-space truck visits both banks in separate batches, then
  // waits for a later collapse to expose its eighth brick.
  assert.deepEqual(bridge.send('A'), ['A4', 'A3']);
  for (const id of 'BC') bridge.send(id);
  assert.deepEqual(bridge.send('D'), ['D9', 'B3', 'A1', 'C1', 'D2']);
  const light = play(generateLevel(4));
  for (const id of 'ABCDEF') light.send(id);
  assert.deepEqual(light.send('G'), ['G3', 'B3', 'E3', 'B3', 'E3', 'B1', 'G1']);
});

test('Kale Kapısı: the last slot can open the gate, or strand the whole yard', () => {
  const win = play(generateLevel(5));
  for (const id of 'ABCDEF') win.send(id);
  assert.equal(win.docked.length, SLOT_COUNT - 1);
  assert.deepEqual(win.send('G'), ['G10', 'D9']);
  const jam = play(generateLevel(5));
  // Four unproductive exits uncover a fifth; no orange truck has moved.
  for (const id of 'CDEFJ') assert.deepEqual(jam.send(id), []);
  assert.equal(jam.docked.length, SLOT_COUNT);
  assert.equal(jam.cols.flat().length, BOARD.cols * BOARD.rows);
});

test('campaign retries start fresh; endless and explicit configs still use the seeded generator', () => {
  const first = generateLevel(1);
  first.trucks[0].cap = 0;
  first.board[0].pop();
  assert.equal(generateLevel(1).trucks[0].cap, 5);
  assert.equal(generateLevel(1).board[0].length, BOARD.rows);
  const config = { colors: 4, regions: 17, minCap: 4, maxCap: 12, planSlots: 3 };
  for (const [number, options] of [[1, config], [6, undefined]]) {
    const level = generateLevel(number, options);
    assert.equal(level.title, undefined);
    assert.deepEqual(generateLevel(number, options), level);
    const run = play(level);
    for (const { id } of [...run.parked]) run.send(id);
    assert.equal(run.cols.flat().length, 0);
    assert.equal(run.docked.length, 0);
  }
});
