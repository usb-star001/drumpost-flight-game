// DRUMPOST hand-in program (Node 22, standard library only). It copies the
// game and its screenshots from beside this file into the output directory
// and writes dossier.json with the kit's buildDossier, so the bytes the
// grader rebuilds are the bytes written here. Outside the grader,
// MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's caps: 160 KiB of dossier text, at most 4 screenshots of
// 256 KiB, at most 993 entries and 48 MiB under game/, paths under
// 1,000 bytes. Passing them here makes this program refuse exactly what
// the scorer would refuse.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// Report the hand-in the way the scorer will see it: which screenshots
// shipped (the first by name is the cover) and how large each one is, so a
// missing or oversized frame is visible before the dossier is built.
const shotNames = existsSync(join(out, 'screenshots'))
  ? readdirSync(join(out, 'screenshots')).filter((n) => /\.(png|jpe?g|webp)$/i.test(n)).sort()
  : [];
for (const name of shotNames) {
  const bytes = statSync(join(out, 'screenshots', name)).size;
  console.log('screenshot ' + name + ': ' + bytes + ' bytes' + (name === shotNames[0] ? ' (cover)' : ''));
}

try {
  const dossier = buildDossier(out, caps);
  writeFileSync(join(out, 'dossier.json'), dossier);
  console.log('DRUMPOST dossier written: ' + dossier.length + ' bytes, ' + shotNames.length + ' screenshots');
} catch (err) {
  if (err instanceof DossierError) {
    console.error('dossier refused: ' + err.message);
    console.error('fix the named file, then run this program again; nothing was submitted');
    process.exitCode = 1;
  } else {
    throw err;
  }
}
