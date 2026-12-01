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

/** gMovesInfo (src/data/moves_info.h) -> moves.json, solo los movimientos que usan las especies exportadas. */
export const movesExtractor: Extractor = {
  name: 'moves',
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const { source, state } = ctx;
    const warnings: string[] = [];
    const text = source.readPreprocessed(SOURCE_PATHS.movesInfo);
    const moves: Move[] = [];
    const flag = (fields: Map<string, string>, name: string): boolean => fields.has(name) && source.number(fields.get(name) ?? '0') !== 0;

    for (const entry of designatedEntries(text, 'MOVE_[A-Z0-9_]+')) {
      if (!state.requiredMoves.has(entry.key)) continue;
      const f = parseFields(entry.body);
      const get = (name: string, fallback: string): string => source.resolve(f.get(name) ?? fallback);
      const num = (name: string): number => (f.has(name) ? source.number(f.get(name) ?? '0') : 0);

      const target = TARGETS[get('target', 'TARGET_SELECTED')];
      if (!target) warnings.push(`${entry.key}: objetivo desconocido ${get('target', '')}`);
      const criticalHitStage = num('criticalHitStage');

      moves.push({
        id: constToId(entry.key, 'MOVE_') as Move['id'],
        name: stringLiterals(get('name', '""')),
        type: constToId(get('type', 'TYPE_NORMAL'), 'TYPE_') as PokemonType,
        category: constToId(get('category', 'DAMAGE_CATEGORY_STATUS'), 'DAMAGE_CATEGORY_') as MoveCategory,
        power: num('power'),
        accuracy: num('accuracy'),
        pp: num('pp'),
        priority: num('priority'),
        target: target ?? 'selected',
        criticalHitStage,
        effect: {
          kind: constToId(get('effect', 'EFFECT_HIT'), 'EFFECT_'),
          chance: null,
          ...(f.has('argument') ? { params: argumentParams(f.get('argument') ?? '0', (e) => source.resolve(e), (e) => source.number(e)) } : {}),
        },
        secondaryEffects: parseAdditionalEffects(f.get('additionalEffects') ?? '', (e) => source.resolve(e), (e) => source.number(e)),
        flags: {
          makesContact: flag(f, 'makesContact'),
          sound: flag(f, 'soundMove'),
          punch: flag(f, 'punchingMove'),
          bite: flag(f, 'bitingMove'),
          protectable: !flag(f, 'ignoresProtect'),
          mirrorMove: !flag(f, 'mirrorMoveBanned'),
          highCritRatio: criticalHitStage > 0,
        },
        description: stringLiterals(get('description', '""')).replace(/\n/g, ' '),
      });
    }

    for (const required of state.requiredMoves) {
      if (!moves.some((m) => m.id === constToId(required, 'MOVE_'))) warnings.push(`Movimiento no encontrado: ${required}`);
    }
    moves.sort((a, b) => a.id.localeCompare(b.id));
    const out = join(ctx.dataDir, 'moves.json');
    writeJson(out, moves);
    return { name: 'moves', outputs: [out], count: moves.length, warnings };
  },
};

/** Prefijos de constantes que se simplifican en los parámetros (MOVE_EFFECT_PARALYSIS -> "paralysis"). */
const CONSTANT_PREFIXES = /^(MOVE_EFFECT_|BATTLE_WEATHER_|B_WEATHER_|STATUS1_|TYPE_|STAT_|MOVE_|ITEM_|FIELD_|TERRAIN_|STATUS_FIELD_)/;

const paramValue = (raw: string, resolve: (e: string) => string, evaluate: (e: string) => number): number | string | boolean => {
  const r = resolve(raw);
  if (r === 'TRUE' || r === 'FALSE') return r === 'TRUE';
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
