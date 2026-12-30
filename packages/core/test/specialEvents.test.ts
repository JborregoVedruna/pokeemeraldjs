import { describe, expect, it } from 'vitest';
import { EMPTY_GAME_CONFIG, eventDone, MapId, ScriptEngine, startEvents, waitingEvent, WorldMap, type EncounterTable, type PlayerState, type ScriptData, type SpecialEvent } from '../src/index';
import { playerAt } from './playerAt';

const events: readonly SpecialEvent[] = [
  { id: 'feria', name: 'event.feria', flags: ['FERIA', 'GLOBOS'], doneFlags: ['FERIA_VISTA'] },
  { id: 'pase', name: 'event.pase', script: 'Da_Pase', doneFlags: ['PASE_DADO'], doneItems: ['pase'] },
  { id: 'rumor', name: 'event.rumor', script: 'Cuenta_Rumor' },
];
const config = { ...EMPTY_GAME_CONFIG, specialEvents: events };
const player = playerAt(MapId('Pueblo'));
const all = new Set(events.map((e) => e.id));
/** El jugador, con ese objeto en la mochila. */
const carrying = (item: string): PlayerState => player.with({ inventory: { ...player.data.inventory, items: [{ itemId: item, quantity: 1 }] } as never });

describe('los eventos especiales', () => {
  it('ya han pasado con alguna de sus flags o de sus objetos; sin nada que mirar, se repiten', () => {
    const [, pass, rumour] = events as [SpecialEvent, SpecialEvent, SpecialEvent];
    expect([eventDone(pass, player), eventDone(pass, player.setFlag('PASE_DADO')), eventDone(pass, carrying('pase'))]).toEqual([false, true, true]);
    expect(eventDone(rumour, player.setFlag('PASE_DADO'))).toBe(false);
  });

  it('se entrega el primero encendido que quede por pasar', () => {
    expect(waitingEvent(config, player, all)).toBe('Da_Pase');
    expect(waitingEvent(config, player.setFlag('PASE_DADO'), all)).toBe('Cuenta_Rumor');
    // Apagados, o en un juego que no trae ninguno, no hay nada.
    expect([waitingEvent(config, player, new Set()), waitingEvent(config, player, new Set(['feria'])), waitingEvent(EMPTY_GAME_CONFIG, player, all)]).toEqual([null, null, null]);
  });

  it('las flags se ponen con el evento encendido, hasta que pasa', () => {
    const started = startEvents(config, player, new Set(['feria']));
    expect([started.hasFlag('FERIA'), started.hasFlag('GLOBOS')]).toEqual([true, true]);
    // Con todo puesto ya, es el mismo jugador.
    expect(startEvents(config, started, new Set(['feria']))).toBe(started);
    expect(startEvents(config, player, new Set())).toBe(player);
    const seen = player.setFlag('FERIA_VISTA');
    expect(startEvents(config, seen, all)).toBe(seen);
  });
});

describe('las órdenes de guion de los eventos', () => {
  const data = {
    labels: {
      Repartidor: { kind: 'script', commands: [{ op: 'specialvar', args: ['VAR_HAY', 'Hay'] }, { op: 'trywondercardscript', args: [] }, { op: 'setvar', args: ['VAR_GRACIAS', 1] }, { op: 'end', args: [] }] },
      Da_Pase: { kind: 'script', commands: [{ op: 'setvar', args: ['VAR_DADO', 1] }, { op: 'return', args: [] }] },
      Huevo: {
        kind: 'script', commands: [
          { op: 'setmonmove', args: [1, 2, 'MOVE_SURF'] }, { op: 'setmonmetlocation', args: ['VAR_HUECO', 'METLOC_X'] }, { op: 'setmodernfatefulencounter', args: ['VAR_HUECO'] },
          { op: 'checkmodernfatefulencounter', args: [2] }, { op: 'end', args: [] },
        ],
      },
    },
    mapScripts: {}, multichoices: {}, constants: {}, stdScripts: {}, textGroups: {},
  } as unknown as ScriptData;
  const engine = new ScriptEngine(data, { ...EMPTY_GAME_CONFIG, specials: { ...EMPTY_GAME_CONFIG.specials, actions: { Hay: 'special_event.waiting' } } });

  it('trywondercardscript corre el guion del evento y vuelve; sin evento, sigue el del repartidor', () => {
    const run = (gift: string | null): (number | undefined)[] => {
      const { player: after } = engine.next(engine.start('Repartidor'), { player, speciesName: String, eventGift: () => gift });
      return ['VAR_HAY', 'VAR_DADO', 'VAR_GRACIAS'].map((name) => after.getVar(name));
    };
    expect([run('Da_Pase'), run(null)]).toEqual([[1, 1, 1], [0, 0, 1]]);
    // Un anfitrión que no sabe de eventos es como no tener ninguno.
    expect(engine.next(engine.start('Repartidor'), { player, speciesName: String }).player.getVar('VAR_HAY')).toBe(0);
  });

  it('camefrom apunta un número si se viene de ese mapa, y si no lo deja como estaba', () => {
    const asked = new ScriptEngine({ ...data, labels: { ...data.labels, Muelle: { kind: 'script', commands: [{ op: 'camefrom', args: ['VAR_DE', 'Barco', 330] }, { op: 'end', args: [] }] } } }, EMPTY_GAME_CONFIG);
    const from = (map: string | null): number => asked.next(asked.start('Muelle'), { player, speciesName: String, cameFrom: map }).player.getVar('VAR_DE');
    expect([from('Barco'), from('Ciudad'), from(null)]).toEqual([330, 0, 0]);
  });

  it('las órdenes sueltas sobre un Pokémon del equipo', () => {
    let step = engine.next(engine.start('Huevo'), { player: player.setVar('VAR_HUECO', 3), speciesName: String });
    const orders: unknown[] = [];
    while (step.effect?.kind === 'mon_order') {
      orders.push([step.effect.name, step.effect.resultVar, ...step.effect.args]);
      step = engine.next(step.run, { player: step.player, speciesName: String });
    }
    expect(orders).toEqual([['set_move', null, 1, 2, 'MOVE_SURF'], ['set_met', null, 3, 'METLOC_X'], ['set_fateful', null, 3], ['fateful', 'VAR_RESULT', 2]]);
  });
});

describe('un mapa con varias tablas de encuentros', () => {
  const table = (species: string): EncounterTable => ({ method: 'land', rate: 7, slots: [{ speciesId: species, minLevel: 1, maxLevel: 1, weight: 1 }] }) as unknown as EncounterTable;
  const map = new WorldMap({ id: MapId('Cueva'), width: 0, height: 0, tiles: [], warps: [], encounters: [table('zubat')], encounterSets: { variable: 'VAR_CUEVA', tables: [[table('mareep')], [table('pineco')]] } } as never);

  it('vale la que dice su variable, y la de siempre con 0 o con un número que no tiene', () => {
    const species = (value: number): string => String(map.withEncounterSet(() => value).encounterTable('land')?.slots[0]?.speciesId);
    expect([0, 1, 2, 3].map(species)).toEqual(['zubat', 'mareep', 'pineco', 'zubat']);
    // Uno normal se queda como está.
    const plain = new WorldMap({ id: MapId('Bosque'), width: 0, height: 0, tiles: [], warps: [], encounters: [] } as never);
    expect(plain.withEncounterSet(() => 1)).toBe(plain);
  });
});
