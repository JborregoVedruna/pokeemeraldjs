import { describe, expect, it } from 'vitest';
import type { PokemonData, SpecialAction } from '@pokejs/core';
import { JOHTO, badTexts, hasJohto, startGame, type Spot } from './harness';

const SAVE = 'johto/29-red';
type Answers = { readonly voice?: Float32Array | null };

/** Una partida con un Chatot el primero, y un micrófono que da lo que se diga. */
const start = async ({ voice = Float32Array.from({ length: 2000 }, (_, i) => Math.sin(i)) }: Answers = {}, yes = true) => {
  const heard: string[] = [];
  let asked = 0;
  // La primera pregunta se contesta con `yes`; a las demás, que no.
  const game = await startGame(SAVE, { showMessage: async (_: unknown, options?: { ask?: string }) => (options?.ask === 'yes_no' ? yes && asked++ === 0 : true) }, 9, {}, JOHTO);
  await game.moveTo(SAVE, { mapId: 'NewBark', position: { x: 20, y: 20 }, facing: 'right' } as unknown as Spot);
  Object.assign(game.app.scripts, { audio: new Proxy({}, { get: (_t, name) => (name === 'then' ? undefined : async () => { heard.push(String(name)); return name === 'recordVoice' ? voice : name === 'openMicrophone'; }) }) });
  const player = () => game.app.session.requirePlayer();
  const [first, ...rest] = player().data.party;
  const chatot = { ...first!, speciesId: 'chatot', nickname: null, moves: [{ moveId: 'chatter', pp: 20, ppUps: 0 }] } as unknown as PokemonData;
  game.app.session.player = player().with({ party: [chatot, ...rest] });
  const use = () => game.app.commands.dispatch({ type: 'party.field_move', partyIndex: 0, fieldMove: 'FIELD_MOVE_CHATTER' });
  return { ...game, heard, player, use };
};

describe.skipIf(!hasJohto)('Cháchara fuera de combate', () => {
  it('Chatot aprende lo que se dice y la voz se guarda en la partida', async () => {
    const game = await start();
    expect((await game.use()).ok).toBe(true);
    expect(game.player().data.voiceCry).toMatchObject({ species: 'chatot' });
    // Se pide el micrófono antes de grabar, y al acabar grita con ella.
    expect(game.heard.filter((name) => ['openMicrophone', 'recordVoice', 'playCry'].includes(name))).toEqual(['openMicrophone', 'recordVoice', 'playCry']);
    expect(game.said.join(' ')).toContain('learned a new saying');
    expect(game.said.join(' ')).toContain('Press the A Button');
    expect(badTexts(game.said)).toEqual([]);
  });

  it('sin micrófono no aprende nada y pregunta si se prueba otra vez', async () => {
    const game = await start({ voice: null }, false);
    await game.use();
    expect(game.player().data.voiceCry).toBeUndefined();
    expect(game.said.join(' ')).toContain('try again');
  });

  it('al dejar al último Chatot en la guardería, se olvida; si queda otro, no', async () => {
    const game = await start();
    const store = async (): Promise<unknown> => {
      const scripts = game.app.scripts as unknown as { daycare: { run(action: SpecialAction, temps: object, result: null): Promise<unknown> } };
      return scripts.daycare.run('daycare.store_mon', { VAR_0x8004: 0 }, null);
    };
    const voiceCry = { species: 'chatot', data: '8' };
    const [chatot, ...rest] = game.player().data.party;
    game.app.session.player = game.player().with({ voiceCry, party: [chatot!, { ...chatot!, uid: 'otro' as never }, ...rest] });
    await store();
    expect(game.player().data.voiceCry).toEqual(voiceCry);
    await store();
    expect(game.player().data.voiceCry).toBeUndefined();
  });
});
