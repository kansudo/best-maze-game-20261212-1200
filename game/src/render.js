// Rendering for The Cartographer's Descent. The maze is drawn as inked
// stone: chequered floors with biome litter, thick rounded walls with a lit
// top edge, a gold gate whose light spills down the corridor, and a
// parchment minimap on the side that inks itself in as you walk — the map
// filling is the game's signature, so it is drawn like a real chart, with a
// compass rose and your explored route in sepia ink.

import { DIRS, EAST, SOUTH } from './maze-gen.js';
import { GUARDIANS, ITEMS, HAZARDS } from './catalog.js';
import { cellHash } from './rng.js';

export const VIEW_CELLS_W = 21;
export const VIEW_CELLS_H = 16;

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Camera in cell coordinates, centred on the player, clamped to the floor. */
export function cameraFor(state, canvasW, canvasH) {
  const cell = Math.floor(Math.min(canvasW / VIEW_CELLS_W, canvasH / VIEW_CELLS_H));
  const viewW = canvasW / cell;
  const viewH = canvasH / cell;
  const { grid } = state.floor;
  const clampAxis = (centre, view, size) =>
    size <= view ? (size - view) / 2 : Math.max(0, Math.min(size - view, centre - view / 2));
  return {
    cell,
    x: clampAxis(state.player.x, viewW, grid.width),
    y: clampAxis(state.player.y, viewH, grid.height),
    viewW,
    viewH,
  };
}

function drawFloor(ctx, state, cam, t) {
  const { grid, biome } = state.floor;
  const x0 = Math.max(0, Math.floor(cam.x));
  const y0 = Math.max(0, Math.floor(cam.y));
  const x1 = Math.min(grid.width - 1, Math.ceil(cam.x + cam.viewW));
  const y1 = Math.min(grid.height - 1, Math.ceil(cam.y + cam.viewH));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const px = (x - cam.x) * cam.cell;
      const py = (y - cam.y) * cam.cell;
      ctx.fillStyle = (x + y) % 2 === 0 ? biome.floorA : biome.floorB;
      ctx.fillRect(px, py, cam.cell + 1, cam.cell + 1);
      // Biome litter: pebbles, petals, shards — fixed per cell by hash.
      const h = cellHash(x, y, state.floor.spec.n * 7 + 3);
      if (h > 0.62) {
        const lx = px + cam.cell * (0.2 + 0.6 * cellHash(x, y, 11));
        const ly = py + cam.cell * (0.2 + 0.6 * cellHash(x, y, 23));
        ctx.fillStyle = biome.decor;
        ctx.globalAlpha = 0.35;
        ctx.beginPath();
        ctx.ellipse(lx, ly, cam.cell * 0.07, cam.cell * 0.045, h * 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    }
  }
  // The walked route, inked faintly gold so backtracking reads at a glance.
  ctx.fillStyle = 'rgba(255, 209, 102, 0.10)';
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if (!state.explored[y * grid.width + x]) continue;
      ctx.fillRect((x - cam.x) * cam.cell, (y - cam.y) * cam.cell, cam.cell + 1, cam.cell + 1);
    }
  }
  void t;
}

function drawHazards(ctx, state, cam, t) {
  const cell = cam.cell;
  for (const hz of state.floor.hazards) {
    const px = (hz.x - cam.x) * cell;
    const py = (hz.y - cam.y) * cell;
    if (px < -cell || py < -cell || px > cam.viewW * cell || py > cam.viewH * cell) continue;
    const def = HAZARDS[hz.kind];
    ctx.save();
    ctx.translate(px + cell / 2, py + cell / 2);
    if (hz.kind === 'ice') {
      ctx.fillStyle = 'rgba(190, 230, 255, 0.35)';
      roundRect(ctx, -cell * 0.44, -cell * 0.44, cell * 0.88, cell * 0.88, cell * 0.16);
      ctx.fill();
    } else if (hz.kind === 'mud') {
      ctx.fillStyle = 'rgba(90, 62, 30, 0.55)';
      ctx.beginPath();
      ctx.ellipse(0, 0, cell * 0.42, cell * 0.34, 0.4, 0, Math.PI * 2);
      ctx.fill();
    } else if (hz.kind === 'spikes' || hz.kind === 'vent') {
      const cycle = (t / 1600 + hz.phase) % 1;
      const up = cycle < 0.45 ? Math.min(1, cycle / 0.12) : Math.max(0, 1 - (cycle - 0.45) / 0.12);
      const danger = up > 0.6;
      ctx.fillStyle = danger ? 'rgba(255, 90, 80, 0.28)' : 'rgba(255,255,255,0.08)';
      roundRect(ctx, -cell * 0.44, -cell * 0.44, cell * 0.88, cell * 0.88, cell * 0.12);
      ctx.fill();
      ctx.fillStyle = def.color;
      for (let s = -1; s <= 1; s++) {
        const hgt = cell * 0.34 * up + 2;
        ctx.beginPath();
        ctx.moveTo(s * cell * 0.26 - cell * 0.1, cell * 0.3);
        ctx.lineTo(s * cell * 0.26, cell * 0.3 - hgt);
        ctx.lineTo(s * cell * 0.26 + cell * 0.1, cell * 0.3);
        ctx.closePath();
        ctx.fill();
      }
    } else if (hz.kind === 'teleporter') {
      const pulse = 0.75 + 0.25 * Math.sin(t / 300 + hz.phase * 6);
      ctx.strokeStyle = def.color;
      ctx.lineWidth = 2.5;
      ctx.globalAlpha = pulse;
      ctx.beginPath();
      ctx.arc(0, 0, cell * 0.34, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, cell * 0.2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    ctx.fillStyle = def.color;
    ctx.font = `${Math.floor(cell * 0.42)}px Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (hz.kind !== 'spikes' && hz.kind !== 'vent') ctx.fillText(def.glyph, 0, 1);
    ctx.restore();
  }
}

function drawPickup(ctx, x, y, cell, glyph, color, t, big = false) {
  const bob = Math.sin(t / 380 + x * 1.7 + y) * cell * 0.05;
  const r = cell * (big ? 0.4 : 0.31);
  ctx.save();
  ctx.translate(x, y + bob);
  ctx.fillStyle = 'rgba(10, 10, 24, 0.55)';
  ctx.beginPath();
  ctx.ellipse(0, r * 0.95 - bob, r * 0.8, r * 0.28, 0, 0, Math.PI * 2);
  ctx.fill();
  const grad = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.35, color);
  grad.addColorStop(1, color);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(20, 16, 40, 0.65)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.fillStyle = '#1c1830';
  ctx.font = `bold ${Math.floor(r * 1.15)}px Georgia, serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(glyph, 0, 1);
  ctx.restore();
}

function drawItems(ctx, state, cam, t) {
  const cell = cam.cell;
  const at = (c) => [(c.x + 0.5 - cam.x) * cell, (c.y + 0.5 - cam.y) * cell];
  for (const gem of state.floor.gems) {
    if (gem.taken) continue;
    const [x, y] = at(gem);
    drawPickup(ctx, x, y, cell, ITEMS.gem.glyph, ITEMS.gem.color, t);
  }
  for (const list of [state.floor.charms, state.floor.tools]) {
    for (const item of list) {
      if (item.taken) continue;
      const [x, y] = at(item);
      drawPickup(ctx, x, y, cell, ITEMS[item.kind].glyph, ITEMS[item.kind].color, t, true);
    }
  }
  for (const heart of state.floor.hearts) {
    if (!heart.taken) { const [x, y] = at(heart); drawPickup(ctx, x, y, cell, ITEMS.heart.glyph, ITEMS.heart.color, t, true); }
  }
  for (const glass of state.floor.hourglasses) {
    if (!glass.taken) { const [x, y] = at(glass); drawPickup(ctx, x, y, cell, ITEMS.hourglass.glyph, ITEMS.hourglass.color, t, true); }
  }
  for (const key of state.floor.doorKeys) {
    if (!key.taken) { const [x, y] = at(key); drawPickup(ctx, x, y, cell, ITEMS.doorKey.glyph, key.color, t, true); }
  }
  const brass = state.floor.brassKey;
  if (brass && !brass.taken) {
    const [x, y] = at(brass);
    // A beacon so the errand reads from down the corridor.
    const grad = ctx.createRadialGradient(x, y, 2, x, y, cell * 1.6);
    grad.addColorStop(0, 'rgba(255, 209, 102, 0.5)');
    grad.addColorStop(1, 'rgba(255, 209, 102, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, cell * 1.6, 0, Math.PI * 2);
    ctx.fill();
    drawPickup(ctx, x, y, cell, ITEMS.key.glyph, ITEMS.key.color, t, true);
  }
}

function drawGate(ctx, state, cam, t) {
  const cell = cam.cell;
  const gate = state.floor.gate;
  const x = (gate.x - cam.x) * cell;
  const y = (gate.y - cam.y) * cell;
  const unlocked = !state.floor.brassKey || state.hasBrassKey;
  const pulse = 0.5 + 0.5 * Math.sin(t / 420);
  // Light spill first, so the gate glows through the corridor mouth.
  const grad = ctx.createRadialGradient(x + cell / 2, y + cell / 2, 2, x + cell / 2, y + cell / 2, cell * 2.4);
  grad.addColorStop(0, unlocked ? `rgba(255, 214, 110, ${0.55 + pulse * 0.25})` : 'rgba(255, 180, 90, 0.28)');
  grad.addColorStop(1, 'rgba(255, 214, 110, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(x - cell * 2, y - cell * 2, cell * 5, cell * 5);
  // Arch and door.
  ctx.save();
  ctx.translate(x + cell / 2, y + cell / 2);
  ctx.fillStyle = '#2a2118';
  roundRect(ctx, -cell * 0.48, -cell * 0.5, cell * 0.96, cell * 1.0, cell * 0.34);
  ctx.fill();
  const doorGrad = ctx.createLinearGradient(0, -cell * 0.46, 0, cell * 0.46);
  doorGrad.addColorStop(0, unlocked ? '#ffe9a3' : '#8a6a3a');
  doorGrad.addColorStop(1, unlocked ? '#f5b942' : '#5d4525');
  ctx.fillStyle = doorGrad;
  roundRect(ctx, -cell * 0.39, -cell * 0.42, cell * 0.78, cell * 0.88, cell * 0.27);
  ctx.fill();
  ctx.strokeStyle = '#7a5518';
  ctx.lineWidth = 2;
  for (let i = -1; i <= 1; i++) {
    ctx.beginPath();
    ctx.moveTo(i * cell * 0.2, -cell * 0.3);
    ctx.lineTo(i * cell * 0.2, cell * 0.38);
    ctx.stroke();
  }
  ctx.fillStyle = '#3a2a10';
  ctx.font = `bold ${Math.floor(cell * 0.4)}px Georgia, serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(unlocked ? 'EXIT' : '⚷', 0, -cell * 0.02);
  // Pulsing ring: the way out, marked.
  ctx.strokeStyle = `rgba(255, 224, 140, ${0.45 + pulse * 0.5})`;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, cell * (0.52 + pulse * 0.1), 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawDoors(ctx, state, cam) {
  const cell = cam.cell;
  for (const door of state.floor.doors) {
    if (door.open) continue;
    const x = (door.x - cam.x) * cell;
    const y = (door.y - cam.y) * cell;
    ctx.save();
    ctx.translate(x + cell / 2, y + cell / 2);
    ctx.fillStyle = door.color;
    roundRect(ctx, -cell * 0.46, -cell * 0.46, cell * 0.92, cell * 0.92, cell * 0.14);
    ctx.fill();
    ctx.fillStyle = 'rgba(16, 12, 32, 0.75)';
    for (let i = -2; i <= 2; i++) ctx.fillRect(i * cell * 0.18 - 2, -cell * 0.4, 4, cell * 0.8);
    ctx.fillStyle = '#fff';
    ctx.font = `bold ${Math.floor(cell * 0.4)}px Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('⚷', 0, 1);
    ctx.restore();
  }
}

function drawWalls(ctx, state, cam) {
  const { grid, biome } = state.floor;
  const cell = cam.cell;
  const thick = Math.max(5, cell * 0.22);
  const x0 = Math.max(0, Math.floor(cam.x) - 1);
  const y0 = Math.max(0, Math.floor(cam.y) - 1);
  const x1 = Math.min(grid.width - 1, Math.ceil(cam.x + cam.viewW) + 1);
  const y1 = Math.min(grid.height - 1, Math.ceil(cam.y + cam.viewH) + 1);
  const crackedAt = new Map();
  for (const c of state.floor.cracked) {
    if (!c.broken) crackedAt.set(`${c.x},${c.y},${c.bit}`, c);
  }
  const segment = (x, y, dir) => {
    const px = (x - cam.x) * cell;
    const py = (y - cam.y) * cell;
    let sx; let sy; let ex; let ey;
    if (dir.bit === EAST) { sx = px + cell; sy = py; ex = px + cell; ey = py + cell; }
    else if (dir.bit === SOUTH) { sx = px; sy = py + cell; ex = px + cell; ey = py + cell; }
    else if (dir.name === 'north') { sx = px; sy = py; ex = px + cell; ey = py; }
    else { sx = px; sy = py; ex = px; ey = py + cell; }
    ctx.lineCap = 'round';
    ctx.strokeStyle = biome.wallEdge;
    ctx.lineWidth = thick + 3;
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); ctx.stroke();
    ctx.strokeStyle = biome.wall;
    ctx.lineWidth = thick;
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); ctx.stroke();
    ctx.strokeStyle = biome.wallTop;
    ctx.lineWidth = Math.max(2, thick * 0.38);
    ctx.beginPath();
    ctx.moveTo(sx, sy - thick * 0.18);
    ctx.lineTo(ex, ey - thick * 0.18);
    ctx.stroke();
    if (crackedAt.has(`${x},${y},${dir.bit}`)) {
      // A cracked wall advertises itself: pale fracture lines, bomb icon.
      const mx = (sx + ex) / 2;
      const my = (sy + ey) / 2;
      ctx.strokeStyle = '#ffe9c9';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(mx - 6, my - 7); ctx.lineTo(mx + 1, my - 1); ctx.lineTo(mx - 4, my + 5); ctx.lineTo(mx + 5, my + 8);
      ctx.moveTo(mx + 1, my - 1); ctx.lineTo(mx + 8, my - 5);
      ctx.stroke();
    }
  };
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const walls = grid.walls[y * grid.width + x];
      for (const dir of DIRS) {
        if (!(walls & dir.bit)) continue;
        // Draw each interior wall once (from its west/north cell).
        if (dir.name === 'west' && x > 0) continue;
        if (dir.name === 'north' && y > 0) continue;
        segment(x, y, dir);
      }
    }
  }
}

function drawGuardian(ctx, g, cam, t) {
  const cell = cam.cell;
  const def = GUARDIANS[g.kind];
  const x = (g.x - cam.x) * cell;
  const y = (g.y - cam.y) * cell;
  const r = cell * 0.34;
  const bob = Math.sin(t / 240 + g.seedPhase) * cell * 0.04;
  ctx.save();
  ctx.translate(x, y + bob);
  if (g.frozen > 0) ctx.globalAlpha = 0.75;
  // Shadow and body.
  ctx.fillStyle = 'rgba(8, 8, 20, 0.5)';
  ctx.beginPath();
  ctx.ellipse(0, r * 0.95 - bob, r * 0.85, r * 0.3, 0, 0, Math.PI * 2);
  ctx.fill();
  if (g.kind === 'splitter') {
    ctx.fillStyle = def.body;
    ctx.globalAlpha *= 0.8;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(s * r * 0.85, -r * 0.2, r * 0.62, r * 0.34, s * -0.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = g.frozen > 0 ? 0.75 : 1;
  }
  if (g.kind === 'burster' || g.kind === 'ambusher') {
    ctx.fillStyle = def.body;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(s * r * 0.55, -r * 0.7);
      ctx.lineTo(s * r * 0.95, -r * 1.25);
      ctx.lineTo(s * r * 0.2, -r * 0.95);
      ctx.closePath();
      ctx.fill();
    }
  }
  const grad = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.15, 0, 0, r * 1.15);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.3, def.body);
  grad.addColorStop(1, def.body);
  ctx.fillStyle = grad;
  if (g.kind === 'statue') {
    roundRect(ctx, -r * 0.85, -r * 0.95, r * 1.7, r * 1.9, r * 0.25);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(14, 12, 30, 0.7)';
  ctx.lineWidth = 2;
  ctx.stroke();
  // Eyes look toward the player when hunting; sleepers show Z.
  const look = g.alert ? 0.16 : 0.05;
  const lx = Math.cos(g.facing) * r * look;
  const ly = Math.sin(g.facing) * r * look;
  if (g.state === 'sleep') {
    ctx.fillStyle = def.eye;
    ctx.font = `bold ${Math.floor(r * 0.9)}px Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.fillText('z', r * 0.5, -r * 0.8 + Math.sin(t / 500) * 3);
    ctx.strokeStyle = def.eye;
    ctx.lineWidth = 2.4;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(s * r * 0.34, -r * 0.05, r * 0.17, Math.PI * 0.15, Math.PI * 0.85);
      ctx.stroke();
    }
  } else {
    for (const s of [-1, 1]) {
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(s * r * 0.34 + lx, -r * 0.12 + ly, r * 0.24, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = g.alert ? '#c0392b' : def.eye;
      ctx.beginPath();
      ctx.arc(s * r * 0.34 + lx * 1.7, -r * 0.12 + ly * 1.7, r * 0.12, 0, Math.PI * 2);
      ctx.fill();
    }
    if (g.alert) {
      ctx.fillStyle = '#ffdf6b';
      ctx.font = `bold ${Math.floor(r * 1.0)}px Georgia, serif`;
      ctx.textAlign = 'center';
      ctx.fillText('!', 0, -r * 1.35);
    }
  }
  if (g.carryingGem) {
    ctx.fillStyle = ITEMS.gem.color;
    ctx.font = `${Math.floor(r * 0.9)}px Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.fillText('◆', r * 0.8, r * 0.7);
  }
  ctx.restore();
}

function drawPlayer(ctx, state, cam, t) {
  const cell = cam.cell;
  const p = state.player;
  const x = (p.x - cam.x) * cell;
  const y = (p.y - cam.y) * cell;
  const r = cell * 0.37;
  const moving = Math.hypot(p.vx, p.vy) > 0.2;
  const bob = moving ? Math.abs(Math.sin(t / 95)) * cell * 0.05 : Math.sin(t / 600) * cell * 0.02;
  ctx.save();
  ctx.translate(x, y);
  if (p.invuln > 0 && Math.floor(t / 90) % 2 === 0) ctx.globalAlpha = 0.45;
  // Lantern light pool.
  const lightR = cell * (state.charms.has('lantern') ? 3.4 : 2.5);
  const grad = ctx.createRadialGradient(0, 0, 4, 0, 0, lightR);
  grad.addColorStop(0, 'rgba(255, 226, 150, 0.34)');
  grad.addColorStop(1, 'rgba(255, 226, 150, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, lightR, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(8, 8, 20, 0.5)';
  ctx.beginPath();
  ctx.ellipse(0, r * 0.95, r * 0.85, r * 0.3, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.translate(0, -bob);
  // Cloak body, scarf trailing opposite the facing.
  const fx = Math.cos(p.facing);
  const fy = Math.sin(p.facing);
  ctx.strokeStyle = '#e4572e';
  ctx.lineWidth = r * 0.42;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-fx * r * 0.4, -fy * r * 0.4 - r * 0.25);
  ctx.quadraticCurveTo(-fx * r * 1.25, -fy * r * 1.25 - r * 0.1 + Math.sin(t / 180) * 2, -fx * r * 1.7, -fy * r * 1.7 + r * 0.25);
  ctx.stroke();
  const bodyGrad = ctx.createRadialGradient(-r * 0.3, -r * 0.4, r * 0.15, 0, 0, r * 1.2);
  bodyGrad.addColorStop(0, '#ffe8c9');
  bodyGrad.addColorStop(0.45, '#f2b879');
  bodyGrad.addColorStop(1, '#d98a4b');
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#6b3d16';
  ctx.lineWidth = 2.2;
  ctx.stroke();
  // Cartographer's hood brim and eyes.
  ctx.strokeStyle = '#2e5e4e';
  ctx.lineWidth = r * 0.34;
  ctx.beginPath();
  ctx.arc(0, -r * 0.12, r * 0.82, Math.PI * 1.05, Math.PI * 1.95);
  ctx.stroke();
  for (const s of [-1, 1]) {
    const ex = fx * r * 0.34 - fy * s * r * 0.3;
    const ey = fy * r * 0.34 + fx * s * r * 0.3 - r * 0.05;
    ctx.fillStyle = '#26221c';
    ctx.beginPath();
    ctx.arc(ex, ey, r * 0.13, 0, Math.PI * 2);
    ctx.fill();
  }
  // Lantern in hand.
  const hx = fx * r * 1.05 - fy * r * 0.55;
  const hy = fy * r * 1.05 + fx * r * 0.55;
  ctx.fillStyle = '#3a2a10';
  roundRect(ctx, hx - r * 0.22, hy - r * 0.3, r * 0.44, r * 0.6, 3);
  ctx.fill();
  ctx.fillStyle = '#ffd166';
  ctx.beginPath();
  ctx.arc(hx, hy, r * 0.16, 0, Math.PI * 2);
  ctx.fill();
  if (state.shieldUp) {
    ctx.strokeStyle = 'rgba(140, 210, 255, 0.85)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.45 + Math.sin(t / 200) * 2, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawDarkness(ctx, state, cam, canvasW, canvasH) {
  const dark = state.darkness;
  if (dark <= 0.02) return;
  const cell = cam.cell;
  const px = (state.player.x - cam.x) * cell;
  const py = (state.player.y - cam.y) * cell;
  const radius = cell * (state.charms.has('lantern') ? 6.2 : 4.4);
  const grad = ctx.createRadialGradient(px, py, radius * 0.35, px, py, radius);
  grad.addColorStop(0, 'rgba(6, 6, 18, 0)');
  grad.addColorStop(1, `rgba(6, 6, 18, ${Math.min(0.92, dark)})`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvasW, canvasH);
  // The gate's glow pierces the dark: a faint gold smudge toward the exit.
  const gate = state.floor.gate;
  const gx = (gate.x + 0.5 - cam.x) * cell;
  const gy = (gate.y + 0.5 - cam.y) * cell;
  if (gx > -cell && gy > -cell && gx < canvasW + cell && gy < canvasH + cell) {
    const g2 = ctx.createRadialGradient(gx, gy, 2, gx, gy, cell * 1.5);
    g2.addColorStop(0, 'rgba(255, 214, 110, 0.4)');
    g2.addColorStop(1, 'rgba(255, 214, 110, 0)');
    ctx.fillStyle = g2;
    ctx.fillRect(gx - cell * 1.5, gy - cell * 1.5, cell * 3, cell * 3);
  }
}

function drawParticles(ctx, state, cam) {
  for (const p of state.particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc((p.x - cam.x) * cam.cell, (p.y - cam.y) * cam.cell, p.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.textAlign = 'center';
  for (const f of state.floaters) {
    ctx.globalAlpha = Math.max(0, f.life / f.maxLife);
    ctx.fillStyle = f.color;
    ctx.font = `bold ${f.size}px Georgia, serif`;
    ctx.fillText(f.text, (f.x - cam.x) * cam.cell, (f.y - cam.y) * cam.cell);
  }
  ctx.globalAlpha = 1;
}

function drawCompassArrow(ctx, state, cam) {
  if (!state.charms.has('compass')) return;
  const target = state.floor.brassKey && !state.hasBrassKey ? state.floor.brassKey : state.floor.gate;
  const px = (state.player.x - cam.x) * cam.cell;
  const py = (state.player.y - cam.y) * cam.cell;
  const angle = Math.atan2(target.y + 0.5 - state.player.y, target.x + 0.5 - state.player.x);
  ctx.save();
  ctx.translate(px + Math.cos(angle) * cam.cell * 1.15, py + Math.sin(angle) * cam.cell * 1.15);
  ctx.rotate(angle);
  ctx.fillStyle = '#ffd166';
  ctx.beginPath();
  ctx.moveTo(11, 0);
  ctx.lineTo(-7, -6);
  ctx.lineTo(-3, 0);
  ctx.lineTo(-7, 6);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** The whole play view: floor, hazards, treasure, gate, walls, actors, dark. */
export function drawScene(ctx, state, canvasW, canvasH, t) {
  const cam = cameraFor(state, canvasW, canvasH);
  ctx.fillStyle = '#141126';
  ctx.fillRect(0, 0, canvasW, canvasH);
  ctx.save();
  if (state.shake > 0) {
    ctx.translate((Math.random() - 0.5) * state.shake, (Math.random() - 0.5) * state.shake);
  }
  drawFloor(ctx, state, cam, t);
  drawHazards(ctx, state, cam, t);
  drawGate(ctx, state, cam, t);
  drawItems(ctx, state, cam, t);
  drawDoors(ctx, state, cam);
  drawWalls(ctx, state, cam);
  for (const g of state.guardians) drawGuardian(ctx, g, cam, t);
  drawPlayer(ctx, state, cam, t);
  drawParticles(ctx, state, cam);
  drawDarkness(ctx, state, cam, canvasW, canvasH);
  drawCompassArrow(ctx, state, cam);
  ctx.restore();
  if (state.flash > 0) {
    ctx.fillStyle = `rgba(255, 240, 200, ${Math.min(0.5, state.flash)})`;
    ctx.fillRect(0, 0, canvasW, canvasH);
  }
  return cam;
}

/**
 * The parchment chart. Explored cells are inked with their walls; the rest
 * is blank parchment, so the map visibly fills as you go. The gate is marked
 * once seen (or always, faintly, when you hold the compass); guardians show
 * only inside explored ground.
 */
export function drawMinimap(ctx, state, x, y, w, h, t) {
  const { grid, biome } = state.floor;
  ctx.save();
  // Parchment.
  const grad = ctx.createLinearGradient(x, y, x + w, y + h);
  grad.addColorStop(0, '#f4e3bb');
  grad.addColorStop(0.6, '#ecd9ab');
  grad.addColorStop(1, '#e2c98f');
  ctx.fillStyle = grad;
  roundRect(ctx, x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = '#8a6a3a';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(138, 106, 58, 0.5)';
  ctx.lineWidth = 1;
  roundRect(ctx, x + 5, y + 5, w - 10, h - 10, 7);
  ctx.stroke();

  const pad = 16;
  const cell = Math.min((w - pad * 2) / grid.width, (h - pad * 2 - 18) / grid.height);
  const ox = x + (w - cell * grid.width) / 2;
  const oy = y + 24 + (h - 24 - pad - cell * grid.height) / 2;
  ctx.fillStyle = '#5d4525';
  ctx.font = 'bold 13px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('✦ THE MAP FILLS AS YOU WALK ✦', x + w / 2, y + 17);

  // Uncharted parchment carries a faint survey grid, so blank means
  // "not yet walked", never "nothing here".
  ctx.fillStyle = 'rgba(122, 90, 48, 0.16)';
  for (let cy = 0; cy < grid.height; cy++) {
    for (let cx = 0; cx < grid.width; cx++) {
      if (state.explored[cy * grid.width + cx]) continue;
      if ((cx + cy) % 2 === 0) {
        ctx.beginPath();
        ctx.arc(ox + (cx + 0.5) * cell, oy + (cy + 0.5) * cell, Math.max(1, cell * 0.07), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  // Explored ground in sepia wash, walls in ink.
  for (let cy = 0; cy < grid.height; cy++) {
    for (let cx = 0; cx < grid.width; cx++) {
      if (!state.explored[cy * grid.width + cx]) continue;
      ctx.fillStyle = 'rgba(122, 90, 48, 0.20)';
      ctx.fillRect(ox + cx * cell, oy + cy * cell, cell + 0.5, cell + 0.5);
    }
  }
  ctx.strokeStyle = '#4a3418';
  ctx.lineWidth = Math.max(1.4, cell * 0.22);
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let cy = 0; cy < grid.height; cy++) {
    for (let cx = 0; cx < grid.width; cx++) {
      if (!state.explored[cy * grid.width + cx]) continue;
      const walls = grid.walls[cy * grid.width + cx];
      const px = ox + cx * cell;
      const py = oy + cy * cell;
      for (const dir of DIRS) {
        if (!(walls & dir.bit)) continue;
        if (dir.name === 'west' && cx > 0 && state.explored[cy * grid.width + cx - 1]) continue;
        if (dir.name === 'north' && cy > 0 && state.explored[(cy - 1) * grid.width + cx]) continue;
        if (dir.bit === EAST) { ctx.moveTo(px + cell, py); ctx.lineTo(px + cell, py + cell); }
        else if (dir.bit === SOUTH) { ctx.moveTo(px, py + cell); ctx.lineTo(px + cell, py + cell); }
        else if (dir.name === 'north') { ctx.moveTo(px, py); ctx.lineTo(px + cell, py); }
        else { ctx.moveTo(px, py); ctx.lineTo(px, py + cell); }
      }
    }
  }
  ctx.stroke();

  const mark = (cx, cy, color, r) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(ox + (cx + 0.5) * cell, oy + (cy + 0.5) * cell, r, 0, Math.PI * 2);
    ctx.fill();
  };
  for (const door of state.floor.doors) {
    if (!door.open && state.explored[door.y * grid.width + door.x]) mark(door.x, door.y, door.color, cell * 0.42);
  }
  const brass = state.floor.brassKey;
  if (brass && !brass.taken && state.explored[brass.y * grid.width + brass.x]) {
    mark(brass.x, brass.y, '#c9920e', cell * 0.4);
  }
  for (const g of state.guardians) {
    const gx = Math.floor(g.x);
    const gy = Math.floor(g.y);
    if (state.explored[gy * grid.width + gx]) mark(gx, gy, '#b23a2e', cell * 0.3);
  }
  // The gate: solid once charted, a faint rumour with the compass.
  const gate = state.floor.gate;
  const gateSeen = state.explored[gate.y * grid.width + gate.x] || state.charms.has('compass');
  if (gateSeen) {
    const gx = ox + (gate.x + 0.5) * cell;
    const gy = oy + (gate.y + 0.5) * cell;
    const pulse = 1 + 0.25 * Math.sin(t / 350);
    ctx.fillStyle = '#f5b942';
    ctx.strokeStyle = '#7a5518';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(gx, gy, cell * 0.62 * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#3a2a10';
    ctx.font = `bold ${Math.max(9, cell * 0.72)}px Georgia, serif`;
    ctx.fillText('EXIT', gx, gy + cell * 0.24);
  }
  // You are here.
  const px = ox + state.player.x * cell;
  const py = oy + state.player.y * cell;
  ctx.fillStyle = '#e4572e';
  ctx.strokeStyle = '#fff3e0';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(px, py, Math.max(3.5, cell * 0.42), 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Compass rose in the corner.
  const rx = x + w - 26;
  const ry = y + h - 26;
  ctx.strokeStyle = '#8a6a3a';
  ctx.fillStyle = '#8a6a3a';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(rx, ry, 13, 0, Math.PI * 2);
  ctx.stroke();
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 - Math.PI / 2;
    ctx.beginPath();
    ctx.moveTo(rx, ry);
    ctx.lineTo(rx + Math.cos(a) * 12, ry + Math.sin(a) * 12);
    ctx.stroke();
  }
  ctx.font = 'bold 10px Georgia, serif';
  ctx.fillText('N', rx, ry - 16);
  void biome;
  ctx.restore();
}
