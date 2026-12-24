import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { TypeChart, WorldMap, type Ability, type Move, type Species, type TypeChartData, type WorldMapData } from '@pokejs/core';

/**
 * Comprueba la integridad de lo extraído: referencias cruzadas, ficheros que existen y algunos valores conocidos del original.
 * @returns Los errores y un resumen de lo que hay.
 */
export const validateData = (dataDir: string, assetsDir: string, maps: readonly string[]): { readonly errors: readonly string[]; readonly summary: string } => {
  const json = <T>(file: string): T => JSON.parse(readFileSync(join(dataDir, file), 'utf8')) as T;
  const errors: string[] = [];
  const check = (cond: boolean, message: string): void => {
    if (!cond) errors.push(message);
  };

  const species = json<Species[]>('species.json');
  const moves = new Map(json<Move[]>('moves.json').map((m) => [m.id as string, m]));
  const abilities = new Set(json<Ability[]>('abilities.json').map((a) => a.id as string));
  const chart = new TypeChart(json<TypeChartData>('type_chart.json'));
  const speciesIds = new Set(species.map((s) => s.id as string));

  // Todas las especies de la Pokédex nacional (una base por número) y las formas apuntando a su base.
  const gameConfig = json<{ pokedex: { nationalSize: number } }>('game_config.json');
  const baseNumbers = new Set(species.filter((s) => !s.baseSpecies).map((s) => s.nationalDex));
  for (let n = 1; n <= gameConfig.pokedex.nationalSize; n++) check(baseNumbers.has(n), `Falta la especie nº ${n}`);
  for (const s of species) if (s.baseSpecies) check(speciesIds.has(s.baseSpecies), `${s.id}: su base ${s.baseSpecies} no existe`);
  for (const s of species) for (const c of s.formChanges ?? []) check(speciesIds.has(c.into), `${s.id}: cambia a ${c.into}, que no existe`);
  for (const s of species) {
    check(s.levelUpMoves.length > 0, `${s.id}: sin movimientos`);
    for (const m of s.levelUpMoves) check(moves.has(m.moveId), `${s.id}: movimiento ${m.moveId} no exportado`);
    for (const a of [...s.abilities, ...(s.hiddenAbility ? [s.hiddenAbility] : [])]) check(abilities.has(a), `${s.id}: habilidad ${a} no exportada`);
    for (const e of s.evolutions) check(speciesIds.has(e.into), `${s.id}: evoluciona a ${e.into}, que no existe`);
    for (const sprite of [s.sprites.front, s.sprites.frontShiny, s.sprites.back, s.sprites.backShiny, s.sprites.icon]) {
      check(existsSync(join(assetsDir, sprite)), `${s.id}: falta ${sprite}`);
    }
    const total = Object.values(s.baseStats).reduce((a, b) => a + b, 0);
    // Eternatus Eternamax (forma de combate) suma 1125 en el original.
    check(total > 150 && total < (s.formKind ? 1200 : 800), `${s.id}: total de stats sospechoso (${total})`);
  }

  for (const name of maps) {
    const data = json<WorldMapData>(`maps/${name}.json`);
    const map = new WorldMap(data); // valida dimensiones
    check(existsSync(join(assetsDir, data.tiledAsset)), `${name}: falta ${data.tiledAsset}`);
    for (const t of data.encounters) for (const slot of t.slots) check(speciesIds.has(slot.speciesId), `${name}: encuentro con ${slot.speciesId} no exportado`);
    check(map.data.tiles.some((t) => t.collision === 0), `${name}: no hay celdas transitables`);
  }

  // Valores de referencia (generación 9, configuración por defecto de expansion).
  const bulbasaur = species.find((s) => s.id === 'bulbasaur');
  check(JSON.stringify(bulbasaur?.baseStats) === JSON.stringify({ hp: 45, attack: 49, defense: 49, speed: 45, spAttack: 65, spDefense: 65 }), 'bulbasaur: stats base incorrectos');
  check(bulbasaur?.types.join('/') === 'grass/poison', 'bulbasaur: tipos incorrectos');
  check(bulbasaur?.evolutions[0]?.method.kind === 'level' && bulbasaur.evolutions[0].method.level === 16, 'bulbasaur: evolución incorrecta');
  const tackle = moves.get('tackle');
  check(tackle?.power === 40 && tackle.accuracy === 100 && tackle.pp === 35, 'tackle: datos incorrectos');
  check(chart.effectiveness('fire', ['grass']) === 2, 'fuego -> planta debería ser x2');
  check(chart.effectiveness('ghost', ['normal']) === 0, 'fantasma -> normal debería ser x0');
  check(chart.effectiveness('electric', ['water', 'flying']) === 4, 'eléctrico -> agua/volador debería ser x4');
  check(chart.effectiveness('dragon', ['fairy']) === 0, 'dragón -> hada debería ser x0');
  check(chart.effectiveness('ghost', ['steel']) === 1, 'fantasma -> acero debería ser x1 (gen 6+)');
  const summary = `${baseNumbers.size} especies y ${species.length - baseNumbers.size} formas, ${moves.size} movimientos, ${abilities.size} habilidades, ${maps.length} mapas`;
  return { errors, summary };
};
