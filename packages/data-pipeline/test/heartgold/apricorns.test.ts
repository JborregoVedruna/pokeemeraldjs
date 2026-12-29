import { describe, expect, it } from 'vitest';
import { APRICORNS, apricornScripts, readTrees } from '../../src/heartgold/apricorns';
import { eventsOf, Pickups, type EventFile } from '../../src/heartgold/events';
import { sourceOf } from './nitro';
import { lineOf, refsOf, single, translate } from './translate.kit';

const FILES = {
  'src/apricorn_tree_sys.c': 'static const u8 sTreeApricorns[NUM_APRICORN_TREE] = {\n    APRICORN_BLK, // Route 1\n    APRICORN_RED,\n    APRICORN_NONE,\n};\n',
  'src/apricorn_box.c': 'static const u16 sApricornBallItems[] = {\n    ITEM_LEVEL_BALL,\n    ITEM_MOON_BALL,\n};\n',
  'files/fielddata/script/scr_seq/scr_seq_0141.s': '', 'src/data/fieldmap/hidden_items.h': '', 'include/constants/items.h': '',
};
const source = sourceOf(FILES);

describe('los Bonguris', () => {
  it('lee qué da cada árbol; sin su tabla, no hay árboles ni guiones', () => {
    expect(readTrees(source)).toEqual([{ graphicsId: 'bonguri_bk', item: 'black_apricorn' }, { graphicsId: 'bonguri_r', item: 'red_apricorn' }]);
    expect([readTrees(sourceOf({})), apricornScripts(sourceOf({})), readTrees(sourceOf({ 'src/apricorn_tree_sys.c': '' }))]).toEqual([[], {}, []]);
    expect(APRICORNS).toHaveLength(7);
  });

  it('cada árbol se vacía hasta el día siguiente, y Kurt hace la Ball de su color', () => {
    const labels = apricornScripts(source) as Parameters<typeof lineOf>[0];
    expect(lineOf(labels, 'Script_Apricorn_1')).toBe('setvar VAR_APRICORN_TREE 1; setvar VAR_APRICORN ITEM_RED_APRICORN; setvar VAR_APRICORN_LEFT 1; call_if_set FLAG_DAILY_APRICORN_1 Script_Apricorn_1_Empty; goto Script_0150_000');
    expect(lineOf(labels, 'Script_Apricorn_1_Fall')).toBe('setflag FLAG_DAILY_APRICORN_1; removeobject obj_apricorn_1; return');
    expect(lineOf(labels, 'Script_Apricorn_Pick')).toContain('call_if_eq VAR_APRICORN_TREE 1 Script_Apricorn_1_Fall');
    expect(lineOf(labels, 'Script_Apricorn_Order')).toContain('call_if_eq VAR_0x8004 ITEM_YELLOW_APRICORN Script_Apricorn_Order_1');
    expect(lineOf(labels, 'Script_Apricorn_Order_1')).toBe('setvar VAR_KURT_BALL ITEM_MOON_BALL; return');
  });

  it('en el mapa hay dos árboles en el mismo sitio, y el del fruto va detrás de todos', () => {
    const object = { spriteId: 'SPRITE_BONGURI', movement: 0, type: 0, eventFlag: 'FLAG_NOTHING', scriptId: 'std_apricorn_tree', facingDirection: 0, param0: 1, xRange: 0, yRange: 0, x: 5, z: 6 };
    const file = { objects: [{ ...object, id: 'obj_tree' }, { ...object, id: 'obj_other', param0: 9 }] } as unknown as EventFile;
    const events = eventsOf(file, { x: 1, z: 1 } as never, refsOf(), new Pickups(source, new Map()), () => {});
    expect(events.map((e) => ('localIdName' in e ? [e.localIdName, e.graphicsId, e.hideFlag, e.at] : null))).toEqual([
      ['obj_tree', 'bonguri', undefined, { x: 4, y: 5 }], ['obj_other', 'bonguri', undefined, { x: 4, y: 5 }], ['obj_apricorn_1', 'bonguri_r', 'FLAG_DAILY_APRICORN_1', { x: 4, y: 5 }],
    ]);
  });

  it('las órdenes del guion', () => {
    expect(single('AnimApricornTree VAR_SPECIAL_RESULT')).toBe('copyvar VAR_RESULT VAR_APRICORN_LEFT; call_if_eq VAR_APRICORN_LEFT 1 Script_Apricorn_Pick');
    expect([single('ApricornTreeGetApricorn VAR_SPECIAL_x8000'), single('BufferApricornName 1, VAR_SPECIAL_x8000')]).toEqual(['copyvar VAR_0x8000 VAR_APRICORN', 'bufferitemname STR_VAR_2 VAR_0x8000']);
    expect(single('GiveApricornFromTree VAR_SPECIAL_x8000, 1, VAR_SPECIAL_RESULT')).toBe('additem VAR_0x8000 1');
    expect(single('GetTotalApricornCount VAR_SPECIAL_RESULT')).toBe('specialvar VAR_RESULT CountApricorns');
    expect([single('GetKurtApricornQuantity VAR_SPECIAL_x8000'), single('GetKurtBall VAR_SPECIAL_x8004'), single('ClearKurtApricorn')]).toEqual(['copyvar VAR_0x8000 VAR_KURT_BALLS', 'copyvar VAR_0x8004 VAR_KURT_BALL', 'setvar VAR_KURT_BALLS 0']);
  });

  it('elegir los Bonguris se hace sobre el mapa: sin los fundidos de alrededor', () => {
    const text = 'scr_seq_T20_000:\n\tFadeScreen 6, 1, 0, RGB_BLACK\n\tWaitFade\n\tLaunchApricornBoxForKurt\n\tRestoreOverworld\n\tFadeScreen 6, 1, 1, RGB_BLACK\n\tWaitFade\n\tFadeScreen 6, 1, 0, RGB_BLACK\n\tEnd\n';
    const line = lineOf(translate(text).labels, 'Script_T20_000');
    expect(line).toMatch(/^message Text_0021_035;.* special ChooseApricorns; closemessage; call_if_ne VAR_0x8005 0 Script_Apricorn_Order; fadescreen FADE_TO_BLACK; end$/);
  });
});
