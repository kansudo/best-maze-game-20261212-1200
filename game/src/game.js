// The Cartographer's Descent — game state, input, guardians, and modes.
// You are a mapmaker descending 64 maze floors across 8 biomes. Each floor:
// find the brass key, open what doors you must, dodge the guardians, and
// reach the glowing EXIT gate while your parchment map inks itself in.
// Modes: Campaign (64 floors, medals), Time Attack (5 floors, one clock),
// Endless Descent (deeper until you fall), Daily Map (today's seed).

import { BIOMES, GUARDIANS, ITEMS, HAZARDS, MODES, DIFFICULTIES, CAMPAIGN_FLOORS, campaignFloor } from './catalog.js';
import { generateFloor, findPath, distanceField, DIRS } from './maze-gen.js';
import { drawScene, drawMinimap, cameraFor } from './render.js';
import { SoundBoard } from './audio.js';
import { makeRng, friendlySeed } from './rng.js';

const $ = (id) => document.getElementById(id);
const board = $('board');
const ctx = board.getContext('2d');
const minimap = $('minimap');
const mmCtx = minimap.getContext('2d');
const sound = new SoundBoard();

const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');

// --- persistent records ------------------------------------------------------
const SAVE_KEY = 'cartographers-descent-v1';
let save = { medals: {}, best: {}, endlessBest: 0, muted: false };
try { save = { ...save, ...JSON.parse(localStorage.getItem(SAVE_KEY) || '{}') }; } catch { /* fresh chart */ }
const persist = () => { if (SHOT) return; try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch { /* private mode */ } };
sound.setMuted(!!save.muted);
$('btn-mute').textContent = save.muted ? '🔇' : '🔊';

// --- run and floor state -----------------------------------------------------
let settings = { mode: 'campaign', difficulty: 'explorer' };
let run = null; // { mode, floorNo, totalFloors, clockLeft, score, heartsCarry, seedBase }
let state = null; // per-floor state, see startFloor
let screen = 'title'; // title | playing | paused | win | over
let keysDown = new Set();
let clickPath = null;
let lastHudAt = 0;
let toastTimer = null;

function difficulty() {
  return DIFFICULTIES.find((d) => d.id === settings.difficulty) || DIFFICULTIES[1];
}

function toast(text, ms = 2600) {
  const el = $('toast');
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}

function objectiveText() {
  if (!state) return '';
  const { floor } = state;
  if (floor.brassKey && !state.hasBrassKey) {
    return '⚷ Find the <b>brass key</b>, then reach the <b>EXIT gate</b>';
  }
  return '✦ Reach the <b>glowing EXIT gate</b>';
}

function specForRunFloor() {
  if (run.mode === 'campaign') return campaignFloor(run.floorNo);
  if (run.mode === 'daily') {
    const today = new Date();
    const stamp = `${today.getFullYear()}-${today.getMonth() + 1}-${today.getDate()}`;
    const biome = BIOMES[(today.getDate() + today.getMonth()) % BIOMES.length];
    return {
      n: 40, biome, title: `Daily Map — ${stamp} · ${biome.name}`,
      width: 31, height: 27, seed: `daily-${stamp}`,
      keys: 1, doors: 2, guardians: 7, gems: 14, hazards: 14, cracked: 4, par: 210,
    };
  }
  if (run.mode === 'timeattack') {
    const biome = BIOMES[(run.floorNo * 2 + 1) % BIOMES.length];
    const size = 17 + run.floorNo * 3;
    return {
      n: 20 + run.floorNo, biome, title: `Time Attack ${run.floorNo}/5 — ${biome.name}`,
      width: size, height: size - 3, seed: `${run.seedBase}-ta-${run.floorNo}`,
      keys: 1, doors: run.floorNo >= 3 ? 1 : 0, guardians: 3 + run.floorNo,
      gems: 8, hazards: 6 + run.floorNo * 2, cracked: 2, par: 60 + size * 3,
    };
  }
  // Endless: biome cycles, floors grow, guardians multiply.
  const depth = run.floorNo;
  const biome = BIOMES[(depth - 1) % BIOMES.length];
  const size = Math.min(45, 15 + depth * 2);
  return {
    n: depth, biome, title: `Endless Descent — depth ${depth} · ${biome.name}`,
    width: size, height: Math.max(13, size - 3), seed: `${run.seedBase}-deep-${depth}`,
    keys: 1, doors: Math.min(3, Math.floor(depth / 3)), guardians: 3 + depth,
    gems: 8 + depth, hazards: 6 + depth * 2, cracked: 3, par: 60 + size * 4,
  };
}

function startFloor() {
  const spec = specForRunFloor();
  const biome = spec.biome;
  const diff = difficulty();
  const floor = generateFloor({ ...spec, guardianScale: diff.guardianCount }, biome);
  const hearts = run.heartsCarry ?? diff.hearts;
  state = {
    floor,
    biome,
    player: {
      x: floor.start.x + 0.5, y: floor.start.y + 0.5, vx: 0, vy: 0,
      facing: -Math.PI / 2, hearts, maxHearts: Math.max(hearts, diff.hearts),
      invuln: 0, rooted: 0, stamina: 1, cellX: floor.start.x, cellY: floor.start.y,
    },
    guardians: floor.guardians.map((g, i) => ({
      kind: g.kind, x: g.x + 0.5, y: g.y + 0.5, home: g.home,
      state: GUARDIANS[g.kind].behaviour === 'sleep' ? 'sleep' : 'roam',
      path: null, pathI: 0, repath: Math.random() * 0.5, facing: Math.random() * 6.28,
      alert: false, frozen: 0, seedPhase: i * 1.37, carryingGem: false,
      fuse: 0, cooldown: 0, patrolTarget: null, wakeTimer: 0,
    })),
    explored: new Uint8Array(floor.grid.width * floor.grid.height),
    time: 0, steps: 0, gemsGot: 0, gemsTotal: floor.gems.length,
    hasBrassKey: false, doorKeysHeld: new Set(),
    inventory: { shield: 0, bomb: 0, freeze: 0, scroll: 0 },
    charms: new Set(), shieldUp: false,
    particles: [], floaters: [], shake: 0, flash: 0,
    darkness: Math.min(0.92, biome.dark * diff.darkScale),
    teleportCooldown: 0, lockedToastAt: 0, finished: false,
  };
  clickPath = null;
  markExplored();
  $('hud-floor').textContent = `${spec.title} · ${MODES.find((m) => m.id === run.mode).name} · ${diff.name}`;
  $('objective').innerHTML = objectiveText();
  $('objective').style.display = '';
  renderInventory();
  renderCharms();
  updateHud(true);
  sound.startMusic(biome.id);
}

function newRun(mode, opts = {}) {
  settings.mode = mode;
  run = {
    mode,
    floorNo: opts.floorNo || 1,
    totalFloors: mode === 'campaign' ? CAMPAIGN_FLOORS : mode === 'timeattack' ? 5 : Infinity,
    clockLeft: mode === 'timeattack' ? 420 : null,
    score: 0,
    heartsCarry: null,
    seedBase: opts.seed || friendlySeed(makeRng(String(Date.now()))),
  };
  hideOverlays();
  screen = 'playing';
  startFloor();
  const spec = specForRunFloor();
  toast(`${spec.title} — ${spec.biome.tagline}`, 3400);
}

function hideOverlays() {
  for (const id of ['title-screen', 'win-screen', 'pause-screen', 'over-screen']) {
    $(id).classList.add('hidden');
  }
}

// --- exploration / map -------------------------------------------------------
function markExplored() {
  const { grid } = state.floor;
  const radius = state.charms.has('lantern') ? 3 : 2;
  const cx = Math.floor(state.player.x);
  const cy = Math.floor(state.player.y);
  for (let y = cy - radius; y <= cy + radius; y++) {
    for (let x = cx - radius; x <= cx + radius; x++) {
      if (x < 0 || y < 0 || x >= grid.width || y >= grid.height) continue;
      if (Math.hypot(x - cx, y - cy) <= radius + 0.4) state.explored[y * grid.width + x] = 1;
    }
  }
}

function exploredPercent() {
  let n = 0;
  for (const v of state.explored) n += v;
  return Math.round((n / state.explored.length) * 100);
}

// --- movement and collision --------------------------------------------------
const PLAYER_R = 0.32;

let lastBumpAt = 0;
function bumpSound() {
  if (state.time - lastBumpAt > 0.25) { lastBumpAt = state.time; sound.bump(); }
}

function doorAt(cx, cy) {
  return state.floor.doors.find((d) => !d.open && d.x === cx && d.y === cy);
}

function blockedDoorsSet() {
  return new Set(state.floor.doors
    .filter((d) => !d.open && !(state.doorKeysHeld && state.doorKeysHeld.has(d.colour)))
    .map((d) => d.y * state.floor.grid.width + d.x));
}

/** Try to move the player by (dx, dy) cells, sliding along walls. */
function movePlayer(dx, dy) {
  const p = state.player;
  const { grid } = state.floor;
  const tryAxis = (axis, delta) => {
    if (delta === 0) return;
    const nx = axis === 'x' ? p.x + delta : p.x;
    const ny = axis === 'y' ? p.y + delta : p.y;
    const cx = Math.floor(p.x);
    const cy = Math.floor(p.y);
    const walls = grid.walls[cy * grid.width + cx];
    // Wall planes of the current cell.
    if (axis === 'x' && delta > 0 && (walls & 2) && nx + PLAYER_R > cx + 1) { p.x = cx + 1 - PLAYER_R; bumpSound(); return; }
    if (axis === 'x' && delta < 0 && (walls & 8) && nx - PLAYER_R < cx) { p.x = cx + PLAYER_R; bumpSound(); return; }
    if (axis === 'y' && delta > 0 && (walls & 4) && ny + PLAYER_R > cy + 1) { p.y = cy + 1 - PLAYER_R; bumpSound(); return; }
    if (axis === 'y' && delta < 0 && (walls & 1) && ny - PLAYER_R < cy) { p.y = cy + PLAYER_R; bumpSound(); return; }
    // Corner posts: keep the circle out of wall corners of diagonal cells.
    const ncx = Math.floor(nx);
    const ncy = Math.floor(ny);
    if (ncx !== cx || ncy !== cy) {
      const door = doorAt(ncx, ncy);
      if (door) {
        if (state.doorKeysHeld.has(door.colour)) { openDoor(door); }
        else {
          if (state.time - state.lockedToastAt > 2) {
            state.lockedToastAt = state.time;
            sound.locked();
            toast(`A ${door.colour} door — it needs the ${door.colour} key ⚷`);
          }
          return;
        }
      }
    }
    if (axis === 'x') p.x = nx; else p.y = ny;
    // Clamp inside the world.
    p.x = Math.max(PLAYER_R, Math.min(grid.width - PLAYER_R, p.x));
    p.y = Math.max(PLAYER_R, Math.min(grid.height - PLAYER_R, p.y));
  };
  tryAxis('x', dx);
  tryAxis('y', dy);
}

function openDoor(door) {
  door.open = true;
  state.doorKeysHeld.delete(door.colour);
  sound.door();
  burst(door.x + 0.5, door.y + 0.5, door.color, 22);
  toast(`The ${door.colour} door grinds open`);
  $('stat-keys').innerHTML = keysHtml();
}

function keysHtml() {
  const parts = [];
  if (state.hasBrassKey) parts.push('<span style="color:#ffd166">⚷ brass</span>');
  for (const colour of state.doorKeysHeld) {
    const door = state.floor.doors.find((d) => d.colour === colour);
    parts.push(`<span style="color:${door ? door.color : '#fff'}">⚷ ${colour}</span>`);
  }
  return `⚷ <b>${parts.length ? parts.join(' · ') : '—'}</b>`;
}

function burst(x, y, color, n = 14, speed = 2.2) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = (0.4 + Math.random() * 0.6) * speed;
    state.particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
      life: 0.7, maxLife: 0.7, color, size: 2 + Math.random() * 3,
    });
  }
}

function floater(x, y, text, color = '#ffd166', size = 17) {
  state.floaters.push({ x, y, text, color, size, life: 1.4, maxLife: 1.4 });
}

// --- per-frame update --------------------------------------------------------
function hazardAt(cx, cy) {
  return state.floor.hazards.find((h) => h.x === cx && h.y === cy);
}

function hazardActive(hz, t) {
  const cycle = (t / 1.6 + hz.phase) % 1;
  return cycle > 0.08 && cycle < 0.45;
}

function updatePlayer(dt) {
  const p = state.player;
  const cx = Math.floor(p.x);
  const cy = Math.floor(p.y);
  const hz = hazardAt(cx, cy);

  let ix = 0;
  let iy = 0;
  if (keysDown.has('left')) ix -= 1;
  if (keysDown.has('right')) ix += 1;
  if (keysDown.has('up')) iy -= 1;
  if (keysDown.has('down')) iy += 1;
  if (ix || iy) clickPath = null;
  if (!ix && !iy && clickPath && clickPath.length) {
    const target = clickPath[0];
    const dx = target.x + 0.5 - p.x;
    const dy = target.y + 0.5 - p.y;
    if (Math.hypot(dx, dy) < 0.12) clickPath.shift();
    else { ix = dx; iy = dy; }
  }
  const len = Math.hypot(ix, iy);
  if (len > 0) { ix /= len; iy /= len; }

  const sprinting = keysDown.has('sprint') && p.stamina > 0.02 && len > 0;
  if (sprinting) p.stamina = Math.max(0, p.stamina - dt * 0.32);
  else p.stamina = Math.min(1, p.stamina + dt * 0.22);

  let speed = 4.6; // cells per second
  if (state.charms.has('boots')) speed *= 1.22;
  if (sprinting) speed *= 1.45;
  if (hz && hz.kind === 'mud') speed *= 0.45;
  if (state.guardians.some((g) => g.kind === 'freezer' && Math.hypot(g.x - p.x, g.y - p.y) < 2.3)) speed *= 0.55;
  if (p.rooted > 0) { p.rooted -= dt; speed = 0; }

  if (hz && hz.kind === 'ice' && len === 0) {
    // Glide: keep most of the velocity until a wall argues.
    p.vx *= Math.pow(0.25, dt);
    p.vy *= Math.pow(0.25, dt);
  } else {
    const accel = hz && hz.kind === 'ice' ? 3.2 : 26;
    p.vx += (ix * speed - p.vx) * Math.min(1, accel * dt);
    p.vy += (iy * speed - p.vy) * Math.min(1, accel * dt);
  }
  const beforeX = p.x;
  const beforeY = p.y;
  movePlayer(p.vx * dt, p.vy * dt);
  if (Math.abs(p.x - beforeX) < Math.abs(p.vx * dt) * 0.4) p.vx *= 0.2;
  if (Math.abs(p.y - beforeY) < Math.abs(p.vy * dt) * 0.4) p.vy *= 0.2;
  if (Math.hypot(p.vx, p.vy) > 0.4) p.facing = Math.atan2(p.vy, p.vx);

  const ncx = Math.floor(p.x);
  const ncy = Math.floor(p.y);
  if (ncx !== p.cellX || ncy !== p.cellY) {
    p.cellX = ncx;
    p.cellY = ncy;
    state.steps++;
    sound.footstep();
    markExplored();
    onEnterCell(ncx, ncy);
  }
  if (p.invuln > 0) p.invuln -= dt;
  if (state.teleportCooldown > 0) state.teleportCooldown -= dt;
}

function onEnterCell(cx, cy) {
  const hz = hazardAt(cx, cy);
  if (!hz) return;
  if (hz.kind === 'snare' && state.player.rooted <= 0) {
    state.player.rooted = 0.9;
    sound.snare();
    floater(cx + 0.5, cy, 'snared!', '#7fc46a');
  }
  if (hz.kind === 'teleporter' && hz.twin && state.teleportCooldown <= 0) {
    state.teleportCooldown = 1.2;
    burst(state.player.x, state.player.y, '#c4a6ff', 18);
    state.player.x = hz.twin.x + 0.5;
    state.player.y = hz.twin.y + 0.5;
    state.player.cellX = hz.twin.x;
    state.player.cellY = hz.twin.y;
    state.player.vx = 0;
    state.player.vy = 0;
    clickPath = null;
    sound.teleport();
    burst(state.player.x, state.player.y, '#c4a6ff', 18);
    markExplored();
    toast('The rune pair folds the corridor — you arrive elsewhere');
  }
}

function checkHazards(dt) {
  const p = state.player;
  const hz = hazardAt(Math.floor(p.x), Math.floor(p.y));
  if (hz && (hz.kind === 'spikes' || hz.kind === 'vent') && hazardActive(hz, state.time)) {
    if (p.invuln <= 0) {
      sound.spike();
      hurtPlayer(hz.kind === 'spikes' ? 'Thorn spikes!' : 'The vent erupts!', hz.x + 0.5, hz.y + 0.5);
    }
  }
  void dt;
}

function hurtPlayer(why, fromX, fromY) {
  const p = state.player;
  if (p.invuln > 0 || state.finished) return;
  if (state.shieldUp) {
    state.shieldUp = false;
    p.invuln = 1.4;
    sound.shield();
    floater(p.x, p.y - 0.6, 'shield blocks it!', '#a5d8ff', 18);
    burst(p.x, p.y, '#a5d8ff', 20);
    return;
  }
  p.hearts -= 1;
  p.invuln = 1.4;
  state.shake = 9;
  sound.hurt();
  floater(p.x, p.y - 0.6, why, '#ff8fa3', 19);
  const dx = p.x - fromX;
  const dy = p.y - fromY;
  const len = Math.hypot(dx, dy) || 1;
  p.vx = (dx / len) * 6;
  p.vy = (dy / len) * 6;
  updateHud(true);
  if (p.hearts <= 0) gameOver();
}

function checkPickups() {
  const p = state.player;
  const near = (c, r = 0.58) => Math.hypot(c.x + 0.5 - p.x, c.y + 0.5 - p.y) < r;
  for (const gem of state.floor.gems) {
    const attracted = state.charms.has('magnet') && Math.hypot(gem.x + 0.5 - p.x, gem.y + 0.5 - p.y) < 2.2;
    if (!gem.taken && (near(gem) || attracted)) {
      gem.taken = true;
      state.gemsGot++;
      run.score += 25;
      sound.gem(state.gemsGot);
      floater(gem.x + 0.5, gem.y, '◆ +25', '#7fe7ff', 15);
      burst(gem.x + 0.5, gem.y + 0.5, '#7fe7ff', 8, 1.4);
    }
  }
  for (const item of [...state.floor.charms, ...state.floor.tools]) {
    if (item.taken || !near(item)) continue;
    item.taken = true;
    const def = ITEMS[item.kind];
    if (def.kind === 'charm') {
      state.charms.add(item.kind);
      renderCharms();
      markExplored();
    } else {
      state.inventory[item.kind] = (state.inventory[item.kind] || 0) + 1;
      renderInventory();
    }
    sound.key();
    floater(item.x + 0.5, item.y, `${def.glyph} ${def.name}`, def.color, 17);
    toast(`${def.name} — ${def.blurb}`);
    burst(item.x + 0.5, item.y + 0.5, def.color, 16);
  }
  for (const heart of state.floor.hearts) {
    if (!heart.taken && near(heart)) {
      heart.taken = true;
      p.hearts = Math.min(p.maxHearts, p.hearts + 1);
      sound.key();
      floater(heart.x + 0.5, heart.y, '♥ +1', '#ff8fa3', 18);
      updateHud(true);
    }
  }
  for (const glass of state.floor.hourglasses) {
    if (!glass.taken && near(glass)) {
      glass.taken = true;
      if (run.mode === 'timeattack') run.clockLeft += 20;
      else state.time = Math.max(0, state.time - 10);
      sound.freeze();
      floater(glass.x + 0.5, glass.y, run.mode === 'timeattack' ? '⧗ +20s' : '⧗ −10s', '#f2e2b6', 17);
    }
  }
  for (const key of state.floor.doorKeys) {
    if (!key.taken && near(key)) {
      key.taken = true;
      state.doorKeysHeld.add(key.colour);
      sound.key();
      floater(key.x + 0.5, key.y, `⚷ ${key.colour} key`, key.color, 18);
      toast(`You take the ${key.colour} key — its door will open`);
      $('stat-keys').innerHTML = keysHtml();
    }
  }
  const brass = state.floor.brassKey;
  if (brass && !brass.taken && near(brass, 0.62)) {
    brass.taken = true;
    state.hasBrassKey = true;
    sound.key();
    state.flash = 0.35;
    floater(brass.x + 0.5, brass.y, '⚷ BRASS KEY!', '#ffd166', 21);
    burst(brass.x + 0.5, brass.y + 0.5, '#ffd166', 30, 3);
    $('objective').innerHTML = objectiveText();
    $('stat-keys').innerHTML = keysHtml();
    toast('The gate is unlocked — run for the EXIT ✦');
  }
  // The gate itself.
  const gate = state.floor.gate;
  if (Math.hypot(gate.x + 0.5 - p.x, gate.y + 0.5 - p.y) < 0.55) {
    if (!state.floor.brassKey || state.hasBrassKey) finishFloor();
    else if (state.time - state.lockedToastAt > 2.5) {
      state.lockedToastAt = state.time;
      sound.locked();
      toast('Locked. The brass key ⚷ is somewhere in the maze');
    }
  }
}

// --- guardians ---------------------------------------------------------------
function guardianPath(g, targetCell) {
  const def = GUARDIANS[g.kind];
  const blocked = def.behaviour === 'phase' ? null : blockedDoorsSet();
  const from = { x: Math.floor(g.x), y: Math.floor(g.y) };
  const path = findPath(state.floor.grid, from, targetCell, blocked);
  if (path && path.length > 1) { g.path = path.slice(1); g.pathI = 0; }
  else g.path = null;
}

function randomReachableCell(minDistFromPlayer = 0) {
  const { grid } = state.floor;
  for (let tries = 0; tries < 24; tries++) {
    const cell = { x: Math.floor(Math.random() * grid.width), y: Math.floor(Math.random() * grid.height) };
    if (Math.hypot(cell.x - state.player.x, cell.y - state.player.y) >= minDistFromPlayer) return cell;
  }
  return { x: grid.width - 1, y: 0 };
}

function updateGuardian(g, dt) {
  const def = GUARDIANS[g.kind];
  const p = state.player;
  if (g.frozen > 0) { g.frozen -= dt; g.alert = false; return; }
  if (g.cooldown > 0) g.cooldown -= dt;
  const distToPlayer = Math.hypot(g.x - p.x, g.y - p.y);
  const sense = def.sense * (state.charms.has('cloak') ? 0.55 : 1);
  const seesPlayer = sense > 0 && distToPlayer < sense;

  // Behaviour state.
  if (def.behaviour === 'sleep') {
    if (g.state === 'sleep' && distToPlayer < sense) {
      g.state = 'chase';
      g.wakeTimer = 5;
      sound.wakeGuardian();
      floater(g.x, g.y - 0.7, 'it wakes!', '#cfe8ff', 16);
    } else if (g.state === 'chase') {
      g.wakeTimer -= dt;
      if (g.wakeTimer <= 0 && !seesPlayer) g.state = 'sleep';
    }
  } else if (def.behaviour === 'ambush') {
    g.state = seesPlayer ? 'chase' : 'still';
  } else if (def.behaviour === 'steal') {
    g.state = g.carryingGem ? 'flee' : 'seek';
  } else if (['chase', 'phase', 'freeze', 'burst', 'split'].includes(def.behaviour)) {
    g.state = seesPlayer ? 'chase' : 'roam';
  } else {
    g.state = 'roam';
  }
  g.alert = g.state === 'chase';

  // Burster fuse.
  if (def.behaviour === 'burst' && distToPlayer < 1.25 && g.cooldown <= 0) {
    g.fuse += dt;
    if (g.fuse > 0.55) {
      g.fuse = 0;
      g.cooldown = 3.5;
      sound.bomb();
      burst(g.x, g.y, '#ff9a5c', 34, 3.6);
      state.shake = Math.max(state.shake, 7);
      if (distToPlayer < 1.9) hurtPlayer('Cinder burst!', g.x, g.y);
      g.x = g.home.x + 0.5;
      g.y = g.home.y + 0.5;
      g.path = null;
      return;
    }
  } else if (g.fuse > 0) g.fuse = Math.max(0, g.fuse - dt * 2);

  // Choose where to go.
  g.repath -= dt;
  const needsPath = !g.path || g.pathI >= g.path.length;
  if (g.state === 'chase' && g.repath <= 0) {
    guardianPath(g, { x: Math.floor(p.x), y: Math.floor(p.y) });
    g.repath = 0.45;
  } else if (g.state === 'seek' && needsPath && g.repath <= 0) { g.repath = 0.8;
    const gem = state.floor.gems.find((gm) => !gm.taken);
    if (gem) guardianPath(g, { x: gem.x, y: gem.y });
    else g.state = 'roam';
  } else if (g.state === 'flee' && needsPath && g.repath <= 0) { g.repath = 0.8;
    guardianPath(g, randomReachableCell(9));
  } else if (g.state === 'roam' && needsPath && g.repath <= 0) {
    if (def.behaviour === 'patrol') {
      if (!g.patrolTarget || (Math.floor(g.x) === g.patrolTarget.x && Math.floor(g.y) === g.patrolTarget.y)) {
        g.patrolTarget = randomReachableCell(0);
      }
      guardianPath(g, g.patrolTarget);
    } else {
      guardianPath(g, randomReachableCell(0));
    }
    g.repath = 0.6;
  }

  // Follow the path.
  let speed = def.speed * difficulty().guardianSpeed;
  if (g.state === 'chase' && def.behaviour === 'ambush') speed *= 1.15;
  if (g.state === 'still' || g.state === 'sleep') speed = 0;
  const hz = hazardAt(Math.floor(g.x), Math.floor(g.y));
  if (hz && hz.kind === 'mud') speed *= 0.5;
  if (g.path && g.pathI < g.path.length && speed > 0) {
    const target = g.path[g.pathI];
    const dx = target.x + 0.5 - g.x;
    const dy = target.y + 0.5 - g.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 0.09) g.pathI++;
    else {
      g.x += (dx / dist) * Math.min(dist, speed * dt);
      g.y += (dy / dist) * Math.min(dist, speed * dt);
      g.facing = Math.atan2(dy, dx);
    }
  }

  // Thief grabs a gem it stands on.
  if (def.behaviour === 'steal' && !g.carryingGem) {
    const gem = state.floor.gems.find((gm) => !gm.taken && Math.hypot(gm.x + 0.5 - g.x, gm.y + 0.5 - g.y) < 0.5);
    if (gem) {
      gem.taken = true;
      g.carryingGem = true;
      g.path = null;
      sound.steal();
      floater(g.x, g.y - 0.7, '◆ stolen!', '#e5c15c', 16);
    }
  }

  // Contact.
  if (distToPlayer < 0.62 && !state.finished) {
    if (def.behaviour === 'steal' && g.carryingGem) {
      g.carryingGem = false;
      state.gemsGot++;
      run.score += 50;
      sound.gem(7);
      floater(g.x, g.y - 0.7, '◆ recovered +50', '#7fe7ff', 17);
      g.cooldown = 2;
      guardianPath(g, randomReachableCell(8));
    } else if (def.hearts > 0 && def.behaviour !== 'burst') {
      hurtPlayer(`${def.name}!`, g.x, g.y);
    }
  }
}

// --- tools -------------------------------------------------------------------
const TOOL_ORDER = ['shield', 'bomb', 'freeze', 'scroll'];

function useTool(kind) {
  if (screen !== 'playing' || !state.inventory[kind]) return;
  const p = state.player;
  if (kind === 'shield') {
    if (state.shieldUp) { toast('Your aegis is already up'); return; }
    state.shieldUp = true;
    sound.shield();
    floater(p.x, p.y - 0.7, '⛨ aegis up', '#a5d8ff', 17);
  } else if (kind === 'bomb') {
    const cracked = state.floor.cracked
      .filter((c) => !c.broken)
      .sort((a, b) => Math.hypot(a.x + 0.5 - p.x, a.y + 0.5 - p.y) - Math.hypot(b.x + 0.5 - p.x, b.y + 0.5 - p.y))[0];
    if (!cracked || Math.hypot(cracked.x + 0.5 - p.x, cracked.y + 0.5 - p.y) > 1.8) {
      toast('No cracked wall in reach — stand beside one (pale fractures)');
      return;
    }
    cracked.broken = true;
    const { grid } = state.floor;
    grid.walls[cracked.y * grid.width + cracked.x] &= ~cracked.bit;
    grid.walls[cracked.ny * grid.width + cracked.nx] &= ~cracked.opposite;
    sound.bomb();
    state.shake = 10;
    burst((cracked.x + cracked.nx) / 2 + 0.5, (cracked.y + cracked.ny) / 2 + 0.5, '#ffb37a', 36, 3.4);
    floater(p.x, p.y - 0.7, '✸ shortcut blasted!', '#ffb37a', 18);
    markExplored();
  } else if (kind === 'freeze') {
    for (const g of state.guardians) g.frozen = 5;
    sound.freeze();
    state.flash = 0.25;
    floater(p.x, p.y - 0.7, '❄ guardians frozen', '#cfe8ff', 18);
  } else if (kind === 'scroll') {
    state.explored.fill(1);
    sound.scroll();
    floater(p.x, p.y - 0.7, '▤ the whole map, inked', '#f2e2b6', 18);
    toast('Survey scroll: every corridor is on your map');
  }
  state.inventory[kind]--;
  renderInventory();
}

// --- finishing -----------------------------------------------------------------
function medalFor() {
  const spec = state.floor.spec;
  const gemRatio = state.gemsTotal ? state.gemsGot / state.gemsTotal : 1;
  if (state.time <= spec.par && gemRatio >= 0.6) return { icon: '🥇', name: 'Gold' };
  if (state.time <= spec.par * 1.6) return { icon: '🥈', name: 'Silver' };
  if (state.time <= spec.par * 2.4 || gemRatio >= 0.8) return { icon: '🥉', name: 'Bronze' };
  return { icon: '🗺', name: 'Charted' };
}

function fmtTime(sec) {
  const m = Math.floor(sec / 60);
  const s = sec - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

function finishFloor() {
  if (state.finished) return;
  state.finished = true;
  sound.win();
  state.flash = 0.5;
  const gate = state.floor.gate;
  for (let i = 0; i < 3; i++) {
    burst(gate.x + 0.5, gate.y + 0.5, ['#ffd166', '#7fe7ff', '#b8e986'][i], 26, 3.2);
  }
  const medal = medalFor();
  const timeBonus = Math.max(0, Math.round((state.floor.spec.par * 1.5 - state.time) * 2));
  const floorScore = 200 + state.gemsGot * 25 + timeBonus + exploredPercent();
  run.score += floorScore;
  run.heartsCarry = Math.min(state.player.maxHearts, state.player.hearts + (run.mode === 'endless' ? 0 : 1));

  if (run.mode === 'campaign') {
    const prev = save.medals[run.floorNo];
    const rank = { '🥇': 4, '🥈': 3, '🥉': 2, '🗺': 1 };
    if (!prev || rank[medal.icon] > rank[prev]) save.medals[run.floorNo] = medal.icon;
    const prevBest = save.best[run.floorNo];
    if (!prevBest || state.time < prevBest) save.best[run.floorNo] = Math.round(state.time * 10) / 10;
    persist();
  }

  const isLast = run.floorNo >= run.totalFloors;
  $('win-heading').textContent = isLast && run.mode === 'campaign'
    ? 'The whole descent, charted! 🏆'
    : isLast && run.mode === 'timeattack'
      ? 'Time Attack complete! ⏱'
      : run.mode === 'daily'
        ? "Today's map, charted! ✦"
        : `${state.floor.spec.title.split(' — ')[0]} charted!`;
  $('win-medal').textContent = medal.icon;
  $('win-stats').innerHTML = [
    ['Medal', `${medal.icon} ${medal.name}`],
    ['Time', fmtTime(state.time)],
    ['Steps', state.steps],
    ['Star gems', `${state.gemsGot}/${state.gemsTotal}`],
    ['Map charted', `${exploredPercent()}%`],
    ['Hearts left', '♥'.repeat(state.player.hearts) || '—'],
    ['Floor score', floorScore],
    ['Run score', run.score],
    ...(run.mode === 'timeattack' ? [['Clock left', fmtTime(Math.max(0, run.clockLeft))]] : []),
  ].map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('');
  $('btn-next').textContent = isLast ? 'Back to title' : run.mode === 'endless' ? `Descend to depth ${run.floorNo + 1} ▶` : 'Next floor ▶';
  $('btn-next').style.display = run.mode === 'daily' ? 'none' : '';
  $('objective').style.display = 'none';
  screen = 'win';
  setTimeout(() => { if (screen === 'win') $('win-screen').classList.remove('hidden'); }, 650);
}

function gameOver() {
  if (state.finished) return;
  state.finished = true;
  sound.lose();
  if (run.mode === 'endless') {
    save.endlessBest = Math.max(save.endlessBest || 0, run.score);
    persist();
    $('over-heading').textContent = `The descent ends at depth ${run.floorNo}`;
    $('over-text').textContent = `Score ${run.score} · best ${save.endlessBest}. The guardians keep the deeper maps — for now.`;
  } else if (run.mode === 'timeattack' && run.clockLeft <= 0) {
    $('over-heading').textContent = 'Out of time ⏱';
    $('over-text').textContent = `You charted ${run.floorNo - 1} of 5 floors. Hourglasses ⧗ add 20 seconds — grab them.`;
  } else {
    $('over-heading').textContent = 'The map goes dark…';
    $('over-text').textContent = 'The guardians escort you back to the stair. Your chart of this floor is kept in your head — try again.';
  }
  screen = 'over';
  setTimeout(() => { if (screen === 'over') $('over-screen').classList.remove('hidden'); }, 500);
}

// --- HUD ---------------------------------------------------------------------
function updateHud(force = false) {
  if (!state) return;
  const now = performance.now();
  if (!force && now - lastHudAt < 120) return;
  lastHudAt = now;
  $('stat-time').textContent = run && run.mode === 'timeattack'
    ? `⏳ ${fmtTime(Math.max(0, run.clockLeft))}`
    : fmtTime(state.time);
  $('stat-steps').textContent = state.steps;
  $('stat-gems').textContent = `${state.gemsGot}/${state.gemsTotal}`;
  $('stat-hearts').innerHTML = `<b>${'♥'.repeat(Math.max(0, state.player.hearts))}${'♡'.repeat(Math.max(0, state.player.maxHearts - state.player.hearts))}</b>`;
  $('stat-explored').innerHTML = `🗺 <b>${exploredPercent()}%</b>`;
  $('stamina-fill').style.width = `${Math.round(state.player.stamina * 100)}%`;
}

function renderInventory() {
  const el = $('inventory');
  el.innerHTML = TOOL_ORDER.map((kind, i) => {
    const def = ITEMS[kind];
    const count = state ? state.inventory[kind] || 0 : 0;
    return `<button class="tool ${count ? '' : 'empty'}" data-tool="${kind}" title="${def.name} — ${def.blurb}">
      <span class="glyph" style="color:${def.color}">${def.glyph}</span>
      <span class="tool-name">${def.name}</span>
      <span class="tool-key">[${i + 1}] × ${count}</span>
    </button>`;
  }).join('');
  for (const btn of el.querySelectorAll('[data-tool]')) {
    btn.addEventListener('click', () => { sound.wake(); useTool(btn.dataset.tool); });
  }
}

function renderCharms() {
  const el = $('charms');
  if (!state || state.charms.size === 0) {
    el.innerHTML = '<b>Charms:</b> none yet — boots, lantern, compass, cloak and magnet hide in the maze.';
    return;
  }
  el.innerHTML = '<b>Charms:</b> ' + [...state.charms]
    .map((kind) => `<span style="color:${ITEMS[kind].color}">${ITEMS[kind].glyph}</span> ${ITEMS[kind].name}`)
    .join(' · ');
}

// --- input ---------------------------------------------------------------------
const KEYMAP = {
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
  ShiftLeft: 'sprint', ShiftRight: 'sprint',
};

window.addEventListener('keydown', (e) => {
  sound.wake();
  if (KEYMAP[e.code]) {
    keysDown.add(KEYMAP[e.code]);
    if (screen === 'playing') e.preventDefault();
  }
  if (e.code.startsWith('Digit')) {
    const kind = TOOL_ORDER[Number(e.code.slice(5)) - 1];
    if (kind) useTool(kind);
  }
  if (e.code === 'KeyM') toggleMute();
  if (e.code === 'KeyP' || e.code === 'Escape') togglePause();
  if (e.code === 'KeyR' && (screen === 'playing' || screen === 'paused' || screen === 'over')) restartFloor();
  if (e.code === 'Enter' && screen === 'title') startFromTitle();
  if (e.code === 'Enter' && screen === 'win') nextFloor();
});

window.addEventListener('keyup', (e) => {
  if (KEYMAP[e.code]) keysDown.delete(KEYMAP[e.code]);
});

board.addEventListener('pointerdown', (e) => {
  sound.wake();
  if (screen !== 'playing' || !state) return;
  const rect = board.getBoundingClientRect();
  const px = ((e.clientX - rect.left) / rect.width) * board.width;
  const py = ((e.clientY - rect.top) / rect.height) * board.height;
  const cam = cameraFor(state, board.width, board.height);
  const cellX = Math.floor(cam.x + px / cam.cell);
  const cellY = Math.floor(cam.y + py / cam.cell);
  const { grid } = state.floor;
  if (cellX < 0 || cellY < 0 || cellX >= grid.width || cellY >= grid.height) return;
  const path = findPath(grid, { x: Math.floor(state.player.x), y: Math.floor(state.player.y) }, { x: cellX, y: cellY }, blockedDoorsSet());
  if (path && path.length > 1) {
    clickPath = path.slice(1);
    burst(cellX + 0.5, cellY + 0.5, '#ffd166', 8, 1.2);
    floater(cellX + 0.5, cellY, '✦', '#ffd166', 18);
  } else {
    toast('No open route there — a locked door may bar the way');
  }
});

// Touch: swipe and hold to walk that way.
let touchStart = null;
board.addEventListener('touchstart', (e) => {
  touchStart = { x: e.touches[0].clientX, y: e.touches[0].clientY };
}, { passive: true });
board.addEventListener('touchmove', (e) => {
  if (!touchStart) return;
  const dx = e.touches[0].clientX - touchStart.x;
  const dy = e.touches[0].clientY - touchStart.y;
  keysDown.delete('left'); keysDown.delete('right'); keysDown.delete('up'); keysDown.delete('down');
  if (Math.hypot(dx, dy) > 24) {
    if (Math.abs(dx) > Math.abs(dy)) keysDown.add(dx > 0 ? 'right' : 'left');
    else keysDown.add(dy > 0 ? 'down' : 'up');
  }
}, { passive: true });
board.addEventListener('touchend', () => {
  touchStart = null;
  keysDown.delete('left'); keysDown.delete('right'); keysDown.delete('up'); keysDown.delete('down');
});

// --- buttons and pickers ---------------------------------------------------------
function toggleMute() {
  save.muted = sound.setMuted(!sound.muted);
  $('btn-mute').textContent = save.muted ? '🔇' : '🔊';
  persist();
}

function togglePause() {
  if (screen === 'playing') {
    screen = 'paused';
    $('pause-screen').classList.remove('hidden');
  } else if (screen === 'paused') {
    screen = 'playing';
    $('pause-screen').classList.add('hidden');
  }
}

function restartFloor() {
  if (!run) return;
  run.heartsCarry = null;
  hideOverlays();
  screen = 'playing';
  startFloor();
  toast('Floor restarted — the ink is fresh');
}

function nextFloor() {
  if (!run) return;
  if (run.floorNo >= run.totalFloors || run.mode === 'daily') { showTitle(); return; }
  run.floorNo++;
  hideOverlays();
  screen = 'playing';
  startFloor();
  toast(specForRunFloor().title, 3000);
}

function showTitle() {
  screen = 'title';
  hideOverlays();
  $('title-screen').classList.remove('hidden');
  $('objective').style.display = 'none';
  buildLevelGrid();
  updateTitleBest();
}

function startFromTitle() {
  sound.wake();
  sound.click();
  newRun(settings.mode);
}

$('btn-start').addEventListener('click', startFromTitle);
$('btn-mute').addEventListener('click', () => { sound.wake(); toggleMute(); });
$('btn-pause').addEventListener('click', togglePause);
$('btn-restart').addEventListener('click', restartFloor);
$('btn-menu').addEventListener('click', showTitle);
$('btn-resume').addEventListener('click', togglePause);
$('btn-pause-restart').addEventListener('click', restartFloor);
$('btn-pause-menu').addEventListener('click', showTitle);
$('btn-next').addEventListener('click', nextFloor);
$('btn-replay').addEventListener('click', restartFloor);
$('btn-win-menu').addEventListener('click', showTitle);
$('btn-retry').addEventListener('click', () => {
  if (run && run.mode === 'endless') newRun('endless');
  else if (run && run.mode === 'timeattack') newRun('timeattack');
  else restartFloor();
});
$('btn-over-menu').addEventListener('click', showTitle);

function buildPickers() {
  $('mode-picker').innerHTML = MODES.map((m) =>
    `<button data-mode="${m.id}" class="${settings.mode === m.id ? 'selected' : ''}">${m.name}<small>${m.blurb}</small></button>`).join('');
  $('difficulty-picker').innerHTML = DIFFICULTIES.map((d) =>
    `<button data-diff="${d.id}" class="${settings.difficulty === d.id ? 'selected' : ''}">${d.name}<small>${d.hearts} hearts</small></button>`).join('');
  for (const btn of $('mode-picker').querySelectorAll('[data-mode]')) {
    btn.addEventListener('click', () => { settings.mode = btn.dataset.mode; sound.wake(); sound.click(); buildPickers(); });
  }
  for (const btn of $('difficulty-picker').querySelectorAll('[data-diff]')) {
    btn.addEventListener('click', () => { settings.difficulty = btn.dataset.diff; sound.wake(); sound.click(); buildPickers(); });
  }
}

function buildLevelGrid() {
  const grid = $('level-grid');
  grid.innerHTML = Array.from({ length: CAMPAIGN_FLOORS }, (_, i) => {
    const n = i + 1;
    const biome = BIOMES[Math.floor(i / 8)];
    return `<button data-floor="${n}" title="${campaignFloor(n).title}" style="border-top:3px solid ${biome.wallTop}">${n}<span class="medal">${save.medals[n] || ''}</span></button>`;
  }).join('');
  for (const btn of grid.querySelectorAll('[data-floor]')) {
    btn.addEventListener('click', () => {
      sound.wake();
      newRun('campaign', { floorNo: Number(btn.dataset.floor) });
    });
  }
}

function buildLegend() {
  const guardians = Object.values(GUARDIANS).map((g) => `<span style="color:${g.body}">●</span> ${g.name}`).join(' · ');
  const items = Object.values(ITEMS).map((i) => `<span style="color:${i.color}">${i.glyph}</span> ${i.name}`).join(' · ');
  const hazards = Object.values(HAZARDS).map((h) => `<span style="color:${h.color}">${h.glyph}</span> ${h.name}`).join(' · ');
  $('legend').innerHTML =
    `<span><b>Guardians</b> ${guardians}</span>` +
    `<span><b>Tools &amp; treasure</b> ${items}</span>` +
    `<span><b>Hazards</b> ${hazards}</span>`;
}

function updateTitleBest() {
  const medals = Object.values(save.medals).length;
  const golds = Object.values(save.medals).filter((m) => m === '🥇').length;
  $('title-best').textContent = medals
    ? `Your chart so far: ${medals}/64 floors medalled · ${golds} gold · endless best ${save.endlessBest || 0}`
    : 'No floors charted yet — the first map is the hardest to start.';
}

$('btn-seed-play').addEventListener('click', () => {
  const seed = $('seed-input').value.trim() || friendlySeed(makeRng(String(Date.now())));
  $('seed-input').value = seed;
  sound.wake();
  newRun('endless', { seed });
  toast(`Seed ${seed} — same seed, same descent`);
});

$('btn-seed-copy').addEventListener('click', async () => {
  const seed = $('seed-input').value.trim() || (run ? run.seedBase : 'quartz-7319');
  const url = `${location.origin}${location.pathname}?seed=${encodeURIComponent(seed)}`;
  try {
    await navigator.clipboard.writeText(url);
    toast('Share link copied — it opens this exact descent');
  } catch {
    $('seed-input').value = seed;
    toast(`Share this seed: ${seed}`);
  }
});

// --- main loop -------------------------------------------------------------------
let lastFrame = performance.now();

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;
  if (!state) return;
  if (screen === 'playing' && !SHOT) {
    state.time += dt;
    if (run.mode === 'timeattack') {
      run.clockLeft -= dt;
      if (run.clockLeft <= 0) { run.clockLeft = 0; gameOver(); }
    }
    updatePlayer(dt);
    checkHazards(dt);
    checkPickups();
    for (const g of state.guardians) updateGuardian(g, dt);
    updateHud();
  }
  // Particles and floaters animate even on the win screen.
  for (const p of state.particles) {
    p.x += p.vx * dt; p.y += p.vy * dt;
    p.vx *= 0.92; p.vy *= 0.92;
    p.life -= dt;
  }
  state.particles = state.particles.filter((p) => p.life > 0);
  for (const f of state.floaters) { f.y -= dt * 0.55; f.life -= dt; }
  state.floaters = state.floaters.filter((f) => f.life > 0);
  state.shake = Math.max(0, state.shake - dt * 26);
  state.flash = Math.max(0, state.flash - dt * 0.9);
  drawScene(ctx, state, board.width, board.height, now);
  drawMinimap(mmCtx, state, 4, 4, minimap.width - 8, minimap.height - 8, now);
}

// --- screenshot scenes (?shot=play|title|danger|win) ------------------------------
function stageShotScene(name) {
  // Walk the solution partway so the parchment map is visibly half-inked,
  // exactly as a real run looks mid-floor.
  const walkSolution = (fraction) => {
    const solution = state.floor.solution;
    const upto = Math.floor(solution.length * fraction);
    for (let i = 0; i <= upto; i++) {
      state.player.x = solution[i].x + 0.5;
      state.player.y = solution[i].y + 0.5;
      state.player.cellX = solution[i].x;
      state.player.cellY = solution[i].y;
      markExplored();
    }
    state.steps = upto + Math.floor(upto * 0.35);
    const next = solution[Math.min(solution.length - 1, upto + 1)];
    state.player.facing = Math.atan2(next.y + 0.5 - state.player.y, next.x + 0.5 - state.player.x);
    for (const gem of state.floor.gems) {
      if (state.explored[gem.y * state.floor.grid.width + gem.x] && Math.random() < 0.75) {
        gem.taken = true;
        state.gemsGot++;
      }
    }
    return upto;
  };
  const placeGuardiansNear = (solution, upto) => {
    state.guardians.forEach((g, i) => {
      const cell = solution[Math.min(solution.length - 1, upto + 3 + i * 3)] || solution[upto];
      g.x = cell.x + 0.5;
      g.y = cell.y + 0.5;
      g.alert = i === 0;
      g.facing = Math.PI;
    });
  };

  if (name === 'title') {
    newRun('campaign', { floorNo: 9 });
    walkSolution(0.42);
    state.time = 74.2;
    showTitle();
    $('objective').style.display = 'none';
  } else if (name === 'danger') {
    newRun('campaign', { floorNo: 46 }); // Violet Deep, dark, phasers
    const upto = walkSolution(0.48);
    state.charms.add('lantern');
    state.charms.add('compass');
    state.inventory = { shield: 1, bomb: 1, freeze: 1, scroll: 0 };
    state.hasBrassKey = false;
    state.time = 96.4;
    placeGuardiansNear(state.floor.solution, upto);
    renderInventory(); renderCharms(); updateHud(true);
    $('objective').innerHTML = objectiveText();
  } else if (name === 'win') {
    newRun('campaign', { floorNo: 22 });
    walkSolution(0.97);
    state.hasBrassKey = true;
    if (state.floor.brassKey) state.floor.brassKey.taken = true;
    state.time = 118.6;
    state.gemsGot = Math.max(0, state.gemsTotal - 2);
    for (const gem of state.floor.gems.slice(0, state.gemsGot)) gem.taken = true;
    state.explored.fill(1);
    finishFloor();
    $('win-screen').classList.remove('hidden');
    updateHud(true);
  } else {
    // play: the cover — mid-run, key in hand, gate ahead, map half-inked.
    newRun('campaign', { floorNo: 30 }); // Rose Conservatory, doors + statue
    const upto = walkSolution(0.58);
    state.hasBrassKey = true;
    if (state.floor.brassKey) state.floor.brassKey.taken = true;
    state.charms.add('compass');
    state.charms.add('boots');
    state.inventory = { shield: 1, bomb: 2, freeze: 1, scroll: 1 };
    state.time = 83.4;
    state.player.hearts = 3;
    placeGuardiansNear(state.floor.solution, upto);
    $('stat-keys').innerHTML = keysHtml();
    renderInventory(); renderCharms(); updateHud(true);
    $('objective').innerHTML = objectiveText();
  }
  screen = name === 'title' ? 'title' : name === 'win' ? 'win' : 'playing';
}

// --- boot -------------------------------------------------------------------------
buildPickers();
buildLevelGrid();
buildLegend();
updateTitleBest();
renderInventory();
renderCharms();

if (SHOT) {
  stageShotScene(SHOT);
} else if (params.get('seed')) {
  $('seed-input').value = params.get('seed');
  newRun('endless', { seed: params.get('seed') });
  toast(`Seed ${params.get('seed')} — the same descent your friend charted`);
} else {
  // A living maze behind the title, so the first screen already shows the game.
  newRun('campaign', { floorNo: 9 });
  const solution = state.floor.solution;
  const upto = Math.floor(solution.length * 0.42);
  for (let i = 0; i <= upto; i++) {
    state.player.x = solution[i].x + 0.5;
    state.player.y = solution[i].y + 0.5;
    markExplored();
  }
  showTitle();
}
requestAnimationFrame(frame);
