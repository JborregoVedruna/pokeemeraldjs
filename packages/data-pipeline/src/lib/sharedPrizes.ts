import { evalExpr, resolveConditionals, type Defines } from './c/preprocessor';

/** El sitio de los premios del Casino de Azulona en los guiones. */
const PLACE = 'CeladonCity_GameCorner_PrizeRoom_EventScript_';

/** La lista de premios, entre las de ShowScrollableMultichoice (los números de expansion son mucho más bajos). */
export const PRIZE_LIST = 100;

/** El Pokémon que en Verde Hoja se da de premio y en Rojo Fuego no: va el tercero, por precio. */
export const SHARED_PRIZE = { species: 'PINSIR', at: 2, source: `${PLACE}DratiniPinsir`, label: `${PLACE}Pinsir`, choose: `${PLACE}ChoosePrizeMon` } as const;

/** Las constantes con las que se lee lo de Verde Hoja. */
export const leafGreenDefines = (defines: Defines): Defines => {
  const out = new Map(defines);
  out.delete('FIRERED');
  return out.set('LEAFGREEN', '1');
};

/** Las opciones de cada lista de script_menu.h, sin sus códigos (el salto hasta el precio, CLEAR_TO, queda en un espacio): `{ {gText_Z}, {COMPOUND_STRING("…")} }`. */
export const menuActions = (menus: string, strings: string): Map<string, string[]> => {
  const texts = new Map<string, string>();
  // Textos de strings.c y los que define el propio script_menu.h (gText_Info2, sText_NoThanks…).
  for (const source of [strings, menus]) {
    for (const m of source.matchAll(/const u8 ([gs]Text_\w+)\[\]\s*=\s*_\("((?:[^"\\]|\\.)*)"\)/g)) texts.set(m[1]!, m[2]!);
  }
  return new Map([...menus.matchAll(/static const struct MenuAction (\w+)\[\]\s*=\s*\{([\s\S]*?)\n\};/g)].map((m) => [
    m[1]!,
    [...m[2]!.matchAll(/\{\s*(?:COMPOUND_STRING\("((?:[^"\\]|\\.)*)"\)|([gs]Text_\w+))/g)]
      .map((e) => (e[1] ?? texts.get(e[2]!) ?? e[2]!).replace(/\s*\{CLEAR_TO[^}]*\}(?:\{[^}]*\})*\s*/g, ' ').replace(/\{[^}]*\}/g, '').replace(/\\n/g, ' ')),
  ]));
};

/**
 * La lista de los Pokémon de premio: los de Rojo Fuego y, en su sitio, el que solo tiene Verde Hoja, con su precio.
 * @throws Si Verde Hoja no lo tiene.
 */
export const sharedPrizeMenu = (menus: string, strings: string, defines: Defines): string[] => {
  const list = (as: Defines): string[] => menuActions(resolveConditionals(menus, new Map(as)), strings).get('sMultichoiceList_GameCornerPokemonPrizes') ?? [];
  const guest = list(leafGreenDefines(defines)).find((option) => option.startsWith(SHARED_PRIZE.species));
  if (guest === undefined) throw new Error(`Falta ${SHARED_PRIZE.species} entre los premios de Verde Hoja`);
  return list(defines).toSpliced(SHARED_PRIZE.at, 0, guest);
};

/**
 * El guion que pregunta el premio, con el nuevo en su número: los siguientes corren uno (menos el de salir con B) y se elige en la lista con
 * desplazamiento, porque siete opciones no caben encima del mensaje.
 */
export const withSharedPrize = (lines: readonly string[], defines: Defines): string[] =>
  lines.flatMap((line) => {
    if (/^multichoice\b/.test(line)) return [`setvar VAR_0x8004, ${PRIZE_LIST}`, 'special ShowScrollableMultichoice', 'waitstate'];
    const [, n, to] = /^case (\w+), (\w+)$/.exec(line) ?? [];
    if (n === undefined) return [line];
    const number = evalExpr(n, defines);
    const moved = `case ${number >= SHARED_PRIZE.at && number !== 127 ? number + 1 : number}, ${to}`;
    return number === SHARED_PRIZE.at ? [`case ${number}, ${SHARED_PRIZE.label}`, moved] : [moved];
  });
