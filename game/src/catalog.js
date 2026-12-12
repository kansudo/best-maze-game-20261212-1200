// The content catalog of The Cartographer's Descent: 8 biomes, 13 guardian
// kinds, 14 tools and treasures, 6 floor hazards, 4 modes, 3 difficulties.
// Everything the generator and renderer need is data here, so a new floor is
// a row in a table, not new code. Colours are chosen so the exit gate (always
// warm gold) stays findable in every biome.

export const BIOMES = [
  {
    id: 'fern', name: 'Fern Hollow', generator: 'backtracker',
    tagline: 'Mossy switchbacks under a green roof',
    floorA: '#20392b', floorB: '#274631', wall: '#3f7a4e', wallTop: '#5da46b',
    wallEdge: '#17301f', decor: '#7fc46a', glow: '#b8e986', dark: 0,
    guardians: ['mossback', 'skitter', 'sleeper'], hazard: 'snare',
  },
  {
    id: 'dune', name: 'Amber Dunes', generator: 'prim',
    tagline: 'Sun-baked courts and sliding sand',
    floorA: '#4a3418', floorB: '#573e1d', wall: '#b07f3a', wallTop: '#d9a856',
    wallEdge: '#33220c', decor: '#e8c47c', glow: '#ffd97a', dark: 0,
    guardians: ['scarab', 'skitter', 'ambusher'], hazard: 'mud',
  },
  {
    id: 'tide', name: 'Tideworks', generator: 'kruskal',
    tagline: 'Flooded galleries that breathe with the sea',
    floorA: '#12333d', floorB: '#173f4a', wall: '#2b7d8f', wallTop: '#45a7ba',
    wallEdge: '#0a222a', decor: '#7fd4d9', glow: '#a5f0e8', dark: 0.15,
    guardians: ['lurker', 'sleeper', 'phaser'], hazard: 'ice',
  },
  {
    id: 'rose', name: 'Rose Conservatory', generator: 'huntkill',
    tagline: 'Glasshouse hedges, thorns, and watchful statues',
    floorA: '#3d1f33', floorB: '#482540', wall: '#8a4468', wallTop: '#b25f88',
    wallEdge: '#2a1423', decor: '#e58bb1', glow: '#ffc2d9', dark: 0.1,
    guardians: ['statue', 'thief', 'skitter'], hazard: 'spikes',
  },
  {
    id: 'frost', name: 'Frost Archive', generator: 'division',
    tagline: 'Ice shelves where every step slides',
    floorA: '#22344a', floorB: '#2a3f59', wall: '#5d84ad', wallTop: '#8fb4d6',
    wallEdge: '#16242f', decor: '#cfe8ff', glow: '#e8f6ff', dark: 0.2,
    guardians: ['sleeper', 'chaser', 'freezer'], hazard: 'ice',
  },
  {
    id: 'crystal', name: 'Violet Deep', generator: 'aldous',
    tagline: 'Amethyst caverns that hum in the dark',
    floorA: '#2a1d47', floorB: '#332457', wall: '#6b4fae', wallTop: '#9271d6',
    wallEdge: '#1a1130', decor: '#c4a6ff', glow: '#e2d4ff', dark: 0.55,
    guardians: ['phaser', 'ambusher', 'splitter'], hazard: 'teleporter',
  },
  {
    id: 'forge', name: 'Cinder Forge', generator: 'braid',
    tagline: 'Looped flues, vents, and things that burst',
    floorA: '#3d1c14', floorB: '#49221a', wall: '#96502f', wallTop: '#c06f42',
    wallEdge: '#281008', decor: '#ffb37a', glow: '#ffd2a1', dark: 0.25,
    guardians: ['burster', 'chaser', 'scarab'], hazard: 'vent',
  },
  {
    id: 'obsidian', name: 'Obsidian Crown', generator: 'rooms',
    tagline: 'The last map: black halls, every guardian awake',
    floorA: '#1d1d2b', floorB: '#242438', wall: '#4c4c72', wallTop: '#7272a3',
    wallEdge: '#10101c', decor: '#a8a8d8', glow: '#d8d8ff', dark: 0.65,
    guardians: ['chaser', 'phaser', 'thief', 'freezer'], hazard: 'spikes',
  },
];

// Guardian kinds. behaviour drives the AI in game.js; the rest is tuning.
//  wander: drifts between junctions    chase: pathfinds to you when close
//  patrol: walks a fixed loop          ambush: still until you are near, then lunges
//  sleep:  dormant until you step close phase: slips through locked doors
//  steal:  grabs gems and flees         burst: explodes into a knockback ring
//  freeze: slows you inside its aura    split: fast, small, comes in pairs
export const GUARDIANS = {
  mossback: { name: 'Mossback', behaviour: 'wander', speed: 1.15, sense: 0, hearts: 1, body: '#5da46b', eye: '#12240f', glyph: 'M' },
  skitter: { name: 'Skitter', behaviour: 'wander', speed: 2.5, sense: 0, hearts: 1, body: '#d9a856', eye: '#2a1a05', glyph: 'S' },
  sleeper: { name: 'Sleeper', behaviour: 'sleep', speed: 2.1, sense: 2.2, hearts: 1, body: '#8fb4d6', eye: '#10202f', glyph: 'Z' },
  scarab: { name: 'Scarab', behaviour: 'patrol', speed: 1.9, sense: 0, hearts: 1, body: '#c9a227', eye: '#241a02', glyph: 'B' },
  ambusher: { name: 'Ambusher', behaviour: 'ambush', speed: 3.4, sense: 3.2, hearts: 1, body: '#b25f88', eye: '#2a0f1c', glyph: 'A' },
  lurker: { name: 'Lurker', behaviour: 'chase', speed: 2.0, sense: 5.5, hearts: 1, body: '#45a7ba', eye: '#06222a', glyph: 'L' },
  phaser: { name: 'Phaser', behaviour: 'phase', speed: 1.8, sense: 6.5, hearts: 1, body: '#b79aff', eye: '#1d0f3d', glyph: 'P' },
  statue: { name: 'Statue', behaviour: 'patrol', speed: 1.35, sense: 0, hearts: 2, body: '#9a9aa8', eye: '#1c1c24', glyph: 'T' },
  thief: { name: 'Gem Thief', behaviour: 'steal', speed: 2.9, sense: 7, hearts: 0, body: '#e5c15c', eye: '#2a1f02', glyph: '$' },
  chaser: { name: 'Hound', behaviour: 'chase', speed: 2.45, sense: 7.5, hearts: 1, body: '#c65b4e', eye: '#2b0d08', glyph: 'H' },
  freezer: { name: 'Rime Wraith', behaviour: 'freeze', speed: 1.7, sense: 6, hearts: 1, body: '#cfe8ff', eye: '#16324a', glyph: 'F' },
  burster: { name: 'Cinder Imp', behaviour: 'burst', speed: 2.2, sense: 4.5, hearts: 1, body: '#ff9a5c', eye: '#331203', glyph: '!' },
  splitter: { name: 'Twin Moth', behaviour: 'split', speed: 2.7, sense: 5, hearts: 1, body: '#d8b4fe', eye: '#2a1450', glyph: 'W' },
};

// Tools and treasures. kind: instant (applies on pickup), carried (hotkey),
// charm (lasts the floor). The legend on the title screen reads from here.
export const ITEMS = {
  heart: { name: 'Heart', kind: 'instant', glyph: '♥', color: '#ff6b81', blurb: 'restore a heart' },
  gem: { name: 'Star Gem', kind: 'instant', glyph: '◆', color: '#7fe7ff', blurb: 'score, and medal credit' },
  key: { name: 'Brass Key', kind: 'instant', glyph: '⚷', color: '#ffd166', blurb: 'opens the exit gate' },
  doorKey: { name: 'Coloured Key', kind: 'instant', glyph: '⚷', color: '#c4a6ff', blurb: 'opens its matching door' },
  shield: { name: 'Aegis Charm', kind: 'carried', glyph: '⛨', color: '#a5d8ff', blurb: 'block one hit [1]' },
  bomb: { name: 'Crack Bomb', kind: 'carried', glyph: '✸', color: '#ffb37a', blurb: 'blast a cracked wall [2]' },
  freeze: { name: 'Still Hour', kind: 'carried', glyph: '❄', color: '#cfe8ff', blurb: 'freeze guardians 5s [3]' },
  scroll: { name: 'Survey Scroll', kind: 'carried', glyph: '▤', color: '#f2e2b6', blurb: 'ink the whole map [4]' },
  boots: { name: 'Swift Boots', kind: 'charm', glyph: '»', color: '#b8e986', blurb: 'run faster this floor' },
  lantern: { name: 'Bright Lantern', kind: 'charm', glyph: '☀', color: '#ffe9a3', blurb: 'wider light in the dark' },
  compass: { name: 'Gate Compass', kind: 'charm', glyph: '✦', color: '#ffd166', blurb: 'arrow points to the gate' },
  cloak: { name: 'Quiet Cloak', kind: 'charm', glyph: '◐', color: '#b8b8d8', blurb: 'guardians notice you later' },
  magnet: { name: 'Gem Magnet', kind: 'charm', glyph: '◎', color: '#ff9ecb', blurb: 'gems drift toward you' },
  hourglass: { name: 'Hourglass', kind: 'instant', glyph: '⧗', color: '#f2e2b6', blurb: 'time back on the clock' },
};

// Floor hazards. Each changes how a route feels, so a shortcut is a decision.
export const HAZARDS = {
  spikes: { name: 'Thorn spikes', glyph: '▲', color: '#d8d8e8', blurb: 'rise and fall — time your step' },
  ice: { name: 'Ice sheet', glyph: '✻', color: '#cfe8ff', blurb: 'you slide until a wall stops you' },
  mud: { name: 'Deep mud', glyph: '≈', color: '#8a6a3a', blurb: 'slow going, guardians too' },
  snare: { name: 'Vine snare', glyph: '✿', color: '#7fc46a', blurb: 'roots you for a breath' },
  vent: { name: 'Cinder vent', glyph: '♨', color: '#ff9a5c', blurb: 'erupts on a rhythm' },
  teleporter: { name: 'Rune pair', glyph: '◈', color: '#c4a6ff', blurb: 'step in, arrive at its twin' },
};

export const MODES = [
  { id: 'campaign', name: 'Campaign', blurb: '64 floors, 8 biomes, medals to earn' },
  { id: 'timeattack', name: 'Time Attack', blurb: '5 floors against one clock' },
  { id: 'endless', name: 'Endless Descent', blurb: 'deeper and darker until you fall' },
  { id: 'daily', name: 'Daily Map', blurb: 'today\u2019s seed, same for everyone' },
];

export const DIFFICULTIES = [
  { id: 'story', name: 'Story', hearts: 5, guardianSpeed: 0.8, guardianCount: 0.6, darkScale: 0.6 },
  { id: 'explorer', name: 'Explorer', hearts: 3, guardianSpeed: 1, guardianCount: 1, darkScale: 1 },
  { id: 'nightmare', name: 'Nightmare', hearts: 2, guardianSpeed: 1.18, guardianCount: 1.45, darkScale: 1.25 },
];

export const FLOORS_PER_BIOME = 8;
export const CAMPAIGN_FLOORS = BIOMES.length * FLOORS_PER_BIOME; // 64

const FLOOR_TITLES = [
  'First Ink', 'The Long Way Round', 'A Door Ajar', 'Wrong Turns',
  'The Quiet Gallery', 'Keys in the Dark', 'The Guardian\u2019s Round', 'Gate of the Deep',
];

/** Campaign floor n (1..64) as data: biome, size, and what wakes up on it. */
export function campaignFloor(n) {
  const biomeIndex = Math.floor((n - 1) / FLOORS_PER_BIOME);
  const step = (n - 1) % FLOORS_PER_BIOME; // 0..7 inside the biome
  const biome = BIOMES[biomeIndex];
  const size = 13 + biomeIndex * 2 + step; // 13 .. 41 cells across
  return {
    n,
    biome,
    biomeIndex,
    step,
    title: `${biome.name} ${step + 1} — ${FLOOR_TITLES[step]}`,
    width: size,
    height: Math.max(11, size - 2),
    seed: `campaign-${n}`,
    keys: step >= 1 ? 1 : 0, // brass key for the gate from floor 2 of a biome
    doors: step >= 3 ? Math.min(3, step - 2) : 0, // coloured doors from step 3
    guardians: 2 + biomeIndex + Math.floor(step / 2),
    gems: 6 + step + biomeIndex,
    hazards: 3 + step * 2 + biomeIndex,
    cracked: step >= 2 ? 2 + step : 0,
    par: 45 + size * 4, // seconds for the gold medal pace
  };
}
