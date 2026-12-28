import { describe, expect, it } from 'vitest';
import { DefaultPokemonFactory, roamerAllowed, SeededRandom, type BattleOutcome, type BattleState, type PlayerState, type RoamersConfig } from '../src';
import type { IDataRepositoryPort } from '../src/application/ports/driven/IDataRepositoryPort';
import { GameSession } from '../src/application/session/GameSession';
import { RoamerService } from '../src/application/world/RoamerService';
import { makePlayer, MOVES, species } from './helpers';

const CONFIG: RoamersConfig = {
  candidates: [
    { species: 'pikachu', level: 50, when: { variable: 'STARTER', is: 0 } }, { species: 'ditto', level: 50, when: { variable: 'STARTER', is: 1 } },
  ],
  encounterOdds: 1, otherSetOdds: 16, max: 1, locationSets: [['A', 'B'], ['B', 'A']],
};

/** Una partida con esa configuración (o sin errantes) y el servicio. */
const start = (roamers: RoamersConfig | undefined = CONFIG, patch: Partial<PlayerState['data']> = {}) => {
  const session = new GameSession();
  session.player = makePlayer({ x: 0, y: 0 }, 'down', [], patch);
  const data = { getGameConfig: async () => ({ roamers }), getSpecies: async (id: string) => species(id), getAllMoves: async () => MOVES } as unknown as IDataRepositoryPort;
  const service = new RoamerService(session, data, new SeededRandom(3), new DefaultPokemonFactory());
  return { session, service, out: () => (session.player?.data.roamers ?? []).filter((r) => r.active).map((r) => String(r.mon.speciesId)) };
};
/** El final de un combate en el que el errante acaba así. */
const after = (currentHp: number, kind: string | null): [BattleState, BattleOutcome | null] =>
  [{ sides: { opponent: { party: [{ currentHp, status: 'none' }] } } } as unknown as BattleState, kind ? { kind } as unknown as BattleOutcome : null];

describe('poner a un Pokémon a vagar', () => {
  it('la condición mira una variable: que valga algo o que no lo valga', () => {
    const mon = { species: 'latios', level: 40 };
    expect(roamerAllowed(mon, () => 9)).toBe(true);
    expect([0, 1].map((v) => roamerAllowed({ ...mon, when: { variable: 'X', is: 0 } }, () => v))).toEqual([true, false]);
    expect([0, 1].map((v) => roamerAllowed({ ...mon, when: { variable: 'X', not: 0 } }, () => v))).toEqual([false, true]);
  });

  it('sin filtro sale siempre, en una de las rutas', async () => {
    const { service, session, out } = start();
    expect(await service.release({ species: 'snorlax', level: 30 })).toBe(true);
    expect(out()).toEqual(['snorlax']);
    expect(session.player?.data.roamers?.[0]?.mon.level).toBe(30);
    expect(['A', 'B']).toContain(session.roamerLocations[0]);
  });

  it('el filtro recibe la partida y decide', async () => {
    const { service, out } = start(CONFIG, { money: 10 });
    expect(await service.release({ species: 'snorlax', level: 30 }, (p) => p.data.money > 10)).toBe(false);
    expect(out()).toEqual([]);
    expect(await service.release({ species: 'snorlax', level: 30 }, (p) => p.data.money === 10)).toBe(true);
  });

  it('no caben más de los que admite el juego, y un hueco libre se aprovecha', async () => {
    const { service, session, out } = start();
    await service.release({ species: 'pikachu', level: 50 });
    expect(await service.release({ species: 'ditto', level: 50 })).toBe(false);
    session.roamerBattle = 0;
    service.afterBattle(...after(0, 'win'));
    expect(out()).toEqual([]);
    expect(await service.release({ species: 'ditto', level: 50 })).toBe(true);
    expect(out()).toEqual(['ditto']);
  });

  it('el juego suelta al que le toca según su variable', async () => {
    for (const [value, mon] of [[0, ['pikachu']], [1, ['ditto']], [2, []]] as const) {
      const { service, out } = start();
      await service.init((variable) => (variable === 'STARTER' ? value : -1));
      expect(out()).toEqual(mon);
    }
  });

  it('en un juego sin errantes no pasa nada', async () => {
    const { session, out } = start();
    const none = new RoamerService(session, { getGameConfig: async () => ({}) } as unknown as IDataRepositoryPort, new SeededRandom(1), new DefaultPokemonFactory());
    await none.init(() => 0);
    await none.onMapChanged('A', 'warp');
    expect(await none.release({ species: 'pikachu', level: 50 })).toBe(false);
    expect([await none.tryEncounter('A', null), await none.nearby('A'), out()]).toEqual([null, null, []]);
  });
});

describe('encontrarlo', () => {
  it('solo en su ruta, y el Repelente lo espanta si es de menos nivel', async () => {
    const { service, session } = start();
    await service.release({ species: 'pikachu', level: 50 });
    session.roamerLocations[0] = 'A';
    expect([await service.tryEncounter('B', null), await service.nearby('B'), await service.tryEncounter('A', 60)]).toEqual([null, null, null]);
    expect((await service.nearby('A'))?.index).toBe(0);
    expect((await service.tryEncounter('A', 50))?.speciesId).toBe('pikachu');
    expect(session.roamerBattle).toBe(0);
  });

  it('cambia de ruta al cambiar de mapa', async () => {
    const { service, session } = start();
    await service.release({ species: 'pikachu', level: 50 });
    session.roamerLocations[0] = 'A';
    await service.onMapChanged('X', 'warp');
    expect(session.roamerLocations[0]).toBe('B');
    await service.onMapChanged('Y', 'connection');
    expect(session.roamerHistory).toEqual(['Y', 'X']);
    expect(session.roamerLocations[0]).toBe('A');
  });

  it('tras huir guarda sus PS; atrapado, se acaba', async () => {
    const { service, session, out } = start();
    service.afterBattle(...after(1, null));
    await service.release({ species: 'pikachu', level: 50 });
    session.roamerBattle = 0;
    service.afterBattle(...after(12, 'fled'));
    expect(session.player?.data.roamers?.[0]?.mon.currentHp).toBe(12);
    session.roamerBattle = 0;
    service.afterBattle(...after(5, 'caught'));
    expect(out()).toEqual([]);
    session.roamerBattle = 7;
    service.afterBattle(...after(5, null));
    expect(session.roamerBattle).toBeNull();
  });
});
