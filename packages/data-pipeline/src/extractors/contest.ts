import { objectEventGfxIds } from '../lib/objectEvents';
import { join } from 'node:path';
import { designatedEntries, parseFields, stringLiterals } from '../lib/c/structs';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { writeJson } from '../lib/io';
import { constToId } from '../lib/names';

const CATEGORIES = ['cool', 'beauty', 'cute', 'smart', 'tough'] as const;
const RANKS = ['normal', 'super', 'hyper', 'master'] as const;

/**
 * Concursos (contest.c y src/data/contest_*.h) -> contest.json: cada efecto de concurso (tipo, atractivo e
 * interferencia; su texto está en strings-en.json como "contest_effect.<id>"), los rivales del ordenador
 * (gContestOpponents: especie, mote, entrenador, rango, categorías, movimientos, condición e IA) y los ganadores
 * que hay de inicio en el museo y el vestíbulo (gDefaultContestWinners). Va antes de especies y movimientos: los
 * rivales declaran los suyos.
 */
export const contestExtractor: Extractor = {
  name: 'contest',
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const { source, state } = ctx;
    const warnings: string[] = [];
    const num = (expr: string | undefined): number => {
      try {
        return source.number(expr ?? '0');
      } catch {
        return 0;
      }
    };

    // gContestEffects (contest_moves.h).
    const effectTypes = ['appeal', 'avoid_startle', 'startle_mon', 'startle_mons', 'worsen', 'special_appeal', 'turn_order'];
    const effects: Record<string, { type: string; appeal: number; jam: number; fn: string }> = {};
    for (const entry of designatedEntries(source.readPreprocessed('src/data/contest_moves.h'), 'CONTEST_EFFECT_[A-Z0-9_]+')) {
      const f = parseFields(entry.body);
      effects[constToId(entry.key, 'CONTEST_EFFECT_')] = {
        type: effectTypes[num(f.get('effectType'))] ?? 'unknown',
        appeal: num(f.get('appeal')),
        jam: num(f.get('jam')),
        // La función del efecto (varios efectos comparten función con distinta interferencia).
        fn: (f.get('function') ?? '').trim().replace(/^ContestEffect_/, ''),
      };
    }

    // gContestOpponents (contest_opponents.h). Los flags de la IA (CONTEST_AI_SET_n = CONTEST_AI_COMMON | …) se
    // expanden a sus nombres; los DUMMY no hacen nada y se quitan.
    const opponentsText = source.readPreprocessed('src/data/contest_opponents.h');
    const gfxIds = objectEventGfxIds(source.read('include/constants/event_objects.h'));
    const aiDefines = new Map<string, string>();
    for (const file of ['include/constants/contest.h', 'src/data/contest_opponents.h']) {
      for (const m of source.read(file).replace(/\\\r?\n/g, ' ').matchAll(/#define\s+(CONTEST_AI_\w+)\s+(.+)/g)) aiDefines.set(m[1] ?? '', (m[2] ?? '').replace(/\/\/.*$/, '').trim());
    }
    const aiFlags = (expr: string, depth = 0): string[] => {
      const names = expr.match(/CONTEST_AI_\w+/g) ?? [];
      return names.flatMap((n) => {
        const def = aiDefines.get(n);
        if (def && /CONTEST_AI_/.test(def) && depth < 5) return aiFlags(def, depth + 1);
        return /DUMMY/.test(n) ? [] : [constToId(n, 'CONTEST_AI_')];
      });
    };
    const opponents = designatedEntries(opponentsText, 'CONTEST_OPPONENT_[A-Z0-9_]+').map((entry) => {
      const f = parseFields(entry.body);
      const species = source.resolve(f.get('species') ?? 'SPECIES_NONE');
      const moves = (f.get('moves') ?? '').replace(/[{}]/g, '').split(',').map((m) => source.resolve(m.trim())).filter((m) => m && m !== 'MOVE_NONE' && m !== '0');
      state.requiredSpecies.add(species);
      for (const m of moves) state.requiredMoves.add(m);
      return {
        id: constToId(entry.key, 'CONTEST_OPPONENT_'),
        filter: constToId(source.resolve(f.get('filter') ?? 'CONTEST_FILTER_NONE'), 'CONTEST_FILTER_'),
        species: constToId(species, 'SPECIES_'),
        nickname: stringLiterals(f.get('nickname') ?? '""'),
        trainerName: stringLiterals(f.get('trainerName') ?? '""'),
        trainerGfx: gfxIds.indexOf((f.get('trainerGfxId') ?? '').trim()),
        aiFlags: [...new Set(aiFlags(f.get('aiFlags') ?? ''))],
        rank: RANKS[num(f.get('whichRank'))] ?? 'normal',
        categories: CATEGORIES.filter((c) => num(f.get(`aiPool_${c[0]!.toUpperCase()}${c.slice(1)}`)) !== 0),
        moves: moves.map((m) => constToId(m, 'MOVE_')),
        condition: { cool: num(f.get('cool')), beauty: num(f.get('beauty')), cute: num(f.get('cute')), smart: num(f.get('smart')), tough: num(f.get('tough')), sheen: num(f.get('sheen')) },
        personality: num(f.get('personality')),
      };
    });
    if (opponents.length === 0) warnings.push('Sin rivales de concurso');

    // gDefaultContestWinners (contest_opponents.h).
    const winners = designatedEntries(opponentsText, 'CONTEST_WINNER_[A-Z0-9_]+[^\\]]*').map((entry) => {
      const f = parseFields(entry.body);
      const species = source.resolve(f.get('species') ?? 'SPECIES_NONE');
      state.requiredSpecies.add(species);
      return {
        species: constToId(species, 'SPECIES_'),
        category: constToId(source.resolve(f.get('contestCategory') ?? 'CONTEST_CATEGORY_COOL'), 'CONTEST_CATEGORY_'),
        monName: stringLiterals(f.get('monName') ?? '""'),
        trainerName: stringLiterals(f.get('trainerName') ?? '""'),
        rank: RANKS[num(f.get('contestRank'))] ?? 'normal',
      };
    });

    // La IA de los rivales (data/contest_ai_scripts.s): la tabla por bit de CONTEST_AI_* y cada etiqueta con sus
    // comandos. Los argumentos quedan como números, ids (efectos, tipos de efecto, categorías en minúsculas sin
    // prefijo), turnos (MON_1 = 0…) o etiquetas.
    const aiText = source.read('data/contest_ai_scripts.s').replace(/\r/g, '');
    const table = [...(/gContestAI_ScriptsTable::\s*\n([\s\S]*?)\n\s*\n/.exec(aiText)?.[1] ?? '').matchAll(/\.4byte\s+(\w+)/g)].map((m) => m[1] ?? '');
    // Lista plana (las etiquetas siguen en la de abajo si no acaban en `end`) y el índice de cada etiqueta.
    const commands: { op: string; args: (string | number)[] }[] = [];
    const labels: Record<string, number> = {};
    const arg = (raw: string): string | number => {
      const a = raw.trim();
      if (/^[+-]?\d+$/.test(a)) return Number(a);
      if (/^MON_\d$/.test(a)) return Number(a.slice(4)) - 1;
      if (a.startsWith('CONTEST_EFFECT_TYPE_')) return constToId(a, 'CONTEST_EFFECT_TYPE_');
      if (a.startsWith('CONTEST_EFFECT_')) return constToId(a, 'CONTEST_EFFECT_');
      if (a.startsWith('CONTEST_CATEGORY_')) return constToId(a, 'CONTEST_CATEGORY_');
      if (/^[A-Z_][A-Z0-9_]*$/.test(a)) {
        try {
          return source.number(a);
        } catch {
          return a;
        }
      }
      return a;
    };
    for (const line of aiText.split('\n')) {
      const label = /^(\w+)::?\s*$/.exec(line);
      if (label) {
        labels[label[1] ?? ''] = commands.length;
        continue;
      }
      const cmd = /^\s+([a-z_]+)(?:\s+(.*?))?\s*(?:@.*)?$/.exec(line);
      if (!cmd || cmd[1] === 'enum' || cmd[1] === 'enum_start' || cmd[1] === 'align' || Object.keys(labels).length === 0) continue;
      commands.push({ op: cmd[1] ?? '', args: cmd[2] ? cmd[2].split(',').map(arg) : [] });
    }
    const out = join(ctx.dataDir, 'contest.json');
    // Cuadros (contest_painting.c): los puntos del puntillismo (pointillism_points.h: columna, fila y los bits) y el
    // efecto de cada categoría. Ojo: expansion usa gContestCategoryInfo[].stdString (STDSTRING_COOL… = 0–4) y no
    // .imageEffect; se guardan los dos y el juego usa `effect` como el original.
    const pointSrc = ctx.source.read('src/data/pointillism_points.h');
    const truth = (v: string): number => (v.trim() === 'TRUE' ? 1 : v.trim() === 'FALSE' ? 0 : Number(v));
    const points = [...pointSrc.matchAll(/PT\(\s*(\d+),\s*(\d+),\s*(\d+),\s*(\d+),\s*(\w+)\)/g)].map((m) => [
      Number(m[1]), Number(m[2]), (Number(m[3]) << 3) | (Number(m[4]) << 1) | truth(m[5] ?? '0'),
    ]);
    const imageEffects: Record<string, number> = {};
    for (const m of ctx.source.read('include/image_processing_effects.h').matchAll(/(IMAGE_EFFECT_\w+)\s*=\s*(\d+)/g)) imageEffects[m[1] ?? ''] = Number(m[2]);
    const stdStrings: Record<string, number> = {};
    for (const m of ctx.source.read('include/constants/script_menu.h').matchAll(/#define\s+(STDSTRING_\w+)\s+(\d+)/g)) stdStrings[m[1] ?? ''] = Number(m[2]);
    const contestAll = ctx.source.read('src/contest.c').split(String.fromCharCode(13)).join('');
    const infoStart = contestAll.indexOf('gContestCategoryInfo[CONTEST_CATEGORIES_COUNT');
    const contestC = contestAll.slice(infoStart, contestAll.indexOf('\n};', infoStart));
    const categoryPainting: Record<string, { effect: number; imageEffect: number }> = {};
    for (const m of contestC.matchAll(/\[CONTEST_CATEGORY_(\w+)\]\s*=\s*\{([\s\S]*?)\n\s*\},/g)) {
      const body = m[2] ?? '';
      categoryPainting[(m[1] ?? '').toLowerCase()] = {
        effect: stdStrings[body.match(/\.stdString\s*=\s*(\w+)/)?.[1] ?? ''] ?? 0,
        imageEffect: imageEffects[body.match(/\.imageEffect\s*=\s*(\w+)/)?.[1] ?? ''] ?? 0,
      };
    }
    writeJson(out, { effects, opponents, defaultWinners: winners, ai: { table, labels, commands }, painting: { points, categories: categoryPainting } });
    return { name: 'contest', outputs: [out], count: opponents.length, warnings };
  },
};
