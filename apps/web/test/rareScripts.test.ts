import type { FeatureConfig, ScriptEffect } from '@pokejs/core';
import { describe, expect, it } from 'vitest';
import { startGame, type Answers, type Game, type Spot } from './harness';
import { orders, type Order } from './orders';

/** Más guiones y movimientos de fuera de combate poco corrientes: los puzles de braille, la base secreta, la ruleta, la Fábrica, la Pirámide, la Torre… */
const player = (g: Game) => g.app.session.requirePlayer();
const patch = (g: Game, data: Record<string, unknown>): void => { g.app.session.player = player(g).with(data as never); };
const spot = (mapId: string, x: number, y: number, facing: Spot['facing'] = 'up'): Spot => ({ mapId, position: { x, y }, facing });
/** Hace unas órdenes y lee una variable temporal al acabar. */
const read = async (g: Game, list: Order[], from = 'VAR_RESULT'): Promise<number> => {
  await orders(g, ...list, ['copyvar', 'VAR_PRUEBA', from]);
  return player(g).getVar('VAR_PRUEBA');
};
type Run = { temps: Record<string, number>; strVars: readonly string[] };
const RUN = { label: 'Prueba', index: 0, temps: {}, strVars: [], callStack: [], done: false, triggeredBy: null };
interface Inside {
  fieldSpecial(name: string, run: unknown, silent: boolean): Promise<Run>;
  perform(effect: ScriptEffect | Record<string, unknown>, run: unknown, moves: unknown[], open: boolean, options: unknown): Promise<{ run: Run; messageOpen: boolean }>;
  config: { frontier: { functions: Record<string, number>; towerFunctions: Record<string, number>; partnerMsgIds: Record<string, number> } };
  sayItemCount(of: string): Promise<unknown>;
  tryEnterSecretBase(direction: string): Promise<boolean>;
  sweetScent(message: readonly string[]): Promise<unknown>;
  tower: { opponents: string[] };
}
const inside = (g: Game): Inside => g.app.scripts as unknown as Inside;
/** Una acción genérica del motor, con sus variables. */
const action = (g: Game, name: string, temps: Record<string, number> = {}): Promise<Run> => inside(g).fieldSpecial(name, { ...RUN, temps }, false);
/** Un efecto de guion suelto. */
const perform = (g: Game, effect: Record<string, unknown>, run: Record<string, unknown> = {}) => inside(g).perform(effect, { ...RUN, ...run }, [], false, { silent: false });
/** El primero del equipo aprende esos movimientos. */
const teach = (g: Game, ...moves: string[]): void => patch(g, { party: player(g).data.party.map((m, i) => (i === 0 ? { ...m, moves: moves.map((moveId) => ({ moveId, pp: 10, ppUps: 0 })) } : m)) });
const use = (g: Game, fieldMove: string): Promise<boolean> => g.send({ type: 'party.field_move', partyIndex: 0, fieldMove } as never);

describe('movimientos que abren algo', () => {
  it.each([
    ['22e-sealed-chamber-outer', spot('SealedChamber_OuterRoom', 10, 3), 'dig', 'FIELD_MOVE_DIG', 'FLAG_SYS_BRAILLE_DIG', '10,2'],
    ['22g-desert-ruins', spot('DesertRuins', 6, 23), 'rock_smash', 'FIELD_MOVE_ROCK_SMASH', 'FLAG_SYS_REGIROCK_PUZZLE_COMPLETED', '8,20'],
    ['22i-ancient-tomb', spot('AncientTomb', 8, 25), 'flash', 'FIELD_MOVE_FLASH', 'FLAG_SYS_REGISTEEL_PUZZLE_COMPLETED', null],
  ] as const)('%s: en su casilla se abre la puerta', async (save, at, move, fieldMove, flag, door) => {
    const game = await startGame(save);
    await game.moveTo(save, at, { flags: player(game).data.flags.filter((f) => f !== flag) });
    teach(game, move);
    expect(await use(game, fieldMove)).toBe(true);
    expect(player(game).hasFlag(flag)).toBe(true);
    expect(game.calls).toContain('setMetatiles');
    if (door) expect([...game.app.session.tileOverrides.keys()]).toContain(door);
  });

  it('Daño Secreto abre la base delante de su hueco, y al empujar la entrada se pasa', async () => {
    const game = await startGame('17-route111-secret-power');
    await game.moveTo('17-route111-secret-power', spot('Route111', 34, 51), { secretBase: null });
    teach(game, 'secret_power');
    await use(game, 'FIELD_MOVE_SECRET_POWER');
    expect(game.app.session.currentSecretBaseId).toBe(141);
    // Mirando hacia otro lado, no.
    game.app.session.player = player(game).face('down');
    expect(await use(game, 'FIELD_MOVE_SECRET_POWER')).toBe(false);
  });

  it('Treparrocas, Torbellino y Golpe Cabeza piden su casilla delante', async () => {
    const game = await startGame('09-mauville');
    teach(game, 'rock_climb', 'whirlpool', 'headbutt', 'strength');
    for (const move of ['FIELD_MOVE_ROCK_CLIMB', 'FIELD_MOVE_WHIRLPOOL', 'FIELD_MOVE_HEADBUTT', 'FIELD_MOVE_STRENGTH']) expect(await use(game, move)).toBe(false);
  });

  it('Fuerza, delante de una roca', async () => {
    const game = await startGame('21f-seafloor-cavern-kyogre');
    await game.moveTo('21f-seafloor-cavern-kyogre', spot('SeafloorCavern_Room1', 5, 12), { flags: player(game).data.flags.filter((f) => f !== 'FLAG_SYS_USE_STRENGTH') });
    teach(game, 'strength');
    expect(await use(game, 'FIELD_MOVE_STRENGTH')).toBe(true);
    expect(player(game).hasFlag('FLAG_SYS_USE_STRENGTH')).toBe(true);
  });

  it('Batido cede PS a quien se elija', async () => {
    const game = await startGame('09-mauville', { choose: async () => 1 });
    teach(game, 'soft_boiled');
    patch(game, { party: player(game).data.party.map((m, i) => (i === 1 ? { ...m, currentHp: 1 } : m)) });
    const [giver] = player(game).data.party;
    expect(await use(game, 'FIELD_MOVE_SOFT_BOILED')).toBe(true);
    const [after, healed] = player(game).data.party;
    expect([after!.currentHp, healed!.currentHp]).toEqual([giver!.currentHp - Math.floor(giver!.stats.hp / 5), 1 + Math.floor(giver!.stats.hp / 5)]);
  });

  it('Dulce Aroma donde no hay nadie dice que no ha servido', async () => {
    const game = await startGame('09-mauville');
    game.said.length = 0;
    await inside(game).sweetScent(['…']);
    expect(game.said.length).toBeGreaterThan(0);
    expect(game.app.session.battle).toBeNull();
  });
});

describe('objetos que solo cuentan', () => {
  it('el Monedero y el Bote de Polvo dicen cuánto hay', async () => {
    const game = await startGame('09-mauville');
    patch(game, { coins: 123, berryPowder: 45 });
    game.said.length = 0;
    await inside(game).sayItemCount('coins');
    await inside(game).sayItemCount('berry_powder');
    expect(game.said[0]).toContain('123');
    expect(game.said[1]).toContain('45');
  });
});

describe('el Casino', () => {
  it('la ruleta y las tragaperras cambian las fichas que se tienen', async () => {
    const played: string[] = [];
    const answers: Answers = {
      showMessage: async () => true,
      playSlotMachine: async (g) => { played.push('tragaperras'); (g as unknown as { coins: number }).coins += 7; },
      playRoulette: async (g) => { played.push('ruleta'); (g as unknown as { coins: number }).coins = 0; },
    };
    const game = await startGame('09-mauville', answers);
    patch(game, { coins: 50 });
    await perform(game, { kind: 'slot_machine', machine: 0 });
    expect(played).toEqual(['tragaperras']);
    expect(player(game).data.coins).toBe(57);
    const { run } = await perform(game, { kind: 'roulette', table: 1, specialRate: true });
    expect(played).toEqual(['tragaperras', 'ruleta']);
    expect(player(game).data.coins).toBe(0);
    // Ya no llega para la apuesta: ni se empieza.
    expect(run.temps['VAR_0x8004']).toBe(1);
    await perform(game, { kind: 'roulette', table: 0, specialRate: false });
    expect(played).toHaveLength(2);
    expect(game.said.join(' ')).toMatch(/enough COINS/);
  });
});

describe('el combate aéreo, desde un guion', () => {
  const FEATURES: FeatureConfig = { 'skyBattle.flag': '*', 'skyBattle.variable': 'VAR_CIELO' };
  it('solo si alguno puede volar, y apunta quiénes', async () => {
    const game = await startGame('09-mauville', {}, 7, FEATURES);
    expect((await action(game, 'sky_battle.try')).temps['VAR_RESULT']).toBe(0);
    const flyer = await startGame('26b-catch', {}, 7, FEATURES);
    expect((await action(flyer, 'sky_battle.try')).temps['VAR_RESULT']).toBe(1);
    // Skarmory va el quinto.
    expect(player(flyer).getVar('VAR_CIELO')).toBe(1 << 4);
  });
});

describe('la Pirámide Batalla', () => {
  const holding = (g: Game, ...items: (string | null)[]): void => patch(g, { party: player(g).data.party.map((m, i) => ({ ...m, heldItemId: items[i] ?? null })) });
  it('lo que llevan los tres va a su mochila, si cabe; si no, se elige qué tirar o a quién quitárselo', async () => {
    let chosen = 0;
    const game = await startGame('23k-battle-pyramid', { choosePartyMon: async () => chosen });
    await action(game, 'pyramid.call', { VAR_0x8004: (inside(game).config.frontier as unknown as { pyramid: { functions: Record<string, number> } }).pyramid.functions['init']! });
    const state = player(game).data.frontier!;
    const keep = (extra: unknown): void => patch(game, { frontier: { ...state, extra: { ...state.extra, [`pyramidBag:${state.lvlMode}`]: extra } } });
    const inBag = () => player(game).data.frontier!.extra![`pyramidBag:${state.lvlMode}`];
    keep([['leftovers', 1]]);
    holding(game, 'leftovers', null, 'oran_berry');
    expect((await action(game, 'pyramid.store_items')).temps['VAR_RESULT']).toBe(0);
    expect(inBag()).toEqual([['leftovers', 2], ['oran_berry', 1]]);
    expect(player(game).data.party.slice(0, 3).every((m) => !m.heldItemId)).toBe(true);
    // Diez huecos llenos.
    keep(Array.from({ length: 10 }, (_, i) => [`x${i}`, 1]));
    holding(game, 'leftovers', 'oran_berry');
    expect((await action(game, 'pyramid.store_items')).temps['VAR_RESULT']).toBe(1);
    expect(player(game).data.party[0]!.heldItemId).toBe('leftovers');
    await action(game, 'pyramid.toss_items');
    expect(game.calls).toContain('tossPyramidItems');
    chosen = 1;
    await action(game, 'pyramid.choose_items');
    expect(player(game).data.party.slice(0, 2).map((m) => m.heldItemId)).toEqual(['leftovers', null]);
  });

  it('el premio entra en la mochila y ya no se debe', async () => {
    const game = await startGame('23k-battle-pyramid');
    const { functions } = (game.app.scripts as unknown as { config: { frontier: { pyramid: { functions: Record<string, number> } } } }).config.frontier.pyramid;
    await action(game, 'pyramid.call', { VAR_0x8004: functions['setPrize']! });
    const { extra } = player(game).data.frontier!;
    const prize = String(extra!['pyramidPrize']);
    const run = await action(game, 'pyramid.call', { VAR_0x8004: functions['givePrize']! });
    expect(run.temps['VAR_RESULT']).toBe(1);
    expect(player(game).inventory.quantityOf(prize as never)).toBeGreaterThan(0);
    expect(player(game).data.frontier!.extra!['pyramidPrize']).toBe('');
  });
});

describe('la Torre Batalla', () => {
  it('cada compañero se presenta y enseña a los suyos', async () => {
    const game = await startGame('23b-battle-tower');
    const { frontier } = inside(game).config;
    const { towerFunctions: f, partnerMsgIds: ids } = frontier;
    await action(game, 'tower.call', { VAR_0x8004: f['loadPartners']! });
    const said: string[] = [];
    for (const what of ['intro', 'mon1', 'mon2Ask', 'accept', 'reject']) {
      game.said.length = 0;
      const { messageOpen } = await perform(game, { kind: 'field_special', action: 'tower.call' }, { temps: { VAR_0x8004: f['partnerMsg']!, VAR_0x8005: ids[what]! }, triggeredBy: 2 });
      expect(messageOpen).toBe(true);
      said.push(game.said.join(' '));
    }
    expect(new Set(said).size).toBe(5);
    expect(said.filter((t) => /STR_VAR|undefined/.test(t))).toEqual([]);
    // Nadie a quien hablar.
    expect((await perform(game, { kind: 'field_special', action: 'tower.call' }, { temps: { VAR_0x8004: f['partnerMsg']!, VAR_0x8005: 0 } })).messageOpen).toBe(false);
  });

  it('el Ás se pone delante con su dibujo', async () => {
    const game = await startGame('23c-battle-tower-anabel');
    const f = inside(game).config.frontier.functions;
    await action(game, 'frontier.util', { VAR_0x8004: f['setBrainObject']! });
    expect(inside(game).tower.opponents).toHaveLength(1);
    expect(player(game).getVar('VAR_OBJ_GFX_ID_0')).toBeGreaterThan(0);
  });
});

describe('avisos y ventanas', () => {
  it('la caja del polvo de bayas y el POKéNAV se abren desde el guion', async () => {
    const game = await startGame('09-mauville');
    await perform(game, { kind: 'powder_box', amount: 12 });
    await perform(game, { kind: 'pokenav' });
    expect(game.calls).toEqual(expect.arrayContaining(['showBerryPowder', 'openPokenav']));
  });

  it('un entrenador o un compañero que no existe se avisa y el guion sigue', async () => {
    const game = await startGame('09-mauville');
    await perform(game, { kind: 'trainer_battle', trainer: 'TRAINER_NADIE', intro: null, defeat: null, after: { kind: 'continue' } });
    await perform(game, { kind: 'multi_2_vs_2', trainerA: 'TRAINER_NADIE', trainerB: 'TRAINER_NADIE', partner: 'PARTNER_NADIE', defeatA: null, defeatB: null });
    expect(game.events.filter((e) => e.type === 'script.unsupported').length).toBeGreaterThan(0);
    expect(game.app.session.battle).toBeNull();
  });

  it('la marea cambia con la hora, solo viniendo de fuera', async () => {
    const game = await startGame('09-mauville');
    const flag = 'FLAG_SYS_SHOAL_TIDE';
    const tide = (hours: number[]) => perform(game, { kind: 'hour_flag', flag, hours, fromOutdoors: true });
    game.app.session.lastWarpFrom = null;
    await tide(Array(24).fill(1));
    expect(player(game).hasFlag(flag)).toBe(false);
    game.app.session.lastWarpFrom = 'Route125' as never;
    await tide(Array(24).fill(1));
    expect(player(game).hasFlag(flag)).toBe(true);
    await tide(Array(24).fill(0));
    expect(player(game).hasFlag(flag)).toBe(false);
  });

  it('una evolución de guion dice si alguno ha cambiado', async () => {
    const game = await startGame('26e-evolution');
    const { run } = await perform(game, { kind: 'special_evolution', trigger: 'NADA', canStop: true, multiple: false });
    expect(run.temps['VAR_RESULT']).toBe(0);
    expect((await perform(game, { kind: 'special_evolution', trigger: 'NADA', canStop: true, multiple: true })).run.temps['VAR_RESULT']).toBe(0);
  });
});

describe('el Borramovimientos y el tutor', () => {
  it('no deja borrar Surf si nadie más lo sabe', async () => {
    const game = await startGame('09-mauville');
    teach(game, 'surf', 'tackle');
    patch(game, { boxes: [], party: player(game).data.party.map((m, i) => (i ? { ...m, moves: [{ moveId: 'tackle', pp: 5, ppUps: 0 }] } : m)) });
    const last = () => read(game, [['setvar', 'VAR_0x8004', 0], ['setvar', 'VAR_0x8005', 0], ['special', 'IsLastMonThatKnowsSurf']]);
    expect(await last()).toBe(1);
    patch(game, { party: player(game).data.party.map((m, i) => (i === 1 ? { ...m, moves: [{ moveId: 'surf', pp: 5, ppUps: 0 }] } : m)) });
    expect(await last()).toBe(0);
  });

  it('el tutor solo enseña a quien puede', async () => {
    const game = await startGame('09-mauville');
    const tutor = (game.app.scripts as unknown as { tutorMove(loc: unknown, move: string): Promise<boolean> }).tutorMove.bind(game.app.scripts);
    game.said.length = 0;
    expect(await tutor({ area: 'party', index: 0 }, 'MOVE_FLY')).toBe(false);
    expect(game.said.join(' ')).toMatch(/FLY/i);
    teach(game, 'tackle');
    expect(await tutor({ area: 'party', index: 0 }, 'MOVE_ICE_BEAM')).toBe(true);
    expect(player(game).data.party[0]!.moves.map((m) => String(m.moveId))).toEqual(['tackle', 'ice_beam']);
    expect(await tutor({ area: 'party', index: 9 }, 'MOVE_ICE_BEAM')).toBe(false);
  });
});

describe('dando pasos', () => {
  it('en el S.S. Tidal, al llegar se avisa', async () => {
    const game = await startGame('22k-ss-tidal');
    const start = player(game);
    expect(String(start.mapId)).toMatch(/SSTidal/);
    patch(game, { flags: [...start.data.flags, 'FLAG_SYS_CRUISE_MODE'], vars: { ...start.data.vars, VAR_CRUISE_STEP_COUNT: 204, VAR_SS_TIDAL_STATE: 2 } });
    game.said.length = 0;
    await (game.app.scripts as unknown as { afterStep(n?: number): Promise<void> }).afterStep(0);
    expect(player(game).getVar('VAR_CRUISE_STEP_COUNT')).toBe(205);
    expect(game.said.length).toBeGreaterThan(0);
  });
});
