import { describe, expect, it } from 'vitest';
import { startGame, type Answers, type Game } from './harness';
import { orders } from './orders';

/** Grabar un combate de una instalación y volver a verlo (recorded_battle.c). */
const player = (g: Game) => g.app.session.requirePlayer();
type Pending = { pendingTrainerBattle: object | null };

/** Lucha contra ese entrenador como en una instalación, o en el mapa. */
const fight = async (game: Game, facility: boolean): Promise<void> => {
  const session = game.app.session as unknown as Pending;
  let pending: object | null = null;
  // Lo que pone una instalación al empezar.
  Object.defineProperty(session, 'pendingTrainerBattle', { configurable: true, get: () => (pending && facility ? { ...pending, facility: true, frontier: true } : pending), set: (value: object | null) => void (pending = value) });
  await orders(game, ['trainerbattle_no_intro', 'TRAINER_CALVIN_1', 'Texto']);
  // Los turnos los juega la partida de prueba al mandarle algo.
  await game.send({ type: 'player.interact' });
};
const start = async (answers: Answers = {}): Promise<Game> => startGame('06-dewford', answers);

describe('los combates grabados', () => {
  it('se guarda el último de una instalación y se ve igual, sin cambiar nada', async () => {
    const shown: string[] = [];
    let watching = false;
    const game = await start({
      play: async (event: { type: string }) => void (watching && shown.push(event.type)),
      demoStopped: () => new Promise(() => undefined),
    } as never);
    const { frontier } = game.app.scripts;
    // Sin haber luchado no hay nada que guardar.
    expect(frontier.recordBattle!()).toBe(false);
    await fight(game, true);
    expect(frontier.recordBattle!()).toBe(true);
    const record = player(game).data.battleRecord!;
    expect(record.events.length).toBeGreaterThan(10);
    const before = JSON.stringify(player(game).toJSON());
    watching = true;
    await game.app.scripts.recordedBattle!();
    expect(shown).toEqual(record.events.map((e) => e.type));
    expect([game.app.session.mode, game.app.session.battle, JSON.stringify(player(game).toJSON())]).toEqual(['overworld', null, before]);
    // Cabe en la partida.
    expect(JSON.stringify(record).length).toBeLessThan(400_000);
  });

  it('los demás combates no se graban, y con B se deja a medias', async () => {
    let shown = 0;
    let watching = false;
    let stop: () => void = () => undefined;
    const game = await start({ play: async () => { if (!watching) return; if (++shown === 3) stop(); await new Promise((ok) => setTimeout(ok)); }, demoStopped: () => new Promise<void>((ok) => (stop = ok)) } as never);
    await fight(game, false);
    expect(game.app.scripts.frontier.recordBattle!()).toBe(false);
    // Sin nada guardado no pasa nada.
    await game.app.scripts.recordedBattle!();
    expect(game.app.session.mode).toBe('overworld');
    await fight(game, true);
    game.app.scripts.frontier.recordBattle!();
    watching = true;
    await game.app.scripts.recordedBattle!();
    expect(shown).toBeLessThan(player(game).data.battleRecord!.events.length);
  });
});
