import { changedDescriptions } from '../lib/descriptions';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Move, MoveCategory, MoveEffect, MoveTarget, PokemonType } from '@pokejs/core';
import { designatedEntries, macroArgs, parseFields, stringLiterals, unwrapParens } from '../lib/c/structs';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { writeJson } from '../lib/io';
import { constToId } from '../lib/names';
import { SOURCE_PATHS } from '../config';

const TARGETS: Readonly<Record<string, MoveTarget>> = {
  TARGET_SELECTED: 'selected',
  TARGET_SMART: 'selected',
  TARGET_OPPONENT: 'selected',
  TARGET_USER: 'user',
  TARGET_RANDOM: 'random_opponent',
  TARGET_BOTH: 'all_opponents',
  TARGET_FOES_AND_ALLY: 'all_others',
  TARGET_ALLY: 'ally',
  TARGET_USER_OR_ALLY: 'user_or_ally',
  TARGET_USER_AND_ALLY: 'user_and_ally',
  TARGET_ALL_BATTLERS: 'field',
  TARGET_FIELD: 'field',
  TARGET_OPPONENTS_FIELD: 'opponents_field',
  TARGET_DEPENDS: 'depends',
};

/** Los que no son movimientos de verdad: Forcejeo lo pone el motor. */
const NOT_MOVES = new Set(['MOVE_NONE', 'MOVE_STRUGGLE']);

/** Las especies que se han exportado (species.json): de ellas salen los movimientos Z y Gigamax exclusivos. */
export const exportedSpeciesOf = (ctx: ExtractContext): ReadonlySet<string> =>
  new Set((JSON.parse(readFileSync(join(ctx.dataDir, 'species.json'), 'utf8')) as { id: string }[]).map((s) => s.id));

/**
 * Los movimientos de gMovesInfo tal como quedan con la configuración de `source`.
 * @param source El repositorio, con sus `#define` (o con otros: `source.with`).
 * @param species Las especies exportadas.
 * @param warnings Donde se apuntan los avisos.
 */
export const readMoves = (source: ExtractContext['source'], species: ReadonlySet<string>, warnings: string[] = []): Move[] => {
    const text = source.readPreprocessed(SOURCE_PATHS.movesInfo);
    const moves: Move[] = [];
    const flag = (fields: Map<string, string>, name: string): boolean => fields.has(name) && source.number(fields.get(name) ?? '0') !== 0;

    const changed = changedDescriptions(source, SOURCE_PATHS.movesInfo, 'MOVE_[A-Z0-9_]+');
    const special = specialMoves(source, species);
    const generations = moveGenerations(source);
    for (const entry of designatedEntries(text, 'MOVE_[A-Z0-9_]+')) {
      if (NOT_MOVES.has(entry.key)) continue;
      const f = parseFields(entry.body);
      const get = (name: string, fallback: string): string => source.resolve(f.get(name) ?? fallback);
      const num = (name: string): number => (f.has(name) ? source.number(f.get(name) ?? '0') : 0);

      const target = TARGETS[get('target', 'TARGET_SELECTED')];
      if (!target) warnings.push(`${entry.key}: objetivo desconocido ${get('target', '')}`);
      const criticalHitStage = num('criticalHitStage');
      const category = constToId(get('category', 'DAMAGE_CATEGORY_STATUS'), 'DAMAGE_CATEGORY_') as MoveCategory;
      const params = argumentOf(f) ? argumentParams(argumentOf(f) ?? '0', (e) => source.resolve(e), (e) => source.number(e)) : {};
      const added = parseAdditionalEffects(f.get('additionalEffects') ?? '', (e) => source.resolve(e), (e) => source.number(e));
      const { own, secondaryEffects } = splitEffects(category, added);

      moves.push({
        id: constToId(entry.key, 'MOVE_') as Move['id'],
        name: stringLiterals(get('name', '""')),
        type: constToId(get('type', 'TYPE_NORMAL'), 'TYPE_') as PokemonType,
        category,
        power: num('power'),
        accuracy: num('accuracy'),
        pp: num('pp'),
        priority: num('priority'),
        target: target ?? 'selected',
        criticalHitStage,
        effect: {
          kind: constToId(get('effect', 'EFFECT_HIT'), 'EFFECT_'),
          chance: null,
          ...(Object.keys({ ...params, ...own }).length > 0 ? { params: { ...params, ...own } } : {}),
        },
        secondaryEffects,
        flags: {
          makesContact: flag(f, 'makesContact'),
          sound: flag(f, 'soundMove'),
          punch: flag(f, 'punchingMove'),
          bite: flag(f, 'bitingMove'),
          protectable: !flag(f, 'ignoresProtect'),
          mirrorMove: !flag(f, 'mirrorMoveBanned'),
          highCritRatio: criticalHitStage > 0,
        },
        ...(generations.has(entry.key) ? { generation: generations.get(entry.key)! } : {}),
        description: stringLiterals(get('description', '""')).replace(/\n/g, ' '),
        ...(changed.has(entry.key) ? { descriptionWith: changed.get(entry.key)! } : {}),
        // Concursos: categoría, efecto y combos (contestComboMoves = {A, B, …}).
        ...(f.has('contestEffect')
          ? {
              contest: {
                category: constToId(get('contestCategory', 'CONTEST_CATEGORY_COOL'), 'CONTEST_CATEGORY_'),
                effect: constToId(get('contestEffect', 'CONTEST_EFFECT_HIGHLY_APPEALING'), 'CONTEST_EFFECT_'),
                comboStarter: ((s: string) => (s && s !== '0' ? constToId(s, 'COMBO_STARTER_') : null))(get('contestComboStarterId', '0')),
                comboMoves: (f.get('contestComboMoves') ?? '').replace(/[{}]/g, '').split(',').map((x) => source.resolve(x.trim())).filter((x) => x && x !== '0').map((x) => constToId(x, 'COMBO_STARTER_')),
              },
            }
          : {}),
        // Movimientos Z: el efecto extra de los de estado (Z_EFFECT_*) o la potencia propia (.zMove).
        ...zOf(f, (e) => source.number(e)),
        ...(special.has(entry.key) ? { special: special.get(entry.key)! } : {}),
        // Golpes seguidos: fijos (strikeCount) o de 2 a 5 (multiHit).
        ...(num('strikeCount') > 1 ? { strikeCount: num('strikeCount') } : {}),
        ...(flag(f, 'multiHit') ? { multiHit: true } : {}),
        // El resto de las marcas del movimiento que valen TRUE (ignoresSubstitute, minimizeDoubleDamage, thawsUser…).
        traits: traitsOf(f, (v) => {
          try {
            return source.number(v);
          } catch {
            return 0;
          }
        }),
      });
    }
    return moves.sort((a, b) => a.id.localeCompare(b.id));
};

/** gMovesInfo (src/data/moves_info.h) -> moves.json: todos, porque Metrónomo puede sacar cualquiera. */
export const movesExtractor: Extractor = {
  name: 'moves',
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const { source, state } = ctx;
    const warnings: string[] = [];
    const moves = readMoves(source, exportedSpeciesOf(ctx), warnings);
    for (const required of state.requiredMoves) {
      if (!moves.some((m) => m.id === constToId(required, 'MOVE_'))) warnings.push(`Movimiento no encontrado: ${required}`);
    }
    const out = join(ctx.dataDir, 'moves.json');
    writeJson(out, moves);
    return { name: 'moves', outputs: [out], count: moves.length, warnings };
  },
};

/**
 * Desde la 1.18, gMovesInfo también pone en additionalEffects lo que hacen los movimientos de estado (Canto lleva
 * MOVE_EFFECT_SLEEP…). El motor ya lo sabe por su efecto (EFFECT_*), así que de ellos solo quedan los cambios de
 * estadísticas; lo que el efecto no dice pasa a sus parámetros.
 */
const splitEffects = (category: MoveCategory, added: readonly MoveEffect[]): { own: Record<string, string>; secondaryEffects: readonly MoveEffect[] } => {
  if (category !== 'status') return { own: {}, secondaryEffects: added };
  return {
    // Cura Floral: más con Campo de Hierba.
    own: added.some((e) => e.kind === 'floral_healing') ? { boostTerrain: 'grassy' } : {},
    secondaryEffects: added.filter((e) => e.kind.startsWith('stat_change_effect_')),
  };
};

/** `.zMove = { .effect = Z_EFFECT_ATK_UP_1 }` o `{ .powerOverride = 160 }`. */
const zOf = (f: Map<string, string>, evaluate: (e: string) => number): Partial<Move> => {
  const raw = f.get('zMove');
  if (!raw) return {};
  const z = parseFields(raw.trim().replace(/^\{|\}$/g, ''));
  const effect = z.get('effect');
  const power = z.get('powerOverride');
  return { z: { ...(effect ? { effect: constToId(effect, 'Z_EFFECT_') } : {}), ...(power ? { power: evaluate(power) } : {}) } };
};

/**
 * Los movimientos Z y Dinamax, que ninguna especie aprende: el de cada tipo (gTypesInfo), los exclusivos
 * (sSignatureZMoves: especie, cristal y movimiento de base) y los de Gigamax (sGMaxMoveTable: especie y tipo).
 */
const specialMoves = (source: ExtractContext['source'], exported: ReadonlySet<string>): Map<string, NonNullable<Move['special']>> => {
  const out = new Map<string, NonNullable<Move['special']>>();
  const add = (key: string, value: NonNullable<Move['special']>): void => {
    const old = out.get(key);
    out.set(key, {
      ...old, ...value,
      ...(old?.signature || value.signature ? { signature: [...(old?.signature ?? []), ...(value.signature ?? [])] } : {}),
      ...(old?.gmax || value.gmax ? { gmax: [...(old?.gmax ?? []), ...(value.gmax ?? [])] } : {}),
    });
  };
  // Las formas con alias (SPECIES_MIMIKYU = SPECIES_MIMIKYU_DISGUISED) se exportan con el nombre corto.
  const aliases = new Map([...source.read('include/constants/species.h').matchAll(/(SPECIES_\w+)\s*=\s*(SPECIES_\w+),/g)].filter((m) => (m[2] ?? '').startsWith(m[1] ?? '')).map((m) => [m[2] ?? '', m[1] ?? '']));
  const speciesId = (key: string): string => constToId(exported.has(constToId(key, 'SPECIES_')) ? key : aliases.get(key) ?? key, 'SPECIES_');
  const types = source.read('src/data/types_info.h');
  for (const m of types.matchAll(/\.zMove\s*=\s*(MOVE_\w+)/g)) add(m[1] ?? '', { kind: 'z', byType: true });
  for (const m of types.matchAll(/\.maxMove\s*=\s*(MOVE_\w+)/g)) add(m[1] ?? '', { kind: 'max', byType: true });
  add('MOVE_MAX_GUARD', { kind: 'max' });
  for (const m of source.read('src/battle_z_move.c').matchAll(/\{SPECIES_(\w+),\s*ITEM_(\w+),\s*(MOVE_\w+),\s*(MOVE_\w+)\}/g)) {
    add(m[4] ?? '', { kind: 'z', signature: [{ species: speciesId(`SPECIES_${m[1]}`), item: (m[2] ?? '').toLowerCase(), move: constToId(m[3] ?? '', 'MOVE_') }] });
  }
  for (const m of source.read('src/battle_dynamax.c').matchAll(/\{SPECIES_(\w+),\s*TYPE_(\w+),\s*(MOVE_\w+)\}/g)) {
    add(m[3] ?? '', { kind: 'max', gmax: [{ species: speciesId(`SPECIES_${m[1]}`), type: (m[2] ?? '').toLowerCase() }] });
  }
  return out;
};

/** Campos de gMovesInfo que no son marcas (se exportan aparte o no hacen falta). */
const NOT_TRAITS = new Set([
  'name', 'description', 'effect', 'power', 'type', 'accuracy', 'pp', 'target', 'priority', 'category', 'criticalHitStage',
  'additionalEffects', 'argument', 'battleAnimScript', 'strikeCount', 'multiHit', 'zMove', 'contestEffect', 'contestCategory',
  'contestComboStarterId', 'contestComboMoves', 'makesContact', 'soundMove', 'punchingMove', 'bitingMove',
  'ignoresProtect', 'mirrorMoveBanned', 'recoil',
]);

/** Las marcas booleanas del movimiento que valen TRUE (con su configuración ya resuelta). */
const traitsOf = (f: Map<string, string>, evaluate: (v: string) => number): string[] =>
  [...f.entries()].filter(([k, v]) => !NOT_TRAITS.has(k) && !k.startsWith('argument') && !k.startsWith('contest') && evaluate(v) !== 0).map(([k]) => k).sort();

/**
 * El argumento del movimiento: `.argument = X`, `.argument = { … }` o `.argument.twoTurnAttack = { … }` (en este caso,
 * sus campos).
 */
const argumentOf = (f: Map<string, string>): string | null => {
  if (f.has('argument')) return f.get('argument') ?? null;
  const nested = [...f.entries()].find(([k]) => k.startsWith('argument.'));
  return nested ? nested[1] : null;
};

/** Prefijos de constantes que se simplifican en los parámetros (MOVE_EFFECT_PARALYSIS -> "paralysis"). */
const CONSTANT_PREFIXES = /^(MOVE_EFFECT_|BATTLE_WEATHER_|B_WEATHER_|STATUS1_|TYPE_|STAT_|MOVE_|ITEM_|FIELD_|TERRAIN_|STATUS_FIELD_|B_TERRAIN_|ABILITY_|PROTECT_|HOLD_EFFECT_|SPECIES_|GROUND_CHECK_)/;

/** El valor de un parámetro de un movimiento: número, sí o no, o nombre. */
const paramValue = (raw: string, resolve: (e: string) => string, evaluate: (e: string) => number): number | string | boolean => {
  const r = resolve(raw);
  if (r === 'TRUE' || r === 'FALSE') return r === 'TRUE';
  // Listas de efectos al azar ({ MOVE_EFFECT_BURN, … }): "burn,paralysis"; MOVE_EFFECT_NONE solo las cierra.
  if (/^\{\s*MOVE_EFFECT_/.test(r)) return [...r.matchAll(/MOVE_EFFECT_(\w+)/g)].map((m) => (m[1] ?? '').toLowerCase()).filter((x) => x !== 'none').join(',');
  // Textos (STRINGID_*, B_MSG_*) y estados de los semiinvulnerables (STATE_ON_AIR…): tal cual.
  if (/^(STRINGID_|B_MSG_|STATE_)[A-Z0-9_]+$/.test(r)) return r;
  if (/^[A-Z][A-Z0-9_]*$/.test(r) && CONSTANT_PREFIXES.test(r)) return r.replace(CONSTANT_PREFIXES, '').toLowerCase();
  try {
    return evaluate(r);
  } catch {
    return r;
  }
};

/** .argument puede ser un número/constante o un inicializador { .recoilPercentage = 33 }. */
const argumentParams = (
  expr: string,
  resolve: (e: string) => string,
  evaluate: (e: string) => number,
): Record<string, number | string | boolean> => {
  const t = unwrapParens(resolve(expr));
  if (t.startsWith('{')) {
    const out: Record<string, number | string | boolean> = {};
    for (const [k, v] of parseFields(t.slice(1, -1))) out[k] = paramValue(v, resolve, evaluate);
    return out;
  }
  return { argument: paramValue(t, resolve, evaluate) };
};

/** Los efectos secundarios de un movimiento (ADDITIONAL_EFFECTS). */
const parseAdditionalEffects = (expr: string, resolve: (e: string) => string, evaluate: (e: string) => number): MoveEffect[] => {
  const groups = macroArgs(expr, 'ADDITIONAL_EFFECTS');
  if (!groups) return [];
  return groups.map((group) => {
    const f = parseFields(unwrapParens(group).replace(/^\{|\}$/g, ''));
    const params: Record<string, number | string | boolean> = {};
    for (const [k, v] of f) {
      if (k === 'moveEffect' || k === 'chance') continue;
      params[k] = paramValue(v, resolve, evaluate);
    }
    const chanceRaw = f.get('chance');
    return {
      kind: constToId(resolve(f.get('moveEffect') ?? 'MOVE_EFFECT_NONE'), 'MOVE_EFFECT_'),
      // Sin "chance" el efecto es garantizado (100 %) en el motor original.
      chance: chanceRaw === undefined ? 100 : evaluate(chanceRaw),
      ...(Object.keys(params).length > 0 ? { params } : {}),
    };
  });
};

/** En qué generación salió cada movimiento: los de include/constants/moves.h, entre un MOVES_COUNT_GENn y el siguiente. */
const moveGenerations = (source: ExtractContext['source']): ReadonlyMap<string, number> => {
  const out = new Map<string, number>();
  let generation = 1;
  for (const m of source.read('include/constants/moves.h').matchAll(/^\s*(MOVES?_\w+)\s*(?:=[^,\n]*)?,/gm)) {
    const next = /^MOVES_COUNT_GEN(\d)$/.exec(m[1] ?? '')?.[1];
    if (next) generation = Number(next) + 1;
    else if (generation <= 9) out.set(m[1] ?? '', generation);
  }
  return out;
};
