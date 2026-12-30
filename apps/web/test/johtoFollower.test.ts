import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FollowerTalkData, MovementStep, PokemonData } from '@pokejs/core';
import { FetchDataRepository } from '../../../packages/pokeengine/src/boot/FetchDataRepository';
import { JOHTO, badTexts, hasJohto, startGame, type Spot } from './harness';

const SAVE = 'johto/29-red';
const FOLLOWER = 254;
const real = new FetchDataRepository(JOHTO);

afterEach(() => vi.restoreAllMocks());

/** Una partida con el Pokémon ya fuera, y todo lo que hace. `scene`: siempre sale esa. */
const start = async (scene: number | null, mon: Partial<PokemonData> = {}, answer = true) => {
  const all = await real.getFollowerTalk();
  const forced: FollowerTalkData = scene === null ? all : { ...all, first: [{ scene, chance: 100 }] };
  vi.spyOn(FetchDataRepository.prototype, 'getFollowerTalk').mockResolvedValue(forced);
  const steps: MovementStep[] = [];
  const shown: unknown[] = [];
  const game = await startGame(SAVE, {
    showMessage: async () => answer,
    moveObject: async (id, list) => { if (id === FOLLOWER) steps.push(...list); },
    showDiploma: async (view) => { shown.push(view); },
  }, 9, {}, JOHTO);
  await game.moveTo(SAVE, { mapId: 'NewBark', position: { x: 20, y: 20 }, facing: 'right' } as unknown as Spot);
  const player = () => game.app.session.requirePlayer();
  const lead = () => player().data.party[0]!;
  game.app.session.player = player().with({ party: player().data.party.map((one, i) => (i === 0 ? { ...one, ...mon } : one)) });
  /** Le habla con el guion de siempre. */
  const talk = async (): Promise<string> => {
    game.said.length = 0;
    steps.length = 0;
    await game.app.scripts.run('EventScript_Follower', null);
    return game.said.join(' ');
  };
  for (const way of ['right', 'left', 'right', 'left'] as const) await game.walk(way);
  return { ...game, all, steps, shown, player, lead, talk };
};

describe.skipIf(!hasJohto)('hablar con el que sigue al jugador en Johto', () => {
  it('da una hoja brillante, y la segunda vez dice que ya la tenía', async () => {
    const game = await start(1018, { friendship: 100 });
    expect(game.app.session.objects.get(FOLLOWER)?.visible).toBe(true);
    expect(await game.talk()).toContain('found a Shiny Leaf');
    expect(game.lead()).toMatchObject({ tokens: [1], friendship: 105 });
    expect(game.player().data.followerMood).toEqual({ uid: game.lead().uid, value: 120 });
    expect(game.player().hasFlag('FLAG_UNK_99C')).toBe(true);
    expect(game.steps.some((s) => s.kind === 'emote' && s.emote === 'music')).toBe(true);
    // Al acabar vuelve a su casilla.
    expect(game.steps.filter((s) => s.kind === 'shift').at(-1)).toMatchObject({ x: 0, y: 0 });
    expect(await game.talk()).toContain('already has');
    expect(game.lead().tokens).toEqual([1]);
    // Andando se le pasa (el primero solo lo gira).
    await game.walk('right', 'right');
    expect(game.player().data.followerMood!.value).toBe(126);
  });

  it('da un accesorio para la Caja Moda', async () => {
    const giver = Object.entries((await real.getFollowerTalk()).scenes).find(([, s]) => s.accessory !== undefined && !s.ask)!;
    const game = await start(Number(giver[0]));
    expect(await game.talk()).toContain('Fashion Case');
    expect(game.player().data.wardrobe?.accessories).toEqual({ [giver[1].accessory!]: 1 });
  });

  it('si pregunta, sigue la escena de lo que se conteste', async () => {
    const [id, scene] = Object.entries((await real.getFollowerTalk()).scenes).find(([, s]) => s.ask?.yes !== undefined && s.ask.no !== undefined)!;
    const [yes, no] = [await (await start(Number(id))).talk(), await (await start(Number(id), {}, false)).talk()];
    expect(scene.ask).toBeDefined();
    expect(yes).not.toBe(no);
  });

  it('todas las escenas se dicen con todo en su sitio', async () => {
    const game = await start(1);
    const { scenes } = game.all;
    for (const id of Object.keys(scenes)) {
      vi.spyOn(FetchDataRepository.prototype, 'getFollowerTalk').mockResolvedValue({ ...game.all, first: [{ scene: Number(id), chance: 100 }] });
      (game.app.scripts as unknown as { followers: { scenes: { data: unknown } } }).followers.scenes.data = null;
      await game.talk();
      expect(badTexts(game.said), id).toEqual([]);
    }
  }, 120_000);

  it('con las reglas de verdad siempre contesta algo', async () => {
    const game = await start(null);
    const said = new Set<string>();
    for (let i = 0; i < 40; i++) said.add(await game.talk());
    expect(said.size).toBeGreaterThan(3);
    expect(said.has('')).toBe(false);
  });

  it('con las cinco, le hacen la corona y dan el diploma', async () => {
    const game = await start(1, { tokens: [1, 2, 3, 4, 5], nickname: 'Uno' as never });
    game.app.session.player = game.player().setFlag('FLAG_SHOWED_FRIEND_A_SHINY_LEAF');
    await game.app.scripts.run('Script_T20R0402_At006D', null);
    expect(game.lead().crown).toBe(true);
    expect(game.shown).toEqual([{ playerName: game.player().data.name, national: false, bond: { name: 'Uno', speciesId: game.lead().speciesId } }]);
    // La segunda vez se vuelve a ver.
    await game.app.scripts.run('Script_T20R0402_At006D', null);
    expect(game.shown).toHaveLength(2);
    expect(badTexts(game.said)).toEqual([]);
  });

  it('los guiones le cambian el ánimo', async () => {
    const game = await start(1);
    const scripts = (await (game.app.scripts as unknown as { load(): Promise<{ labels: Record<string, unknown> }> }).load()).labels;
    scripts['Prueba'] = { kind: 'script', commands: [{ op: 'followermood', args: [30] }, { op: 'end', args: [] }] };
    await game.app.scripts.run('Prueba', null);
    expect(game.player().data.followerMood?.value).toBe(30);
  });
});
