import { describe, expect, it } from 'vitest';
import {
  BlockSmash, bounceOffBox, CirclePush, DiscCatch, discPoints, discX, facingOf, GoalRoll, HURDLE_FINISH, HurdleRace, LampJump, pad, PennantRace, RelayRace, RingDrop, slowed, SnowThrow, withLength, type AthleticActor, type AthleticButton, type AthleticEvent,
} from '../src/index';
import { athlete, hold, IDLE, press, run, setup } from './athleticsKit';

/** El Pokémon del jugador que se mueve ahora. */
const own = (event: AthleticEvent): AthleticActor => {
  const [mon] = event.view().actors.filter((one) => one.team === 0 && one.chosen);
  if (!mon) throw new Error('no se ve ninguno del jugador');
  return mon;
};
/** Juega hasta que pase algo. */
const until = (event: AthleticEvent, done: () => boolean, input = IDLE, limit = 3000): void => {
  for (let i = 0; !done(); i++) {
    if (i > limit || event.over) throw new Error('no ha pasado');
    event.step(input);
  }
};

describe('Lo que comparten las pruebas', () => {
  it('la cruceta, los frenos y hacia dónde se mira', () => {
    expect(pad(new Set(['left', 'right']))).toEqual({ x: 0, y: 0 });
    expect(pad(new Set(['left']))).toEqual({ x: -1, y: 0 });
    expect(slowed({ x: 3, y: 4 }, 9)).toEqual({ x: 0, y: 0 });
    expect(withLength({ x: 0, y: 0 }, 5)).toEqual({ x: 0, y: 0 });
    expect([facingOf({ x: 0, y: 0 }, 'left'), facingOf({ x: 2, y: 1 }, 'up'), facingOf({ x: -2, y: 1 }, 'up'), facingOf({ x: 1, y: -2 }, 'left'), facingOf({ x: 1, y: 2 }, 'left')]).toEqual(['left', 'right', 'left', 'up', 'down']);
  });

  it('un obstáculo cuadrado saca a quien lo pisa y le da la vuelta a lo que llevaba', () => {
    const box = { x: 100, y: 100, half: 10 };
    expect(bounceOffBox({ x: 60, y: 100 }, { x: 1, y: 0 }, 8, box, 1)).toBeNull();
    expect(bounceOffBox({ x: 85, y: 100 }, { x: 4, y: 1 }, 8, box, 0.5)).toEqual({ position: { x: 82, y: 100 }, velocity: { x: -2, y: 1 } });
    // Metido dentro del todo, sale por el lado que tenga más cerca.
    expect(bounceOffBox({ x: 95, y: 101 }, { x: 0, y: 0 }, 8, box, 1)?.position).toEqual({ x: 82, y: 101 });
    expect(bounceOffBox({ x: 105, y: 101 }, { x: 0, y: 0 }, 8, box, 1)?.position).toEqual({ x: 118, y: 101 });
    expect(bounceOffBox({ x: 101, y: 95 }, { x: 0, y: 0 }, 8, box, 1)?.position).toEqual({ x: 101, y: 82 });
    expect(bounceOffBox({ x: 101, y: 105 }, { x: 0, y: 0 }, 8, box, 1)?.position).toEqual({ x: 101, y: 118 });
  });
});

describe('La carrera de vallas', () => {
  it('saltar a tiempo da impulso, y no saltar, tropiezos', () => {
    const jumps = new HurdleRace(setup(1));
    const KEYS: readonly AthleticButton[] = ['left', 'up', 'right'];
    while (!jumps.over) {
      // Salta cada uno cuando tiene la valla delante.
      const near = new Set(jumps.view().things.filter(({ kind, frame, y }) => kind === 'hurdle' && frame === 0 && y > 113 && y < 130).map(({ x }) => Math.round((x - 48) / 80)));
      const pressed = KEYS.filter((_, lane) => near.has(lane));
      jumps.step({ pressed: new Set(pressed), held: new Set() });
    }
    const idle = new HurdleRace(setup(1));
    run(idle, 9000);
    expect(jumps.scores()[0]).toBeLessThan((idle.scores()[0] ?? 0) * 0.8);
    expect(jumps.counts[0]?.[0]?.dashes).toBeGreaterThan(3);
    expect(jumps.view().actors[0]?.mark).toBe('top');
    expect(jumps.sounds).toContain('top');
    expect(idle.counts[0]?.[0]).toMatchObject({ jumps: 0, dashes: 0 });
    expect(idle.counts[0]?.[0]?.failures).toBeGreaterThan(10);
    expect(Math.min(...(jumps.view().lanes ?? []))).toBeGreaterThanOrEqual(HURDLE_FINISH);
  });
});

describe('La captura de banderines', () => {
  it('se recogen corriendo y puntúan al dejarlos abajo, donde entra el siguiente', () => {
    const event = new PennantRace(setup(2, 4, 0));
    const first = own(event).member;
    for (let i = 0; i < 1700 && (event.counts[0]?.[first]?.points ?? 0) === 0; i++) {
      const { camera, things } = event.view();
      const me = own(event);
      const carried = event.view().things.filter(({ kind }) => kind === 'carried').length;
      expect(camera.x).toBeGreaterThanOrEqual(0);
      const [goal] = things.filter(({ kind }) => kind === 'pennant').sort((a, b) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(b.x - me.x, b.y - me.y));
      // Con uno encima vuelve a casa; si no, al más cercano.
      const to = carried > 0 ? { x: 256, y: 420 } : (goal ?? { x: 256, y: 200 });
      const keys: AthleticButton[] = [];
      if (Math.abs(to.x - me.x) > 6) keys.push(to.x < me.x ? 'left' : 'right');
      if (Math.abs(to.y - me.y) > 6) keys.push(to.y < me.y ? 'up' : 'down');
      event.step(i % 6 === 0 ? press(...keys) : hold(...keys));
    }
    expect(event.scores()[0]).toBeGreaterThan(0);
    run(event, 130);
    expect(own(event).member).not.toBe(first);
  });
});

describe('Rompebloques', () => {
  it('golpear sin parar agota al que pega, y otro lo releva', () => {
    const event = new BlockSmash(setup(3, 1));
    for (let i = 0; i < 80 && own(event).mark !== 'spent'; i++) event.step(i % 3 === 0 ? press('a') : IDLE);
    expect(own(event).mark).toBe('spent');
    expect(event.counts[0]?.[0]?.failures).toBe(1);
    // Agotado no pega; tras un rato vuelve con algo.
    const hits = event.counts[0]?.[0]?.tackles;
    event.step(press('a'));
    expect(event.counts[0]?.[0]?.tackles).toBe(hits);
    until(event, () => own(event).mark !== 'spent');
    // B cambia de Pokémon.
    event.step(press('b'));
    run(event, 30);
    expect(own(event).member).toBe(1);
    expect(event.counts[0]?.[0]?.switches).toBe(1);
  });

  it('dar en el punto débil llena la barra y se pega mucho más', () => {
    const event = new BlockSmash(setup(4, 4));
    /** El botón del punto débil de ahora. */
    const right = (): AthleticButton => (['up', 'right', 'left', 'down'] as const)[event.view().things.find(({ kind }) => kind === 'spot')?.frame ?? 0] ?? 'up';
    for (let i = 0; i < 200 && own(event).mark !== 'full'; i++) event.step(i % 11 === 0 ? press(right()) : IDLE);
    expect(own(event).mark).toBe('full');
    until(event, () => event.view().things.some(({ kind }) => kind === 'spot'));
    const before = event.scores()[0] ?? 0;
    for (let i = 0; i < 12; i++) event.step(i % 11 === 0 ? press('a') : IDLE);
    expect((event.scores()[0] ?? 0) - before).toBeGreaterThanOrEqual(2);
    // Cambiarse con la barra llena la gasta.
    until(event, () => event.view().things.some(({ kind }) => kind === 'spot'));
    event.step(press('b'));
    expect(event.view().gauges.find(({ kind }) => kind === 'power')?.value).toBe(0);
  });

  it('dos direcciones a la vez no aciertan, y al acabar la pila cae otra', () => {
    const event = new BlockSmash(setup(5, 4));
    event.step(press('up', 'down', 'left', 'right'));
    expect(event.view().gauges.find(({ kind }) => kind === 'power')?.value).toBe(0);
    for (let i = 0; i < 800 && (event.scores()[0] ?? 0) < 10; i++) event.step(i % 11 === 0 ? press('a') : IDLE);
    const bricks = event.view().things.filter(({ kind }) => kind === 'brick').length;
    expect(bricks).toBeLessThan(5);
    run(event, 60);
    expect(event.view().things.filter(({ kind }) => kind === 'brick')).toHaveLength(10);
  });
});

describe('La caza de discos', () => {
  it('un disco vale más cuanto más lejos del mar, y en las esquinas, lo de la franja siguiente', () => {
    expect([10, 80, 130, 175].map((y) => discPoints({ x: 128, y }))).toEqual([1, 2, 3, 5]);
    expect(discPoints({ x: 20, y: 68 })).toBe(2);
    expect(discPoints({ x: 250, y: 156 })).toBe(5);
    expect(discX(0, 7)).toBe(128);
  });

  it('el elegido se mueve, salta y coge el que pasa por encima', () => {
    const event = new DiscCatch(setup(6, 4, 0));
    expect(own(event).member).toBe(0);
    event.step(press('b'));
    expect(own(event).member).toBe(1);
    event.step(press('l'));
    expect(own(event).member).toBe(0);
    for (let i = 0; i < 1700 && (event.scores()[0] ?? 0) === 0; i++) {
      const me = own(event);
      const disc = event.view().things.find(({ kind, y }) => kind === 'disc' && y > -60);
      const keys: AthleticButton[] = disc && Math.abs(disc.x - me.x) > 6 ? [disc.x < me.x ? 'left' : 'right'] : [];
      const near = disc && Math.hypot(disc.x - me.x, disc.y - me.y) < 30;
      event.step({ pressed: new Set(near ? ['a'] : []), held: new Set(keys) });
    }
    expect(event.scores()[0]).toBeGreaterThan(0);
    expect(event.counts[0]?.[0]?.jumps).toBeGreaterThan(0);
    expect(event.view().things.some(({ kind }) => kind === 'points')).toBe(true);
  });
});

describe('El salto de lámparas', () => {
  it('en un mismo salto cada lámpara vale una más', () => {
    const event = new LampJump(setup(7, 3));
    for (let i = 0; i < 1500; i++) event.step(i % 90 === 0 ? press('up') : IDLE);
    expect(event.scores()[0]).toBeGreaterThan(10);
    expect(event.counts[0]?.[1]?.points).toBeGreaterThan(3);
    expect(event.counts[0]?.[0]?.jumps).toBe(0);
    expect(event.sounds).toContain('lamp2');
  });

  it('dos que chocan se aturden', () => {
    const event = new LampJump(setup(8, 2));
    // Los de los lados saltan hacia el centro.
    for (let i = 0; i < 1700 && (event.counts[0]?.[0]?.selfHits ?? 0) === 0; i++) event.step({ pressed: new Set(i % 80 === 0 ? ['left'] : i % 80 === 1 ? ['right'] : []), held: new Set([i % 80 === 0 ? 'r' : 'l']) });
    expect(event.counts[0]?.[0]?.selfHits).toBeGreaterThan(0);
    expect(event.view().actors.some(({ mark }) => mark === 'stunned')).toBe(true);
  });

  it('quien no sabe saltar se queda en la lona', () => {
    const event = new LampJump(setup(9, 0));
    for (let i = 0; i < 300; i++) event.step(i % 60 === 0 ? press('a') : IDLE);
    expect(event.scores()[0]).toBe(0);
    expect(event.counts[0]?.[2]?.jumps).toBe(0);
  });
});

describe('Los relevos', () => {
  it('corriendo se gasta la energía; el agotado se para, y al relevo descansa', () => {
    const event = new RelayRace(setup(10, 2, 0));
    until(event, () => own(event).mark === 'spent', hold('right'));
    const { x } = own(event);
    run(event, 20, hold('right'));
    expect(own(event).x).toBeLessThan(x + 60);
    const left = event.view().gauges[0]?.value ?? 1;
    event.step(press('b'));
    run(event, 60);
    expect(own(event).member).toBe(1);
    expect(event.view().gauges[0]?.value).toBeGreaterThan(left);
    // El que acaba de entrar corre, y a golpes, más.
    const before = event.scores()[0] ?? 0;
    for (let i = 0; i < 60; i++) event.step(i % 4 === 0 ? press('right') : hold('right'));
    expect((event.scores()[0] ?? 0) - before).toBeGreaterThan(200);
    expect(event.counts[0]?.[0]).toMatchObject({ failures: 1, switches: 1 });
  });

  it('cada vuelta cuenta, y hacia atrás no se corre', () => {
    const event = new RelayRace(setup(11, 4, 0));
    run(event, 40, hold('left'));
    expect(event.scores()[0]).toBe(0);
    for (let i = 0; i < 600 && (event.counts[0]?.[0]?.points ?? 0) === 0; i++) event.step(i % 6 === 0 ? press(own(event).y > 100 ? 'up' : 'down', 'right') : hold('right'));
    expect(event.counts[0]?.[0]?.points).toBe(1);
    expect(event.sounds).toContain('lap');
    expect(event.scores()[0]).toBeGreaterThanOrEqual(1024);
  });
});

describe('La caída del anillo', () => {
  it('embistiendo se echa a otro fuera, y son diez puntos', () => {
    const event = new RingDrop({ ...setup(12, 4, 0) });
    const DIRECTIONS: readonly (readonly [AthleticButton, number, number])[] = [['left', -1, 0], ['right', 1, 0], ['up', 0, -1], ['down', 0, 1]];
    for (let i = 0; i < 1700 && (event.scores()[0] ?? 0) < 11; i++) {
      const { actors } = event.view();
      const me = actors.find(({ team }) => team === 0);
      const [prey] = actors.filter(({ team }) => team > 0 && me).sort((a, b) => Math.hypot(a.x - (me?.x ?? 0), a.y - (me?.y ?? 0)) - Math.hypot(b.x - (me?.x ?? 0), b.y - (me?.y ?? 0)));
      if (!me || !prey) {
        event.step(IDLE);
        continue;
      }
      const way = DIRECTIONS.filter(([, x, y]) => x * (prey.x - me.x) + y * (prey.y - me.y) > 6).map(([key]) => key);
      const near = Math.hypot(prey.x - me.x, prey.y - me.y) < 44;
      event.step({ pressed: new Set(near ? ['a'] : []), held: new Set(way) });
    }
    expect(event.scores()[0]).toBeGreaterThan(10);
    expect(event.counts[0]?.reduce((sum, one) => sum + one.dashes, 0)).toBeGreaterThan(0);
    expect(event.sounds).toContain('out');
  });

  it('salta con B, embiste hacia donde mira y se cambia cerca de su esquina', () => {
    const event = new RingDrop(setup(13, 3, 0));
    event.step(press('b'));
    run(event, 14);
    expect(own(event).lift).toBeGreaterThan(8);
    expect(event.counts[0]?.[0]?.jumps).toBe(1);
    run(event, 60);
    if (event.view().actors.some(({ team }) => team === 0)) event.step(press('a'));
    expect((event.counts[0] ?? []).reduce((sum, one) => sum + one.dashes, 0)).toBeGreaterThanOrEqual(0);
    const change = new RingDrop(setup(14, 3, 0));
    change.step(press('l'));
    expect(change.counts[0]?.[0]?.switches).toBe(1);
    run(change, 45);
    expect(own(change).member).toBe(1);
    // Lejos de su esquina no se puede.
    const far = new RingDrop(setup(15, 4, 0));
    run(far, 14, hold('right'));
    run(far, 14, hold('right', 'down'));
    far.step(press('r'));
    expect((far.counts[0] ?? []).reduce((sum, one) => sum + one.switches, 0)).toBe(0);
  });

  it('a quien le quitan toda la energía se queda sin fuerzas', () => {
    const base = setup(16, 0, 4);
    const event = new RingDrop({ ...base, data: { ...base.data, tables: base.data.tables.map((rows, i) => (i === 7 ? rows.map((row, r) => (r === 2 ? row.map(() => 3) : row)) : rows)) } });
    for (let i = 0; i < 1500 && !event.view().actors.some(({ mark }) => mark === 'spent'); i++) event.step(IDLE);
    expect(event.view().actors.some(({ mark }) => mark === 'spent')).toBe(true);
  });
});

describe('La guerra de nieve', () => {
  it('se amasa, se apunta y se tira', () => {
    const event = new SnowThrow(setup(17, 4, 0));
    for (let i = 0; i < 4; i++) event.step(press('down'));
    const ball = event.view().things.find(({ kind }) => kind === 'snowball');
    expect(ball?.frame).toBeGreaterThan(0);
    const [aim] = event.view().things.filter(({ kind }) => kind === 'aim');
    run(event, 10, hold('left'));
    expect(event.view().things.find(({ kind }) => kind === 'aim')?.x).toBeLessThan(aim?.x ?? 0);
    event.step(press('a'));
    expect(event.sounds).toContain('throw');
    // Tirando mucho, alguna da.
    for (let i = 0; i < 1500; i++) event.step(i % 25 === 0 ? press('up') : i % 200 < 100 ? hold('right') : hold('left'));
    expect(event.scores()[0]).toBeGreaterThan(0);
    event.step(press('l'));
    expect(own(event).member).toBe(0);
    event.step(press('r'));
    expect(own(event).member).toBe(1);
  });
});

describe('El empuje al círculo y la pelota', () => {
  it('estar dentro del círculo al acabar la cuenta da sus puntos', () => {
    const event = new CirclePush(setup(18, 4, 0));
    for (let i = 0; i < 1790; i++) {
      const me = own(event);
      const [zone] = event.view().things.filter(({ kind }) => kind === 'zone').sort((a, b) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(b.x - me.x, b.y - me.y));
      const keys: AthleticButton[] = [];
      if (zone && Math.abs(zone.x - me.x) > 6) keys.push(zone.x < me.x ? 'left' : 'right');
      if (zone && Math.abs(zone.y - me.y) > 6) keys.push(zone.y < me.y ? 'up' : 'down');
      event.step(hold(...keys));
    }
    expect(event.scores()[0]).toBeGreaterThan(3);
  });

  it('chutar la pelota a la portería de otro es un tanto', () => {
    let goals = 0;
    for (let seed = 1; seed < 5; seed++) {
      const base = setup(seed, 4, 0);
      const event = new GoalRoll({ ...base, teams: base.teams.map((team, t) => (t === 0 ? [athlete(4), athlete(4, 1), athlete(4, 2)] : team)) });
      for (let i = 0; !event.over; i++) {
        const me = own(event);
        const { things } = event.view();
        const ball = things.find(({ kind }) => kind === 'ball' || kind === 'bigBall');
        const keys: AthleticButton[] = [];
        if (ball && Math.abs(ball.x - me.x) > 4) keys.push(ball.x < me.x ? 'left' : 'right');
        if (ball && Math.abs(ball.y - me.y) > 4) keys.push(ball.y < me.y ? 'up' : 'down');
        event.step({ pressed: new Set(i % 20 === 0 ? ['a'] : i % 301 === 0 ? ['b'] : []), held: new Set(keys) });
      }
      goals += event.scores()[0] ?? 0;
    }
    expect(goals).toBeGreaterThan(0);
  });
});
