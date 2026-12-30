import { describe, expect, it } from 'vitest';
import { BlockSmash, CirclePush, DiscCatch, GoalRoll, HurdleRace, LampJump, PennantRace, RelayRace, RingDrop, SnowThrow, type AthleticSetup } from '../src/index';
import { athlete, IDLE, masher, run, setup } from './athleticsKit';

/** Las diez pruebas, en su orden. */
const EVENTS = [HurdleRace, PennantRace, CirclePush, BlockSmash, DiscCatch, LampJump, RelayRace, RingDrop, SnowThrow, GoalRoll] as const;
/** Lo más que puede durar una, en fotogramas. */
const LIMIT = 9000;

describe.each(EVENTS.map((Event, index) => [Event.name, index] as const))('%s', (_name, index) => {
  /** Una prueba nueva. */
  const start = (from: AthleticSetup): InstanceType<(typeof EVENTS)[number]> => new (EVENTS[index] ?? HurdleRace)(from);

  it.each([1, 2, 3, 4, 5, 6])('se juega entera pulsando de todo sin que nada se salga de madre (%i)', (seed) => {
    const event = start(setup(seed, seed % 5, (seed + 2) % 5));
    const next = masher(seed * 7);
    let frames = 0;
    while (!event.over && frames++ < LIMIT) {
      event.step(next());
      if (frames % 10 !== 0) continue;
      const view = event.view();
      for (const one of [...view.actors, ...view.things]) expect(Number.isFinite(one.x) && Number.isFinite(one.y), `${one.x},${one.y}`).toBe(true);
      for (const { value } of view.gauges) expect(value).toBeGreaterThanOrEqual(0);
      for (const { value } of view.gauges) expect(value).toBeLessThanOrEqual(1);
    }
    expect(event.over).toBe(true);
    const scores = event.scores();
    expect(scores).toHaveLength(4);
    for (const score of scores) expect(Number.isInteger(score), `${scores}`).toBe(true);
    // Lo que hizo el jugador queda contado.
    expect(event.presses).toBeGreaterThan(50);
    expect(Object.values(event.counts[0]?.[0] ?? {}).every((n) => n >= 0)).toBe(true);
  });

  it('los rivales juegan solos, y mejor cuanto mejores son', () => {
    // El primer rival es de los buenos y los otros dos, de los malos.
    const totals = [0, 0, 0, 0];
    for (const seed of [11, 12, 13, 14, 15, 16]) {
      const from = setup(seed, 0, 0);
      const event = start({ ...from, teams: from.teams.map((team, t) => (t === 1 ? [0, 1, 2].map((size) => athlete(4, size)) : team)) });
      run(event, LIMIT);
      event.scores().forEach((score, t) => (totals[t] = (totals[t] ?? 0) + score));
    }
    if (process.env['SHOW']) console.log(index, totals);
    // En la carrera gana el que menos tarda.
    if (index === 0) expect(totals[1]).toBeLessThan(Math.min(totals[2] ?? 0, totals[3] ?? 0));
    else expect(totals[1]).toBeGreaterThan(Math.max(totals[2] ?? 0, totals[3] ?? 0));
  });

  it('con la misma semilla sale siempre lo mismo', () => {
    /** Los resultados de una prueba. */
    const once = (): number[] => {
      const event = start(setup(21));
      const next = masher(5);
      for (let i = 0; i < 1200 && !event.over; i++) event.step(next());
      return [...event.scores(), ...event.view().actors.map((one) => one.x)];
    };
    expect(once()).toEqual(once());
  });

  it('acabada, ya no pasa nada', () => {
    const event = start(setup(3));
    run(event, LIMIT);
    const before = event.scores();
    event.step(IDLE);
    expect(event.scores()).toEqual(before);
    expect(event.clock).toBeGreaterThanOrEqual(0);
  });
});
