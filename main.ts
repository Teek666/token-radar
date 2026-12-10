// Token Radar's entrypoint: one snapshot of the protocol universe in, one ranked board out.
//
// Reads the sealed DefiLlama snapshot given by --input, scores every pre-token protocol with the
// model in lib/model.ts, and writes the ranked board, the dashboard's data, the page itself and the
// dossier to the output directory (MAKEFUN_OUTPUT_DIR, or out/). Node 22+, standard library only:
//
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>

import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue, buildRadar, dataScript, parseSnapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

/** The --input value from the command line, or null when it is absent. */
function inputPath(argv: string[]): string | null {
  const at = argv.indexOf('--input');
  if (at < 0 || at + 1 >= argv.length) return null;
  return argv[at + 1]!;
}

/** The output directory: MAKEFUN_OUTPUT_DIR, or out/ beside the entrypoint. */
function outputDir(): string {
  return process.env.MAKEFUN_OUTPUT_DIR ?? 'out';
}

function main(): void {
  const input = inputPath(process.argv.slice(2))
    ?? join(process.env.MAKEFUN_INPUT_DIR ?? '/input', 'snapshot.json');
  if (!existsSync(input)) {
    console.error(`snapshot not found: ${input}`);
    process.exit(1);
  }
  const snapshot = parseSnapshot(readFileSync(input, 'utf8'));
  const { board, radar } = buildRadar(snapshot);
  const issue = boardIssue(board, snapshot);
  if (issue !== null) {
    throw new Error(`board refused: ${issue}`);
  }
  const out = outputDir();
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'board.json'), JSON.stringify({ rows: board }) + '\n');
  writeFileSync(join(out, 'data.js'), dataScript(radar));
  const here = dirname(fileURLToPath(import.meta.url));
  cpSync(join(here, 'dashboard'), join(out, 'dashboard'), { recursive: true });
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, { text_max_bytes: 65536 }));
  console.log(`wrote ${board.length} rows to ${out}/board.json`);
}

main();
