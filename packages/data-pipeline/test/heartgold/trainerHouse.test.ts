import { describe, expect, it } from 'vitest';
import { readTutorial } from '../../src/heartgold/config';
import { dailyNames } from '../../src/heartgold/scriptSource';
import { trainerHouseName, trainerHouseTexts, trainerHouseTrainer } from '../../src/heartgold/trainerHouse';
import { parseBlocks } from '../../src/heartgold/scriptSource';
import { translateBank } from '../../src/heartgold/translate';
import type { TrainerEntry } from '../../src/heartgold/trainers';
import { sourceOf } from './nitro';
import { contextOf, lineOf, single } from './translate.kit';

const SET = `static const TrainerHouseSet sTrainerHouseDefaultSet = {
    .trainer = { .id = 0 },
    .party = {
        { .species = SPECIES_MEGANIUM, .item = ITEM_SITRUS_BERRY, .moves = { MOVE_TOXIC, MOVE_PROTECT }, .hpIv = 20, .hpEv = 255, .spDefEv = 255, .ability = ABILITY_OVERGROW, .level = 50 },
        { .species = SPECIES_TYPHLOSION, .item = ITEM_SALAC_BERRY, .moves = { MOVE_ERUPTION }, .hpIv = 10, .spdEv = 200, .ability = ABILITY_BLAZE, .level = 49 },
    },
};
`;
const LIKE = { id: 'TRAINER_X', name: 'X', trainerClass: 'ACE TRAINER', party: [], items: ['potion'], doubleBattle: true, sprite: 's.png' } as unknown as TrainerEntry;

describe('la Casa del Entrenador', () => {
  it('quien espera, con su equipo; sin alguien de su clase o sin el fichero, nadie', () => {
    const read = trainerHouseTrainer(sourceOf({ 'src/overlay_25.c': SET }), 'Cal', LIKE);
    expect(read).toMatchObject({ id: 'TRAINER_HOUSE_CAL', name: 'CAL', trainerClass: 'ACE TRAINER', sprite: 's.png', items: [], doubleBattle: false });
    expect(read!.party.map((p) => [p.speciesId, p.level, p.heldItemId, p.abilityId, p.moves, p.ivs!.hp, p.evs!.hp, p.evs!.speed])).toEqual([
      ['meganium', 50, 'sitrus_berry', 'overgrow', ['toxic', 'protect'], 20, 255, 0], ['typhlosion', 49, 'salac_berry', 'blaze', ['eruption'], 10, 0, 200],
    ]);
    expect(trainerHouseTrainer(sourceOf({ 'src/overlay_25.c': SET }), 'Cal', undefined)).toBeNull();
    expect(trainerHouseTrainer(sourceOf({}), 'Cal', LIKE)).toBeNull();
    expect(trainerHouseTrainer(sourceOf({ 'src/overlay_25.c': '' }), 'Cal', LIKE)).toBeNull();
    expect([trainerHouseName(['', '', '', 'Cal']), trainerHouseName([])]).toEqual(['Cal', '']);
  });

  it('lo que dice, con su palabra puesta', () => {
    const banks: Record<string, string[]> = { '0294': ['', '', '', 'It’s {STRVAR_1 28, 0, 0}!'], '0285': [...Array.from({ length: 13 }, () => ''), 'MATCH'], '0292': ['You win... {STRVAR_1 28, 0, 0}!'], '0287': [...Array.from({ length: 10 }, () => ''), 'THANKS'] };
    expect(Object.values(trainerHouseTexts((n) => banks[n] ?? [], (raw) => raw)).map((t) => t.text)).toEqual(['It’s MATCH!', 'You win... THANKS!']);
    expect(Object.values(trainerHouseTexts(() => [], (raw) => raw)).map((t) => t.text)).toEqual(['', '']);
  });

  it('el guion: quién se esconde, si ya se ha luchado hoy y el combate', () => {
    const text = 'scr_seq_0952_000:\n\tSetFlagVar VAR_TEMP_x4001\n\tEnd\nscr_seq_0952_001:\n\tCheckFlagVar VAR_TEMP_x4001, VAR_SPECIAL_RESULT\n\tTrainerHouseBattle VAR_TEMP_x4000\n\tEnd\n';
    const { labels } = translateBank({ code: '0952', number: '0952', blocks: parseBlocks(text) }, contextOf());
    const [hide, fight] = ['Script_0952_000', 'Script_0952_001'].map((name) => lineOf(labels, name)) as [string, string];
    expect(hide).toContain('653 {setflag FLAG_HIDE_TRAINER_HOUSE_CAL_0');
    expect(hide).toContain('2740 {setflag FLAG_DAILY_TRAINER_HOUSE_10');
    expect(fight).toContain('friendlybattle TRAINER_HOUSE_CAL Text_Defeat_HOUSE_CAL 50');
    expect(single('SetTrainerHouseSprite VAR_TEMP_x4000, VAR_SPECIAL_RESULT')).toBe('setvar VAR_RESULT 0');
    expect(single('ShowTrainerHouseIntroMessage VAR_TEMP_x4000')).toContain('Text_Intro_HOUSE_CAL');
  });
});

describe('órdenes sueltas', () => {
  it('las banderas sin nombre de cada día se llaman como las demás', () => {
    expect(dailyNames('SetFlag FLAG_UNK_AA5')).toBe('SetFlag FLAG_DAILY_AA5');
    expect(['FLAG_UNK_A9F', 'FLAG_UNK_B5F', 'FLAG_UNK_B60', 'FLAG_UNK_0AA'].map(dailyNames)).toEqual(['FLAG_UNK_A9F', 'FLAG_DAILY_B5F', 'FLAG_UNK_B60', 'FLAG_UNK_0AA']);
  });

  it('la lotería y el récord de tamaño', () => {
    expect(single('LotoIDGet VAR_SPECIAL_x8000')).toBe('copyvar VAR_0x8000 VAR_LOTTERY_NUMBER');
    expect(single('LotoIDSet')).toBe('random 65536; copyvar VAR_LOTTERY_NUMBER VAR_RESULT');
    expect(single('LotoIDSearch VAR_SPECIAL_x8001, VAR_SPECIAL_x8002, VAR_SPECIAL_x8003, VAR_SPECIAL_x8000')).toBe('mon lottery VAR_0x8002 VAR_0x8000 0; mon lottery VAR_0x8003 VAR_0x8000 1; mon lottery VAR_0x8001 VAR_0x8000 2');
    expect(single('BufferBoxMonNick 0, VAR_SPECIAL_x8001')).toBe('mon box_name 0 VAR_0x8001 0');
    expect(single('SizeRecordCompare VAR_SPECIAL_RESULT, VAR_SPECIAL_x8002')).toBe('mon compare_size VAR_RESULT VAR_0x8002 VAR_MAGIKARP_SIZE_RECORD');
    expect(single('SizeRecordUpdate VAR_SPECIAL_x8002')).toBe('mon size VAR_MAGIKARP_SIZE_RECORD VAR_0x8002');
    expect(single('BufferMonSize 0, 1, VAR_SPECIAL_x8002')).toContain('mon write_size 0 SPECIES_MAGIKARP VAR_0x8017 0 1');
    expect(single('BufferRecordSize 2, 3, SPECIES_MAGIKARP')).toContain('VAR_MAGIKARP_SIZE_RECORD 2 4');
  });

  it('lo demás de los guiones', () => {
    expect(single('EnableMassOutbreaks')).toBe('setflag FLAG_MASS_OUTBREAKS');
    expect(single('CatchingTutorial')).toContain('{special CatchingTutorialWithEthan; waitstate');
    expect([single('ShowCertificate 0'), single('ShowCertificate 2')]).toEqual(['special Special_ShowDiploma; waitstate', '']);
    expect(single('CheckKyogreGroudonInParty VAR_SPECIAL_x8005')).toContain('count_species VAR_0x8005');
    expect(single('UnlockRandomTrendySaying VAR_SPECIAL_RESULT, 0')).toContain('special HipsterTryTeachWord');
    expect(single('CheckAllTrendySayingsUnlocked VAR_SPECIAL_RESULT')).toBe('setvar VAR_RESULT 0');
    // La probabilidad va delante; la variable, detrás.
    expect(single('RandomChance 30, VAR_TEMP_x4000')).toMatch(/random 101.*call_if_le VAR_TEMP_0 30/);
    expect(single('GetItemPocket ITEM_POTION, VAR_SPECIAL_RESULT')).toBe('checkitemtype ITEM_POTION');
    expect([single('SetVar VAR_TEMP_x4000, POCKET_KEY_ITEMS'), single('SetVar VAR_TEMP_x4000, BATTLE_OUTCOME_MON_CAUGHT'), single('SetVar VAR_TEMP_x4000, TM_EXPLOSION')]).toEqual(['setvar VAR_TEMP_0 4', 'setvar VAR_TEMP_0 4', 'setvar VAR_TEMP_0 ITEM_TM_EXPLOSION']);
    expect(single('LanceFlyAway 8, 10')).toBe('playse SE_M_FLY; fadescreen 1; removeobject 9; removeobject 11; fadescreen 0');
    expect(single('OpenMailbox')).toBe('special BedroomPC; waitstate');
    expect(single('CountMailboxMessages VAR_SPECIAL_RESULT')).toBe('setvar VAR_RESULT 1');
    expect(single('GetPartySlotWithFatefulEncounter VAR_SPECIAL_RESULT')).toBe('setvar VAR_RESULT 255');
    for (const line of ['FollowerPokeIsEventTrigger 1, 2, VAR_SPECIAL_RESULT', 'CheckEventKey 3, VAR_SPECIAL_RESULT', 'GetShinyLeafCount VAR_SPECIAL_x8006, VAR_SPECIAL_RESULT', 'ItemIsTMOrHM VAR_SPECIAL_x8004, VAR_SPECIAL_RESULT']) expect(single(line), line).toBe('setvar VAR_RESULT 0');
  });

  it('el tutorial de captura lo da quien no juega, con el Marill del original', () => {
    const code = 'BattleSetup *BattleSetup_New_Tutorial(enum HeapID heapID, FieldSystem *fieldSystem) {\n    CreateMon(pokemon, SPECIES_MARILL, 5, 32);\n    CreateMon(pokemon, SPECIES_RATTATA, 2, 32);\n}\n';
    const read = readTutorial(sourceOf({ 'src/battle/battle_setup.c': code }), ['Ethan', 'Lyra']);
    expect(read['CatchingTutorialWithLyra']).toMatchObject({ name: 'LYRA', gender: 'female', back: 'lyra', party: [{ species: 'marill', level: 5 }], foe: { species: 'rattata', level: 2 } });
    expect(read['CatchingTutorialWithEthan']).toMatchObject({ name: 'ETHAN', gender: 'male', back: 'ethan' });
    expect(readTutorial(sourceOf({}), [])).toEqual({});
    expect(readTutorial(sourceOf({ 'src/battle/battle_setup.c': code }), [])['CatchingTutorialWithLyra']!.name).toBe('');
  });
});
