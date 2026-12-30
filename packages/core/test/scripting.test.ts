import { TEST_BASE_CONFIG } from './emeraldConfig';
import { describe, expect, it } from 'vitest';
import { MapId, PlayerState, ScriptEngine, formatScriptText, parseMovementStep, type GameConfig, type ScriptData, type ScriptEffect, type ScriptRun } from '../src';

// Datos de prueba propios (no son textos del juego).
const DATA: ScriptData = {
  labels: {
    Test_Main: {
      kind: 'script',
      commands: [
        { op: 'lock', args: [] },
        { op: 'faceplayer', args: [] },
        { op: 'goto_if_set', args: ['FLAG_DONE', 'Test_Already'] },
        { op: 'msgbox', args: ['Test_Text_Hello', 'MSGBOX_YESNO'] },
        { op: 'goto_if_eq', args: ['VAR_RESULT', 'NO', 'Test_Declined'] },
        { op: 'setflag', args: ['FLAG_DONE'] },
        { op: 'setvar', args: ['VAR_STATE', 2] },
        { op: 'call', args: ['Test_Sub'] },
        { op: 'applymovement', args: [3, 'Test_Movement'] },
        { op: 'waitmovement', args: [0] },
        { op: 'release', args: [] },
        { op: 'end', args: [] },
      ],
    },
    Test_Sub: { kind: 'script', commands: [{ op: 'addvar', args: ['VAR_STATE', 1] }, { op: 'return', args: [] }] },
    Test_Already: { kind: 'script', commands: [{ op: 'msgbox', args: ['Test_Text_Again', 'MSGBOX_DEFAULT'] }, { op: 'end', args: [] }] },
    Test_Declined: { kind: 'script', commands: [{ op: 'setvar', args: ['VAR_STATE', 9] }, { op: 'end', args: [] }] },
    Test_Gender: {
      kind: 'script',
      commands: [
        { op: 'checkplayergender', args: [] },
        { op: 'call_if_eq', args: ['VAR_RESULT', 'FEMALE', 'Test_Sub'] },
        { op: 'bufferspeciesname', args: ['STR_VAR_1', 'SPECIES_TEST'] },
        { op: 'msgbox', args: ['Test_Text_Buffer', 'MSGBOX_DEFAULT'] },
        { op: 'end', args: [] },
      ],
    },
    Test_Pose: {
      kind: 'script',
      commands: [
        { op: 'setobjectmovementtype', args: [3, 'MOVEMENT_TYPE_FACE_UP'] },
        { op: 'special', args: ['GetPlayerBigGuyGirlString'] },
        { op: 'msgbox', args: ['Test_Text_Pose', 'MSGBOX_DEFAULT'] },
        { op: 'end', args: [] },
      ],
    },
    Test_Audio: {
      kind: 'script',
      commands: [
        { op: 'lock', args: [] },
        { op: 'playbgm', args: ['MUS_HELP', 1] },
        { op: 'waitmessage', args: [] },
        { op: 'playse', args: ['SE_PIN'] },
        { op: 'playfanfare', args: ['MUS_OBTAIN_ITEM'] },
        { op: 'waitfanfare', args: [] },
        { op: 'playmoncry', args: ['SPECIES_TEST', 0] },
        { op: 'fadedefaultbgm', args: [] },
        { op: 'release', args: [] },
        { op: 'end', args: [] },
      ],
    },
    Test_Trainer: {
      kind: 'script',
      commands: [
        { op: 'trainerbattle_single', args: ['TRAINER_TEST', 'Test_Text_Intro', 'Test_Text_Defeat', 'Test_AfterWin'] },
        { op: 'msgbox', args: ['Test_Text_Again', 'MSGBOX_AUTOCLOSE'] },
        { op: 'end', args: [] },
      ],
    },
    Test_Rival: {
      kind: 'script',
      commands: [
        { op: 'trainerbattle_no_intro', args: ['TRAINER_RIVAL', 'Test_Text_Defeat'] },
        { op: 'setflag', args: ['FLAG_AFTER_RIVAL'] },
        { op: 'end', args: [] },
      ],
    },
    Test_AfterWin: { kind: 'script', commands: [{ op: 'setflag', args: ['FLAG_AFTER_WIN'] }, { op: 'end', args: [] }] },
    Test_Text_Intro: { kind: 'text', text: '¡Te reto, {PLAYER}!' },
    Test_Text_Defeat: { kind: 'text', text: 'He perdido…' },
    Test_Facing: {
      kind: 'script',
      commands: [
        { op: 'switch', args: ['VAR_FACING'] },
        { op: 'case', args: ['DIR_NORTH', 'Test_AfterWin'] },
        { op: 'end', args: [] },
      ],
    },
    Test_Gym: {
      kind: 'script',
      commands: [
        { op: 'goto_if_not_defeated', args: ['TRAINER_LEADER', 'Test_End'] },
        { op: 'setflag', args: ['FLAG_BADGE01_GET'] },
        { op: 'call_if_defeated', args: ['TRAINER_LEADER', 'Test_AfterWin'] },
        { op: 'end', args: [] },
      ],
    },
    Test_End: { kind: 'script', commands: [{ op: 'end', args: [] }] },
    Test_Menu: {
      kind: 'script',
      commands: [
        { op: 'message', args: ['Test_Text_Again'] },
        { op: 'waitmessage', args: [] },
        { op: 'multichoicedefault', args: [20, 8, 'MULTI_TEST', 1, 0] },
        { op: 'goto_if_eq', args: ['VAR_RESULT', 0, 'Test_AfterWin'] },
        { op: 'end', args: [] },
      ],
    },
    Test_Doors: {
      kind: 'script',
      commands: [
        { op: 'setvar', args: ['VAR_0x8004', 4] },
        { op: 'special', args: ['Test_OpenRoomDoors'] },
        { op: 'end', args: [] },
      ],
    },
    Test_Starter: {
      kind: 'script',
      commands: [
        { op: 'special', args: ['Test_RivalChild'] },
        { op: 'special', args: ['ChooseStarter'] },
        { op: 'setflag', args: ['FLAG_TEST_BADGE_2'] },
        { op: 'end', args: [] },
      ],
    },
    Test_Unknown: {
      kind: 'script',
      commands: [
        { op: 'goto_if_eq', args: ['VAR_ABNORMAL', 'ABNORMAL_DESCONOCIDO', 'Test_Unknown_Bad'] },
        { op: 'goto_if_ne', args: ['VAR_ABNORMAL', 'ABNORMAL_DESCONOCIDO', 'Test_Unknown_Bad'] },
        { op: 'goto_if_eq', args: ['VAR_LAST_TALKED', 'LOCALID_TEST_NPC', 'Test_Unknown_Good'] },
        { op: 'end', args: [] },
      ],
    },
    Test_Unknown_Bad: { kind: 'script', commands: [{ op: 'setflag', args: ['FLAG_BAD'] }, { op: 'end', args: [] }] },
    Test_Unknown_Good: { kind: 'script', commands: [{ op: 'setflag', args: ['FLAG_GOOD'] }, { op: 'end', args: [] }] },
    Test_Weather: {
      kind: 'script',
      commands: [
        { op: 'setweather', args: ['WEATHER_DOWNPOUR'] },
        { op: 'doweather', args: [] },
        { op: 'setflashlevel', args: [3] },
        { op: 'end', args: [] },
      ],
    },
    Test_Text_Pose: { kind: 'text', text: 'Hola, {STR_VAR_1}.' },
    Test_Text_Hello: { kind: 'text', text: 'Hola, {PLAYER}.\\n¿Seguimos?\\pSegunda página.' },
    Test_Text_Again: { kind: 'text', text: 'Otra vez tú.' },
    Test_Text_Buffer: { kind: 'text', text: 'Tienes un {STR_VAR_1}. {COLOR RED}Tu rival es {RIVAL}.' },
    Test_Movement: { kind: 'movement', steps: ['walk_up', 'walk_fast_left', 'delay_16', 'face_down'] },
  },
  mapScripts: {},
  multichoices: { MULTI_TEST: ['DEWFORD', 'SALIR'] },
};

const player = (patch: Partial<PlayerState['data']> = {}) =>
  PlayerState.fromJSON({
    name: 'Ana', gender: 'male', trainerId: 1, location: { mapId: MapId('Test'), position: { x: 0, y: 0 }, facing: 'down' },
    movementMode: 'walk', party: [], boxes: [], inventory: { items: [], poke_balls: [], tm_hm: [], berries: [], key_items: [] },
    money: 0, flags: [], vars: {}, pokedex: { seen: [], caught: [] }, badges: [], repelStepsLeft: 0, playTimeMs: 0, ...patch,
  });

/** Configuración de un juego inventado: el motor no conoce nada de Esmeralda. */
const CONFIG: GameConfig = {
  ...TEST_BASE_CONFIG,
  starters: ['SPECIES_ALPHA', 'SPECIES_BETA'],
  rivalName: { male: 'RIVALA', female: 'RIVALO' },
  flags: { pokenav: '', pokedex: '', gameClear: '', badges: ['FLAG_BADGE01_GET', 'FLAG_TEST_BADGE_2'] },
  specials: {
    ...TEST_BASE_CONFIG.specials,
    genderedStrings: { Test_RivalChild: { strVar: 0, male: 'hija', female: 'hijo' }, GetPlayerBigGuyGirlString: { strVar: 0, male: 'big guy', female: 'big girl' } },
    metatileTables: {
      Test_OpenRoomDoors: {
        variable: 'VAR_0x8004',
        tables: { 4: [{ x: 7, y: 39, metatile: 0x21c, impassable: true }, { x: 7, y: 40, metatile: 0x224, impassable: true }] },
        sound: 'se_unlock',
      },
    },
  },
};
const engine = new ScriptEngine(DATA, CONFIG);
const env = (p: PlayerState) => ({ player: p, speciesName: (s: string) => (s === 'SPECIES_TEST' ? 'Pruebamon' : s) });

/** Ejecuta hasta el final respondiendo a los Sí/No con `answer`, y devuelve los efectos. */
const runAll = (label: string, p: PlayerState, answer = 1, triggeredBy: number | null = 3) => {
  let run: ScriptRun = engine.start(label, triggeredBy);
  let current = p;
  const effects: ScriptEffect[] = [];
  for (let i = 0; i < 50; i++) {
    const step = engine.next(run, env(current));
    run = step.run;
    current = step.player;
    if (!step.effect) break;
    effects.push(step.effect);
    if (step.effect.kind === 'message' && step.effect.ask === 'yesno') run = engine.answer(run, answer);
    if (run.done) break;
  }
  return { effects, player: current, run };
};

describe('ScriptEngine', () => {
  it('ejecuta el flujo completo: mirar al jugador, Sí/No, flags, variables, call/return y movimiento', () => {
    const { effects, player: after } = runAll('Test_Main', player());
    expect(effects.map((e) => e.kind)).toEqual(['object_face', 'message', 'move', 'wait_movement', 'close_message', 'close_message']);
    expect(effects[0]).toEqual({ kind: 'object_face', target: 3, direction: 'player' });
    expect(after.hasFlag('FLAG_DONE')).toBe(true);
    expect(after.getVar('VAR_STATE')).toBe(3);
    const move = effects[2];
    expect(move?.kind === 'move' && move.steps.map((s) => s.kind)).toEqual(['walk', 'walk', 'delay', 'face']);
  });

  it('responder "No" sigue otra rama', () => {
    const { player: after } = runAll('Test_Main', player(), 0);
    expect(after.getVar('VAR_STATE')).toBe(9);
    expect(after.hasFlag('FLAG_DONE')).toBe(false);
  });

  it('goto_if_set salta si la flag está activada', () => {
    const { effects } = runAll('Test_Main', player({ flags: ['FLAG_DONE'] }));
    const message = effects.find((e) => e.kind === 'message');
    expect(message?.kind === 'message' && message.pages).toEqual(['Otra vez tú.']);
  });

  it('sustituye {PLAYER}, {STR_VAR_n} y {RIVAL}, quita códigos y separa páginas', () => {
    const { effects } = runAll('Test_Main', player());
    const hello = effects.find((e) => e.kind === 'message');
    expect(hello?.kind === 'message' && hello.pages).toEqual(['Hola, Ana.\n¿Seguimos?', 'Segunda página.']);
    const buffered = runAll('Test_Gender', player({ gender: 'female' }));
    const msg = buffered.effects.find((e) => e.kind === 'message');
    expect(msg?.kind === 'message' && msg.pages).toEqual(['Tienes un Pruebamon. Tu rival es RIVALO.']);
    expect(buffered.player.getVar('VAR_STATE')).toBe(1);
  });

  it('las variables temporales (VAR_RESULT) no se guardan en la partida', () => {
    const { player: after } = runAll('Test_Main', player());
    expect(after.data.vars['VAR_RESULT']).toBe(undefined);
  });

  it('una etiqueta inexistente termina sin efectos', () => {
    expect(engine.start('Nope').done).toBe(true);
  });

  it('formatScriptText y parseMovementStep', () => {
    expect(formatScriptText('A\\lB', { playerName: '', rivalName: '', strVars: [] })).toEqual(['A\nB']);
    expect(parseMovementStep('walk_in_place_faster_left')).toEqual({ kind: 'walk_in_place', direction: 'left', speed: 'faster' });
    expect(parseMovementStep('jump_2_down')).toEqual({ kind: 'jump', direction: 'down', distance: 2 });
    expect([parseMovementStep('player_hand_over'), parseMovementStep('player_take_back')]).toEqual([{ kind: 'hand_over', give: true }, { kind: 'hand_over', give: false }]);
    expect(parseMovementStep('disable_jump_landing_ground_effect')).toEqual({ kind: 'landing_effect', on: false });
  });

  it('setobjectmovementtype FACE_* fija la orientación de reposo y GetPlayerBigGuyGirlString rellena STR_VAR_1', () => {
    const { effects } = runAll('Test_Pose', player({ gender: 'female' }), 1, null);
    expect(effects[0]).toEqual({ kind: 'object_home_facing', target: 3, direction: 'up' });
    expect(effects.find((e) => e.kind === 'message')).toMatchObject({ pages: ['Hola, big girl.'] });
  });

  it('traduce los comandos de audio (y lock/waitmessage no suenan)', () => {
    const { effects } = runAll('Test_Audio', player(), 1, null);
    expect(effects.filter((e) => e.kind === 'audio')).toEqual([
      { kind: 'audio', action: 'music', id: 'mus_help' },
      { kind: 'audio', action: 'sound', id: 'se_pin' },
      { kind: 'audio', action: 'fanfare', id: 'mus_obtain_item' },
      { kind: 'audio', action: 'wait_fanfare', id: null },
      { kind: 'audio', action: 'cry', id: 'test' },
      { kind: 'audio', action: 'fade_default_music', id: null },
    ]);
  });

  it('trainerbattle_single: combate si no estaba derrotado; si lo estaba, sigue con la charla de después', () => {
    const first = engine.next(engine.start('Test_Trainer'), env(player()));
    expect(first.effect).toEqual({
      kind: 'trainer_battle', trainer: 'TRAINER_TEST', intro: ['¡Te reto, Ana!'], defeat: ['He perdido…'],
      after: { kind: 'goto', label: 'Test_AfterWin' }, facePlayer: true,
    });
    const again = engine.next(engine.start('Test_Trainer'), env(player({ flags: ['FLAG_DEFEATED_TRAINER_TEST'] })));
    expect(again.effect).toMatchObject({ kind: 'message', pages: ['Otra vez tú.'] });
  });

  it('trainerbattle_no_intro (rival): sin presentación, siempre combate y el script continúa después', () => {
    const step = engine.next(engine.start('Test_Rival'), env(player({ flags: ['FLAG_DEFEATED_TRAINER_RIVAL'] })));
    expect(step.effect).toMatchObject({ kind: 'trainer_battle', trainer: 'TRAINER_RIVAL', intro: null, after: { kind: 'continue' } });
    if (!step.effect || step.effect.kind !== 'trainer_battle') return;
    const resumed = engine.afterTrainerBattle(step.run, step.effect.after);
    const rest = engine.next(resumed, env(step.player));
    expect(rest.player.hasFlag('FLAG_AFTER_RIVAL')).toBe(true);
  });

  it('tras ganar, un trainerbattle con script de victoria salta a él', () => {
    const step = engine.next(engine.start('Test_Trainer'), env(player()));
    if (!step.effect || step.effect.kind !== 'trainer_battle') throw new Error('se esperaba un combate');
    const resumed = engine.afterTrainerBattle(step.run, step.effect.after);
    expect(engine.next(resumed, env(step.player)).player.hasFlag('FLAG_AFTER_WIN')).toBe(true);
    const ended = engine.afterTrainerBattle(step.run, { kind: 'end' });
    expect(ended.done).toBe(true);
  });

  it('switch/case sobre VAR_FACING (la dirección a la que mira el jugador)', () => {
    const facingUp = player({ location: { mapId: MapId('Test'), position: { x: 0, y: 0 }, facing: 'up' } });
    expect(runAll('Test_Facing', facingUp, 1, null).player.hasFlag('FLAG_AFTER_WIN')).toBe(true);
    expect(runAll('Test_Facing', player(), 1, null).player.hasFlag('FLAG_AFTER_WIN')).toBe(false);
  });

  it('goto_if_not_defeated / call_if_defeated y las medallas', () => {
    expect(runAll('Test_Gym', player(), 1, null).player.hasFlag('FLAG_BADGE01_GET')).toBe(false);
    const after = runAll('Test_Gym', player({ flags: ['FLAG_DEFEATED_TRAINER_LEADER'] }), 1, null).player;
    expect(after.hasFlag('FLAG_AFTER_WIN')).toBe(true);
    expect(after.data.badges).toEqual(['badge1']);
  });

  it('multichoice: muestra sus opciones (sin esperar a A en el mensaje) y deja la elección en VAR_RESULT', () => {
    const first = engine.next(engine.start('Test_Menu'), env(player()));
    expect(first.effect).toMatchObject({ kind: 'message', waitForButton: false });
    const menu = engine.next(first.run, env(first.player));
    expect(menu.effect).toEqual({ kind: 'multichoice', options: ['DEWFORD', 'SALIR'], cancellable: true, initial: 1 });
    const chosen = engine.next(engine.setResult(menu.run, 0), env(menu.player));
    expect(chosen.player.hasFlag('FLAG_AFTER_WIN')).toBe(true);
  });

  it('los iniciales, los textos por género y las medallas salen de la configuración del juego', () => {
    const first = engine.next(engine.start('Test_Starter'), env(player()));
    expect(first.effect).toEqual({ kind: 'choose_starter', species: ['SPECIES_ALPHA', 'SPECIES_BETA'] });
    expect(first.run.strVars[0]).toBe('hija');
    const done = engine.next(first.run, env(first.player));
    expect(done.player.data.badges).toEqual(['badge2']);
  });

  it('un special de tabla abre puertas con su metatile y sonido', () => {
    const step = engine.next(engine.start('Test_Doors'), env(player()));
    expect(step.effect).toEqual({
      kind: 'set_metatiles',
      tiles: [{ x: 7, y: 39, metatile: 0x21c, impassable: true }, { x: 7, y: 40, metatile: 0x224, impassable: true }],
      sound: 'se_unlock',
    });
  });

  it('clima y oscuridad: setweather + doweather, setflashlevel', () => {
    const { effects } = runAll('Test_Weather', player(), 1, null);
    expect(effects.slice(0, 3)).toEqual([
      { kind: 'weather', action: 'set', weather: 'downpour' },
      { kind: 'weather', action: 'apply', weather: null },
      { kind: 'flash', level: 3, animate: false },
    ]);
  });

  it('una constante desconocida nunca coincide; LOCALID_* se resuelve con el mapa', () => {
    let run: ScriptRun = engine.start('Test_Unknown', 7);
    let current = player();
    for (let i = 0; i < 10 && !run.done; i++) {
      const step = engine.next(run, { ...env(current), localIdOf: (n: string) => (n === 'LOCALID_TEST_NPC' ? 7 : undefined) });
      run = step.run;
      current = step.player;
      if (!step.effect) break;
    }
    expect(current.hasFlag('FLAG_BAD')).toBe(false);
    expect(current.hasFlag('FLAG_GOOD')).toBe(true);
  });

  it('dar y enseñar un Pokémon: también cuando la especie está en una variable, por su número', () => {
    const kanto = new ScriptEngine({
      labels: { Pick: { kind: 'script', commands: [
        { op: 'setvar', args: ['VAR_TEMP_2', 7] }, { op: 'showmonpic', args: ['VAR_TEMP_2', 10, 3] }, { op: 'hidemonpic', args: [] },
        { op: 'givemon', args: ['VAR_TEMP_2', 5] }, { op: 'giveegg', args: ['VAR_TEMP_2'] }, { op: 'showmonpic', args: ['SPECIES_LAPRAS', 1, 2] }, { op: 'end', args: [] },
      ] } },
      mapScripts: {}, constants: { SPECIES_SQUIRTLE: 7 },
    }, TEST_BASE_CONFIG);
    let run = kanto.start('Pick');
    const effects: (ScriptEffect | null)[] = [];
    for (let i = 0; i < 10 && !run.done; i++) {
      const step = kanto.next(run, env(player()));
      run = step.run;
      if (step.effect) effects.push(step.effect);
    }
    expect(effects.slice(0, 5)).toEqual([
      { kind: 'mon_pic', pic: { species: 'squirtle', left: 10, top: 3 } }, { kind: 'mon_pic', pic: null },
      { kind: 'give_mon', species: 'SPECIES_SQUIRTLE', level: 5 }, { kind: 'give_mon', species: 'SPECIES_SQUIRTLE', level: 0, egg: true },
      { kind: 'mon_pic', pic: { species: 'lapras', left: 1, top: 2 } },
    ]);
  });
});
