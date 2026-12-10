import { createGame, update, tap, L } from './game.js';
import { render } from './render.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const levelLabel = document.getElementById('level');
const tacticLabel = document.getElementById('tactic');
const overlay = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlayText = document.getElementById('overlay-text');
const overlayButton = document.getElementById('overlay-button');

const SAVE_KEY = 'brick-trucks-level';
const OVERLAY_DELAY = 0.7; // let the last truck drive off before the result shows

let game;
let endedFor = 0;

// Progress is a nicety: the game is also opened straight from a file, where
// some browsers refuse storage access, and it must still run there.
function loadLevel() {
  try {
    const saved = Number(localStorage.getItem(SAVE_KEY));
    return Number.isSafeInteger(saved) && saved >= 1 ? saved : 1;
  } catch {
    return 1;
  }
}

function saveLevel(levelNumber) {
  try {
    localStorage.setItem(SAVE_KEY, String(levelNumber));
  } catch {
    // Not saved; the player just starts from level 1 next time.
  }
}

function start(levelNumber) {
  game = createGame(levelNumber);
  window.game = game; // handy for poking at the state from the console
  endedFor = 0;
  saveLevel(levelNumber);
  levelLabel.textContent = `Bölüm ${levelNumber}${game.title ? ` · ${game.title}` : ''}`;
  tacticLabel.textContent = game.hint ?? 'Önü açık bir kamyon seç; alttaki renk kümelerini takip et.';
  overlay.hidden = true;
}

function showResult() {
  const won = game.status === 'won';
  overlayTitle.textContent = won ? 'Tebrikler!' : 'Slotlar doldu';
  overlayText.textContent = won
    ? 'Bütün brickler toplandı.'
    : 'Slotlardaki hiçbir truck kendi rengine ulaşamıyor.';
  overlayButton.textContent = won ? 'Sonraki level' : 'Tekrar dene';
  overlay.hidden = false;
}

function resize() {
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  canvas.width = Math.round(rect.width * dpr);
  canvas.height = Math.round(rect.height * dpr);
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  update(game, dt);
  if (game.status !== 'playing' && overlay.hidden) {
    endedFor += dt;
    if (endedFor >= OVERLAY_DELAY) showResult();
  }
  ctx.setTransform(canvas.width / L.w, 0, 0, canvas.height / L.h, 0, 0);
  render(ctx, game);
  requestAnimationFrame(frame);
}

canvas.addEventListener('pointerdown', (event) => {
  const rect = canvas.getBoundingClientRect();
  tap(
    game,
    ((event.clientX - rect.left) / rect.width) * L.w,
    ((event.clientY - rect.top) / rect.height) * L.h,
  );
});
document.getElementById('restart').addEventListener('click', () => start(game.levelNumber));
document.getElementById('prev').addEventListener('click', () => start(Math.max(1, game.levelNumber - 1)));
document.getElementById('next').addEventListener('click', () => start(game.levelNumber + 1));
overlayButton.addEventListener('click', () => {
  start(game.status === 'won' ? game.levelNumber + 1 : game.levelNumber);
});
window.addEventListener('resize', resize);

start(loadLevel());
resize();
requestAnimationFrame(frame);
