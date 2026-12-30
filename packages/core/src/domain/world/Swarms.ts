import type { PlayerState } from '../player/PlayerState';
import { withBroadcast } from '../radio/Radio';
import type { EncounterTable } from './WorldMap';

/** Un sitio donde puede haber una aparición masiva: el mapa, cómo se encuentran (en la hierba, en el agua o pescando), su zona y la especie. */
export interface SwarmPlace {
  readonly mapId: string;
  readonly method: 'land' | 'water' | 'fishing';
  readonly section: string;
  readonly species: string;
}

/** Las apariciones masivas: la bandera con la que empiezan, la variable con el sitio de hoy y los sitios. */
export interface SwarmsConfig {
  readonly flag: string;
  readonly variable: string;
  readonly places: readonly SwarmPlace[];
}

/** Con qué nombre van sus especies en las tablas (`EncounterTable.broadcasts`). */
export const SWARM = 'swarm';

/** Dónde hay hoy una aparición masiva (GetSwarmInfoFromRand), si ya han empezado. */
export const todaysSwarm = (swarms: SwarmsConfig | undefined, player: Pick<PlayerState, 'hasFlag' | 'getVar'>): SwarmPlace | null =>
  (swarms && player.hasFlag(swarms.flag) ? swarms.places[player.getVar(swarms.variable) % swarms.places.length] ?? null : null);

/** La tabla de un mapa, con los de la aparición masiva si es la suya (EncSlots_Update_LandSwarm, …SurfingSwarm y …FishingSwarm). */
export const withSwarm = (table: EncounterTable | undefined, mapId: string, swarm: SwarmPlace | null | undefined): EncounterTable | undefined =>
  (table && swarm?.mapId === mapId && table.method.startsWith(swarm.method) ? withBroadcast(table, SWARM) : table);
