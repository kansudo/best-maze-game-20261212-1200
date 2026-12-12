# The Cartographer's Descent

[![make.fun bounty](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/kansudo/best-maze-game-20261212-1200/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/kansudo/best-maze-game-20261212-1200/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)

Entered in the make.fun bounty [Make the best maze game](https://make.fun/bounty/best-maze-game-20261212-1200)
(also at [make.fun/c/best-maze-game-20261212-1200](https://make.fun/c/best-maze-game-20261212-1200)).

You are a mapmaker descending a maze that has never been charted. Walk the
corridors, find the brass key, dodge the guardians, and reach the glowing
EXIT gate — your parchment map inks itself in as you go, so the chart filling
up *is* the progress bar.

## Play

Open `game/index.html` in a desktop browser (or serve `game/` with any static
server). No build step, no network requests, works offline.

- **Walk** WASD / arrow keys, or click a corridor to walk there; swipe on touch
- **Sprint** Shift · **Tools** 1–4 · **Pause** P · **Restart** R · **Mute** M

## What's inside

- **64 campaign floors** across **8 biomes** (Fern Hollow → Obsidian Crown),
  each carved by a different maze algorithm: recursive backtracker, Prim,
  Kruskal, hunt-and-kill, recursive division, Aldous–Broder, braided loops,
  and room-and-corridor halls
- **13 guardian kinds** with distinct behaviour: chasers that pathfind,
  ambushers, sleepers, phasers that slip through locked doors, a gem thief
  you can chase down, a cinder imp that bursts, a rime wraith that slows you…
- **14 tools & treasures**: brass and coloured keys, shield, crack bomb
  (blast shortcut walls), freeze hour, survey scroll, boots, lantern,
  compass, cloak, gem magnet, hearts, hourglasses, star gems
- **6 hazards**: thorn spikes, ice, mud, vine snares, cinder vents, rune
  teleporters
- **4 modes**: Campaign (medals + best times), Time Attack (5 floors, one
  clock), Endless Descent, Daily Map — plus 3 difficulties
- A parchment **minimap that fills as you walk**, darkness and lantern light
  in the deep biomes, synthesised WebAudio sound (a different scale per
  biome), seed sharing (`?seed=quartz-7319`), and records in localStorage

Every floor is generated from its seed and verified solvable before it ships:
the gate is reachable, the brass key is reachable with the coloured doors
still locked, and each coloured key sits before its own door
(`node tests/maze.test.mjs`).

## Layout

- `game/` — the static game (`index.html`, `style.css`, `src/` modules:
  catalog, maze generation, rendering, audio, game logic)
- `screenshots/` — real renders of the game
- `main.ts` — hand-in program: copies `game/` + `screenshots/` to the output
  and writes `dossier.json` with the kit's `vendor/makefun-game.ts`
- `tests/` — solvability and content tests

MIT licensed.
