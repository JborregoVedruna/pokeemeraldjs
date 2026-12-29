import { afterEach, describe, expect, it } from 'vitest';
import { badTexts, hasJohto, JOHTO, startGame, startTime, type Answers } from './harness';

const SAVE = 'johto/05-gym-bugsy';
const RADIO = ['FLAG_GOT_POKEGEAR', 'FLAG_GOT_POKEGEAR_RADIO'];
const { at: usual } = startTime;

describe.skipIf(!hasJohto)('la radio del Pokégear', () => {
  afterEach(() => void (startTime.at = usual));
  /** La partida en un sitio, con esas banderas. */
  const start = async (mapId = 'NewBark', flags: readonly string[] = [], answers: Answers = {}, position = { x: 10, y: 14 }) => {
    const game = await startGame(SAVE, answers, 7, {}, JOHTO);
    await game.moveTo(SAVE, { mapId, position, facing: 'down' } as never);
    game.app.session.player = [...RADIO, ...flags].reduce((p, f) => p.setFlag(f), game.app.session.requirePlayer());
    game.said.length = 0;
    return game;
  };

  it('cada emisora tiene algo a cualquier hora y todos los días, sin textos rotos', async () => {
    for (const [mapId, flags, stations] of [['NewBark', [], 4], ['Pallet', ['FLAG_RESTORED_POWER', 'FLAG_GOT_EXPN_CARD', 'FLAG_SYS_GAME_CLEAR'], 5]] as const) {
      for (let n = 0; n < 7; n++) {
        startTime.at = new Date(2026, 11, 20 + n, n).getTime();
        const { radio } = (await start(mapId, flags)).app;
        const heard = new Set<string>();
        for (let at = 0; at <= (await radio.length()); at++) {
          const tuned = await radio.tune(at);
          if (tuned?.signal !== 'clear') continue;
          heard.add(tuned.station);
          // El programa y su anuncio.
          for (const segment of [await radio.next(tuned.station), await radio.next(tuned.station)]) {
            expect(segment!.title, tuned.station).not.toMatch(/^$|^radio\./);
            expect(badTexts(segment!.speech.map((s) => s.text)), tuned.station).toEqual([]);
            for (const { text } of segment!.speech) expect(text).not.toMatch(/^$|radio\.\d|\\/);
          }
        }
        expect(heard.size, `${mapId} ${n}`).toBe(stations);
      }
    }
  });

  it('en las ruinas, en el Lago de la Furia y sin luz en Kanto se coge otra cosa', async () => {
    const at = async (mapId: string, flags: string[] = []) => (await (await start(mapId, flags)).app.radio.tune(3))?.station ?? null;
    expect([await at('LakeOfRage'), await at('LakeOfRage', ['FLAG_ROCKET_HIDEOUT_CLEARED']), await at('Pallet')]).toEqual(['signal', null, null]);
    const game = await start();
    game.app.session.player = game.app.session.requirePlayer().setVar('VAR_SCENE_ROCKET_TAKEOVER', 3);
    expect(await game.app.radio.tune(20)).toEqual({ station: 'rocket', signal: 'clear' });
  });

  it('la música sigue al andar y se va al cambiar de mapa', async () => {
    const game = await start();
    await game.app.radio.next('music');
    await game.app.radio.close();
    expect(game.app.session.radioSong).toMatch(/^seq_gs_radio/);
    await game.walk('left');
    expect(game.app.session.radioSong).not.toBeNull();
    game.app.scripts.playMapMusic();
    expect(game.app.session.radioSong).toBeNull();
  });

  it('Snorlax solo se despierta con la Poké Flauta', async () => {
    const game = await start('Route11', ['FLAG_RESTORED_POWER', 'FLAG_GOT_EXPN_CARD']);
    await game.app.scripts.run('Script_R11_000', null);
    const asleep = game.said.join(' ');
    expect(game.events.some((e) => e.type === 'battle.started')).toBe(false);
    await game.app.radio.next('flute');
    game.said.length = 0;
    await game.app.scripts.run('Script_R11_000', null);
    expect(game.said.join(' ')).not.toBe(asleep);
    expect(game.events.some((e) => e.type === 'battle.started')).toBe(true);
  });

  it('la contraseña de Buena se oye con la Tarjeta Azul y vale para un punto; otra respuesta, no', async () => {
    startTime.at = new Date(2026, 11, 28, 20).getTime();
    for (const [answer, points] of [[1, 1], [0, 0]] as const) {
      const offered: string[][] = [];
      const game = await start('GoldenrodRadioTower2F', [], { choose: async (_prompt, options) => (offered.push([...options]), answer) });
      const session = game.app.session;
      session.player = session.requirePlayer().setVar('VAR_BUENAS_PASSWORD_SET', 4).setVar('VAR_NUM_TIMES_GIVEN_BLUE_CARD', 1).setVar('VAR_SCENE_ROCKET_TAKEOVER', 5);
      // Sin la tarjeta, se dice dónde conseguirla.
      expect((await game.app.radio.next('variety'))!.speech[1]!.sets).toBeUndefined();
      await game.app.scripts.run('Script_D23R0102_009', null);
      await game.app.radio.tune(0);
      const { speech } = (await game.app.radio.next('variety'))!;
      for (const s of speech) game.app.radio.heard(s);
      await game.app.scripts.run('Script_D23R0102_009', null);
      expect(offered[0]).toHaveLength(3);
      expect(speech[1]!.text).toContain(offered[0]![1]!);
      expect(session.requirePlayer().getVar('VAR_BLUE_CARD_POINTS')).toBe(points);
      expect(badTexts(game.said)).toEqual([]);
    }
  });

  it('con la música de Hoenn salen otros en la hierba', async () => {
    const game = await start('Route30');
    const map = game.app.session.requireMap();
    const tables = map.data.encounters.filter((t) => t.method === 'land');
    expect(tables.every((t) => t.broadcasts?.['hoenn'])).toBe(true);
  });
});
