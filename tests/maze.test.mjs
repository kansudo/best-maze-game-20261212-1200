// Solvability and content tests for The Cartographer's Descent.
// Run: node tests/maze.test.mjs
import assert from 'node:assert';
import { BIOMES, GUARDIANS, ITEMS, HAZARDS, MODES, DIFFICULTIES, CAMPAIGN_FLOORS, campaignFloor } from '../game/src/catalog.js';
import { generateFloor, verifySolvable, distanceField } from '../game/src/maze-gen.js';

let checks = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); checks++; };

// Content density the design promises.
ok(CAMPAIGN_FLOORS === 64, '64 campaign floors');
ok(BIOMES.length === 8, '8 biomes');
ok(Object.keys(GUARDIANS).length >= 12, '12+ guardian kinds');
ok(Object.keys(ITEMS).length >= 12, '12+ items');
ok(Object.keys(HAZARDS).length === 6, '6 hazards');
ok(MODES.length === 4, '4 modes');
ok(DIFFICULTIES.length === 3, '3 difficulties');
ok(new Set(BIOMES.map((b) => b.generator)).size === 8, '8 distinct maze generators');

// Every campaign floor, at every difficulty's guardian scale, is solvable:
// gate reachable, brass key reachable with doors locked, each coloured key
// reachable without passing its own door.
for (let n = 1; n <= CAMPAIGN_FLOORS; n++) {
  const spec = campaignFloor(n);
  for (const scale of [0.6, 1, 1.45]) {
    const floor = generateFloor({ ...spec, guardianScale: scale }, spec.biome);
    const verdict = verifySolvable(floor);
    ok(verdict.ok, `floor ${n} scale ${scale}: ${verdict.why}`);
    ok(floor.guardians.length >= 1, `floor ${n} has guardians`);
    ok(floor.gems.length >= 4, `floor ${n} has gems`);
    if (spec.keys) ok(floor.brassKey, `floor ${n} has a brass key`);
    if (spec.doors) ok(floor.doors.length >= 1, `floor ${n} has a coloured door`);
    // Nothing spawns on the start or gate cell.
    const spots = [...floor.gems, ...floor.guardians, ...floor.hazards];
    for (const s of spots) {
      ok(!(s.x === floor.start.x && s.y === floor.start.y), `floor ${n} spawn off start`);
      ok(!(s.x === floor.gate.x && s.y === floor.gate.y), `floor ${n} spawn off gate`);
    }
  }
}

// Determinism: same seed, same maze (seed sharing depends on it).
{
  const spec = campaignFloor(37);
  const a = generateFloor(spec, spec.biome);
  const b = generateFloor(spec, spec.biome);
  assert.deepStrictEqual([...a.grid.walls], [...b.grid.walls]);
  assert.deepStrictEqual(a.gate, b.gate);
  checks += 2;
}

// Endless-style seeds across biomes and sizes stay solvable.
for (let depth = 1; depth <= 24; depth++) {
  const biome = BIOMES[(depth - 1) % BIOMES.length];
  const size = Math.min(45, 15 + depth * 2);
  const floor = generateFloor({
    n: depth, width: size, height: Math.max(13, size - 3),
    seed: `test-deep-${depth}`, keys: 1, doors: Math.min(3, Math.floor(depth / 3)),
    guardians: 3 + depth, gems: 8 + depth, hazards: 6 + depth * 2, cracked: 3,
  }, biome);
  ok(verifySolvable(floor).ok, `endless depth ${depth} solvable`);
  const dist = distanceField(floor.grid, floor.start);
  ok(dist[floor.gate.y * floor.grid.width + floor.gate.x] > size, `depth ${depth} gate is a real walk`);
}

console.log(`all ${checks} checks passed`);
