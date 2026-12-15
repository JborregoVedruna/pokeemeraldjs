import { describe, expect, it } from 'vitest';
import {
  DefaultDamageCalculator,
  TurnBasedBattleEngine,
  chooseMoveToReplace,
  type BattleSetup,
  type ForgetMoveRequest,
  type MoveLearnDialog,
  type PokemonData,
} from '../src';
import { CATALOG, MidRandom, makePokemon } from './helpers';

// FASE 15, tanda 5: aprender un movimiento con cuatro ya sabidos (BattleScript_AskToLearnMove y party_menu.c).
// En los tests no se cargan los textos: textPages devuelve la clave, así se comprueba el orden de los mensajes.

interface Script {
  readonly answers: boolean[];
  readonly slots: number[];
}

const fakeDialog = (script: Script) => {
  const log: string[] = [];
  const dialog: MoveLearnDialog = {
    message: async (pages) => {
      log.push(pages.join('|'));
    },
    ask: async (pages) => {
      const answer = script.answers.shift() ?? false;
      log.push(`${pages.join('|')}? ${answer ? 'sí' : 'no'}`);
      return answer;
    },
    chooseMoveToForget: async () => {
      const slot = script.slots.shift() ?? 4;
      log.push(`ficha → ${slot}`);
      return slot;
    },
  };
  return { dialog, log };
};

const MON = makePokemon('charmander', 20, ['scratch', 'growl', 'tackle', 'splash']);
const REQUEST: ForgetMoveRequest = { mon: MON, moveId: 'ember' as never, unforgettable: ['splash'] };
const NAMES = { mon: 'CHARMANDER', move: 'EMBER', known: ['SCRATCH', 'GROWL', 'TACKLE', 'SPLASH'] };

describe('aprender un movimiento nuevo con cuatro ya sabidos', () => {
  it('en combate: sí → ficha → "Uno… dos… ¡ta-da!", "olvidó", "Y…" y devuelve el hueco', async () => {
    const { dialog, log } = fakeDialog({ answers: [true], slots: [1] });
    const slot = await chooseMoveToReplace(dialog, REQUEST, NAMES, { style: 'battle', unforgettable: ['splash'], askStopConfirmation: false });
    expect(slot).toBe(1);
    expect(log).toEqual([
      'STRINGID_TRYTOLEARNMOVE1',
      'STRINGID_TRYTOLEARNMOVE2',
      'STRINGID_TRYTOLEARNMOVE3? sí',
      'ficha → 1',
      'STRINGID_123POOF',
      'STRINGID_PKMNFORGOTMOVE',
      'STRINGID_ANDELLIPSIS',
    ]);
  });

  it('sin P_ASK_MOVE_CONFIRMATION, decir que no deja de aprenderlo sin preguntar', async () => {
    const { dialog, log } = fakeDialog({ answers: [false], slots: [] });
    expect(await chooseMoveToReplace(dialog, REQUEST, NAMES, { style: 'battle', unforgettable: [], askStopConfirmation: false })).toBeNull();
    expect(log.at(-1)).toBe('STRINGID_DIDNOTLEARNMOVE');
  });

  it('con P_ASK_MOVE_CONFIRMATION: "¿Dejar de aprenderlo?" no → vuelve a preguntar; salir de la ficha también pregunta', async () => {
    const { dialog, log } = fakeDialog({ answers: [false, false, true, true], slots: [4] });
    expect(await chooseMoveToReplace(dialog, REQUEST, NAMES, { style: 'battle', unforgettable: [], askStopConfirmation: true })).toBeNull();
    expect(log).toEqual([
      'STRINGID_TRYTOLEARNMOVE1',
      'STRINGID_TRYTOLEARNMOVE2',
      'STRINGID_TRYTOLEARNMOVE3? no',
      'STRINGID_STOPLEARNINGMOVE? no',
      'STRINGID_TRYTOLEARNMOVE1',
      'STRINGID_TRYTOLEARNMOVE2',
      'STRINGID_TRYTOLEARNMOVE3? sí',
      'ficha → 4',
      'STRINGID_STOPLEARNINGMOVE? sí',
      'STRINGID_DIDNOTLEARNMOVE',
    ]);
  });

  it('una MO no se olvida: se avisa y se vuelve a la ficha', async () => {
    const { dialog, log } = fakeDialog({ answers: [true], slots: [3, 0] });
    expect(await chooseMoveToReplace(dialog, REQUEST, NAMES, { style: 'battle', unforgettable: ['splash'], askStopConfirmation: false })).toBe(0);
    expect(log).toContain('STRINGID_HMMOVESCANTBEFORGOTTEN');
  });

  it('en el equipo (MT, tutores): textos de party_menu.c', async () => {
    const yes = fakeDialog({ answers: [true], slots: [2] });
    expect(await chooseMoveToReplace(yes.dialog, REQUEST, NAMES, { style: 'party', unforgettable: [], askStopConfirmation: false })).toBe(2);
    expect(yes.log).toEqual(['gText_PkmnNeedsToReplaceMove? sí', 'gText_WhichMoveToForget', 'ficha → 2', 'gText_12PoofForgotMove']);
    const cancel = fakeDialog({ answers: [true], slots: [4] });
    expect(await chooseMoveToReplace(cancel.dialog, REQUEST, NAMES, { style: 'party', unforgettable: [], askStopConfirmation: false })).toBeNull();
    expect(cancel.log.at(-1)).toBe('gText_MoveNotLearned');
  });
});

describe('aprender en combate (TurnBasedBattleEngine.learnMove)', () => {
  const engine = new TurnBasedBattleEngine(CATALOG, new DefaultDamageCalculator(), new MidRandom());
  const setup = (party: PokemonData[]): BattleSetup => ({
    kind: 'wild', format: 'single', playerParty: party, opponentParty: [makePokemon('snorlax', 40, ['growl'], { currentHp: 1 })], opponentTrainer: null,
    initialWeather: { weather: 'none', turnsLeft: null },
  });

  it('con cuatro movimientos, subir de nivel avisa (move_learn_prompt) y no lo aprende solo', () => {
    const hero = makePokemon('charmander', 5, ['scratch', 'growl', 'tackle', 'splash']);
    const { state } = engine.start(setup([hero]));
    const r = engine.submitActions(state, [{ kind: 'fight', actor: { side: 'player', slot: 0 }, moveSlot: 0, target: { side: 'opponent', slot: 0 } }]);
    if (!r.ok) throw new Error(r.error.message);
    const prompts = r.value.events.filter((e) => e.type === 'battle.move_learn_prompt');
    expect(prompts.length).toBeGreaterThan(0);
    expect(r.value.state.sides.player.party[0]!.moves.map((m) => m.moveId)).toEqual(['scratch', 'growl', 'tackle', 'splash']);
  });

  it('learnMove cambia el hueco elegido por el nuevo con todos sus PP (también con el combate acabado)', () => {
    const hero = makePokemon('charmander', 5, ['scratch', 'growl', 'tackle', 'splash']);
    const { state } = engine.start(setup([hero]));
    const learned = engine.learnMove({ ...state, phase: 'finished' }, hero.uid, 'ember' as never, 3);
    expect(learned.ok).toBe(true);
    if (!learned.ok) return;
    const slot = learned.value.state.sides.player.party[0]!.moves[3]!;
    expect(slot.moveId).toBe('ember');
    expect(slot.pp).toBe(CATALOG.moves.get('ember' as never)!.pp);
    expect(slot.ppUps).toBe(0);
    expect(engine.learnMove(state, hero.uid, 'ember' as never, 7).ok).toBe(false);
  });
});
