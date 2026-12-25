import { describe, expect, it } from 'vitest';
import { DemoBattleUseCase } from '../src/application/use-cases/DemoBattleUseCase';
import {
  DemoStopped,
  EMPTY_GAME_CONFIG,
  GameSession,
  SeededRandom,
  availableLessons,
  createDomainServices,
  withDemoBag,
  type BattleViewContext,
  type DemoBattleConfig,
  type DemoBattleStep,
  type DomainEvent,
  type IAudioPort,
  type IDataRepositoryPort,
  type IRendererPort,
  type LessonsConfig,
} from '../src';
import { CATALOG, MOVES, ROUTE_101, makePlayer, makePokemon, species } from './helpers';

const WAITS = { fight: 64, open: 64, move: 64 };
const SCRIPT = { every: 80, steps: ['a'] } as const;
const DEMO: DemoBattleConfig = {
  name: 'DUDE', gender: 'male', back: 'dude', party: [{ species: 'poochyena', level: 15, moves: ['tackle', 'bite'], gender: 'male', nature: 'hardy', ivs: 0 }],
  foe: { species: 'zigzagoon', level: 10, moves: ['growl', 'tackle'], gender: 'female', ivs: 0 }, bag: { items: [{ item: 'antidote', quantity: 1 }], poke_balls: [{ item: 'poke_ball', quantity: 5 }] },
  turns: [{ kind: 'fight', move: 0 }], waits: WAITS, transition: 'slice',
};

/** Un combate de demostración con una pantalla que solo apunta lo que se le pide; `stopAt`: el paso en el que se deja con B. */
const stage = (options: { readonly stopAt?: number; readonly seed?: number; readonly failAt?: number } = {}) => {
  const seen: string[] = [];
  const steps: DemoBattleStep[] = [];
  const views: BattleViewContext[] = [];
  const players: string[] = [];
  const session = new GameSession();
  const own = makePlayer({ x: 10, y: 10 }, 'down', [makePokemon('torchic', 5)], { registeredItem: 'bike' });
  session.player = own;
  session.currentMap = ROUTE_101;
  let stop: () => void = () => undefined;
  const renderer = {
    setMode: async (mode: string) => void seen.push(`mode:${mode}`),
    battleTransition: async (view: { id: string }) => void seen.push(`transition:${view.id}`),
    showBattle: async (_state: unknown, view: BattleViewContext) => { views.push(view); players.push(session.requirePlayer().data.name); },
    battleDemo: async (step: DemoBattleStep) => {
      steps.push(step);
      if (options.failAt === steps.length) throw new Error('roto');
      if (options.stopAt !== steps.length) return;
      stop();
      // La pantalla del combate dejado acaba lo suyo más tarde: ya no tiene que seguir nadie.
      await new Promise((resolve) => setTimeout(resolve));
    },
    demoStopped: () => new Promise<void>((resolve) => (stop = resolve)),
    play: async (event: DomainEvent) => void seen.push(event.type === 'battle.coach' ? `says:${event.lines.map((l) => `${l.key}${l.light ? '*' : ''}`).join()}` : event.type),
    showMap: async (_map: unknown, player: { data: { name: string } }) => void seen.push(`map:${player.data.name}`),
  } as unknown as IRendererPort;
  const data = { getSpecies: async (id: string) => species(id), getAllMoves: async () => MOVES, getGameConfig: async () => ({ ...EMPTY_GAME_CONFIG, audio: { ...EMPTY_GAME_CONFIG.audio, wildBattle: 'mus_wild', wildVictory: 'mus_victory' } }) } as unknown as IDataRepositoryPort;
  const audio = { playMusic: (id: string) => void seen.push(`music:${id}`) } as unknown as IAudioPort;
  const random = new SeededRandom(options.seed ?? 3);
  const { battle, pokemonFactory } = createDomainServices(CATALOG, random);
  const useCase = new DemoBattleUseCase(session, data, pokemonFactory, battle, random, renderer, audio);
  return { seen, steps, views, players, session, own, run: (demo: DemoBattleConfig) => useCase.execute(demo) };
};

describe('un combate que solo se mira', () => {
  it('lucha otro con lo suyo hasta el final y el jugador recupera lo que tenía', async () => {
    const s = stage();
    expect(await s.run(DEMO)).toBe(true);
    expect(s.players).toEqual(['DUDE']);
    expect(s.views[0]).toMatchObject({ playerBack: 'dude', playerGender: 'male', stoppable: false });
    expect(s.views[0]?.usedItem).toBeUndefined();
    expect(s.views[0]?.inventory.items).toEqual([{ itemId: 'antidote', quantity: 1 }]);
    // Agotado el guion, repite lo último hasta ganar.
    expect(s.steps.length).toBeGreaterThan(1);
    expect(new Set(s.steps.map((step) => step.action.kind))).toEqual(new Set(['fight']));
    expect(s.session.player).toBe(s.own);
    expect([s.session.battle, s.session.mode]).toEqual([null, 'overworld']);
    expect(s.seen.slice(0, 3)).toEqual(['music:mus_wild', 'transition:slice', 'mode:battle']);
    expect(s.seen.slice(-2)).toEqual(['mode:overworld', 'map:Tester']);
    // La victoria suena antes de repartir la experiencia, una sola vez.
    expect(s.seen.filter((e) => e === 'music:mus_victory')).toHaveLength(1);
    expect(s.seen.indexOf('music:mus_victory')).toBeLessThan(s.seen.indexOf('battle.exp_gained'));
  });

  it('va contando cosas: cada comentario a su tiempo, y uno sin texto deja pasar el momento', async () => {
    const s = stage();
    const comments = [
      { when: 'action', text: 'uno' }, { when: 'action', text: 'dos' }, { when: 'move', text: 'tres' }, { when: 'foe_move', text: 'cuatro', light: true }, { when: 'action' }, { when: 'action', text: 'cinco' },
      { when: 'experience', text: 'seis' }, { when: 'end', text: 'siete' },
    ] as const;
    await s.run({ ...DEMO, comments, turns: [{ kind: 'fight', move: 0 }, { kind: 'fight', move: 0 }, { kind: 'fight', move: 0 }], foeMoves: [0, 1] });
    const of = (n: number) => Object.fromEntries(Object.entries(s.steps[n]?.comments ?? {}).map(([k, v]) => [k, v.map((c) => c.text)]));
    expect(of(0)).toEqual({ action: ['uno', 'dos'], move: ['tres'] });
    expect(of(1)).toEqual({ action: [], move: [] });
    expect(of(2)).toEqual({ action: ['cinco'], move: [] });
    expect(s.seen.filter((e) => e.startsWith('says:'))).toEqual(['says:cuatro*', 'says:seis', 'says:siete']);
    expect(s.seen[s.seen.indexOf('says:cuatro*') + 1]).toBe('battle.move_used');
    expect(s.seen.indexOf('says:seis')).toBeLessThan(s.seen.indexOf('music:mus_victory'));
  });

  it('usa un objeto, cambia de Pokémon y lanza una bola, que lo acaba', async () => {
    const s = stage();
    const demo: DemoBattleConfig = {
      ...DEMO, party: [{ species: 'poochyena', level: 15, moves: ['leer'], ivs: 0 }, { species: 'magikarp', level: 15 }], bag: { items: [{ item: 'potion', quantity: 1 }] }, exact: true, stoppable: true, used: 'used', place: 'grass', prompt: 'What?', returns: true, beforeThrow: 'now', caught: 'got',
      turns: [{ kind: 'fight', move: 0 }, { kind: 'item', item: 'potion', on: 0, bag: SCRIPT, party: SCRIPT }, { kind: 'switch', to: 1, party: SCRIPT }, { kind: 'throw', ball: 'poke_ball', bag: SCRIPT }],
      foeMoves: [1, 0, 0], comments: [{ when: 'bag', text: 'mochila' }, { when: 'party', text: 'equipo' }],
    };
    expect(await s.run(demo)).toBe(true);
    expect(s.steps.map((step) => step.action.kind)).toEqual(['fight', 'item', 'switch', 'throw']);
    expect(s.steps[1]?.comments).toMatchObject({ bag: [{ text: 'mochila' }] });
    expect(s.steps[2]?.comments).toMatchObject({ party: [{ text: 'equipo' }] });
    expect(s.steps[3]).toMatchObject({ prompt: 'What?', returns: true, beforeThrow: 'now', caught: 'got', name: 'DUDE' });
    expect(s.views[0]).toMatchObject({ stoppable: true, usedItem: 'used', environment: 'grass', backdrop: 'grass' });
    // El suyo ataca una vez y el rival, las tres.
    expect(s.seen.filter((e) => e === 'battle.move_used')).toHaveLength(4);
    expect(s.seen).toContain('item.used');
    expect(s.seen).not.toContain('music:mus_victory');
  });

  it('el que no tiene Pokémon no saca a nadie: solo lanza la bola', async () => {
    const s = stage();
    await s.run({ ...DEMO, party: [], turns: [{ kind: 'throw', ball: 'poke_ball', bag: SCRIPT }] });
    expect(s.steps).toHaveLength(1);
    expect(s.seen).not.toContain('battle.move_used');
  });

  it('quien mira lo puede dejar con B, si se puede dejar', async () => {
    const s = stage({ stopAt: 1 });
    expect(await s.run({ ...DEMO, stoppable: true })).toBe(false);
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(s.session.player).toBe(s.own);
    expect(s.session.battle).toBeNull();
    expect(s.steps).toHaveLength(1);
    expect(s.seen.slice(-2)).toEqual(['mode:overworld', 'map:Tester']);
  });

  it('si algo se rompe, el jugador también recupera lo suyo', async () => {
    const s = stage({ failAt: 1 });
    await expect(s.run(DEMO)).rejects.toThrow('roto');
    expect(s.session.player).toBe(s.own);
  });

  it('con guion por delante no se acaba antes de tiempo', async () => {
    // Un golpe que lo tumbaría al primer turno: se vuelve a echar a suertes y, si no hay manera, se deja ahí.
    const s = stage();
    await s.run({ ...DEMO, party: [{ species: 'poochyena', level: 90, moves: ['tackle'], ivs: 31 }], foe: { ...DEMO.foe, level: 2 }, turns: [{ kind: 'fight', move: 0 }, { kind: 'fight', move: 0 }] });
    expect(s.steps).toHaveLength(1);
  });

  it('nada falla ni es crítico cuando es exacto, y al rival no le salen efectos por suerte', async () => {
    for (let seed = 1; seed <= 12; seed++) {
      const s = stage({ seed });
      await s.run({ ...DEMO, exact: true, party: [{ species: 'poochyena', level: 15, moves: ['sand_attack', 'tackle'], ivs: 0 }], turns: [{ kind: 'fight', move: 0 }, { kind: 'fight', move: 1 }], foeMoves: [1] });
      expect(s.seen).not.toContain('battle.move_missed');
    }
  });
});

describe('la mochila de quien enseña y las lecciones', () => {
  it('lleva lo suyo y nada registrado; los bolsillos que no dice, vacíos', () => {
    const player = withDemoBag(makePlayer({ x: 1, y: 1 }, 'down', [], { registeredItem: 'bike' }), { key_items: [{ item: 'tm_case', quantity: 1 }] });
    expect(player.data.registeredItem).toBeNull();
    expect(player.data.inventory).toEqual({ items: [], poke_balls: [], tm_hm: [], berries: [], key_items: [{ itemId: 'tm_case', quantity: 1 }] });
    expect(new DemoStopped().message).toContain('dejado');
  });

  it('las que piden un objeto solo salen si se tiene', () => {
    const lesson = (title: string, needs?: string) => ({ title, before: '', after: '', demo: { kind: 'bag', bag: {}, script: SCRIPT }, ...(needs ? { needs } : {}) });
    const config = { lessons: [lesson('a'), lesson('b', 'tm_case')], greeting: '', cancel: '', music: { list: '', lesson: '' } } as LessonsConfig;
    const player = makePlayer({ x: 1, y: 1 }, 'down');
    expect(availableLessons(player, config).map((l) => l.title)).toEqual(['a']);
    expect(availableLessons(withDemoBag(player, { key_items: [{ item: 'tm_case', quantity: 1 }] }), config).map((l) => l.title)).toEqual(['a', 'b']);
  });
});
