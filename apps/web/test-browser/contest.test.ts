import { afterEach, describe, expect, it } from 'vitest';
import { at, orders, playThrough } from './play';
import type { Stage } from './stage';

let s: Stage;
afterEach(() => s.destroy());

describe('el concurso de bichos en pantalla', () => {
  /** En el parque, compitiendo, con esas bolas. */
  const start = (balls: number): Promise<Stage> => at('johto/06-goldenrod', { heartgold: true, player: (player) => ({
    ...player, vars: { ...(player['vars'] as object), VAR_UNK_40F7: 1, VAR_UNK_4118: 1 }, flags: [...(player['flags'] as string[]), 'FLAG_BUG_CONTEST_ACTIVE'], party: (player['party'] as unknown[]).slice(0, 1),
    catchContest: { startedAt: Date.now(), balls, wilds: 0, party: player['party'], lead: 0, rivals: [], mon: null },
    location: { ...(player['location'] as object), mapId: 'NationalParkBugCatchingContest', position: { x: 23, y: 77 }, facing: 'up' },
  }) });

  it('el menú dice las bolas y el tiempo, y no tiene mochila ni guardar', async () => {
    s = await start(20);
    await s.press('start');
    await s.until('el menú', () => s.texts().some((t) => t.includes('BALLS: 20')));
    const shown = s.texts().join('|');
    expect(shown).toMatch(/TIME: (20|1[5-9])min\./);
    // Sin la explicación de abajo: es de Rojo Fuego y aquí tapaba el menú.
    expect(shown).not.toContain('Quit the contest');
    expect([/\bBag\b/i.test(shown), /\bSave\b/i.test(shown), /Retire/i.test(shown)]).toEqual([false, false, true]);
    expect(s.errors).toEqual([]);
  });

  it('en el combate se lanza la bola sin pasar por la mochila; sin bolas, lo dice', async () => {
    s = await start(1);
    const battle = orders(s, ['setwildbattle', 'SPECIES_CATERPIE', 7], ['dowildbattle']);
    await s.until('el menú del combate', () => s.texts().some((t) => t.includes('Ball×1')), 3000);
    // En el sitio de la mochila está la bola, y se lanza sin preguntar nada más.
    await s.press('right');
    await s.press('a');
    // Entre o no, era la última: se acaba el combate (atacando, si se ha escapado) y se dan los resultados.
    let turn = 0;
    const next = (texts: readonly string[]) => (texts.some((t) => t.includes('Ball×0')) && turn++ % 2 === 0 ? 'left' : turn % 7 === 6 ? 'b' : 'a');
    const ended = (async () => {
      while (s.app.session.requirePlayer().data.catchContest) await new Promise((done) => setTimeout(done, 5));
    })();
    await playThrough(s, 'los resultados', Promise.all([battle, ended]), next);
    const player = s.app.session.requirePlayer();
    expect([String(player.mapId), player.data.catchContest]).toEqual(['NationalPark', undefined]);
    expect(player.data.party.length).toBeGreaterThan(1);
  });

  it('sin bolas, lo dice', async () => {
    s = await start(0);
    void orders(s, ['setwildbattle', 'SPECIES_CATERPIE', 7], ['dowildbattle']);
    await s.until('el menú del combate', () => s.texts().some((t) => t.includes('Ball×0')), 3000);
    await s.press('right');
    await s.press('a');
    await s.until('el aviso', () => s.texts().some((t) => t.includes('no Balls left')), 600);
    expect(s.errors).toEqual([]);
  });
});
