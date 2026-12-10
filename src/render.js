import { BOARD, LOT, SLOT_COUNT, DIRS } from './logic.js';
import { L, PICKUP_MARK, PICKUP_FLIGHT, LANDING_TIME } from './game.js';

const PALETTE = [
  { base: '#e5484d', light: '#ff8b8f', dark: '#a8272d' },
  { base: '#3e7bfa', light: '#8db2ff', dark: '#2452bd' },
  { base: '#30b566', light: '#84e3a8', dark: '#1c7d44' },
  { base: '#f5c234', light: '#ffe48a', dark: '#b98a0e' },
  { base: '#9b5de5', light: '#cba8f7', dark: '#6c36b3' },
  { base: '#f58a3c', light: '#ffbd8a', dark: '#bd5f17' },
  { base: '#22c3d6', light: '#8be9f4', dark: '#118897' },
  { base: '#f06bb5', light: '#ffabd8', dark: '#b83d82' },
];

const TRUCK_LEN = L.lotCell * 2 - 8;
const TRUCK_WID = L.lotCell - 10;

function rounded(ctx, x, y, w, h, radius) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
}

function drawBrick(ctx, x, y, size, colorIndex) {
  const color = PALETTE[colorIndex];
  const inset = size * 0.04;
  const s = size - inset * 2;
  rounded(ctx, x + inset, y + inset, s, s, size * 0.16);
  ctx.fillStyle = color.dark;
  ctx.fill();
  rounded(ctx, x + inset, y + inset, s, s - size * 0.09, size * 0.16);
  ctx.fillStyle = color.base;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x + size / 2, y + size / 2 - size * 0.04, size * 0.2, 0, Math.PI * 2);
  ctx.fillStyle = color.light;
  ctx.fill();
}

function drawBoard(ctx, game) {
  const width = BOARD.cols * L.cell;
  const height = L.boardBottom - L.boardTop;
  rounded(ctx, L.boardX - 8, L.boardTop - 8, width + 16, height + 16, 14);
  ctx.fillStyle = '#141a2e';
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  ctx.rect(L.boardX, L.boardTop, width, height);
  ctx.clip();
  game.cols.forEach((col, c) => {
    for (const brick of col) {
      drawBrick(ctx, L.boardX + c * L.cell, L.boardBottom - (brick.vy + 1) * L.cell, L.cell, brick.color);
    }
  });
  ctx.restore();
}

function drawSlots(ctx, game) {
  const shake = Math.sin(game.slotShake * Math.PI * 5) * 5 * game.slotShake;
  ctx.lineWidth = 2;
  ctx.setLineDash([7, 6]);
  for (let i = 0; i < SLOT_COUNT; i++) {
    rounded(ctx, L.slotX(i) - L.slotW / 2 + shake, L.slotY - L.slotH / 2, L.slotW, L.slotH, 12);
    ctx.fillStyle = game.slotShake ? 'rgba(229, 72, 77, 0.22)' : 'rgba(255, 255, 255, 0.05)';
    ctx.fill();
    ctx.strokeStyle = game.slotShake ? '#e5484d' : 'rgba(255, 255, 255, 0.28)';
    ctx.stroke();
  }
  ctx.setLineDash([]);
}

function drawLot(ctx) {
  const { ring } = L;
  // Road around the lot.
  rounded(ctx, ring.left - 18, ring.top - 18, ring.right - ring.left + 36, ring.bottom - ring.top + 36, 22);
  ctx.fillStyle = '#232a42';
  ctx.fill();
  ctx.fillRect(ring.right, ring.top - 18, L.w - ring.right, 36); // way out for full trucks

  rounded(ctx, L.lotX - 6, L.lotY - 6, LOT.w * L.lotCell + 12, LOT.h * L.lotCell + 12, 12);
  ctx.fillStyle = '#141a2e';
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.07)';
  for (let y = 0; y < LOT.h; y++) {
    for (let x = 0; x < LOT.w; x++) {
      rounded(ctx, L.lotX + x * L.lotCell + 3, L.lotY + y * L.lotCell + 3, L.lotCell - 6, L.lotCell - 6, 6);
      ctx.fill();
    }
  }
}

function drawTruck(ctx, truck) {
  const color = PALETTE[truck.color];
  const d = DIRS[truck.dir];
  const nudge = Math.sin(truck.bump * Math.PI) * 9;
  const x = truck.px + (truck.state === 'lot' ? d.x * nudge : 0);
  const y = truck.py + (truck.state === 'lot' ? d.y * nudge : 0);
  const half = TRUCK_LEN / 2;
  const wide = TRUCK_WID / 2;

  // Local space: the truck points along +x.
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(truck.angle);

  ctx.fillStyle = '#0b0e18';
  for (const wheelX of [-half + 10, half - 26]) {
    rounded(ctx, wheelX, -wide - 3, 16, TRUCK_WID + 6, 4);
    ctx.fill();
  }

  // Cargo bed: a dark hold that fills up from the back as bricks land.
  const bedLen = TRUCK_LEN * 0.68;
  rounded(ctx, -half, -wide, bedLen, TRUCK_WID, 7);
  ctx.fillStyle = color.base;
  ctx.fill();
  const holdLen = bedLen - 8;
  rounded(ctx, -half + 4, -wide + 4, holdLen, TRUCK_WID - 8, 4);
  ctx.fillStyle = color.dark;
  ctx.fill();
  if (truck.shown > 0) {
    rounded(ctx, -half + 4, -wide + 4, holdLen * (truck.shown / truck.cap), TRUCK_WID - 8, 4);
    ctx.fillStyle = color.light;
    ctx.fill();
  }

  // Cab with an arrow on the roof showing which way the truck drives.
  const cabX = -half + bedLen + 2;
  const cabLen = TRUCK_LEN - bedLen - 2;
  rounded(ctx, cabX, -wide + 1, cabLen, TRUCK_WID - 2, 8);
  ctx.fillStyle = color.light;
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(cabX + cabLen - 6, 0);
  ctx.lineTo(cabX + 6, -8);
  ctx.lineTo(cabX + 6, 8);
  ctx.closePath();
  ctx.fillStyle = 'rgba(11, 14, 24, 0.75)';
  ctx.fill();

  if (truck.flash > 0) {
    rounded(ctx, -half, -wide, TRUCK_LEN, TRUCK_WID, 8);
    ctx.fillStyle = `rgba(255, 255, 255, ${0.6 * truck.flash})`;
    ctx.fill();
  }
  ctx.restore();

  // Bricks still needed, drawn upright over the hold.
  const holdOffset = -half + 4 + holdLen / 2;
  const tx = x + Math.cos(truck.angle) * holdOffset;
  const ty = y + Math.sin(truck.angle) * holdOffset;
  ctx.font = '800 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 4;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(11, 14, 24, 0.85)';
  ctx.fillStyle = '#ffffff';
  const label = String(truck.cap - truck.shown);
  ctx.strokeText(label, tx, ty + 1);
  ctx.fillText(label, tx, ty + 1);
}

// Cache the silhouette for the lifetime of a pickup. Only outside edges glow;
// internal borders stay brick-sized so both the shape and the quantity read.
const shapes = new WeakMap();
function pickupShape(cells) {
  if (shapes.has(cells)) return shapes.get(cells);
  const occupied = new Set(cells.map(({ c, r }) => `${c},${r}`));
  const outline = new Path2D();
  const tiles = [];
  let cx = 0, cy = 0;
  const s = L.cell;
  const edge = (x, y, x2, y2) => { outline.moveTo(x, y); outline.lineTo(x2, y2); };
  for (const { c, r } of cells) {
    const x = L.boardX + c * s;
    const y = L.boardBottom - (r + 1) * s;
    tiles.push({ x, y });
    cx += x + s / 2;
    cy += y + s / 2;
    if (!occupied.has(`${c - 1},${r}`)) edge(x, y, x, y + s);
    if (!occupied.has(`${c + 1},${r}`)) edge(x + s, y, x + s, y + s);
    if (!occupied.has(`${c},${r + 1}`)) edge(x, y, x + s, y);
    if (!occupied.has(`${c},${r - 1}`)) edge(x, y + s, x + s, y + s);
  }
  const shape = { tiles, outline, cx: cx / cells.length, cy: cy / cells.length };
  shapes.set(cells, shape);
  return shape;
}

function drawPickup(ctx, { cells, component, truck, elapsed }) {
  const { tiles, outline, cx, cy } = pickupShape(cells);
  const color = PALETTE[truck.color];
  const hold = Math.min(1, elapsed / PICKUP_MARK);
  const t = Math.max(0, Math.min(1, (elapsed - PICKUP_MARK) / PICKUP_FLIGHT));
  const ease = t * t * (3 - 2 * t);
  const pulse = Math.sin(Math.PI * hold);
  const scale = 1 + 0.025 * pulse - 0.92 * ease;
  const x = cx + (truck.px - cx) * ease;
  const y = cy + (truck.py + 10 - cy) * ease - Math.sin(Math.PI * t) * 34;

  ctx.save();
  // Briefly isolate this island and mark the destination before it moves.
  ctx.fillStyle = `rgba(9,14,30,${0.17 * (1 - ease)})`;
  ctx.fillRect(L.boardX, L.boardTop, BOARD.cols * L.cell, BOARD.rows * L.cell);
  if (component !== cells && t < 0.4) {
    // A soft edge shows the whole island; only the bright, capacity-sized
    // piece lifts off. Bricks that didn't fit remain fixed on the board.
    ctx.save();
    ctx.globalAlpha = 0.6 * (1 - t / 0.4);
    ctx.strokeStyle = color.light;
    ctx.lineWidth = 2;
    ctx.stroke(pickupShape(component).outline);
    ctx.restore();
  }
  rounded(ctx, truck.px - L.slotW / 2, L.slotY - L.slotH / 2, L.slotW, L.slotH, 12);
  ctx.strokeStyle = color.light;
  ctx.lineWidth = 2 + 2 * pulse;
  ctx.stroke();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.translate(-cx, -cy);
  for (const tile of tiles) drawBrick(ctx, tile.x, tile.y, L.cell, truck.color);
  ctx.strokeStyle = color.base;
  ctx.lineCap = 'round';
  ctx.lineWidth = 6;
  ctx.stroke(outline);
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 2 + 1.5 * pulse;
  ctx.stroke(outline);
  ctx.restore();
}

function drawLanding(ctx, hit) {
  const p = hit.elapsed / LANDING_TIME;
  const color = PALETTE[hit.color];
  const label = hit.chain > 1 ? `+${hit.count} · ZİNCİR ×${hit.chain}` : `+${hit.count}`;
  ctx.save();
  ctx.globalAlpha = Math.min(1, 3 * (1 - p));
  ctx.beginPath();
  ctx.arc(hit.x, hit.y, 9 + 25 * p, 0, Math.PI * 2);
  ctx.lineWidth = 3 * (1 - p) + 1;
  ctx.strokeStyle = color.light;
  ctx.stroke();
  ctx.font = '800 18px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const w = ctx.measureText(label).width + 16;
  const y = hit.y - 34 - 16 * p;
  rounded(ctx, hit.x - w / 2, y - 12, w, 24, 10);
  ctx.fillStyle = '#141a2e';
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.fillText(label, hit.x, y);
  ctx.restore();
}

export function render(ctx, game) {
  const sky = ctx.createLinearGradient(0, 0, 0, L.h);
  sky.addColorStop(0, '#222b4a');
  sky.addColorStop(1, '#1a2038');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, L.w, L.h);

  drawLot(ctx);
  drawSlots(ctx, game);
  drawBoard(ctx, game);

  // Parked and docked trucks first, so moving ones pass over them.
  const order = { lot: 0, docked: 0, driving: 1, leaving: 1 };
  const visible = game.trucks.filter((t) => t.state !== 'gone');
  visible.sort((a, b) => order[a.state] - order[b.state]);
  for (const truck of visible) drawTruck(ctx, truck);
  if (game.pickup) drawPickup(ctx, game.pickup);
  if (game.landing) drawLanding(ctx, game.landing);
}
