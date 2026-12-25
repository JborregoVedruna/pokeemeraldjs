import type { DemoAction, DemoBag, DemoBattleConfig, DemoComment, DemoMoment, DemoMon, DemoScript } from '@pokejs/core';
import { braceList, matchBracket, parseFields, splitTopLevel } from './c/structs';

/** Los combates que solo se miran, leídos del código: los tutoriales de captura y los del Poké Tele. */

/** Una constante sin su prefijo y en minúsculas: SPECIES_RATTATA → rattata. */
export const plain = (constant: string | undefined, prefix: string): string => (constant ?? '').trim().replace(new RegExp(`^${prefix}`), '').toLowerCase();

/** Uno de cada. */
const each = (items: readonly string[]): { readonly item: string; readonly quantity: number }[] => items.map((item) => ({ item, quantity: 1 }));

/**
 * La captura de los tutoriales (Task_WallyTutorialBagMenu, WallyHandleActions, SimulateInputChooseAction): qué lleva en la mochila, lo que
 * tarda en elegir y cómo lanza la bola: cada 102 fotogramas, al bolsillo de las bolas, la bola y USAR.
 */
export const tutorialCatch = (bag: readonly string[]): Pick<DemoBattleConfig, 'bag' | 'turns' | 'waits'> => {
  const ball = bag.find((i) => i.endsWith('_ball')) ?? 'poke_ball';
  return {
    bag: { items: each(bag.filter((i) => !i.endsWith('_ball'))), poke_balls: each([ball]) },
    turns: [{ kind: 'throw', ball, bag: { every: 102, steps: ['right', 'a', 'a'] } }], waits: { fight: 64, open: 128, move: 80 },
  };
};

/** Las filas de una tabla de structs (`tabla[] = { {…}, {…} }`): los campos de cada una. */
const rows = (code: string, table: string): ReadonlyMap<string, string>[] => {
  const at = new RegExp(String.raw`\b${table}\[[^\]]*\]\s*=\s*\{`).exec(code);
  if (!at) throw new Error(`Sin la tabla ${table} en el original`);
  const open = at.index + at[0].length - 1;
  return splitTopLevel(code.slice(open + 1, matchBracket(code, open))).map((row) => row.trim()).filter((row) => row.startsWith('{')).map((row) => parseFields(row.slice(1, -1)));
};

/** Los números de un campo `{a, b}`. */
const pair = (row: ReadonlyMap<string, string>, field: string): readonly [number, number] => {
  const [own = 0, foe = 0] = braceList(row.get(field) ?? '{}').map(Number);
  return [own, foe];
};

/** Qué tabla le toca a cada programa: `[TTVSCR_BATTLE] = sTabla`. */
const tables = (code: string, list: string): ReadonlyMap<string, string> =>
  new Map([...(new RegExp(String.raw`\b${list}\[\]\s*=\s*\{([\s\S]*?)\};`).exec(code)?.[1] ?? '').matchAll(/\[TTVSCR_(\w+)\]\s*=\s*(\w+)/g)].map((m) => [(m[1] ?? '').toLowerCase(), m[2] ?? '']));

/** Cuándo habla, según la orden del combate que está a punto de cumplirse y, si es un texto, cuál. */
const MOMENTS: Readonly<Record<string, DemoMoment>> = {
  CONTROLLER_CHOOSEACTION: 'action', CONTROLLER_CHOOSEMOVE: 'move', CONTROLLER_OPENBAG: 'bag', CONTROLLER_CHOOSEPOKEMON: 'party', CONTROLLER_ENDLINKBATTLE: 'end',
  STRINGID_USEDMOVE: 'foe_move', STRINGID_PKMNFASTASLEEP: 'asleep', STRINGID_PKMNGAINEDEXP: 'experience',
};

/** Cómo maneja la mochila y el equipo quien enseña: los de la mochila de expansion (OBJETOS, BOLAS y CLAVE), con los ritmos del original. */
export interface PokedudeMenus {
  /** Curarse con el antídoto: qué pulsa en la mochila y en el equipo. */
  readonly item: { readonly item: string; readonly bag: DemoScript; readonly party: DemoScript };
  readonly throw: { readonly ball: string; readonly bag: DemoScript };
  readonly party: DemoScript;
}

/**
 * Los combates del Poké Tele (battle_controller_pokedude.c), por programa: quién lucha, qué elige cada uno en cada turno y lo que se comenta.
 * @param comment El nombre que se le da a cada texto.
 */
export const pokedudeBattles = (code: string, menus: PokedudeMenus, bag: DemoBag, comment: (label: string) => string): ReadonlyMap<string, DemoBattleConfig> => {
  const [parties, actions, moves, scripts] = ['sPokedudeBattlePartyPointers', 'sInputScripts_ChooseAction', 'sInputScripts_ChooseMove', 'sPokedudeTextScripts'].map((list) => tables(code, list)) as [ReadonlyMap<string, string>, ReadonlyMap<string, string>, ReadonlyMap<string, string>, ReadonlyMap<string, string>];
  // Los textos no están en una lista por programa: van en el orden en que se nombran (GetPokedudeText).
  const texts = new Map([...code.matchAll(/case TTVSCR_(\w+):\s*default:\s*return (\w+)\[|case TTVSCR_(\w+):\s*return (\w+)\[/g)].map((m) => [(m[1] ?? m[3] ?? '').toLowerCase(), m[2] ?? m[4] ?? '']));
  const lines = (show: string): string[] => braceList((new RegExp(String.raw`\b${texts.get(show) ?? '-'}\[\]\s*=\s*(\{[\s\S]*?\});`).exec(code)?.[1] ?? '{}')).filter(Boolean);
  const mon = (row: ReadonlyMap<string, string>): DemoMon => ({
    species: plain(row.get('species'), 'SPECIES_'), level: Number(row.get('level')), moves: braceList(row.get('moves') ?? '{}').filter(Boolean).map((m) => plain(m, 'MOVE_')),
    gender: row.get('gender') === 'FEMALE' ? 'female' : 'male', nature: plain(row.get('nature'), 'NATURE_'), ivs: 0,
  });
  return new Map([...parties].map(([show, table]) => {
    const fighters = rows(code, table).filter((row) => row.has('species'));
    const side = (player: boolean): DemoMon[] => fighters.filter((row) => (row.get('side') === 'B_SIDE_PLAYER') === player).map(mon);
    // Cada guion acaba con una fila que dice que se vuelva a empezar: 4 el de las acciones y 255 el de los movimientos.
    const choices = rows(code, actions.get(show) ?? '').filter((row) => pair(row, 'cursorPos')[0] < 4);
    const picks = rows(code, moves.get(show) ?? '').filter((row) => pair(row, 'cursorPos')[0] < 255);
    let fights = 0;
    const turns = choices.map((row): DemoAction => {
      const [cursor] = pair(row, 'cursorPos');
      if (cursor === 0) return { kind: 'fight', move: pair(picks[fights++ % picks.length] ?? new Map(), 'cursorPos')[0] };
      if (cursor === 2) return { kind: 'switch', to: 1, party: menus.party };
      // Con el salvaje dormido lo que saca de la mochila es la bola.
      return show === 'catching' ? { kind: 'throw', ...menus.throw } : { kind: 'item', on: 0, ...menus.item };
    });
    const said = lines(show);
    const comments = rows(code, scripts.get(show) ?? '').map((row, i): DemoComment => ({
      when: MOMENTS[row.get('stringid') ?? row.get('btlcmd') ?? ''] ?? 'end',
      ...(row.get('callback') === 'NULL' ? {} : { text: comment(said[i] ?? '') }),
      ...(row.get('callback') === 'PokedudeAction_PrintMessageWithHealthboxPals' ? { light: true } : {}),
    }));
    const [wait] = pair(choices[0] ?? new Map(), 'delay');
    const [foe] = side(false);
    if (!foe) throw new Error(`${table}: sin rival`);
    return [show, {
      name: 'POKé DUDE', gender: 'male', back: 'pokedude', party: side(true), foe, bag, turns, foeMoves: picks.map((row) => pair(row, 'cursorPos')[1]), comments,
      exact: true, stoppable: true, waits: { fight: wait, open: wait, move: pair(picks[0] ?? new Map(), 'delay')[0] },
      used: 'lesson.used_item', place: 'grass', transition: show === 'battle' ? 'white_bars_fade' : 'slice',
    } satisfies DemoBattleConfig];
  }));
};
