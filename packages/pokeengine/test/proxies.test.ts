import { describe, expect, it } from 'vitest';
import type { IAudioPort, IRendererPort } from '@pokejs/core';
import { audioProxy } from '../src/boot/audioProxy';
import { rendererProxy } from '../src/boot/rendererProxy';

type Methods = Record<string, (...args: unknown[]) => unknown>;
/** Uno que apunta cada llamada con sus argumentos y contesta con su nombre. */
const recorder = (): { readonly port: Methods; readonly calls: [string, unknown[]][] } => {
  const calls: [string, unknown[]][] = [];
  const port = new Proxy({}, { get: (_, name: string) => (...args: unknown[]) => { calls.push([name, args]); return `de ${name}`; } }) as Methods;
  return { port, calls };
};
/** Algo que sirve de cualquier argumento y no se confunde con otro. */
const token = (i: number): object => ({ token: i, pick: 2 });

describe('los intermediarios del arranque', () => {
  it('el dibujante: cada llamada llega con sus argumentos en su orden, y vuelve su respuesta', async () => {
    const { port, calls } = recorder();
    const proxy = rendererProxy(() => port as unknown as IRendererPort, () => undefined) as unknown as Methods;
    for (const [name, method] of Object.entries(proxy)) {
      if (name === 'softReset') continue;
      const args = Array.from({ length: method.length }, (_, i) => token(i));
      const answer = await method(...args);
      const [asked, given] = calls.pop()!;
      expect([name, asked, given.slice(0, args.length)]).toEqual([name, name, args]);
      if (answer !== undefined) expect([name, answer]).toEqual([name, `de ${name}`]);
    }
  });

  it('el dibujante, antes de que lo haya: contesta lo de una pantalla que no enseña nada, y nadie se queda esperando', async () => {
    const proxy = rendererProxy(() => null, () => undefined) as unknown as Methods;
    const answers: Record<string, unknown> = {};
    for (const [name, method] of Object.entries(proxy)) {
      if (name === 'softReset' || name === 'demoStopped') continue;
      const answer = await method(...Array.from({ length: method.length }, (_, i) => token(i)));
      if (answer !== undefined) answers[name] = answer;
    }
    expect(answers).toEqual({
      battleAsk: false, battleChooseFainted: 0, battleAskName: '', battleChooseForBox: -1, chooseMoveToForget: 4, choosePokeblock: -1, choosePartyMon: -1, chooseHalfParty: null,
      bringPick: [0, 1], factorySelect: [0, 1, 2], chooseHallCell: 0, athletics: null, spinArcadeBoard: 0, factorySwap: null, isWorldFrozen: false, saveGame: false, showMessage: true,
      choose: 0, chooseFromList: -1, chooseQuantity: 0, pickDecorationSpot: null, chooseBagItem: null, chooseFlyDestination: -1, chooseAmount: 0, playEvolution: true, showPhoto: 0,
      openSealCase: null, openAreaObjects: null, openDressUp: null, openPhotoAlbum: null, playTilePuzzle: false, playFishing: 'no_nibble', composeEasyChat: null, chooseStarter: 0, openRecap: null, showRegionMap: -1,
    });
  });

  it('volver al título lo hace quien sirve el juego', async () => {
    let resets = 0;
    const proxy = rendererProxy(() => null, () => void resets++) as unknown as Methods;
    void proxy['softReset']?.();
    await Promise.resolve();
    expect(resets).toBe(1);
  });

  it('el sonido: igual', async () => {
    const { port, calls } = recorder();
    const proxy = audioProxy(() => port as unknown as IAudioPort) as unknown as Methods;
    const mute = audioProxy(() => null) as unknown as Methods;
    for (const [name, method] of Object.entries(proxy)) {
      const args = Array.from({ length: method.length }, (_, i) => token(i));
      await method(...args);
      const [asked, given] = calls.pop()!;
      expect([name, asked, given.slice(0, args.length)]).toEqual([name, name, args]);
      expect(() => mute[name]!(...args)).not.toThrow();
    }
  });
});
