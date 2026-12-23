// Pasar Malam GP — entry packager.
//
// The playable game lives in game/ as plain static files (index.html plus its
// ES modules, nothing fetched from the network). This script stages that
// folder and the screenshots/ captures into the output directory the grader
// reads (/output, or MAKEFUN_OUTPUT_DIR when running locally), then asks the
// vendored make.fun library to summarise the staged tree into dossier.json.
//
// Local dry run:
//   MAKEFUN_OUTPUT_DIR=/tmp/pasar-out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

// Scorer limits for this bounty. Only text_max_bytes changes the dossier
// bytes; the rest make a local run fail early on anything the scorer would
// refuse anyway (too many / oversized screenshots, an oversized game tree).
const LIMITS: DossierCaps = {
  text_max_bytes: 163_840,
  screenshots: { max: 4, max_bytes: 262_144 },
  game_max_files: 993,
  game_max_bytes: 50_331_648,
  game_path_max_bytes: 1_000,
};

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

/** Copy one top-level folder of the repo into the staged output tree. */
function stageFolder(name: 'game' | 'screenshots', required: boolean): void {
  const source = join(repoRoot, name);
  const target = join(outputDir, name);
  mkdirSync(target, { recursive: true });
  if (existsSync(source)) {
    cpSync(source, target, { recursive: true });
  } else if (required) {
    throw new Error(`packager: ${name}/ is missing next to main.ts`);
  }
}

function packEntry(): void {
  mkdirSync(outputDir, { recursive: true });
  stageFolder('game', true);
  stageFolder('screenshots', false);

  try {
    const dossier = buildDossier(outputDir, LIMITS);
    writeFileSync(join(outputDir, 'dossier.json'), dossier);
  } catch (err) {
    if (!(err instanceof DossierError)) throw err;
    // The grader hides run output, so surface the refusal here where a local
    // run can read it, and fail the process so the problem is not shipped.
    console.error(`packager: dossier refused (${err.limit ?? 'input'}): ${err.message}`);
    process.exitCode = 1;
  }
}

packEntry();
