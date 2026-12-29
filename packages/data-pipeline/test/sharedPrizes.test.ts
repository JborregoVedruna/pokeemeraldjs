import { describe, expect, it } from 'vitest';
import { leafGreenDefines, menuActions, PRIZE_LIST, SHARED_PRIZE, sharedPrizeMenu, withSharedPrize } from '../src/lib/sharedPrizes';

const defines = new Map([['FIRERED', '1'], ['IS_FRLG', '1'], ['MULTI_B_PRESSED', '127']]);
const strings = 'const u8 gText_Exit[] = _("EXIT");\n';
const menus = (leafGreen: string): string => `const u8 sText_NoThanks[] = _("NO THANKS");

static const struct MenuAction sMultichoiceList_GameCornerPokemonPrizes[] = {
#if defined(FIRERED)
    {COMPOUND_STRING("ABRA{CLEAR_TO 85}{FONT_SMALL} 180 COINS")},
    {COMPOUND_STRING("CLEFAIRY 500 COINS")},
    {COMPOUND_STRING("DRATINI 2,800 COINS")},
#else
    {COMPOUND_STRING("ABRA 120 COINS")},
    ${leafGreen}
#endif
    {sText_NoThanks}
};

static const struct MenuAction sOther[] = {
    {COMPOUND_STRING("ONE\\nTWO")},
    {COMPOUND_STRING("TM13{CLEAR_TO 72}{FONT_SMALL}4,000 COINS")},
    {gText_Exit},
    {gText_Lost}
};
`;
const PINSIR = '{COMPOUND_STRING("PINSIR{CLEAR_TO 75}{FONT_SMALL} 2,500 COINS")},';

describe('el premio del Casino que solo da Verde Hoja', () => {
  it('leer como Verde Hoja no cambia las constantes de Rojo Fuego', () => {
    const other = leafGreenDefines(defines);
    expect([other.has('FIRERED'), other.has('LEAFGREEN'), other.has('IS_FRLG')]).toEqual([false, true, true]);
    expect([defines.has('FIRERED'), defines.has('LEAFGREEN')]).toEqual([true, false]);
  });

  it('las opciones de los menús, sin códigos, con los textos gText_ y sText_', () => {
    expect(menuActions(menus(''), strings).get('sOther')).toEqual(['ONE TWO', 'TM13 4,000 COINS', 'EXIT', 'gText_Lost']);
  });

  it('va el tercero, con su precio, y lo demás es lo de Rojo Fuego', () => {
    expect(sharedPrizeMenu(menus(PINSIR), strings, defines)).toEqual(['ABRA 180 COINS', 'CLEFAIRY 500 COINS', 'PINSIR 2,500 COINS', 'DRATINI 2,800 COINS', 'NO THANKS']);
    expect(() => sharedPrizeMenu(menus(''), strings, defines)).toThrow('PINSIR');
    expect(() => sharedPrizeMenu('', strings, defines)).toThrow('PINSIR');
  });

  it('en el guion los números siguientes corren uno, menos el de salir con B', () => {
    const lines = ['waitmessage', 'multichoice 11, 0, MULTI_X, FALSE', 'switch VAR_RESULT', 'case 1, Clefairy', 'case 2, Dratini', 'case 3, Exit', 'case MULTI_B_PRESSED, Exit', 'end'];
    expect(withSharedPrize(lines, defines)).toEqual([
      'waitmessage', `setvar VAR_0x8004, ${PRIZE_LIST}`, 'special ShowScrollableMultichoice', 'waitstate', 'switch VAR_RESULT',
      'case 1, Clefairy', `case 2, ${SHARED_PRIZE.label}`, 'case 3, Dratini', 'case 4, Exit', 'case 127, Exit', 'end',
    ]);
  });
});
