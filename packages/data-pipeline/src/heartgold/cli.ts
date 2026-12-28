import { resolve } from 'node:path';
import { ENGINE_PUBLIC, REPO_ROOT } from '../config';
import { extractHeartGold } from './extract';

/** HeartGold se lee de su decompilado (pret/pokeheartgold), carpeta hermana del monorepo. Se puede cambiar con POKEHEARTGOLD_PATH. */
process.exit(extractHeartGold(process.argv.slice(2), (message) => void process.stdout.write(`${message}\n`), {
  source: resolve(process.env['POKEHEARTGOLD_PATH'] ?? resolve(REPO_ROOT, '..', 'pokeheartgold')),
  out: resolve(REPO_ROOT, 'packages/data-pipeline/out/heartgold'),
  engine: ENGINE_PUBLIC,
  base: resolve(REPO_ROOT, 'packages/pokefirered/public'),
  intro: resolve(REPO_ROOT, 'packages/pokeemerald/public'),
  game: resolve(REPO_ROOT, 'packages/pokeheartgold/public'),
}));
