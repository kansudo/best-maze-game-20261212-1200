// Hand-in program for "The Cartographer's Descent", a maze game entered in
// make.fun's best-maze-game-20261212-1200 bounty. Node 22, standard library
// only. The playable game is the static site in game/ (open game/index.html in
// a desktop browser; it makes no network request). This program copies game/
// and screenshots/ beside it into the output directory and writes dossier.json
// there with the kit's vendored buildDossier, which is the summary the judge
// reads. Outside the grader, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The gate's caps for this bounty: the dossier text is shaped by
// text_max_bytes; the rest refuse an entry the scorer would refuse (more than
// 4 screenshots or one over 256 KiB, more than 993 entries in game/, game/
// over 48 MiB, a game/ path over 1000 bytes).
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

// Fail loudly here, where the maker can read it, rather than in the grader:
// the gate wants game/index.html and 3 or 4 screenshots.
if (!existsSync(join(here, 'game', 'index.html'))) {
  console.error('main.ts: game/index.html is missing — nothing to hand in');
  process.exit(1);
}
const shotNames = existsSync(join(here, 'screenshots'))
  ? readdirSync(join(here, 'screenshots')).filter((n) => !n.startsWith('.'))
  : [];
if (shotNames.length < 3 || shotNames.length > 4) {
  console.error(`main.ts: screenshots/ holds ${shotNames.length} images; the gate wants 3 or 4`);
  process.exit(1);
}

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

try {
  const dossier = buildDossier(out, caps);
  writeFileSync(join(out, 'dossier.json'), dossier);
  const shots = readdirSync(join(out, 'screenshots')).filter((n) => !n.startsWith('.'));
  console.log(`hand-in ready: game/ + ${shots.length} screenshots + dossier.json (${dossier.length} bytes) in ${out}`);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`main.ts: no dossier.json written: ${err.message}`);
  console.error('check game/ and screenshots/ against the caps (4 screenshots max, 256 KiB each, 993 game entries max)');
  process.exitCode = 1;
}
