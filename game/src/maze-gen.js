// Maze generation for The Cartographer's Descent. Each biome carves its
// floors with a different algorithm, so the texture of the corridors changes
// as you descend: tight backtracker switchbacks, Prim's many short branches,
// Kruskal's even weave, hunt-and-kill's long runs, recursive division's
// rooms-within-rooms, Aldous-Broder's unbiased wander, braided loops, and
// room-and-corridor halls. Placement (gate, keys, doors, guardians, hazards,
// treasure) is distance-driven and verified solvable before a floor ships.

import { makeRng } from './rng.js';

export const NORTH = 1;
export const EAST = 2;
export const SOUTH = 4;
export const WEST = 8;
export const DIRS = [
  { bit: NORTH, dx: 0, dy: -1, opposite: SOUTH, name: 'north' },
  { bit: EAST, dx: 1, dy: 0, opposite: WEST, name: 'east' },
  { bit: SOUTH, dx: 0, dy: 1, opposite: NORTH, name: 'south' },
  { bit: WEST, dx: -1, dy: 0, opposite: EAST, name: 'west' },
];

const idx = (grid, x, y) => y * grid.width + x;
const inside = (grid, x, y) => x >= 0 && y >= 0 && x < grid.width && y < grid.height;

function blankGrid(width, height) {
  return { width, height, walls: new Uint8Array(width * height).fill(15) };
}

function carve(grid, x, y, dir) {
  const nx = x + dir.dx;
  const ny = y + dir.dy;
  if (!inside(grid, nx, ny)) return false;
  grid.walls[idx(grid, x, y)] &= ~dir.bit;
  grid.walls[idx(grid, nx, ny)] &= ~dir.opposite;
  return true;
}

function neighbours(grid, x, y) {
  const out = [];
  for (const dir of DIRS) {
    const nx = x + dir.dx;
    const ny = y + dir.dy;
    if (inside(grid, nx, ny)) out.push({ x: nx, y: ny, dir });
  }
  return out;
}

// --- the eight carvers -----------------------------------------------------

function carveBacktracker(grid, rng) {
  const seen = new Uint8Array(grid.width * grid.height);
  const stack = [{ x: 0, y: 0 }];
  seen[0] = 1;
  while (stack.length) {
    const cur = stack[stack.length - 1];
    const options = neighbours(grid, cur.x, cur.y).filter((n) => !seen[idx(grid, n.x, n.y)]);
    if (!options.length) { stack.pop(); continue; }
    const next = rng.pick(options);
    carve(grid, cur.x, cur.y, next.dir);
    seen[idx(grid, next.x, next.y)] = 1;
    stack.push({ x: next.x, y: next.y });
  }
}

function carvePrim(grid, rng) {
  const inTree = new Uint8Array(grid.width * grid.height);
  const frontier = [];
  const addFrontier = (x, y) => {
    for (const n of neighbours(grid, x, y)) {
      if (!inTree[idx(grid, n.x, n.y)]) frontier.push({ fromX: x, fromY: y, ...n });
    }
  };
  inTree[0] = 1;
  addFrontier(0, 0);
  while (frontier.length) {
    const i = rng.int(frontier.length);
    const edge = frontier[i];
    frontier.splice(i, 1);
    if (inTree[idx(grid, edge.x, edge.y)]) continue;
    carve(grid, edge.fromX, edge.fromY, edge.dir);
    inTree[idx(grid, edge.x, edge.y)] = 1;
    addFrontier(edge.x, edge.y);
  }
}

function carveKruskal(grid, rng) {
  const parent = Array.from({ length: grid.width * grid.height }, (_, i) => i);
  const find = (a) => (parent[a] === a ? a : (parent[a] = find(parent[a])));
  const edges = [];
  for (let y = 0; y < grid.height; y++) {
    for (let x = 0; x < grid.width; x++) {
      if (x + 1 < grid.width) edges.push({ x, y, dir: DIRS[1] });
      if (y + 1 < grid.height) edges.push({ x, y, dir: DIRS[2] });
    }
  }
  rng.shuffle(edges);
  for (const edge of edges) {
    const a = idx(grid, edge.x, edge.y);
    const b = idx(grid, edge.x + edge.dir.dx, edge.y + edge.dir.dy);
    if (find(a) !== find(b)) {
      parent[find(a)] = find(b);
      carve(grid, edge.x, edge.y, edge.dir);
    }
  }
}

function carveHuntKill(grid, rng) {
  const seen = new Uint8Array(grid.width * grid.height);
  let cur = { x: rng.int(grid.width), y: rng.int(grid.height) };
  seen[idx(grid, cur.x, cur.y)] = 1;
  let remaining = grid.width * grid.height - 1;
  while (remaining > 0) {
    const options = neighbours(grid, cur.x, cur.y).filter((n) => !seen[idx(grid, n.x, n.y)]);
    if (options.length) {
      const next = rng.pick(options);
      carve(grid, cur.x, cur.y, next.dir);
      cur = { x: next.x, y: next.y };
      seen[idx(grid, cur.x, cur.y)] = 1;
      remaining--;
      continue;
    }
    // Hunt: scan for an unvisited cell touching the carved region.
    let found = null;
    outer: for (let y = 0; y < grid.height; y++) {
      for (let x = 0; x < grid.width; x++) {
        if (seen[idx(grid, x, y)]) continue;
        const touching = neighbours(grid, x, y).filter((n) => seen[idx(grid, n.x, n.y)]);
        if (touching.length) { found = { x, y, via: rng.pick(touching) }; break outer; }
      }
    }
    if (!found) break;
    const back = DIRS.find((d) => d.dx === found.via.x - found.x && d.dy === found.via.y - found.y);
    carve(grid, found.x, found.y, back);
    cur = { x: found.x, y: found.y };
    seen[idx(grid, cur.x, cur.y)] = 1;
    remaining--;
  }
}

function carveDivision(grid, rng) {
  // Start open, then wall it up: clear every interior wall first.
  for (let y = 0; y < grid.height; y++) {
    for (let x = 0; x < grid.width; x++) {
      if (x + 1 < grid.width) carve(grid, x, y, DIRS[1]);
      if (y + 1 < grid.height) carve(grid, x, y, DIRS[2]);
    }
  }
  const divide = (x0, y0, w, h) => {
    if (w < 2 || h < 2) return;
    const vertical = w > h || (w === h && rng.chance(0.5));
    if (vertical) {
      const wallX = x0 + rng.int(w - 1); // wall between wallX and wallX+1
      const gapY = y0 + rng.int(h);
      for (let y = y0; y < y0 + h; y++) {
        if (y === gapY) continue;
        grid.walls[idx(grid, wallX, y)] |= EAST;
        grid.walls[idx(grid, wallX + 1, y)] |= WEST;
      }
      divide(x0, y0, wallX - x0 + 1, h);
      divide(wallX + 1, y0, x0 + w - wallX - 1, h);
    } else {
      const wallY = y0 + rng.int(h - 1);
      const gapX = x0 + rng.int(w);
      for (let x = x0; x < x0 + w; x++) {
        if (x === gapX) continue;
        grid.walls[idx(grid, x, wallY)] |= SOUTH;
        grid.walls[idx(grid, x, wallY + 1)] |= NORTH;
      }
      divide(x0, y0, w, wallY - y0 + 1);
      divide(x0, wallY + 1, w, y0 + h - wallY - 1);
    }
  };
  divide(0, 0, grid.width, grid.height);
}

function carveAldous(grid, rng) {
  const seen = new Uint8Array(grid.width * grid.height);
  let cur = { x: rng.int(grid.width), y: rng.int(grid.height) };
  seen[idx(grid, cur.x, cur.y)] = 1;
  let remaining = grid.width * grid.height - 1;
  let guard = grid.width * grid.height * 200;
  while (remaining > 0 && guard-- > 0) {
    const next = rng.pick(neighbours(grid, cur.x, cur.y));
    if (!seen[idx(grid, next.x, next.y)]) {
      carve(grid, cur.x, cur.y, next.dir);
      seen[idx(grid, next.x, next.y)] = 1;
      remaining--;
    }
    cur = { x: next.x, y: next.y };
  }
  if (remaining > 0) carveBacktracker(grid, rng); // never ship a sealed floor
}

function braid(grid, rng, fraction) {
  // Knock out walls at dead ends so the floor loops: a wrong turn can be
  // escaped, and a guardian can be dodged around a ring.
  for (let y = 0; y < grid.height; y++) {
    for (let x = 0; x < grid.width; x++) {
      const walls = grid.walls[idx(grid, x, y)];
      const open = DIRS.filter((d) => !(walls & d.bit)).length;
      if (open === 1 && rng.chance(fraction)) {
        const closed = neighbours(grid, x, y).filter((n) => walls & n.dir.bit);
        if (closed.length) carve(grid, x, y, rng.pick(closed).dir);
      }
    }
  }
}

function carveRooms(grid, rng) {
  carveBacktracker(grid, rng);
  const rooms = Math.max(3, Math.floor(grid.width / 7));
  for (let r = 0; r < rooms; r++) {
    const rw = rng.range(2, 4);
    const rh = rng.range(2, 4);
    const rx = rng.int(Math.max(1, grid.width - rw));
    const ry = rng.int(Math.max(1, grid.height - rh));
    for (let y = ry; y < ry + rh; y++) {
      for (let x = rx; x < rx + rw; x++) {
        if (x + 1 < rx + rw) carve(grid, x, y, DIRS[1]);
        if (y + 1 < ry + rh) carve(grid, x, y, DIRS[2]);
      }
    }
  }
  braid(grid, rng, 0.35);
}

const CARVERS = {
  backtracker: carveBacktracker,
  prim: carvePrim,
  kruskal: carveKruskal,
  huntkill: carveHuntKill,
  division: carveDivision,
  aldous: carveAldous,
  braid: (grid, rng) => { carveBacktracker(grid, rng); braid(grid, rng, 0.75); },
  rooms: carveRooms,
};

// --- distances and paths ---------------------------------------------------

/** BFS distances from a cell. `blocked` is an optional Set of cell indexes
 *  that cannot be entered (locked doors); the start cell is always allowed. */
export function distanceField(grid, start, blocked) {
  const dist = new Int32Array(grid.width * grid.height).fill(-1);
  const queue = [start];
  dist[idx(grid, start.x, start.y)] = 0;
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    const walls = grid.walls[idx(grid, cur.x, cur.y)];
    for (const dir of DIRS) {
      if (walls & dir.bit) continue;
      const nx = cur.x + dir.dx;
      const ny = cur.y + dir.dy;
      if (!inside(grid, nx, ny)) continue;
      const ni = idx(grid, nx, ny);
      if (dist[ni] !== -1 || (blocked && blocked.has(ni))) continue;
      dist[ni] = dist[idx(grid, cur.x, cur.y)] + 1;
      queue.push({ x: nx, y: ny });
    }
  }
  return dist;
}

/** Shortest cell path from a to b (inclusive), or null. */
export function findPath(grid, a, b, blocked) {
  const dist = distanceField(grid, b, blocked);
  if (dist[idx(grid, a.x, a.y)] === -1) return null;
  const path = [{ x: a.x, y: a.y }];
  let cur = { x: a.x, y: a.y };
  while (cur.x !== b.x || cur.y !== b.y) {
    const walls = grid.walls[idx(grid, cur.x, cur.y)];
    const here = dist[idx(grid, cur.x, cur.y)];
    let stepped = false;
    for (const dir of DIRS) {
      if (walls & dir.bit) continue;
      const nx = cur.x + dir.dx;
      const ny = cur.y + dir.dy;
      if (inside(grid, nx, ny) && dist[idx(grid, nx, ny)] === here - 1) {
        cur = { x: nx, y: ny };
        path.push(cur);
        stepped = true;
        break;
      }
    }
    if (!stepped) return null;
  }
  return path;
}

const DOOR_COLOURS = [
  { id: 'violet', color: '#b79aff' },
  { id: 'teal', color: '#45d6c8' },
  { id: 'rose', color: '#ff8fb3' },
];

/**
 * Build one floor. `spec` carries size, seed, and counts (see campaignFloor);
 * `biome` picks the carver, guardian kinds, and hazard kind. The returned
 * floor is guaranteed solvable: gate reachable, every coloured key reachable
 * without passing its own door, brass key reachable before the gate.
 */
export function generateFloor(spec, biome) {
  const rng = makeRng(spec.seed);
  const grid = blankGrid(spec.width, spec.height);
  (CARVERS[biome.generator] || carveBacktracker)(grid, rng);
  if (biome.generator !== 'braid' && biome.generator !== 'rooms') braid(grid, rng, 0.12);

  const start = { x: 0, y: spec.height - 1 };
  const fromStart = distanceField(grid, start);
  const cellAt = (i) => ({ x: i % grid.width, y: Math.floor(i / grid.width) });

  // The gate: among the farthest cells, prefer a dead end so arrival feels
  // like finding the end of the map.
  let farthest = 0;
  for (let i = 0; i < fromStart.length; i++) farthest = Math.max(farthest, fromStart[i]);
  const gateCandidates = [];
  for (let i = 0; i < fromStart.length; i++) {
    if (fromStart[i] >= farthest - 2) gateCandidates.push(i);
  }
  const deadEndGate = gateCandidates.filter((i) => {
    const open = DIRS.filter((d) => !(grid.walls[i] & d.bit)).length;
    return open === 1;
  });
  const gate = cellAt(rng.pick(deadEndGate.length ? deadEndGate : gateCandidates));
  const solution = findPath(grid, start, gate) || [start, gate];
  const onSolution = new Set(solution.map((c) => idx(grid, c.x, c.y)));

  const taken = new Set([idx(grid, start.x, start.y), idx(grid, gate.x, gate.y)]);
  const freeCells = (minDist, preferDeadEnds) => {
    const cells = [];
    for (let i = 0; i < fromStart.length; i++) {
      if (taken.has(i) || fromStart[i] < minDist) continue;
      cells.push(i);
    }
    rng.shuffle(cells);
    if (preferDeadEnds) {
      cells.sort((a, b) => {
        const openA = DIRS.filter((d) => !(grid.walls[a] & d.bit)).length;
        const openB = DIRS.filter((d) => !(grid.walls[b] & d.bit)).length;
        return openA - openB;
      });
    }
    return cells;
  };
  const claim = (i) => { taken.add(i); return cellAt(i); };

  // Coloured doors sit ON the solution path; their keys sit off it, before
  // the door. Each door is verified: key reachable with all doors locked.
  const doors = [];
  const doorKeys = [];
  if (spec.doors > 0) {
    const spots = solution
      .map((c, i) => ({ c, i }))
      .filter(({ i }) => i > solution.length * 0.35 && i < solution.length * 0.9)
      .filter(({ c }) => !(c.x === gate.x && c.y === gate.y));
    rng.shuffle(spots);
    // Choose every door first, then place the keys: a key placed for door 1
    // must not be sealed by door 2, so keys go in only once the full locked
    // set is known. A door is accepted only if the region reachable with
    // all doors locked still has room for every key plus the brass key.
    for (const spot of spots) {
      if (doors.length >= spec.doors) break;
      const di = idx(grid, spot.c.x, spot.c.y);
      if (taken.has(di)) continue;
      if (doors.some((d) => Math.abs(d.x - spot.c.x) + Math.abs(d.y - spot.c.y) < 4)) continue;
      const locked = new Set([...doors.map((d) => idx(grid, d.x, d.y)), di]);
      const reach = distanceField(grid, start, locked);
      let room = 0;
      for (let i = 0; i < reach.length; i++) {
        if (reach[i] >= 4 && !taken.has(i) && i !== di) room++;
      }
      if (room < doors.length + 2) continue;
      const colour = DOOR_COLOURS[doors.length % DOOR_COLOURS.length];
      taken.add(di);
      doors.push({ x: spot.c.x, y: spot.c.y, colour: colour.id, color: colour.color, open: false });
    }
    if (doors.length) {
      const locked = new Set(doors.map((d) => idx(grid, d.x, d.y)));
      const reach = distanceField(grid, start, locked);
      const keySpots = [];
      for (let i = 0; i < reach.length; i++) {
        if (reach[i] >= 4 && !taken.has(i)) keySpots.push(i);
      }
      rng.shuffle(keySpots);
      keySpots.sort((a, b) => reach[b] - reach[a]);
      doors.forEach((door, k) => {
        const keyCell = claim(keySpots[k]);
        doorKeys.push({ ...keyCell, colour: door.colour, color: door.color, taken: false });
      });
    }
  }
  const lockedDoors = new Set(doors.map((d) => idx(grid, d.x, d.y)));

  // Brass key: a dead end well off the direct route, reachable with the
  // coloured doors still locked, so the order of errands is forced.
  let brassKey = null;
  if (spec.keys > 0) {
    const reach = distanceField(grid, start, lockedDoors);
    const spots = [];
    for (let i = 0; i < reach.length; i++) {
      if (reach[i] >= farthest * 0.3 && !taken.has(i)) spots.push(i);
    }
    rng.shuffle(spots);
    spots.sort((a, b) => {
      const openA = DIRS.filter((d) => !(grid.walls[a] & d.bit)).length;
      const openB = DIRS.filter((d) => !(grid.walls[b] & d.bit)).length;
      return openA - openB || reach[b] - reach[a];
    });
    if (spots.length) brassKey = { ...claim(spots[0]), taken: false };
  }

  // Treasure and tools: gems favour dead ends (the reward for a wrong turn),
  // charms sit mid-map, carried tools near the start half.
  const gems = freeCells(3, true).slice(0, spec.gems).map((i) => ({ ...claim(i), taken: false }));
  const charmPool = ['boots', 'lantern', 'compass', 'cloak', 'magnet'];
  const charms = freeCells(5, false).slice(0, 2).map((i, k) => ({
    ...claim(i), kind: charmPool[(spec.n + k * 2) % charmPool.length], taken: false,
  }));
  const carriedPool = ['shield', 'bomb', 'freeze', 'scroll'];
  const tools = freeCells(2, false).slice(0, 2).map((i, k) => ({
    ...claim(i), kind: carriedPool[(spec.n + k) % carriedPool.length], taken: false,
  }));
  const hearts = freeCells(6, true).slice(0, 1).map((i) => ({ ...claim(i), taken: false }));
  const hourglasses = freeCells(4, false).slice(0, 1).map((i) => ({ ...claim(i), taken: false }));

  // Hazards: the biome's signature kind, plus spikes/ice variety deeper in.
  const hazardKinds = [biome.hazard, biome.hazard, 'spikes', 'ice', 'mud', 'snare', 'vent', 'teleporter'];
  const hazards = [];
  const hazardCells = freeCells(3, false);
  // A teleporter pair must never strand the player behind a locked door:
  // both runes sit in the region reachable with every door still locked.
  const reachLocked = distanceField(grid, start, lockedDoors);
  for (let k = 0; k < Math.min(spec.hazards, hazardCells.length); k++) {
    let kind = hazardKinds[k % hazardKinds.length];
    const cell = claim(hazardCells[k]);
    if (kind === 'teleporter') {
      const twinIndex = hazardCells.findIndex((ci, j) => j > k
        && reachLocked[ci] !== -1 && reachLocked[hazardCells[k]] !== -1
        && !taken.has(ci));
      if (twinIndex === -1) kind = 'spikes';
      else {
        const twin = claim(hazardCells[twinIndex]);
        hazardCells.splice(twinIndex, 1);
        hazards.push({ ...cell, kind, phase: rng.next(), twin: { x: twin.x, y: twin.y } });
        hazards.push({ ...twin, kind, phase: 0, twin: { x: cell.x, y: cell.y } });
        continue;
      }
    }
    hazards.push({ ...cell, kind, phase: rng.next() });
  }

  // Cracked walls: bombable shortcuts. A cracked wall is an interior wall
  // whose removal joins two cells already connected the long way round.
  const cracked = [];
  if (spec.cracked > 0) {
    const candidates = [];
    for (let y = 0; y < grid.height; y++) {
      for (let x = 0; x < grid.width; x++) {
        for (const dir of [DIRS[1], DIRS[2]]) {
          const nx = x + dir.dx;
          const ny = y + dir.dy;
          if (!inside(grid, nx, ny)) continue;
          if (!(grid.walls[idx(grid, x, y)] & dir.bit)) continue;
          const detour = Math.abs(fromStart[idx(grid, x, y)] - fromStart[idx(grid, nx, ny)]);
          if (detour >= 6) candidates.push({ x, y, dir: dir.name, bit: dir.bit, nx, ny, opposite: dir.opposite });
        }
      }
    }
    rng.shuffle(candidates);
    for (const c of candidates.slice(0, spec.cracked)) cracked.push({ ...c, broken: false });
  }

  // Guardians spawn away from the start, kinds drawn from the biome roster.
  const guardians = [];
  const spawnCells = freeCells(Math.floor(farthest * 0.35), false);
  const wanted = Math.max(1, Math.round(spec.guardians * (spec.guardianScale || 1)));
  for (let k = 0; k < Math.min(wanted, spawnCells.length); k++) {
    const cell = claim(spawnCells[k]);
    const kind = biome.guardians[k % biome.guardians.length];
    guardians.push({ ...cell, kind, home: { ...cell } });
    if (kind === 'splitter' && k + 1 < spawnCells.length) {
      const twin = claim(spawnCells[++k]);
      guardians.push({ ...twin, kind, home: { ...twin } });
    }
  }

  return {
    grid, start, gate, solution, doors, doorKeys, brassKey,
    gems, charms, tools, hearts, hourglasses, hazards, cracked, guardians,
    farthest, spec, biome,
  };
}

/** Independent solvability proof used by the tests (and safe to run live):
 *  with doors locked, each coloured key and the brass key are reachable;
 *  with keys in hand, the gate is reachable. */
export function verifySolvable(floor) {
  const { grid, start, gate, doors, doorKeys, brassKey } = floor;
  const locked = new Set(doors.map((d) => idx(grid, d.x, d.y)));
  const reachLocked = distanceField(grid, start, locked);
  for (const key of doorKeys) {
    if (reachLocked[idx(grid, key.x, key.y)] === -1) return { ok: false, why: 'door key sealed' };
  }
  if (brassKey && reachLocked[idx(grid, brassKey.x, brassKey.y)] === -1) {
    return { ok: false, why: 'brass key sealed' };
  }
  const reachOpen = distanceField(grid, start);
  if (reachOpen[idx(grid, gate.x, gate.y)] === -1) return { ok: false, why: 'gate sealed' };
  return { ok: true, why: 'solvable' };
}
