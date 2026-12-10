import assert from 'node:assert/strict';
import test from 'node:test';
import { collectable, nextCollection, removeCells } from '../src/logic.js';
import { createGame, L, PICKUP_MARK, PICKUP_FLIGHT, tap, update } from '../src/game.js';

const columns = (colors) => colors.map((col) => col.map((color, vy) => ({ color, vy, vv: 0 })));
const truck = (color, cap) => ({ color, cap, load: 0 });

test('a remote bottom island, diagonal and buried match are not part of this pickup', () => {
  const cols = columns([[2, 2, 2], [1, 0, 3, 2], [2, 2], [], [2]]);
  const cells = collectable(cols, 2);
  assert.deepEqual(cells, [{ c: 0, r: 0 }, { c: 0, r: 1 }, { c: 0, r: 2 }]);
  assert.deepEqual(collectable(cols, 3), []);
  const first = truck(2, 12);
  assert.deepEqual(nextCollection(cols, [first]).cells, cells);
  removeCells(cols, cells);
  assert.deepEqual(nextCollection(cols, [first]).cells, [{ c: 2, r: 0 }, { c: 2, r: 1 }]);
});

test('a component can bridge over another colour, including two separate bottom contacts', () => {
  const cols = columns([[1, 1], [0, 1], [1, 1], [0], [1]]);
  assert.equal(collectable(cols, 1).length, 5);
  const partial = { ...truck(1, 8), load: 5 };
  const choice = nextCollection(cols, [truck(7, 1), partial, truck(1, 10)]);
  assert.equal(choice.truck, partial);
  assert.deepEqual(choice.cells, [{ c: 0, r: 0 }, { c: 0, r: 1 }, { c: 1, r: 1 }]);
  removeCells(cols, choice.cells);
  assert.equal(cols.flat().filter(b => b.color === 1).length, 3);
});

function advanceUntil(game, predicate, ticks = 1500) {
  for (let i = 0; i < ticks; i++) {
    if (predicate()) return;
    update(game, 1 / 60);
  }
  assert.fail(`Timed out in ${game.phase} / ${game.status}`);
}

test('group travels, lands, credits once, then gravity settles before the next group', () => {
  const game = createGame(1);
  game.cols = columns([[0, 0, 3], [1], [0, 0], [1], [0]]);
  const [a] = game.trucks;
  Object.assign(a, { state: 'docked', cap: 4, color: 0, slot: 0, arrival: 1 });
  game.slots[0] = a;
  update(game, 0.01);
  const first = game.pickup;
  assert.deepEqual(first.cells, [{ c: 0, r: 0 }, { c: 0, r: 1 }]);
  update(game, PICKUP_MARK);
  update(game, PICKUP_FLIGHT - 0.01);
  assert.equal(game.pickup, first);
  assert.equal(a.shown, 0);
  assert.equal(game.cols[0][0].vy, 2);
  assert.equal(game.cols[2].length, 2);
  advanceUntil(game, () => !game.pickup);
  assert.equal(game.phase, 'falling');
  assert.equal(a.shown, 2);
  assert.equal(game.slots[0], a);
  advanceUntil(game, () => !!game.pickup);
  assert.equal(game.cols[0][0].vy, 0);
  assert.deepEqual(game.pickup.cells, [{ c: 2, r: 0 }, { c: 2, r: 1 }]);
  assert.equal(game.chainLength, 2);
  advanceUntil(game, () => !game.pickup);
  assert.equal(a.shown, a.cap);
  assert.equal(a.state, 'leaving');
  assert.equal(game.slots[0], null);
  assert.equal(game.cols[4].length, 1);
});

test('five occupied slots do not lose during a pickup or a cascade that will free a slot', () => {
  const game = createGame(1);
  game.cols = columns([[2, 1, 7]]);
  game.trucks.slice(0, 5).forEach((t, i) => {
    Object.assign(t, { state: 'docked', slot: i, arrival: i + 1, color: [1, 2, 3, 4, 5][i], cap: i === 0 ? 1 : 8 });
    game.slots[i] = t;
  });
  advanceUntil(game, () => game.slots[0] === null || game.status !== 'playing');
  assert.equal(game.status, 'playing');
  assert.equal(game.landing.chain, 2, 'the collapse fed a previously blocked truck');
  assert.equal(game.trucks[0].shown, 1);
  assert.equal(game.slots[0], null);
});

test('independent groups for two ready trucks are not a cascade', () => {
  const game = createGame(1);
  game.cols = columns([[0], [1]]);
  game.trucks.slice(0, 2).forEach((t, i) => {
    Object.assign(t, { state: 'docked', slot: i, arrival: i + 1, color: i, cap: 1 });
    game.slots[i] = t;
  });
  advanceUntil(game, () => game.trucks[1].shown === 1);
  assert.equal(game.landing.chain, 1);
});

test('five blocked colours still lose after settling', () => {
  const game = createGame(1);
  game.cols = columns([[7]]);
  game.trucks.slice(0, 5).forEach((t, i) => {
    Object.assign(t, { state: 'docked', slot: i, color: i });
    game.slots[i] = t;
  });
  update(game, 0.01);
  assert.equal(game.status, 'lost');
});

test('actual input, flight and gravity can finish both authored and generated levels', () => {
  for (let level = 1; level <= 25; level++) {
    const game = createGame(level);
    for (const t of game.trucks) {
      tap(game, L.lotX + (t.x + 0.5) * L.lotCell, L.lotY + (t.y + 0.5) * L.lotCell);
      assert.equal(t.state, 'driving', `level ${level}, truck ${t.id}`);
      advanceUntil(game, () => t.state !== 'driving' && game.phase === 'idle'
        && !nextCollection(game.cols, game.trucks.filter(v => v.state === 'docked')));
    }
    advanceUntil(game, () => game.status !== 'playing');
    assert.equal(game.status, 'won');
    assert.ok(game.trucks.every(t => t.load === t.shown && t.shown === t.cap));
  }
});
