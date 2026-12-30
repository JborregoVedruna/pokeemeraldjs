import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';

/** Lo que es de cada juego; todo lo demás es común y va en el motor. */
const GAME_OWNED: readonly RegExp[] = [
  // Sus mapas, su historia y su gente.
  /^data\/maps\//, /^assets\/(maps|tilesets|doors)\//,
  /^data\/(scripts|game_config|trainers|trainer_slides-en|battle_partners|trainer_hill|trainer_tower|new_game|heal_locations|region_map|match_call|frontier|contest|pokedex_screen|regional_dex|challenges)\.json$/,
  // Su portada, su película y sus créditos.
  /^data\/(intro|firered|credits)\.json$/, /^assets\/(intro|screens|credits|films|rayquaza_scene)\//,
  // Los dibujos de su región.
  /^data\/(map_popup|pokenav_screens)\.json$/, /^assets\/pokenav\/(map|city_)/, /^assets\/(cable_car|fly_map|frontier_pass)\//,
  // Los sitios donde combate y quién sale de espaldas.
  /^data\/battle_setting\.json$/, /^assets\/battle\/env_(?!terrain_)/,
  // Sus aparatos.
  /^data\/(dossier|lessons|help)\.json$/, /^assets\/(dossier|cases|lessons|exhibits)\//,
];

/** El catálogo de Pokémon: solo lo puede tener el motor (`CATALOG` de pokeengine/files/layers.mjs). */
export const CATALOG: readonly string[] = ['species', 'moves', 'abilities', 'type_chart', 'battle_generations'].map((name) => `data/${name}.json`);

/** ¿Es de un juego concreto el fichero con esa ruta? */
export const isGameOwned = (path: string): boolean => GAME_OWNED.some((pattern) => pattern.test(path));

/** Todos los ficheros de una carpeta, por su ruta desde ella y con `/`. */
export const filesIn = (dir: string, from = dir): string[] =>
  existsSync(dir) ? readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? filesIn(path, from) : [relative(from, path).split(sep).join('/')];
  }) : [];

/** ¿Tienen lo mismo los dos ficheros? */
const same = (a: string, b: string): boolean => existsSync(b) && statSync(a).size === statSync(b).size && readFileSync(a).equals(readFileSync(b));

export interface DistributeOptions {
  /** Lo recién extraído. */
  readonly from: string;
  readonly engine: string;
  readonly game: string;
  /** Es el juego del que salen los ficheros comunes; los demás solo guardan lo que cambian. */
  readonly reference: boolean;
  /** Se ha extraído todo: se borra lo que ya no sale. Los dibujos propios (`own`) no se tocan nunca. */
  readonly complete: boolean;
  readonly own: (path: string) => boolean;
}

/**
 * Reparte lo extraído entre el motor y el juego.
 * @returns Cuántos ficheros se han escrito y borrado, y los avisos.
 */
export const distribute = ({ from, engine, game, reference, complete, own }: DistributeOptions): { written: number; removed: number; warnings: string[] } => {
  const warnings: string[] = [];
  const keep = { engine: new Set<string>(), game: new Set<string>() };
  let written = 0;
  for (const path of filesIn(from)) {
    // Lo hecho a mano no se pisa, aunque algún extractor sacara un fichero con ese nombre.
    if (own(path)) continue;
    const source = join(from, path);
    const toEngine = reference && !isGameOwned(path);
    if (!toEngine) {
      if (!reference && same(source, join(engine, path))) continue;
      if (CATALOG.includes(path)) {
        warnings.push(`${path} sale distinto en este juego: vale el del motor`);
        continue;
      }
    }
    keep[toEngine ? 'engine' : 'game'].add(path);
    const target = join(toEngine ? engine : game, path);
    if (same(source, target)) continue;
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(source, target);
    written++;
  }
  let removed = 0;
  if (complete) {
    for (const [root, kept] of [...(reference ? [[engine, keep.engine] as const] : []), [game, keep.game] as const]) {
      for (const path of filesIn(root)) {
        if (kept.has(path) || own(path)) continue;
        rmSync(join(root, path));
        removed++;
      }
    }
  }
  return { written, removed, warnings };
};
