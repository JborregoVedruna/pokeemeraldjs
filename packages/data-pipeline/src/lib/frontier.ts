import { baseForm } from './names';
import type { SourceContext } from './SourceContext';
import { matchBracket } from './c/structs';
import { parseInit, type CInit } from './trainerHill';

/**
 * Lectura de los entrenadores y Pokémon del Frente Batalla y de las Carpas Batalla
 * (src/data/battle_frontier/battle_frontier_trainers.h, battle_frontier_mons.h, battle_frontier_trainer_mons.h y
 * battle_tent.h): cada entrenador con su clase de instalación, sus frases de Easy Chat y la lista de Pokémon que puede
 * sacar; cada Pokémon (struct TrainerMon) con sus movimientos, objeto, EV, naturaleza y Ball.
 */

export interface FrontierMon {
  readonly species: string;
  readonly moves: readonly string[];
  readonly heldItem: string;
  /** TRAINER_PARTY_EVS(hp, atk, def, speed, spatk, spdef). */
  readonly evs: Readonly<Record<string, number>>;
  readonly nature: string;
  readonly ball: string;
}

export interface FrontierTrainer {
  /** La constante (FRONTIER_TRAINER_*), o el índice en una Carpa. */
  readonly key: string;
  readonly name: string;
  readonly facilityClass: string;
  readonly speechBefore: readonly string[];
  readonly speechWin: readonly string[];
  readonly speechLose: readonly string[];
  /** Las claves de sus Pokémon (FRONTIER_MON_* o *_TENT_MON_*). */
  readonly monSet: readonly string[];
}

export interface FrontierRoster {
  readonly trainers: readonly FrontierTrainer[];
  readonly mons: Readonly<Record<string, FrontierMon>>;
}

/** El valor como `struct`; vacío si no lo es. */
const obj = (v: CInit | undefined): { [field: string]: CInit } => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
/** El valor como lista; vacía si no lo es. */
const arr = (v: CInit | undefined): CInit[] => (Array.isArray(v) ? v : []);
/** El valor como texto; vacío si no lo es. */
const str = (v: CInit | undefined): string => (typeof v === 'string' ? v : '');

/** El código sin comentarios. */
const stripComments = (text: string): string => text.replace(/\r/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');

/** El cuerpo `{ … }` de `name[…] = { … };`. */
const block = (text: string, name: string): string => {
  const m = new RegExp(String.raw`\b${name}\s*\[[^\]]*\]\s*=\s*\{`).exec(text);
  if (!m) return '';
  const open = m.index + m[0].length - 1;
  return text.slice(open, matchBracket(text, open) + 1);
};

/** `[KEY] = { … }` -> KEY -> contenido (las entradas de las tablas indexadas por constante). */
const keyed = (body: string): Map<string, CInit> => {
  const out = new Map<string, CInit>();
  const inner = body.trim().slice(1, -1);
  const re = /\[\s*(\w+)\s*\]\s*=\s*\{/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(inner))) {
    const open = m.index + m[0].length - 1;
    const close = matchBracket(inner, open);
    out.set(m[1] ?? '', parseInit(inner.slice(open, close + 1)));
    re.lastIndex = close + 1;
  }
  return out;
};

/** Lee un Pokémon del Frente. */
const readMon = (v: CInit): FrontierMon => {
  const o = obj(v);
  const ev = /TRAINER_PARTY_EVS\(([^)]*)\)/.exec(str(o['ev']))?.[1]?.split(',').map((x) => Number(x.trim())) ?? [];
  const [hp = 0, attack = 0, defense = 0, speed = 0, spAttack = 0, spDefense = 0] = ev;
  return {
    species: baseForm(str(o['species'])),
    moves: arr(o['moves']).map(str).filter((m) => m && m !== 'MOVE_NONE'),
    heldItem: str(o['heldItem']) || 'ITEM_NONE',
    evs: { hp, attack, defense, speed, spAttack, spDefense },
    nature: str(o['nature']) || 'NATURE_HARDY',
    ball: str(o['ball']) || 'BALL_POKE',
  };
};

/** Los grupos de Pokémon: `#define FRONTIER_MONS_X \ A, B, …` y `const u16 gXxx[] = { A, B, …, -1 };`. */
const monLists = (text: string): Map<string, string[]> => {
  const out = new Map<string, string[]>();
  for (const m of text.matchAll(/#define\s+(\w+)\s*\\\n((?:[^\n]*\\\n)*[^\n]*)/g)) {
    out.set(m[1] ?? '', [...(m[2] ?? '').matchAll(/\b([A-Z][A-Z0-9_]*_MON_\w+)\b/g)].map((x) => x[1] ?? ''));
  }
  // Las de parámetros (`#define FRONTIER_MONS_X_EXTRA(species1, species2) … FRONTIER_MON_##species1 …`): se guarda
  // la plantilla (primero los nombres de los parámetros, luego los Pokémon con `$nombre`) y se rellena al usarla.
  for (const m of text.matchAll(/#define\s+(\w+)\(([^)]*)\)\s*\\\n((?:[^\n]*\\\n)*[^\n]*)/g)) {
    const params = (m[2] ?? '').split(',').map((x) => x.trim());
    const body = (m[3] ?? '').replace(/##(\w+)/g, (_, x: string) => (params.includes(x) ? `\${${x}}` : x));
    out.set(`${m[1] ?? ''}()`, [params.join(','), ...[...body.matchAll(/\b([A-Z][A-Z0-9_]*_MON_[\w${}]+)/g)].map((x) => x[1] ?? '')]);
  }
  for (const m of text.matchAll(/const\s+u16\s+(\w+)\[\]\s*=\s*\{([^}]*)\}/g)) {
    out.set(m[1] ?? '', [...(m[2] ?? '').matchAll(/\b([A-Z][A-Z0-9_]*_MON_\w+)\b/g)].map((x) => x[1] ?? ''));
  }
  return out;
};

/** Lee una tabla de entrenadores del Frente. */
const readTrainers = (text: string, name: string, lists: ReadonlyMap<string, readonly string[]>): FrontierTrainer[] => {
  const body = block(text, name);
  const entries = keyed(body);
  const positional = entries.size === 0 ? (parseInit(body) as CInit[]) : null;
  const pairs: [string, CInit][] = positional ? positional.map((v, i) => [String(i), v]) : [...entries];
  return pairs.map(([key, v]) => {
    const o = obj(v);
    const monSetExpr = str(o['monSet']);
    // (const u16[]){FRONTIER_MONS_X} o el nombre de la lista.
    // FRONTIER_MONS_X_EXTRA(METAPOD, KAKUNA): la plantilla con sus argumentos.
    const calls = [...monSetExpr.matchAll(/\b(\w+)\(([^)]*)\)/g)];
    const rest = monSetExpr.replace(/\b\w+\([^)]*\)/g, ' ');
    const refs = [...rest.matchAll(/\b(\w+)\b/g)].map((m) => m[1] ?? '').filter((t) => lists.has(t) || /_MON_/.test(t));
    const expanded = calls.flatMap((c) => {
      const [params = '', ...tpl] = lists.get(`${c[1] ?? ''}()`) ?? [];
      const names = params.split(',');
      const args = (c[2] ?? '').split(',').map((a) => a.trim());
      return tpl.map((t) => t.replace(/\$\{(\w+)\}/g, (_, x: string) => args[names.indexOf(x)] ?? x));
    });
    const monSet = [...expanded, ...refs.flatMap((r) => lists.get(r) ?? [r])];
    return {
      key,
      name: (/"([^"]*)"/.exec(str(o['trainerName']))?.[1] ?? '').trim(),
      facilityClass: str(o['facilityClass']),
      speechBefore: arr(o['speechBefore']).map(str),
      speechWin: arr(o['speechWin']).map(str),
      speechLose: arr(o['speechLose']).map(str),
      monSet,
    };
  });
};

/** El Frente Batalla y las tres Carpas. */
export const readFrontierRosters = (source: SourceContext): Record<'frontier' | 'tent' | 'verdanturf' | 'fallarbor', FrontierRoster> => {
  const dir = 'src/data/battle_frontier';
  const trainersText = stripComments(source.read(`${dir}/battle_frontier_trainers.h`));
  const monsText = stripComments(source.read(`${dir}/battle_frontier_mons.h`));
  const setsText = stripComments(source.read(`${dir}/battle_frontier_trainer_mons.h`));
  const tentText = stripComments(source.read(`${dir}/battle_tent.h`));
  const lists = new Map([...monLists(setsText), ...monLists(tentText)]);
  const mons = (text: string, name: string): Record<string, FrontierMon> =>
    Object.fromEntries([...keyed(block(text, name))].map(([k, v]) => [k, readMon(v)]));
  return {
    frontier: { trainers: readTrainers(trainersText, 'gBattleFrontierTrainers', lists), mons: mons(monsText, 'gBattleFrontierMons') },
    // Los de las Carpas, con los que se alquila en la de Slateport.
    tent: { trainers: readTrainers(tentText, 'gSlateportBattleTentTrainers', lists), mons: mons(tentText, 'gSlateportBattleTentMons') },
    verdanturf: { trainers: readTrainers(tentText, 'gVerdanturfBattleTentTrainers', lists), mons: mons(tentText, 'gVerdanturfBattleTentMons') },
    fallarbor: { trainers: readTrainers(tentText, 'gFallarborBattleTentTrainers', lists), mons: mons(tentText, 'gFallarborBattleTentMons') },
  };
};
