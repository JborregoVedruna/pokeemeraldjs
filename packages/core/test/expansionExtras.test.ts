import { TEST_BASE_CONFIG } from './emeraldConfig';
import { describe, expect, it } from 'vitest';
import { MapId, PlayerState, ScriptEngine, isMiragePresent, monSprites, timeTint, type GameConfig, type ScriptData, type Species, type TimeTints, type TimesOfDay } from '../src';

// Datos de prueba propios (no son textos del juego).
const TIMES: TimesOfDay = { morning: [4, 10], day: [10, 18], evening: [18, 20], night: [20, 4] };
const TINTS: TimeTints = { morning: [224, 176, 168], evening: [224, 176, 168], night: [116, 116, 157] };

describe('tinte por la hora (OW_ENABLE_DNS)', () => {
  it('de día no tiñe y de noche usa el tinte de la noche', () => {
    expect(timeTint(12, 0, TIMES, TINTS)).toEqual([256, 256, 256]);
    expect(timeTint(23, 30, TIMES, TINTS)).toEqual([116, 116, 157]);
    expect(timeTint(2, 0, TIMES, TINTS)).toEqual([116, 116, 157]);
  });

  it('pasa poco a poco de la noche a la mañana y de la tarde a la noche', () => {
    // 4:00: empieza en la noche (peso 256).
    expect(timeTint(4, 0, TIMES, TINTS)).toEqual([116, 116, 157]);
    // 5:30: a mitad de camino entre la noche y la mañana.
    expect(timeTint(5, 30, TIMES, TINTS)).toEqual([170, 146, 162]);
    // 7:00: la mañana; 18:00: el día; 20:00: la tarde.
    expect(timeTint(7, 0, TIMES, TINTS)).toEqual([224, 176, 168]);
    expect(timeTint(18, 0, TIMES, TINTS)).toEqual([256, 256, 256]);
    expect(timeTint(20, 0, TIMES, TINTS)).toEqual([224, 176, 168]);
  });
});

const player = (patch: Partial<PlayerState['data']> = {}): PlayerState =>
  PlayerState.fromJSON({
    name: 'Ana', gender: 'male', trainerId: 1, location: { mapId: MapId('Test'), position: { x: 0, y: 0 }, facing: 'down' },
    movementMode: 'walk', party: [], boxes: [], inventory: { items: [], poke_balls: [], tm_hm: [], berries: [], key_items: [] },
    money: 0, flags: [], vars: {}, pokedex: { seen: [], caught: [] }, badges: [], repelStepsLeft: 0, playTimeMs: 0, ...patch,
  });

describe('isla Espejismo', () => {
  it('está si algún Pokémon del equipo tiene los 16 bits bajos de la personalidad iguales al número', () => {
    const mon = { personality: 0x1234abcd } as PlayerState['data']['party'][number];
    const p = player({ party: [mon], vars: { VAR_MIRAGE_RND_H: 0xabcd } });
    expect(isMiragePresent(p, { highVar: 'VAR_MIRAGE_RND_H' })).toBe(true);
    expect(isMiragePresent(player({ party: [mon], vars: { VAR_MIRAGE_RND_H: 1 } }), { highVar: 'VAR_MIRAGE_RND_H' })).toBe(false);
    expect(isMiragePresent(p, undefined)).toBe(false);
  });
});

describe('sprites de hembra (P_GENDER_DIFFERENCES)', () => {
  const species = { sprites: { front: 'f.png', frontShiny: 'fs.png', frontFrames: 2, back: 'b.png', backShiny: 'bs.png', icon: 'i.png', female: { front: 'f_f.png', frontShiny: 'fs_f.png' } } } as unknown as Species;
  it('solo cambia lo que tiene la hembra', () => {
    expect(monSprites(species, { gender: 'female' })).toMatchObject({ front: 'f_f.png', frontShiny: 'fs_f.png', back: 'b.png', icon: 'i.png' });
    expect(monSprites(species, { gender: 'male' }).front).toBe('f.png');
  });
});

describe('máquina del Centro Pokémon (FldEff_PokecenterHeal)', () => {
  const DATA: ScriptData = {
    labels: {
      Test_Heal: {
        kind: 'script',
        commands: [
          { op: 'dofieldeffect', args: ['FLDEFF_POKECENTER_HEAL'] },
          { op: 'waitfieldeffect', args: ['FLDEFF_POKECENTER_HEAL'] },
          { op: 'end', args: [] },
        ],
      },
    },
  } as unknown as ScriptData;
  const effects = (config: GameConfig): string[] => {
    const engine = new ScriptEngine(DATA, config);
    let run = engine.start('Test_Heal', null);
    let current = player();
    const out: string[] = [];
    for (let i = 0; i < 10; i++) {
      const step = engine.next(run, { player: current, speciesName: (s: string) => s });
      run = step.run;
      current = step.player;
      if (!step.effect) break;
      out.push(step.effect.kind);
    }
    return out;
  };
  it('con la máquina en la config pide su animación; sin ella, solo la sintonía', () => {
    const withMachine = { ...TEST_BASE_CONFIG, field: { ...TEST_BASE_CONFIG.field, ballMachines: { FLDEFF_POKECENTER_HEAL: { firstBall: [93, 36], monitors: [], fanfare: true, countEggs: false, ballSound: 'se_test' } } } } as GameConfig;
    expect(effects(withMachine).slice(0, 2)).toEqual(['heal_machine', 'wait_heal_machine']);
    const without = { ...TEST_BASE_CONFIG, field: { ...TEST_BASE_CONFIG.field, ballMachines: undefined } } as unknown as GameConfig;
    expect(effects(without).slice(0, 2)).toEqual(['audio', 'audio']);
  });
});

describe('carteles de récords de minijuegos (specials.recordBoards)', () => {
  it('el special de la tabla pide su ventana', () => {
    const DATA = { labels: { Test_Records: { kind: 'script', commands: [{ op: 'special', args: ['ShowTestRecords'] }, { op: 'end', args: [] }] } } } as unknown as ScriptData;
    const board = { title: 't', top: 1, height: 9, numberPad: 38, rows: [] };
    const config = { ...TEST_BASE_CONFIG, specials: { ...TEST_BASE_CONFIG.specials, recordBoards: { ShowTestRecords: board } } } as GameConfig;
    const engine = new ScriptEngine(DATA, config);
    const step = engine.next(engine.start('Test_Records', null), { player: player(), speciesName: (s: string) => s });
    expect(step.effect).toEqual({ kind: 'records_board', board: 'ShowTestRecords' });
  });
});

describe('compare y goto_if_* de un argumento (la forma antigua)', () => {
  it('el goto_if_eq usa el resultado del compare anterior', () => {
    const DATA = {
      labels: {
        Test_Compare: { kind: 'script', commands: [{ op: 'setvar', args: ['VAR_0x8009', 114] }, { op: 'compare', args: ['VAR_0x8009', 114] }, { op: 'goto_if_eq', args: ['Test_Equal'] }, { op: 'setvar', args: ['VAR_RESULT', 1] }, { op: 'end', args: [] }] },
        Test_Equal: { kind: 'script', commands: [{ op: 'setvar', args: ['VAR_RESULT', 2] }, { op: 'end', args: [] }] },
      },
    } as unknown as ScriptData;
    const engine = new ScriptEngine(DATA, TEST_BASE_CONFIG);
    const step = engine.next(engine.start('Test_Compare', null), { player: player(), speciesName: (s: string) => s });
    expect(step.run.temps['VAR_RESULT']).toBe(2);
  });
});

describe('multi_2_vs_2 con el compañero como número', () => {
  it('PARTNER_STEVEN (1, un #define) se vuelve a su nombre para buscarlo en battle_partners', () => {
    const DATA = {
      constants: { PARTNER_NONE: 0, PARTNER_STEVEN: 1 },
      labels: {
        Test_Multi: { kind: 'script', commands: [{ op: 'multi_2_vs_2', args: ['TRAINER_MAXIE_MOSSDEEP', 'Text_A', 'TRAINER_TABITHA_MOSSDEEP', 'Text_B', 1] }, { op: 'end', args: [] }] },
      },
      texts: { Text_A: ['a'], Text_B: ['b'] },
    } as unknown as ScriptData;
    const engine = new ScriptEngine(DATA, TEST_BASE_CONFIG);
    const step = engine.next(engine.start('Test_Multi', null), { player: player(), speciesName: (s: string) => s });
    expect(step.effect).toMatchObject({ kind: 'trainer_battle', partner: 'PARTNER_STEVEN', trainerB: 'TRAINER_TABITHA_MOSSDEEP', double: true });
  });
});

describe('club de fans al terminar el juego (UpdateTrainerFanClubGameClear)', () => {
  it('la primera vez da los tres primeros fans, abre el club y quita los flags', () => {
    const fanClub = {
      counterVar: 'VAR_FANCLUB_FAN_COUNTER', timerVar: 'VAR_FANCLUB_LOSE_FAN_TIMER', firstMemberBit: 8, members: 8, trainerNames: [], loseOrder: [],
      gameClear: { gotFirstFansBit: 7, initialFans: [5, 0, 2], clearFlags: ['FLAG_HIDE_FANCLUB_BOY'], stateVar: 'VAR_LILYCOVE_FAN_CLUB_STATE', state: 1 },
    };
    const config = { ...TEST_BASE_CONFIG, fanClub, specials: { ...TEST_BASE_CONFIG.specials, actions: { ...TEST_BASE_CONFIG.specials.actions, UpdateTrainerFanClubGameClear: 'fan_club.game_clear' } } } as GameConfig;
    const DATA = { labels: { Test_Clear: { kind: 'script', commands: [{ op: 'special', args: ['UpdateTrainerFanClubGameClear'] }, { op: 'end', args: [] }] } } } as unknown as ScriptData;
    const engine = new ScriptEngine(DATA, config);
    const before = player({ flags: ['FLAG_HIDE_FANCLUB_BOY'], playTimeMs: 3 * 3_600_000 });
    const after = engine.next(engine.start('Test_Clear', null), { player: before, speciesName: (s: string) => s }).player;
    expect(after.getVar('VAR_FANCLUB_FAN_COUNTER')).toBe((1 << 7) | (1 << 13) | (1 << 8) | (1 << 10));
    expect(after.getVar('VAR_FANCLUB_LOSE_FAN_TIMER')).toBe(3);
    expect(after.getVar('VAR_LILYCOVE_FAN_CLUB_STATE')).toBe(1);
    expect(after.hasFlag('FLAG_HIDE_FANCLUB_BOY')).toBe(false);
    // La segunda vez no cambia nada.
    const again = engine.next(engine.start('Test_Clear', null), { player: after.setVar('VAR_LILYCOVE_FAN_CLUB_STATE', 2), speciesName: (s: string) => s }).player;
    expect(again.getVar('VAR_LILYCOVE_FAN_CLUB_STATE')).toBe(2);
  });
});

describe('los capturados que valora el profesor', () => {
  it('el guion los pide de la regional o de la nacional, y sin Pokédex son cero', () => {
    const DATA = { labels: { Main: { kind: 'script', commands: [{ op: 'specialvar', args: ['VAR_A', 'TestRegional'] }, { op: 'specialvar', args: ['VAR_B', 'TestNational'] }, { op: 'end', args: [] }] } }, constants: {} } as unknown as ScriptData;
    const actions = { ...TEST_BASE_CONFIG.specials.actions, TestRegional: 'pokedex.rated_regional', TestNational: 'pokedex.rated_national' };
    const engine = new ScriptEngine(DATA, { ...TEST_BASE_CONFIG, specials: { ...TEST_BASE_CONFIG.specials, actions } } as GameConfig);
    /** Lo que dejan los dos en sus variables. */
    const asked = (pokedex?: () => unknown): number[] => {
      const step = engine.next(engine.start('Main', null), { player: player(), speciesName: (s: string) => s, ...(pokedex ? { pokedex } : {}) } as never);
      return [step.player.getVar('VAR_A'), step.player.getVar('VAR_B')];
    };
    expect(asked(() => ({ ratingCaught: 12, nationalRatingCaught: 34 }))).toEqual([12, 34]);
    expect(asked()).toEqual([0, 0]);
  });
});
