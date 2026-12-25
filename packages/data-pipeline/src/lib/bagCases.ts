import type { BagCase, ByGender, CaseLook, CaseWindow } from '@pokejs/core';
import { windowTemplates, type TileWindow } from './c/windows';
import { cTexts } from './c/texts';
import type { OriginalSource } from './OriginalSource';
import type { Rgb } from './png';
import { rgb555 } from './tiles';

/** Dónde se guarda lo de un estuche: `cases/<objeto>_<qué>.png`. */
export const caseImage = (item: string, what: string): string => `cases/${item}_${what}.png`;

/** Las líneas de la pantalla cuya paleta cambia al elegir algo (SetBgTilemapPalette), en casillas, y las paletas sin elegir y con algo elegido. */
export interface ShadedRows { readonly top: number; readonly height: number; readonly palettes: readonly [number, number] }

/** Los números de una llamada: `foo(a, 1, 2)` → [1, 2] (los argumentos que no lo son se saltan). */
const numbers = (call: string | undefined): number[] => [...(call ?? '').matchAll(/(?<=[(,]\s*)\d+(?=\s*[,)])/g)].map((m) => Number(m[0]));

/** Una llamada entera: desde su nombre hasta el paréntesis que la cierra, con lo primero que le sigue si se pide. */
const call = (code: string, start: string): string => {
  const at = code.indexOf(start);
  if (at < 0) throw new Error(`Sin ${start} en el original`);
  return code.slice(at, code.indexOf(');', at) + 1);
};

/** Una ventana en píxeles, con su texto metido `dx`, `dy`. */
const pixels = (w: TileWindow | undefined, dx = 0, dy = 0): CaseWindow => {
  if (!w) throw new Error('Falta una ventana del estuche en el original');
  return { x: w.left * 8 + dx, y: w.top * 8 + dy, width: w.width * 8 - dx, height: w.height * 8 - dy };
};

/** Un valor `gMultiuseListMenuTemplate.<campo> = <n>;`. */
const listField = (code: string, field: string): number => Number(new RegExp(String.raw`gMultiuseListMenuTemplate\.${field} = (\d+);`).exec(code)?.[1] ?? 0);

/** Sus imágenes, para él y para ella. */
const pair = (item: string, what: string): ByGender => ({ male: caseImage(item, `${what}_male`), female: caseImage(item, `${what}_female`) });

/** Un `#define` numérico. */
const define = (code: string, name: string): number => Number(new RegExp(String.raw`#define ${name}\s+(\d+)`).exec(code)?.[1] ?? 0);

/** Las ventanas que tienen los dos estuches: el título, la lista, la descripción y la que dice qué se ha elegido. */
type CaseWindows = Readonly<Record<'title' | 'list' | 'description' | 'message', TileWindow | undefined>>;

/** Lo que tienen los dos estuches: los fondos, la lista, las flechas y la descripción. */
const commonLook = (code: string, item: string, print: string, windows: CaseWindows): Omit<CaseLook, 'toss'> => {
  const [quantity = 0] = numbers(call(code, `${print}(windowId, FONT_SMALL, gStringVar4, `));
  const list = pixels(windows.list, 0, listField(code, 'upText_Y'));
  const [x = 0, up = 0, down = 0] = numbers(call(code, 'AddScrollIndicatorArrowPairParameterized(').replace(/\(2,/, '(')).slice(0, 3);
  const [, dx, dy] = new RegExp(String.raw`${print}\(\w+, FONT_NORMAL, str, (\d+), (\d+)`).exec(code) ?? [];
  return {
    title: `case.${item}.title`, putAway: `case.${item}.put_away`,
    back: pair(item, 'back'), shaded: pair(item, 'shaded'),
    titleWindow: { ...pixels(windows.title, 0, 1), width: Number(/(\d+) - GetStringWidth\(FONT_NORMAL_COPY_1/.exec(code)?.[1] ?? 0) },
    list: { ...list, rows: Number(/min\(sTMCaseDynamicResources->numTMs \+ 1, (\d+)\)|listMenuMaxShowed = (\d+);/.exec(code)?.slice(1).find(Boolean) ?? 0), cursor: listField(code, 'cursor_X'), name: listField(code, 'item_X'), quantity },
    arrows: { x, up, down },
    description: pixels(windows.description, Number(dx ?? 0), Number(dy ?? 0)),
    message: pixels(windows.message),
  };
};

/** El Tubo MT-MO (tm_case.c). */
const tmCase = (original: OriginalSource): BagCase => {
  const code = original.read('src/tm_case.c');
  const windows = new Map(windowTemplates(code, 'sWindowTemplates').map((w) => [w.key, w]));
  const info = pixels(windows.get('WIN_MOVE_INFO_LABELS'));
  const spread = [...code.matchAll(/Q_24_8\((\d+) \* tmIdx\)/g)].map((m) => Number(m[1]));
  return {
    item: 'tm_case', pocket: 'tm_hm',
    look: {
      ...commonLook(code, 'tm_case', 'TMCase_Print', { list: windows.get('WIN_LIST'), description: windows.get('WIN_DESCRIPTION'), title: windows.get('WIN_TITLE'), message: windows.get('WIN_SELECTED_MSG') }),
      front: pair('tm_case', 'front'),
      moveInfo: { x: info.x, y: info.y },
      hm: caseImage('tm_case', 'hm'),
      disc: {
        image: caseImage('tm_case', 'discs'), types: discTypes(original).map((t) => t.type),
        x: define(code, 'DISC_BASE_X'), y: define(code, 'DISC_BASE_Y'), spreadX: -(spread[0] ?? 0), spreadY: spread[1] ?? 0, drop: define(code, 'DISC_CASE_DISTANCE'), step: define(code, 'DISC_Y_MOVE'),
      },
      toss: false,
    },
  };
};

/** Los colores de cada tipo en los discos: dónde empieza su paleta (sTMSpritePaletteOffsetByType). */
export const discTypes = (original: OriginalSource): readonly { readonly type: string; readonly offset: number }[] =>
  [...original.read('src/tm_case.c').matchAll(/\[TYPE_(\w+)\]\s*=\s*(0x[0-9a-f]+)/g)].map((m) => ({ type: (m[1] ?? '').toLowerCase(), offset: Number(m[2]) }));

/** Los colores del dibujo de las MO (sPal3Override sobre los de los menús). */
export const hmColors = (original: OriginalSource, menu: readonly Rgb[]): readonly Rgb[] => {
  const code = original.read('src/tm_case.c');
  const own = [...(/sPal3Override\[\] = \{([^}]*)\}/.exec(code)?.[1] ?? '').matchAll(/RGB\((\d+), (\d+), (\d+)\)/g)].map((m) => rgb555(Number(m[1]) | (Number(m[2]) << 5) | (Number(m[3]) << 10)));
  const at = Number(/LoadPalette\(sPal3Override, BG_PLTT_ID\(\d+\) \+ (\d+)/.exec(code)?.[1] ?? 0);
  return menu.map((color, i) => own[i - at] ?? color);
};

/** El Saco Bayas (berry_pouch.c). */
const berryPouch = (original: OriginalSource): BagCase => {
  const code = original.read('src/berry_pouch.c');
  const [list, description, title] = windowTemplates(code, 'sWindowTemplates_Main');
  // GetOrCreateVariableWindow(6): la de «… está elegido».
  const message = windowTemplates(code, 'sWindowTemplates_Variable')[6];
  const [x = 0, y = 0] = numbers(call(code, 'CreateSprite(&sSpriteTemplate_BerryPouch, '));
  // El icono, de 24×24, va en la esquina de un sprite de 32×32 (CreateBerryPouchItemIcon).
  const icon = /void CreateBerryPouchItemIcon\([^)]*\)\s*\{[\s\S]*?\.x2 = (\d+);[\s\S]*?\.y2 = (\d+);/.exec(original.read('src/item_menu_icons.c'));
  return {
    item: 'berry_pouch', pocket: 'berries', flag: 'FLAG_SYS_GOT_BERRY_POUCH',
    look: {
      ...commonLook(code, 'berry_pouch', 'BerryPouchPrint', { list, description, title, message }),
      // SE_BAG_CURSOR, que en expansion es SE_RG_BAG_CURSOR.
      sound: 'se_rg_bag_cursor',
      icon: { x: Number(icon?.[1] ?? 0) - 4, y: Number(icon?.[2] ?? 0) - 4 },
      pouch: { image: caseImage('berry_pouch', 'pouch'), x, y },
      toss: true,
    },
  };
};

/** Los bolsillos de Rojo Fuego que se abren con un objeto: el Tubo MT-MO y el Saco Bayas. */
export const originalBagCases = (original: OriginalSource): readonly BagCase[] => [tmCase(original), berryPouch(original)];

/** Las filas de la descripción y sus paletas, normal y oscurecida (SetDescriptionWindowShade, SetDescriptionWindowBorderPalette). */
export const shadedRows = (original: OriginalSource, file: string): ShadedRows => {
  const m = /SetBgTilemapPalette\(\d, 0, (\d+), 30, (\d+), (?:(\d+) \* )?\w+ \+ (\d+)\)/.exec(original.read(file));
  if (!m) throw new Error(`${file}: sin SetBgTilemapPalette`);
  const base = Number(m[4]);
  return { top: Number(m[1]), height: Number(m[2]), palettes: [base, base + Number(m[3] ?? 1)] };
};

/** Los textos de los estuches que no trae expansion, con el nombre que les da el motor. */
export const caseStrings = (original: OriginalSource): Readonly<Record<string, string>> => {
  const texts = cTexts(original.read('src/strings.c'));
  const names: Record<string, string> = {
    'case.tm_case.title': 'gText_TMCase', 'case.tm_case.put_away': 'gText_TMCaseWillBePutAway',
    'case.berry_pouch.title': 'gText_BerryPouch', 'case.berry_pouch.put_away': 'gText_TheBerryPouchWillBePutAway',
    'case.close': 'gText_Close', 'case.exit': 'gOtherText_Exit', 'case.open': 'gOtherText_Open',
    'case.toss_how_many': 'gText_TossOutHowManyStrVar1s', 'case.toss_confirm': 'gText_ThrowAwayStrVar2OfThisItemQM', 'case.tossed': 'gText_ThrewAwayStrVar2StrVar1s',
  };
  return Object.fromEntries(Object.entries(names).map(([key, name]) => [key, texts.get(name) ?? '']));
};
