import { describe, expect, it } from 'vitest';
import { readBugContest, readContestants } from '../../src/heartgold/bugContest';
import { readMapHeaders } from '../../src/heartgold/scriptSource';
import { numberedPeople } from '../../src/heartgold/translate';
import { sourceOf } from './nitro';
import { contextOf, single } from './translate.kit';

const wild = (species: string, from: number): string => `SPECIES_${species},7,18,${from},60\n`;
const FILES = {
  'src/overlay_bug_contest.c': 'const u16 sBugContestOpponentClasses[] = {\n    TRAINERCLASS_CAMPER, // Barry\n    TRAINERCLASS_LASS,\n};\n',
  'files/data/mushi/mushi_encount.csv': `species,lvlmin,lvlmax,rate,score\n${wild('CATERPIE', 80).repeat(10)}${wild('SCYTHER', 0).repeat(10)}`,
  'files/data/mushi/mushi_trainer.csv': `national,day,species,score,randmod\n${'0,7,SPECIES_PARAS,280,50\n1,2,SPECIES_VOLBEAT,300,10\n'.repeat(8)}`,
  'include/constants/items.h': '#define ITEM_SUN_STONE 80\n#define ITEM_MOON_STONE 81\n#define ITEM_SHINY_STONE 107\n#define ITEM_DUSK_STONE 108\n',
  'include/constants/trainer_class.h': '#define TRAINERCLASS_LASS 3\n#define TRAINERCLASS_CAMPER 4\n',
  'include/constants/flags.h': '#define FLAG_X 1\n#define FLAG_HIDE_BUG_CONTESTANT_A 627\n#define FLAG_HIDE_BUG_CONTESTANT_B 628\n',
};
const JUDGING = { map: 'Park', x: 1, y: 2 };

describe('el concurso de bichos', () => {
  it('lee los que salen, lo que traen los rivales y los premios', () => {
    const contest = readBugContest(sourceOf(FILES), 'NATIONAL', JUDGING, (name) => `S_${name}`)!;
    expect(contest).toMatchObject({ nationalFlag: 'NATIONAL', ball: 'sport_ball', judging: JUDGING, scripts: { timeUp: 'S_std_bug_contest_time_up' } });
    expect(contest.wilds.map((g) => [g.day, g.mons.length, g.mons[0]!.species])).toEqual([[undefined, 10, 'caterpie'], [2, 10, 'scyther']]);
    expect([contest.rivals.length, contest.rivals[0]!.length]).toEqual([2, 8]);
    expect(contest.rivals[0]!.slice(0, 2)).toEqual([{ species: 'paras', score: 280, spread: 50 }, { species: 'volbeat', score: 300, spread: 10, day: 2, national: true }]);
    expect([contest.prizes.first[0], contest.prizes.first[1], contest.prizes.first[6], contest.prizes.first[7]]).toEqual(['sun_stone', 'moon_stone', 'shiny_stone', 'dusk_stone']);
    expect(readBugContest(sourceOf(FILES), undefined, JUDGING, String)).not.toHaveProperty('nationalFlag');
  });

  it('los que se presentan, con su clase y su bandera; sin el fichero, ninguno', () => {
    expect(readContestants(sourceOf(FILES))).toEqual([{ trainerClass: 4, flag: 'FLAG_HIDE_BUG_CONTESTANT_A', number: 627 }, { trainerClass: 3, flag: 'FLAG_HIDE_BUG_CONTESTANT_B', number: 628 }]);
    expect([readContestants(sourceOf({})), readBugContest(sourceOf({}), undefined, JUDGING, String)]).toEqual([[], null]);
  });

  it('las órdenes del guion', () => {
    const context = contextOf({ contestants: readContestants(sourceOf(FILES)) });
    expect([single('BugContestAction 0, VAR_TEMP_x4000'), single('BugContestAction 1, 0'), single('NicknameInput 255, VAR_SPECIAL_RESULT'), single('ScriptOverlayCmd 1, 0')]).toEqual(['special StartBugContest', 'special EndBugContest', 'special NameBugContestMon', '']);
    expect(single('BugContestGetTimeLeft 0')).toBe('specialvar VAR_0x8011 GetBugContestTimeLeft; buffernumberstring STR_VAR_1 VAR_0x8011');
    expect(single('IsBugContestantRegistered VAR_TEMP_x4000, VAR_SPECIAL_RESULT')).toContain('specialvar VAR_RESULT IsBugContestantRegistered');
    expect(single('BufferBugContestMonNick 5, VAR_SPECIAL_RESULT')).toContain('copyvar VAR_0x8004 6; specialvar VAR_RESULT BufferBugContestMon');
    expect(single('BufferBugContestMonNick 1, VAR_SPECIAL_RESULT')).toContain('copyvar VAR_0x8004 1;');
    expect(single('JudgeBugContest VAR_TEMP_x4000, VAR_TEMP_x4001, VAR_TEMP_x4002')).toBe('special JudgeBugContest; copyvar VAR_TEMP_0 VAR_0x8004; copyvar VAR_TEMP_1 VAR_0x8005; copyvar VAR_TEMP_2 VAR_0x8006');
    const winner = single('BufferBugContestWinner 2', context);
    expect(winner).toContain('setvar VAR_0x8004 2; special GetBugContestEntry; call_if_eq VAR_0x8005 255 {bufferstring STR_VAR_1 {PLAYER}; return}');
    expect(winner).toContain('call_if_eq VAR_0x8005 1 {bufferstring STR_VAR_1 Text_0246_079; bufferstring STR_VAR_3 Text_0730_003; return}');
    expect(winner).toContain('bufferspeciesname STR_VAR_2 VAR_0x8006; buffernumberstring STR_VAR_5 VAR_0x8007');
    expect(single('GetPartyLeadAlive VAR_SPECIAL_RESULT')).toBe('specialvar VAR_RESULT GetFirstAbleMon');
  });

  it('las banderas por su número solo se saben en el concurso', () => {
    const context = contextOf();
    single('SetFlagVar VAR_TEMP_x4000', context);
    expect(context.lost).toEqual(['SetFlagVar']);
  });

  it('a quien se nombra por su número se le suma uno', () => {
    const c = (op: string, ...args: string[]) => ({ op, args });
    const blocks = [{ name: 'a', commands: [c('SetVar', 'VAR_1', '10'), c('SetVar', 'VAR_2', '10'), c('SetVar', 'VAR_1', 'VAR_2')] }, { name: 'b', commands: [c('MovePersonFacing', 'VAR_1', '0')] }, { name: 'c', commands: [c('SetVar', 'VAR_1', '3')] }];
    const out = numberedPeople(blocks);
    expect(out[0]!.commands.map((x) => x.args[1])).toEqual(['11', '10', 'VAR_2']);
    expect([out[1], out[2]]).toEqual([blocks[1], blocks[2]]);
  });

  it('las cabeceras de los mapas pueden llevar una coma detrás', () => {
    const headers = readMapHeaders(sourceOf({ 'files/fielddata/script/scr_seq/scr_seq_0286_D22_hdr.s': '\tInitScriptEntry_OnResume _EV_x_011 + 1, 0\n\tInitScriptEntry_OnTransition _EV_x_025 + 1\n' }));
    expect(headers.get('0286')).toMatchObject({ onResume: '_EV_x_011 + 1', onTransition: '_EV_x_025 + 1' });
  });
});
