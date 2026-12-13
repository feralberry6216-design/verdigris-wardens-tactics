// Verdigris Wardens — canvas rendering: hand-drawn terrain, distinct unit
// silhouettes per class, range overlays that never hide the board, and the
// battle effects (projectiles, floating numbers, petals, spore bursts).

import { COLS, ROWS, CLASSES, FOES } from './data.js';
import { tileAt, unitAt } from './engine.js';

export const TILE = 70;
export const BOARD_W = COLS * TILE;
export const BOARD_H = ROWS * TILE;

// Stable per-tile pseudo-random so texture does not shimmer between frames.
function tileRand(x, y, salt = 0) {
  let h = (x * 374761393 + y * 668265263 + salt * 2246822519) >>> 0;
  h = Math.imul(h ^ (h >> 13), 1274126177);
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

const TERRAIN_FILL = {
  '.': ['#7fae5c', '#74a354'], 'f': ['#5d9450', '#548a47'],
  'H': ['#c8a86a', '#bd9c5c'], '~': ['#3d7ea6', '#357293'],
  '#': ['#3e6b34', '#375f2e'], '+': ['#a8c46a', '#9cb85f'],
  'm': ['#6d7a52', '#63704a'], 'r': ['#7c9a58', '#719050'],
  '=': ['#3d7ea6', '#357293'],
};

function drawTerrainTile(ctx, battle, x, y, time) {
  const ch = tileAt(battle, x, y);
  const px = x * TILE, py = y * TILE;
  const fills = TERRAIN_FILL[ch] || TERRAIN_FILL['.'];
  ctx.fillStyle = fills[(x + y) % 2];
  ctx.fillRect(px, py, TILE, TILE);
  // Moss speckle and grass tufts so open lawn never reads as flat colour.
  ctx.fillStyle = 'rgba(255,255,240,0.10)';
  for (let i = 0; i < 5; i++) {
    const sx = px + 6 + tileRand(x, y, i) * (TILE - 12);
    const sy = py + 6 + tileRand(x, y, i + 9) * (TILE - 12);
    ctx.beginPath(); ctx.arc(sx, sy, 1.6, 0, 7); ctx.fill();
  }
  if (ch === '.' || ch === 'f' || ch === '+') {
    ctx.strokeStyle = 'rgba(46,94,44,0.5)'; ctx.lineWidth = 1.7; ctx.lineCap = 'round';
    for (let i = 0; i < 7; i++) {
      const gx = px + 7 + tileRand(x, y, i + 120) * (TILE - 14);
      const gy = py + 12 + tileRand(x, y, i + 140) * (TILE - 18);
      ctx.beginPath(); ctx.moveTo(gx, gy);
      ctx.quadraticCurveTo(gx + 2, gy - 6, gx + (i % 2 ? 5 : -4), gy - 9);
      ctx.stroke();
    }
    if (tileRand(x, y, 160) > 0.72) {
      ctx.fillStyle = 'rgba(190,196,180,0.8)';
      ctx.beginPath();
      ctx.ellipse(px + 14 + tileRand(x, y, 161) * 42, py + 16 + tileRand(x, y, 162) * 40, 5, 3.6, 0.4, 0, 7);
      ctx.fill();
    }
  }
  if (ch === 'f') drawFerns(ctx, px, py, x, y, time);
  else if (ch === 'H') drawTerrace(ctx, px, py);
  else if (ch === '~') drawWater(ctx, px, py, x, y, time);
  else if (ch === '#') drawHedge(ctx, px, py, x, y);
  else if (ch === '+') drawSunwell(ctx, px, py, time);
  else if (ch === 'm') drawOil(ctx, px, py, x, y, time);
  else if (ch === 'r') drawRoots(ctx, px, py, x, y);
  else if (ch === '=') drawBridge(ctx, px, py, time);
  else if (tileRand(x, y, 31) > 0.82) drawFlower(ctx, px + 14 + tileRand(x, y, 32) * 42, py + 14 + tileRand(x, y, 33) * 42, x + y);
  ctx.strokeStyle = 'rgba(38,64,34,0.28)';
  ctx.lineWidth = 1;
  ctx.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
}

function drawFerns(ctx, px, py, x, y, time) {
  ctx.strokeStyle = '#2f6b3a'; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
  for (let i = 0; i < 6; i++) {
    const bx = px + 10 + tileRand(x, y, i + 40) * 50;
    const by = py + TILE - 8 - tileRand(x, y, i + 50) * 14;
    const sway = Math.sin(time / 900 + i + x) * 2;
    ctx.beginPath(); ctx.moveTo(bx, by);
    ctx.quadraticCurveTo(bx + sway, by - 18, bx + (i % 2 ? 11 : -11) + sway, by - 27);
    ctx.stroke();
    ctx.strokeStyle = i % 2 ? '#3c7f47' : '#2f6b3a';
  }
}

function drawTerrace(ctx, px, py) {
  ctx.fillStyle = 'rgba(120,84,32,0.35)';
  ctx.fillRect(px, py + TILE - 9, TILE, 9);
  ctx.strokeStyle = 'rgba(110,76,28,0.55)'; ctx.lineWidth = 1.6;
  for (let i = 1; i < 4; i++) {
    ctx.beginPath(); ctx.moveTo(px + i * TILE / 4, py + 4); ctx.lineTo(px + i * TILE / 4, py + TILE - 9); ctx.stroke();
  }
  ctx.strokeStyle = '#8a6428'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(px + 3, py + 5); ctx.lineTo(px + TILE - 3, py + 5); ctx.stroke();
  // Rivets.
  ctx.fillStyle = '#7a5a22';
  for (const [rx, ry] of [[9, 12], [TILE - 9, 12], [9, TILE - 16], [TILE - 9, TILE - 16]]) {
    ctx.beginPath(); ctx.arc(px + rx, py + ry, 2.4, 0, 7); ctx.fill();
  }
  // Up-chevrons so "high ground" reads at a glance.
  ctx.strokeStyle = 'rgba(255,240,200,0.85)'; ctx.lineWidth = 2.6; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(px + TILE / 2 - 8, py + 24); ctx.lineTo(px + TILE / 2, py + 16); ctx.lineTo(px + TILE / 2 + 8, py + 24);
  ctx.stroke();
}

function drawWater(ctx, px, py, x, y, time) {
  ctx.strokeStyle = 'rgba(210,240,255,0.55)'; ctx.lineWidth = 2; ctx.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    const wy = py + 16 + i * 19 + Math.sin(time / 600 + x + i * 2) * 2;
    ctx.beginPath();
    ctx.moveTo(px + 8, wy);
    ctx.quadraticCurveTo(px + TILE / 2, wy - 6, px + TILE - 8, wy);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fillRect(px, py, TILE, 5);
}

function drawHedge(ctx, px, py, x, y) {
  ctx.fillStyle = '#2e5527';
  rr(ctx, px + 3, py + 5, TILE - 6, TILE - 8, 13); ctx.fill();
  for (let i = 0; i < 9; i++) {
    const cx = px + 11 + tileRand(x, y, i + 60) * 48;
    const cy = py + 12 + tileRand(x, y, i + 70) * 44;
    ctx.fillStyle = i % 3 ? '#3d6f33' : '#4c8440';
    ctx.beginPath(); ctx.arc(cx, cy, 8 + tileRand(x, y, i + 80) * 6, 0, 7); ctx.fill();
  }
  ctx.fillStyle = '#e8b4c8';
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.arc(px + 14 + tileRand(x, y, i + 90) * 42, py + 14 + tileRand(x, y, i + 95) * 40, 2.6, 0, 7);
    ctx.fill();
  }
}

function drawSunwell(ctx, px, py, time) {
  const cx = px + TILE / 2, cy = py + TILE / 2;
  const pulse = 1 + Math.sin(time / 450) * 0.07;
  ctx.fillStyle = '#8a6428';
  ctx.beginPath(); ctx.arc(cx, cy, 21 * pulse, 0, 7); ctx.fill();
  ctx.fillStyle = '#f6d97b';
  ctx.beginPath(); ctx.arc(cx, cy, 17 * pulse, 0, 7); ctx.fill();
  ctx.fillStyle = '#fff3c4';
  ctx.beginPath(); ctx.arc(cx, cy, 10 * pulse, 0, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(246,217,123,0.9)'; ctx.lineWidth = 2.6; ctx.lineCap = 'round';
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4 + time / 2600;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 24, cy + Math.sin(a) * 24);
    ctx.lineTo(cx + Math.cos(a) * 30, cy + Math.sin(a) * 30);
    ctx.stroke();
  }
  ctx.fillStyle = '#8a6428';
  ctx.font = 'bold 17px Georgia, serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('+', cx, cy + 1);
}

function drawOil(ctx, px, py, x, y, time) {
  ctx.fillStyle = 'rgba(28,30,38,0.78)';
  ctx.beginPath();
  ctx.ellipse(px + TILE / 2, py + TILE / 2 + 4, 27, 19, tileRand(x, y, 5), 0, 7);
  ctx.fill();
  const sheen = 0.25 + 0.18 * Math.sin(time / 700 + x * 2 + y);
  ctx.fillStyle = 'rgba(150,120,255,' + sheen + ')';
  ctx.beginPath(); ctx.ellipse(px + TILE / 2 - 8, py + TILE / 2 - 3, 15, 7, -0.5, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(120,220,255,' + sheen * 0.8 + ')';
  ctx.beginPath(); ctx.ellipse(px + TILE / 2 + 11, py + TILE / 2 + 8, 10, 5, -0.4, 0, 7); ctx.fill();
}

function drawRoots(ctx, px, py, x, y) {
  ctx.strokeStyle = '#5d4630'; ctx.lineCap = 'round';
  for (let i = 0; i < 4; i++) {
    ctx.lineWidth = 5 - i * 0.7;
    const y0 = py + 12 + i * 15;
    ctx.beginPath(); ctx.moveTo(px + 2, y0);
    ctx.bezierCurveTo(px + 22, y0 - 9 + tileRand(x, y, i) * 16, px + 46, y0 + 9 - tileRand(x, y, i + 3) * 16, px + TILE - 2, y0 + 3);
    ctx.stroke();
  }
  ctx.strokeStyle = '#7a5c3e'; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(px + 6, py + 16); ctx.quadraticCurveTo(px + TILE / 2, py + 4, px + TILE - 8, py + 20); ctx.stroke();
}

function drawBridge(ctx, px, py, time) {
  drawWater(ctx, px, py, px / TILE, py / TILE, time);
  ctx.fillStyle = '#a67f35';
  ctx.fillRect(px, py + 13, TILE, TILE - 26);
  ctx.fillStyle = '#c8a86a';
  for (let i = 0; i < 4; i++) ctx.fillRect(px + 3 + i * 17, py + 15, 13, TILE - 30);
  ctx.strokeStyle = '#6d5222'; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(px, py + 13); ctx.lineTo(px + TILE, py + 13); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(px, py + TILE - 13); ctx.lineTo(px + TILE, py + TILE - 13); ctx.stroke();
  ctx.fillStyle = '#6d5222';
  for (const rx of [8, TILE - 8]) for (const ry of [19, TILE - 19]) {
    ctx.beginPath(); ctx.arc(px + rx, py + ry, 2.4, 0, 7); ctx.fill();
  }
}

function drawFlower(ctx, cx, cy, salt) {
  const colors = ['#f2a7c3', '#ffd166', '#c3a6f2', '#ffffff'];
  ctx.fillStyle = colors[salt % colors.length];
  for (let i = 0; i < 5; i++) {
    const a = i * Math.PI * 2 / 5;
    ctx.beginPath(); ctx.arc(cx + Math.cos(a) * 4, cy + Math.sin(a) * 4, 3.2, 0, 7); ctx.fill();
  }
  ctx.fillStyle = '#e8a13a';
  ctx.beginPath(); ctx.arc(cx, cy, 2.6, 0, 7); ctx.fill();
}

// ---- Unit silhouettes ------------------------------------------------------
// Each class/kind gets a recognisable shape, drawn facing `face` (+1 right).
export function drawUnitGlyph(ctx, unit, cx, cy, size, time = 0) {
  const spec = unit.side === 'player' ? CLASSES[unit.kind] : FOES[unit.kind];
  const s = size / 46; // design space is 46px tall
  const bob = Math.sin(time / 520 + unit.id * 1.7) * 1.6 * s;
  ctx.save();
  ctx.translate(cx, cy + bob);
  ctx.scale(unit.face * s, s);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const C = spec.color, T = spec.trim;
  const dark = 'rgba(20,26,22,0.85)';

  const body = (w, h, color) => {
    ctx.fillStyle = color; ctx.strokeStyle = dark; ctx.lineWidth = 2;
    rr(ctx, -w / 2, -h / 2, w, h, Math.min(9, w / 2.6)); ctx.fill(); ctx.stroke();
  };
  const head = (r, color, dy = -19) => {
    ctx.fillStyle = color; ctx.strokeStyle = dark; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, dy, r, 0, 7); ctx.fill(); ctx.stroke();
  };
  const eyes = (dy = -19, gap = 4, color = '#1c2420') => {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(gap, dy, 1.9, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(-gap + 2, dy, 1.6, 0, 7); ctx.fill();
  };

  switch (unit.kind) {
    case 'warden': {
      ctx.strokeStyle = '#cfd8dc'; ctx.lineWidth = 3.4; // blade
      ctx.beginPath(); ctx.moveTo(13, 2); ctx.lineTo(24, -14); ctx.stroke();
      body(24, 30, C);
      ctx.fillStyle = T; ctx.fillRect(-12, 2, 24, 4); // belt
      ctx.fillStyle = '#9fb6ad'; ctx.strokeStyle = dark; ctx.lineWidth = 2; // shield
      ctx.beginPath(); ctx.moveTo(-17, -12); ctx.lineTo(-6, -12); ctx.lineTo(-6, 4);
      ctx.quadraticCurveTo(-11.5, 13, -17, 4); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = T; ctx.beginPath(); ctx.arc(-11.5, -3, 3.4, 0, 7); ctx.fill();
      head(9.5, '#e8c39a');
      ctx.fillStyle = '#5b7a72'; // helm + plume
      ctx.beginPath(); ctx.arc(0, -21, 10, Math.PI, 0); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = '#e4572e'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(-2, -30); ctx.quadraticCurveTo(-12, -34, -16, -26); ctx.stroke();
      eyes(-19);
      break;
    }
    case 'lancer': {
      ctx.strokeStyle = '#8a6428'; ctx.lineWidth = 3; // long spear
      ctx.beginPath(); ctx.moveTo(-14, 16); ctx.lineTo(26, -22); ctx.stroke();
      ctx.fillStyle = '#e8eef2'; ctx.strokeStyle = dark; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(26, -22); ctx.lineTo(33, -28); ctx.lineTo(29, -17); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#e4572e'; // pennant
      ctx.beginPath(); ctx.moveTo(19, -15); ctx.lineTo(6, -11); ctx.lineTo(19, -6); ctx.closePath(); ctx.fill();
      body(21, 30, C);
      ctx.fillStyle = T; ctx.beginPath(); ctx.moveTo(-10, -14); ctx.lineTo(10, -14); ctx.lineTo(0, 2); ctx.closePath(); ctx.fill();
      head(9, '#d9a06b');
      ctx.fillStyle = '#7a4a21'; // cap
      ctx.beginPath(); ctx.arc(0, -21, 9.5, Math.PI, 0); ctx.fill(); ctx.stroke();
      ctx.fillRect(4, -22, 11, 3.4);
      eyes(-19);
      break;
    }
    case 'arbalist': {
      body(21, 29, C);
      ctx.fillStyle = '#4a3566'; // hood
      ctx.beginPath(); ctx.moveTo(-11, -8); ctx.quadraticCurveTo(0, -34, 12, -10);
      ctx.quadraticCurveTo(0, -16, -11, -8); ctx.closePath(); ctx.fill(); ctx.stroke();
      head(8, '#e8c39a', -17);
      eyes(-17);
      ctx.strokeStyle = '#6d4c2f'; ctx.lineWidth = 3.2; // crossbow
      ctx.beginPath(); ctx.moveTo(4, 4); ctx.lineTo(24, -2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(21, -13); ctx.quadraticCurveTo(27, -2, 21, 9); ctx.stroke();
      ctx.strokeStyle = '#e8eef2'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(21, -13); ctx.lineTo(13, -2); ctx.lineTo(21, 9); ctx.stroke();
      ctx.fillStyle = T; ctx.beginPath(); ctx.arc(-8, 8, 4, 0, 7); ctx.fill(); // seed pouch
      break;
    }
    case 'tinker': {
      ctx.fillStyle = '#8a6428'; ctx.strokeStyle = dark; ctx.lineWidth = 2; // gear pack
      rr(ctx, -19, -14, 11, 24, 4); ctx.fill(); ctx.stroke();
      drawGear(ctx, -13.5, -6, 6.5, time / 900, '#d9b45b');
      body(22, 29, C);
      ctx.fillStyle = '#5d4a12'; ctx.fillRect(-11, 4, 22, 4);
      head(9.5, '#c98d5f');
      ctx.strokeStyle = '#3a3a3a'; ctx.lineWidth = 2.2; // goggles
      ctx.beginPath(); ctx.arc(4.5, -20, 4.6, 0, 7); ctx.stroke();
      ctx.beginPath(); ctx.arc(-4.5, -20, 4.6, 0, 7); ctx.stroke();
      ctx.fillStyle = 'rgba(160,220,255,0.75)';
      ctx.beginPath(); ctx.arc(4.5, -20, 3.6, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.arc(-4.5, -20, 3.6, 0, 7); ctx.fill();
      ctx.strokeStyle = '#b8c4cc'; ctx.lineWidth = 3.6; // wrench
      ctx.beginPath(); ctx.moveTo(11, 10); ctx.lineTo(21, -4); ctx.stroke();
      ctx.beginPath(); ctx.arc(22, -6, 4.6, 0.6, 5.4); ctx.stroke();
      break;
    }
    case 'zephyr': {
      const flap = Math.sin(time / 190 + unit.id) * 6;
      ctx.fillStyle = 'rgba(190,230,255,0.92)'; ctx.strokeStyle = dark; ctx.lineWidth = 1.8;
      for (const dir of [-1, 1]) { // wings
        ctx.beginPath();
        ctx.moveTo(dir * 5, -10);
        ctx.quadraticCurveTo(dir * 26, -24 - flap, dir * 30, -6 - flap);
        ctx.quadraticCurveTo(dir * 18, -8, dir * 8, 0);
        ctx.closePath(); ctx.fill(); ctx.stroke();
      }
      body(19, 27, C);
      ctx.fillStyle = T; ctx.beginPath(); ctx.moveTo(-9, -12); ctx.lineTo(9, -12); ctx.lineTo(0, 4); ctx.closePath(); ctx.fill();
      head(8.6, '#f0c8a0');
      ctx.strokeStyle = '#2b6ea3'; ctx.lineWidth = 3.4; // crest feathers
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath(); ctx.moveTo(i * 4, -26); ctx.quadraticCurveTo(i * 7, -34, i * 10, -31); ctx.stroke();
      }
      eyes(-19);
      ctx.fillStyle = '#e4572e'; // gust fan
      ctx.beginPath(); ctx.moveTo(10, 6); ctx.lineTo(24, -4); ctx.lineTo(25, 9); ctx.closePath(); ctx.fill(); ctx.stroke();
      break;
    }
    case 'mite': {
      ctx.strokeStyle = '#5d2418'; ctx.lineWidth = 2.6; // legs
      for (let i = 0; i < 3; i++) {
        const lx = -9 + i * 9, wig = Math.sin(time / 140 + i * 2 + unit.id) * 2;
        ctx.beginPath(); ctx.moveTo(lx, 8); ctx.lineTo(lx - 5, 18 + wig); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(lx, 8); ctx.lineTo(lx + 6, 18 - wig); ctx.stroke();
      }
      ctx.fillStyle = C; ctx.strokeStyle = dark; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(0, 0, 17, 13, 0, 0, 7); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = 'rgba(60,20,12,0.6)'; ctx.lineWidth = 2;
      for (const dx of [-7, 0, 7]) { ctx.beginPath(); ctx.moveTo(dx, -11); ctx.quadraticCurveTo(dx + 3, 0, dx, 11); ctx.stroke(); }
      ctx.fillStyle = '#ffd166'; // eyes + jaws
      ctx.beginPath(); ctx.arc(11, -5, 3, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.arc(15, -1, 2.4, 0, 7); ctx.fill();
      ctx.strokeStyle = '#e8eef2'; ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.moveTo(15, 4); ctx.lineTo(23, 1); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(15, 8); ctx.lineTo(23, 11); ctx.stroke();
      break;
    }
    case 'husk': {
      ctx.strokeStyle = '#3d5222'; ctx.lineWidth = 4; // branch arms
      ctx.beginPath(); ctx.moveTo(-13, -4); ctx.quadraticCurveTo(-24, 2, -22, 14); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(13, -4); ctx.quadraticCurveTo(24, -2, 23, 12); ctx.stroke();
      body(30, 36, C);
      for (let i = 0; i < 8; i++) { // bramble blobs
        ctx.fillStyle = i % 2 ? '#4c6b2c' : '#688a3d';
        ctx.beginPath();
        ctx.arc(-12 + (i % 4) * 8, -14 + ((i / 4) | 0) * 16 + (i % 2) * 5, 6.5, 0, 7);
        ctx.fill();
      }
      ctx.fillStyle = '#ffe08a'; // glowing eyes in the hedge
      ctx.beginPath(); ctx.arc(4, -16, 2.8, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.arc(-5, -16, 2.4, 0, 7); ctx.fill();
      ctx.strokeStyle = '#e8e2c9'; ctx.lineWidth = 2.4; // thorns
      for (const [tx, ty, a] of [[-14, -18, -0.7], [0, -22, 0], [14, -18, 0.7], [-16, 2, -1.2], [16, 2, 1.2]]) {
        ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(tx + Math.sin(a) * 9, ty - Math.cos(a) * 9); ctx.stroke();
      }
      break;
    }
    case 'slinger': {
      body(20, 26, C);
      ctx.fillStyle = '#6d3563'; // mushroom cap
      ctx.beginPath(); ctx.moveTo(-17, -16); ctx.quadraticCurveTo(0, -36, 17, -16);
      ctx.quadraticCurveTo(0, -10, -17, -16); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#f3c6ec';
      for (const [sx, sy, r] of [[-8, -22, 3.4], [4, -27, 4], [11, -19, 2.6]]) {
        ctx.beginPath(); ctx.arc(sx, sy, r, 0, 7); ctx.fill();
      }
      head(8, '#e6d3b8', -12);
      eyes(-12, 3.6, '#4a1f42');
      ctx.fillStyle = '#b8e986'; ctx.strokeStyle = dark; ctx.lineWidth = 1.8; // spore pod
      ctx.beginPath(); ctx.arc(15, 2, 6.5, 0, 7); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#5d8a35';
      ctx.beginPath(); ctx.arc(13, 0, 1.8, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.arc(17, 4, 1.5, 0, 7); ctx.fill();
      break;
    }
    case 'sawbot': {
      ctx.fillStyle = '#5d646e'; ctx.strokeStyle = dark; ctx.lineWidth = 2; // tracks
      rr(ctx, -15, 10, 30, 10, 5); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#39404a';
      for (const wx of [-9, 0, 9]) { ctx.beginPath(); ctx.arc(wx, 15, 3.6, 0, 7); ctx.fill(); }
      body(24, 24, C);
      ctx.fillStyle = '#ffd166'; ctx.fillRect(-12, -6, 24, 4); // hazard stripe
      ctx.fillStyle = '#39404a';
      for (let i = 0; i < 4; i++) ctx.fillRect(-11 + i * 6, -6, 3, 4);
      drawGear(ctx, 0, -18, 8, time / 500, '#9aa4ae');
      ctx.fillStyle = '#ff5347'; // eye light
      ctx.beginPath(); ctx.arc(5, -18, 3, 0, 7); ctx.fill();
      const spin = time / 60; // circular saw arm
      ctx.strokeStyle = '#5d646e'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(11, 2); ctx.lineTo(20, -4); ctx.stroke();
      ctx.save(); ctx.translate(24, -6); ctx.rotate(spin);
      ctx.fillStyle = '#d7dee5'; ctx.strokeStyle = dark; ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (let i = 0; i < 12; i++) {
        const a = i * Math.PI / 6, r = i % 2 ? 8 : 11;
        const vx = Math.cos(a) * r, vy = Math.sin(a) * r;
        i ? ctx.lineTo(vx, vy) : ctx.moveTo(vx, vy);
      }
      ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
      break;
    }
    case 'matriarch': {
      ctx.strokeStyle = '#4a1630'; ctx.lineWidth = 3.4; // many legs
      for (let i = 0; i < 4; i++) {
        const lx = -16 + i * 10, wig = Math.sin(time / 170 + i * 1.6) * 2.4;
        ctx.beginPath(); ctx.moveTo(lx, 12); ctx.lineTo(lx - 8, 24 + wig); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(lx, 12); ctx.lineTo(lx + 8, 24 - wig); ctx.stroke();
      }
      ctx.fillStyle = C; ctx.strokeStyle = dark; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.ellipse(-4, 2, 24, 18, 0, 0, 7); ctx.fill(); ctx.stroke(); // brood sac
      ctx.fillStyle = 'rgba(255,179,205,0.85)';
      for (const [ex, ey, r] of [[-16, -4, 5], [-6, 6, 6], [-18, 8, 4.4], [2, -6, 4.6]]) {
        ctx.beginPath(); ctx.arc(ex, ey, r, 0, 7); ctx.fill();
      }
      ctx.fillStyle = '#9c3565';
      ctx.beginPath(); ctx.ellipse(15, -8, 13, 11, 0, 0, 7); ctx.fill(); ctx.stroke(); // thorax/head
      ctx.fillStyle = '#ffd166';
      for (const [ex, ey] of [[19, -12], [24, -8], [15, -6]]) {
        ctx.beginPath(); ctx.arc(ex, ey, 2.6, 0, 7); ctx.fill();
      }
      ctx.strokeStyle = '#f3c6ec'; ctx.lineWidth = 2.6; // brood spines
      for (let i = 0; i < 5; i++) {
        const a = -2.4 + i * 0.55;
        ctx.beginPath();
        ctx.moveTo(8 + Math.cos(a) * 8, -12 + Math.sin(a) * 8);
        ctx.lineTo(8 + Math.cos(a) * 19, -12 + Math.sin(a) * 19);
        ctx.stroke();
      }
      ctx.strokeStyle = '#e8eef2'; ctx.lineWidth = 3; // fangs
      ctx.beginPath(); ctx.moveTo(24, -2); ctx.lineTo(32, 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(23, 2); ctx.lineTo(30, 8); ctx.stroke();
      break;
    }
    default: body(22, 30, C); head(9, '#e8c39a'); eyes();
  }
  ctx.restore();
}

function drawGear(ctx, cx, cy, r, rot, color) {
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(rot);
  ctx.fillStyle = color; ctx.strokeStyle = 'rgba(20,26,22,0.8)'; ctx.lineWidth = 1.4;
  ctx.beginPath();
  for (let i = 0; i < 16; i++) {
    const a = i * Math.PI / 8, rad = i % 2 ? r * 0.78 : r;
    const vx = Math.cos(a) * rad, vy = Math.sin(a) * rad;
    i ? ctx.lineTo(vx, vy) : ctx.moveTo(vx, vy);
  }
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = 'rgba(20,26,22,0.55)';
  ctx.beginPath(); ctx.arc(0, 0, r * 0.32, 0, 7); ctx.fill();
  ctx.restore();
}

// ---- Whole-board draw --------------------------------------------------------
// view: { battle, time, reach:Map|null, footprint:[], targets:Set(ids),
//         hover:{x,y}|null, cursor:{x,y}, path:[], activeId, pendingTargetId,
//         fx:{floaters,particles,projectiles}, animPos:Map(id->{x,y} px),
//         flash:Map(id->until), dimActed }
export function drawBoard(ctx, view) {
  const { battle, time } = view;
  ctx.clearRect(0, 0, BOARD_W, BOARD_H);
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) drawTerrainTile(ctx, battle, x, y, time);

  // Movement range (blue, translucent so terrain shows through) with the
  // movement cost to enter each square.
  if (view.reach) {
    for (const node of view.reach.values()) {
      if (node.cost === 0) continue;
      ctx.fillStyle = 'rgba(56,132,255,0.27)';
      rr(ctx, node.x * TILE + 3, node.y * TILE + 3, TILE - 6, TILE - 6, 8); ctx.fill();
      ctx.strokeStyle = 'rgba(190,220,255,0.85)'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.95)';
      ctx.font = 'bold 13px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.shadowColor = 'rgba(20,50,110,0.9)'; ctx.shadowBlur = 3;
      ctx.fillText(String(node.cost), node.x * TILE + TILE - 12, node.y * TILE + 13);
      ctx.shadowBlur = 0;
    }
  }
  // Attack footprint (red) over the blue: overlap reads purple, pure red is
  // "can hit but cannot stand", pure blue is "can stand".
  if (view.footprint) {
    ctx.fillStyle = 'rgba(232,58,44,0.24)';
    for (const t of view.footprint) ctx.fillRect(t.x * TILE + 2, t.y * TILE + 2, TILE - 4, TILE - 4);
    ctx.strokeStyle = 'rgba(255,96,80,0.75)'; ctx.lineWidth = 1.6;
    for (const t of view.footprint) ctx.strokeRect(t.x * TILE + 2.5, t.y * TILE + 2.5, TILE - 5, TILE - 5);
  }
  // Hover path preview: dotted route with arrowhead.
  if (view.path && view.path.length > 1) {
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
    ctx.setLineDash([1, 9]);
    ctx.beginPath();
    view.path.forEach((p, i) => {
      const cx = p.x * TILE + TILE / 2, cy = p.y * TILE + TILE / 2;
      i ? ctx.lineTo(cx, cy) : ctx.moveTo(cx, cy);
    });
    ctx.stroke(); ctx.setLineDash([]);
    const last = view.path[view.path.length - 1];
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(last.x * TILE + TILE / 2, last.y * TILE + TILE / 2, 5.5, 0, 7); ctx.fill();
  }
  // Target rings.
  if (view.targets) {
    for (const id of view.targets) {
      const u = battle.units.find((v) => v.id === id);
      if (!u || !u.alive) continue;
      const pulse = 3 + Math.sin(time / 220) * 1.6;
      ctx.strokeStyle = id === view.pendingTargetId ? '#ffd166' : '#ff5347';
      ctx.lineWidth = id === view.pendingTargetId ? 4 : 3;
      ctx.beginPath();
      ctx.arc(u.x * TILE + TILE / 2, u.y * TILE + TILE / 2, TILE / 2 - 6 + pulse * 0.4, 0, 7);
      ctx.stroke();
      // Corner brackets on the pending target.
      if (id === view.pendingTargetId) {
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.6;
        const x0 = u.x * TILE + 5, y0 = u.y * TILE + 5, x1 = x0 + TILE - 10, y1 = y0 + TILE - 10, L = 13;
        for (const [cx, cy, dx, dy] of [[x0, y0, 1, 1], [x1, y0, -1, 1], [x0, y1, 1, -1], [x1, y1, -1, -1]]) {
          ctx.beginPath(); ctx.moveTo(cx + dx * L, cy); ctx.lineTo(cx, cy); ctx.lineTo(cx, cy + dy * L); ctx.stroke();
        }
      }
    }
  }
  // Keyboard cursor / hover square.
  const focus = view.cursor || view.hover;
  if (focus) {
    ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.lineWidth = 2.6;
    rr(ctx, focus.x * TILE + 2, focus.y * TILE + 2, TILE - 4, TILE - 4, 7); ctx.stroke();
  }

  // Units, back row first.
  const sorted = [...battle.units].filter((u) => u.alive).sort((a, b) => a.y - b.y);
  for (const u of sorted) drawUnitOnBoard(ctx, view, u, time);

  drawFx(ctx, view, time);

  // Soft vignette frame.
  const grad = ctx.createRadialGradient(BOARD_W / 2, BOARD_H / 2, BOARD_H * 0.52, BOARD_W / 2, BOARD_H / 2, BOARD_W * 0.72);
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(1, 'rgba(18,30,20,0.20)');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, BOARD_W, BOARD_H);
}

function drawUnitOnBoard(ctx, view, u, time) {
  const anim = view.animPos?.get(u.id);
  const cx = anim ? anim.x : u.x * TILE + TILE / 2;
  const cy = anim ? anim.y : u.y * TILE + TILE / 2 + 3;
  const isActive = u.id === view.activeId;
  const spec = u.side === 'player' ? CLASSES[u.kind] : FOES[u.kind];

  // Shadow + team base ring.
  ctx.fillStyle = 'rgba(20,34,20,0.30)';
  ctx.beginPath(); ctx.ellipse(cx, cy + 24, 21, 7.5, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = u.side === 'player' ? '#37d0c4' : '#ff6b57';
  ctx.lineWidth = isActive ? 4 : 2.6;
  ctx.beginPath(); ctx.ellipse(cx, cy + 23, 22, 8.5, 0, 0, 7); ctx.stroke();
  if (isActive) {
    const pulse = 1 + Math.sin(time / 260) * 0.09;
    ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(cx, cy + 23, 27 * pulse, 11 * pulse, 0, 0, 7); ctx.stroke();
    // Bouncing chevron over the active unit.
    const bounce = Math.sin(time / 240) * 3.4;
    ctx.fillStyle = '#ffd166'; ctx.strokeStyle = 'rgba(90,60,0,0.8)'; ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(cx - 9, cy - 46 + bounce); ctx.lineTo(cx + 9, cy - 46 + bounce); ctx.lineTo(cx, cy - 35 + bounce);
    ctx.closePath(); ctx.fill(); ctx.stroke();
  }

  const dim = view.dimActed && u.acted && !isActive;
  if (dim) ctx.globalAlpha = 0.55;
  const flashUntil = view.flash?.get(u.id) || 0;
  drawUnitGlyph(ctx, u, cx, cy, u.boss ? 62 : 50, time);
  if (flashUntil > time) {
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(cx, cy - 4, 24, 0, 7); ctx.fill();
    ctx.globalAlpha = dim ? 0.55 : 1;
  }
  ctx.globalAlpha = 1;

  // Shield bubble.
  if (u.shield > 0) {
    ctx.strokeStyle = 'rgba(120,220,255,0.85)'; ctx.lineWidth = 2.4;
    ctx.setLineDash([6, 5]); ctx.lineDashOffset = -time / 60;
    ctx.beginPath(); ctx.arc(cx, cy - 3, 29, 0, 7); ctx.stroke();
    ctx.setLineDash([]);
  }
  // Status pips.
  let pipX = cx - 16;
  const pip = (color, letter) => {
    ctx.fillStyle = color; ctx.strokeStyle = 'rgba(0,0,0,0.55)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(pipX, cy - 33, 7.5, 0, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 10px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(letter, pipX, cy - 32.5);
    pipX += 17;
  };
  if (u.status.poison > 0) pip('#7ab648', 'P');
  if (u.status.root > 0) pip('#b07a3f', 'R');
  if (u.shield > 0) pip('#3f9fd8', 'S');

  // HP bar with numbers.
  const bw = 46, bx = cx - bw / 2, by = cy + 30;
  ctx.fillStyle = 'rgba(16,24,18,0.78)';
  rr(ctx, bx - 1.5, by - 1.5, bw + 3, 10, 4); ctx.fill();
  const frac = Math.max(0, u.hp / u.maxHp);
  ctx.fillStyle = u.side === 'player'
    ? (frac > 0.5 ? '#4ade80' : frac > 0.25 ? '#fbbf24' : '#f87171')
    : (frac > 0.5 ? '#fb923c' : '#ef4444');
  if (frac > 0) { rr(ctx, bx, by, bw * frac, 7, 3); ctx.fill(); }
  if (u.shield > 0) {
    ctx.fillStyle = '#7dd3fc';
    rr(ctx, bx + bw * frac, by, Math.min(bw * (1 - frac), u.shield * 1.6), 7, 3); ctx.fill();
  }
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 10.5px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0,0,0,0.8)'; ctx.shadowBlur = 3;
  ctx.fillText(u.hp + '/' + u.maxHp, cx, by + 3.6);
  ctx.shadowBlur = 0;
  // Class glyph chip.
  ctx.fillStyle = spec.color; ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.arc(cx - 26, cy - 24, 9, 0, 7); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#ffffff'; ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.fillText(spec.glyph, cx - 26, cy - 23.5);
}

function drawFx(ctx, view, time) {
  const fx = view.fx;
  if (!fx) return;
  for (const p of fx.projectiles) {
    const t = Math.min(1, (time - p.t0) / p.dur);
    const x = p.x0 + (p.x1 - p.x0) * t;
    const y = p.y0 + (p.y1 - p.y0) * t - Math.sin(t * Math.PI) * 46;
    ctx.strokeStyle = p.color; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
    ctx.beginPath();
    const back = Math.max(0, t - 0.14);
    ctx.moveTo(p.x0 + (p.x1 - p.x0) * back, p.y0 + (p.y1 - p.y0) * back - Math.sin(back * Math.PI) * 46);
    ctx.lineTo(x, y); ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(x, y, 3.4, 0, 7); ctx.fill();
  }
  for (const p of fx.particles) {
    const t = (time - p.t0) / p.dur;
    if (t > 1) continue;
    ctx.globalAlpha = 1 - t;
    ctx.fillStyle = p.color;
    const x = p.x + p.vx * t * 60, y = p.y + p.vy * t * 60 + t * t * 46;
    ctx.save(); ctx.translate(x, y); ctx.rotate(p.rot + t * 5);
    ctx.beginPath(); ctx.ellipse(0, 0, p.size, p.size * 0.55, 0, 0, 7); ctx.fill();
    ctx.restore();
  }
  ctx.globalAlpha = 1;
  for (const f of fx.floaters) {
    const t = (time - f.t0) / 1150;
    if (t > 1) continue;
    ctx.globalAlpha = t < 0.75 ? 1 : 1 - (t - 0.75) / 0.25;
    ctx.font = 'bold ' + (f.big ? 27 : 20) + 'px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 4.5; ctx.strokeStyle = 'rgba(16,24,18,0.85)';
    const y = f.y - t * 44;
    ctx.strokeText(f.text, f.x, y);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, f.x, y);
  }
  ctx.globalAlpha = 1;
}
