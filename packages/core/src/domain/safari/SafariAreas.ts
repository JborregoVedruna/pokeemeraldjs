/** La Zona Safari que se monta a gusto del jugador (safari_zone.c, safari_zone_encounters.c y safari_zone_placement.c): sus zonas, los objetos que se ponen en ellas y los Pokémon que atraen. */
import type { SpeciesId } from '../pokemon/Species';
import type { Direction } from '../world/Direction';
import type { MapBlocks } from '../world/MapBlocks';
import type { MapMachine } from '../world/MapMachines';
import type { EncounterTable } from '../world/WorldMap';

/** A qué Pokémon atrae un objeto: a ninguno, o a los de una de las cuatro clases. */
export type AreaObjectType = 0 | 1 | 2 | 3 | 4;
/** Cuántas clases hay. */
const TYPES = 4;

/** El dibujo de un objeto: su lámina, dónde cae respecto al centro de lo que ocupa y, si se mueve, cuánto dura cada dibujo. */
export interface AreaObjectLook {
  readonly image: string;
  readonly width: number;
  readonly height: number;
  readonly x: number;
  readonly y: number;
  readonly drawings: number;
  readonly ticks: number;
}

/** Un objeto que se puede poner. */
export interface AreaObjectKind {
  /** Las casillas que ocupa a lo ancho y a lo largo. */
  readonly width: number;
  readonly height: number;
  /** Va en el agua. */
  readonly water: boolean;
  readonly type: AreaObjectType;
  /** Cómo se ve; si el segundo está, es el de la protagonista. */
  readonly looks: readonly [AreaObjectLook, AreaObjectLook?];
}

/** Un Pokémon que solo sale si la zona tiene bastantes objetos de una o dos clases. */
export interface AreaBonus {
  readonly needs: readonly { readonly type: AreaObjectType; readonly level: number }[];
  /** La especie y el nivel, por hora: mañana, día y noche. */
  readonly mons: readonly (readonly [species: string, level: number])[];
}

/** Los Pokémon de una zona con uno de los métodos. */
export interface AreaWild {
  readonly method: EncounterTable['method'];
  readonly rate: number;
  /** Los diez de siempre, por hora. */
  readonly usual: readonly (readonly (readonly [species: string, level: number])[])[];
  readonly bonus: readonly AreaBonus[];
}

/** Por qué llama el guarda: la segunda prueba, el primer lote de objetos, otro, el último, todos a la vez o Pokémon nuevos. */
export type AreaCall = 'test' | 'first' | 'more' | 'last' | 'all' | 'news';

/** Las reglas de la zona, que llegan en `GameConfig.safari.areas`. */
export interface SafariAreasConfig {
  /** El mapa donde está. */
  readonly map: string;
  /** Cuántas zonas distintas hay. */
  readonly kinds: number;
  /** Los conjuntos de zonas con los que se puede empezar. */
  readonly starts: readonly (readonly number[])[];
  /** Cuántos objetos caben en una zona. */
  readonly most: number;
  readonly objects: readonly AreaObjectKind[];
  /** Los lotes de objetos, y en qué orden los recibe el jugador según la última cifra de su número. */
  readonly lots: readonly (readonly number[])[];
  readonly order: readonly (readonly number[])[];
  /** Lo que vale un objeto según los días que lleve la zona puesta: por clase, hasta qué decena llega cada escalón. */
  readonly growth: readonly (readonly number[])[];
  /** Cuántos minutos de juego se espera entre las llamadas del guarda. */
  readonly waitMinutes: number;
  /** La zona del mapa de la región en la que se capturan sus Pokémon, y cuál pide cada prueba del guarda. */
  readonly section: string;
  readonly tests: readonly string[];
  /** La variable que dice por dónde va la historia con el guarda, y la bandera que pide cada llamada suya. */
  readonly story: string;
  readonly calls: Readonly<Record<AreaCall, string>>;
  /** La bandera que se pone si se han cambiado las zonas. */
  readonly changed: string;
  /** Los guiones de poner y de quitar un objeto. */
  readonly scripts: { readonly place: string; readonly remove: string };
}

/** Un objeto puesto: cuál es y la casilla de abajo a la izquierda de las que ocupa, dentro de su zona. */
export interface PlacedAreaObject {
  readonly id: number;
  readonly x: number;
  readonly y: number;
}

/** Lo que se guarda en la partida. */
export interface SafariAreasState {
  /** Qué zona hay en cada hueco, y lo que tiene puesto. */
  readonly areas: readonly { readonly area: number; readonly objects: readonly PlacedAreaObject[] }[];
  /** Los días que lleva puesta cada zona, por su número. */
  readonly days: readonly number[];
  /** Los días que han pasado mientras se estaba dentro: se suman al salir. */
  readonly waiting: number;
  /** Cuántos lotes de objetos se tienen. */
  readonly lots: number;
  /** Los minutos de juego que había al recibir el último, para la siguiente llamada. */
  readonly since: number;
  /** Las zonas con Pokémon nuevos de los que el guarda aún no ha avisado. */
  readonly news: readonly number[];
}

/** Las horas con encuentros propios: por la tarde salen los del día. */
const HOURS = [['morning', 0], ['day', 1], ['evening', 1], ['night', 2]] as const;
/** Lo más que se cuentan los días de una zona, y lo que puede valer una clase de objetos (un byte). */
const BYTE = 255;

/** SafariZone_ResetAreaSetToDefaultSet: una zona nueva con el conjunto número `pick`. */
export const newSafariAreas = (config: SafariAreasConfig, pick: number): SafariAreasState => ({
  areas: (config.starts[pick % config.starts.length] ?? []).map((area) => ({ area, objects: [] })), days: Array.from({ length: config.kinds }, () => 0), waiting: 0, lots: 0, since: 0, news: [],
});

/** SafariZone_InitAreaInSet: pone otra zona en un hueco, sin objetos. */
export const withArea = (state: SafariAreasState, spot: number, area: number): SafariAreasState => ({ ...state, areas: state.areas.map((a, i) => (i === spot ? { area, objects: [] } : a)) });

/** SafariZone_SwapAreasInSet: dos zonas cambian de sitio con sus objetos. */
export const swapAreas = (state: SafariAreasState, a: number, b: number): SafariAreasState => ({ ...state, areas: state.areas.map((one, i, all) => (i === a ? all[b] ?? one : i === b ? all[a] ?? one : one)) });

/** SafariZone_AddObjectToArea. */
export const withObject = (state: SafariAreasState, spot: number, object: PlacedAreaObject): SafariAreasState => ({ ...state, areas: state.areas.map((a, i) => (i === spot ? { ...a, objects: [...a.objects, object] } : a)) });

/** SafariZone_RemoveObjectFromArea. */
export const withoutObject = (state: SafariAreasState, spot: number, index: number): SafariAreasState => ({ ...state, areas: state.areas.map((a, i) => (i === spot ? { ...a, objects: a.objects.filter((_, n) => n !== index) } : a)) });

/** SafariDecoration_CreateObjectList: los objetos que se tienen, en su orden. */
export const ownedObjects = (config: SafariAreasConfig, trainerId: number, lots: number): number[] =>
  (config.order[trainerId % config.order.length] ?? []).slice(0, lots).flatMap((lot) => config.lots[lot] ?? []).sort((a, b) => a - b);

/** Las casillas que ocupa un objeto dentro de su zona. */
export const objectCells = (config: SafariAreasConfig, { id, x, y }: PlacedAreaObject): (readonly [x: number, y: number])[] => {
  const { width = 1, height = 1 } = config.objects[id] ?? {};
  return Array.from({ length: width * height }, (_, i) => [x + (i % width), y - Math.floor(i / width)] as const);
};

/** El objeto que hay en una casilla de una zona (su puesto en la lista); -1, ninguno. */
export const objectAt = (config: SafariAreasConfig, objects: readonly PlacedAreaObject[], x: number, y: number): number => objects.findIndex((object) => objectCells(config, object).some(([cx, cy]) => cx === x && cy === y));

/** getObjectLevelBoost: lo que vale cada objeto de una clase con los días que lleva la zona. */
const worthOf = (growth: readonly number[], days: number): number => {
  const tens = Math.floor(days / 10);
  const step = growth.findIndex((limit) => tens < limit);
  return step >= 0 ? step + 1 : tens < 25 ? 6 : 7;
};

/** SafariZoneAreaSet_GetObjectsInArea: lo que atraen los objetos de una zona a cada clase. */
export const objectLevels = (config: SafariAreasConfig, objects: readonly PlacedAreaObject[], days: number): number[] => {
  const levels = Array.from({ length: TYPES }, () => 0);
  for (const { id } of objects) {
    const type = config.objects[id]?.type ?? 0;
    if (type > 0) levels[type - 1] = Math.min(BYTE, (levels[type - 1] ?? 0) + worthOf(config.growth[type - 1] ?? [], days));
  }
  return levels;
};

/** Cuántos objetos de cada clase hay; al final, los que no atraen a nadie. */
export const objectCounts = (config: SafariAreasConfig, objects: readonly PlacedAreaObject[]): number[] => {
  const counts = Array.from({ length: TYPES + 1 }, () => 0);
  for (const { id } of objects) {
    const at = ((config.objects[id]?.type ?? 0) + TYPES) % (TYPES + 1);
    counts[at] = (counts[at] ?? 0) + 1;
  }
  return counts;
};

/** SafariZoneAreaSet_LoadAreaEncounters: los Pokémon de una zona ahora. Los que atraen los objetos ocupan los primeros puestos. */
export const areaEncounters = (config: SafariAreasConfig, wild: readonly AreaWild[], objects: readonly PlacedAreaObject[], days: number): EncounterTable[] => {
  const levels = objectLevels(config, objects, days);
  return wild.flatMap(({ method, rate, usual, bonus }) => {
    const drawn = bonus.filter(({ needs }) => needs.every(({ type, level }) => type === 0 || (levels[type - 1] ?? 0) >= level));
    return HOURS.map(([time, hour]): EncounterTable => {
      const base = usual[hour] ?? [];
      const mons = [...drawn.slice(0, base.length).flatMap(({ mons: byHour }) => (byHour[hour] ? [byHour[hour]] : []))];
      // Todos los puestos salen por igual.
      return { method, rate, time, slots: base.map((mon, i) => mons[i] ?? mon).map(([species, level]) => ({ speciesId: species as SpeciesId, minLevel: level, maxLevel: level, weight: 1 })) };
    });
  });
};

/** SaveData_SafariZone_CheckAreasWithUpdatedEncounters: pasan unos días; suben las zonas puestas y se apuntan las que tienen Pokémon nuevos. */
export const passDays = (config: SafariAreasConfig, wild: readonly (readonly AreaWild[])[], state: SafariAreasState, days: number): SafariAreasState => {
  // Sin objetos que poner, las zonas no maduran.
  if (state.lots === 0 || days <= 0) return state;
  const here = new Set(state.areas.map(({ area }) => area));
  const next = { ...state, days: state.days.map((n, area) => (here.has(area) ? Math.min(BYTE, n + days) : n)) };
  /** Lo que sale en un hueco. */
  const seen = (which: SafariAreasState, spot: number): string => {
    const { area = 0, objects = [] } = which.areas[spot] ?? {};
    return JSON.stringify(areaEncounters(config, wild[area] ?? [], objects, which.days[area] ?? 0));
  };
  const news = [...new Set(state.areas.flatMap(({ area }, spot) => (seen(state, spot) === seen(next, spot) ? [] : [area])))];
  return { ...next, news };
};

/** Los puntos de la historia con el guarda en los que puede llamar: esperando la segunda prueba, y ya de dueño. */
const STORY = { waiting: 3, owner: 6 } as const;
/** Todos los lotes, y los minutos a partir de los que el contador de la consola se queda quieto. */
const [ALL_LOTS, FROZEN] = [4, 59_999] as const;

/** GearPhoneRingManager_CheckSafariCalls: la llamada del guarda que toca, por dónde va la historia y lo que se ha esperado. */
export const areaCallDue = (config: SafariAreasConfig, state: SafariAreasState, story: number, minutes: number, national: boolean): AreaCall | null => {
  if (story < STORY.waiting || state.lots >= ALL_LOTS) return null;
  const waited = minutes - state.since >= config.waitMinutes;
  if (!waited && minutes < FROZEN) return null;
  if (story === STORY.waiting) return 'test';
  // Lo de los objetos es para el dueño, y con la Pokédex Nacional.
  if (story < STORY.owner || !national) return null;
  const last = state.lots === ALL_LOTS - 1;
  // Con el contador parado ya no se puede esperar: lo que falte llega de una vez.
  if (!waited) return last ? 'last' : 'all';
  return state.lots === 0 ? 'first' : last ? 'last' : 'more';
};

/** SafariZone_IncObjectUnlockLevel: unos lotes de objetos más. */
export const withLots = (state: SafariAreasState, lots: number, minutes: number): SafariAreasState => ({ ...state, lots: Math.min(ALL_LOTS, state.lots + lots), since: minutes });

/** ¿Se puede poner algo en esa casilla, y a qué altura? */
export type AreaGround = (x: number, y: number) => string;

/** La altura de una casilla de una zona en la que se puede poner algo (en tierra o en el agua) y que está libre; si no, vacío. */
export const areaGround = (config: SafariAreasConfig, blocks: MapBlocks, state: SafariAreasState, spot: number, water: boolean): AreaGround => {
  const { area = 0, objects = [] } = state.areas[spot] ?? {};
  const { size } = blocks;
  return (x, y) => {
    if (x < 0 || y < 0 || x >= size || y >= size || objectAt(config, objects, x, y) >= 0) return '';
    const mark = blocks.blocks[area]?.ground[y * size + x] ?? '.';
    // Mayúscula, agua; minúscula, tierra.
    return mark !== '.' && (mark === mark.toUpperCase()) === water ? mark : '';
  };
};

/**
 * Dónde cae un objeto de ese tamaño puesto delante del jugador (SafariZone_FindSpotFor*): la casilla de abajo a la izquierda, o `null` si no cabe. A lo
 * ancho se prueba primero hacia la derecha, y a lo largo, hacia arriba. `ground` dice dónde se puede y a qué altura.
 */
export const objectSpot = (ground: AreaGround, from: { readonly x: number; readonly y: number }, facing: Direction, width: number, height: number): { readonly x: number; readonly y: number } | null => {
  const upright = facing === 'up' || facing === 'down';
  const [dx, dy] = [facing === 'right' ? 1 : facing === 'left' ? -1 : 0, facing === 'down' ? 1 : facing === 'up' ? -1 : 0];
  const front = ground(from.x + dx, from.y + dy);
  // Ni donde no se puede, ni a otra altura que la del jugador (la de su casilla no se sabe si ahí no se puede poner nada).
  const own = ground(from.x, from.y);
  if (!front || (own && own !== front)) return null;
  /** ¿Cabe entero, todo a la misma altura, con esa esquina? */
  const fits = (x: number, y: number): boolean => Array.from({ length: width * height }, (_, i) => ground(x + (i % width), y - Math.floor(i / width))).every((mark) => mark === front);
  // Hacia delante no hay elección: lo primero toca al jugador. De lado, dos sitios posibles si ocupa dos casillas.
  const spots = upright
    ? (width === 1 ? [0] : [0, -1]).map((slide) => ({ x: from.x + slide, y: facing === 'up' ? from.y - 1 : from.y + height }))
    : (height === 1 ? [0] : [0, 1]).map((slide) => ({ x: facing === 'left' ? from.x - width : from.x + 1, y: from.y + slide }));
  return spots.find(({ x, y }) => fits(x, y)) ?? null;
};

/** Los objetos puestos, para dibujarlos y cerrar sus casillas como lo demás que hay suelto por el mapa. */
export const areaMachines = (config: SafariAreasConfig, blocks: MapBlocks, state: SafariAreasState, female: boolean, tileSize: number): MapMachine[] =>
  state.areas.flatMap(({ objects }, spot) => {
    const corner = blocks.spots[spot];
    return corner ? objects.flatMap((object): MapMachine[] => {
      const kind = config.objects[object.id];
      const look = kind && ((female ? kind.looks[1] : undefined) ?? kind.looks[0]);
      if (!kind || !look) return [];
      // El centro de lo que ocupa.
      const [cx, cy] = [(corner.x + object.x + kind.width / 2) * tileSize, (corner.y + object.y + 1 - kind.height / 2) * tileSize];
      return [{
        variable: '', image: look.image, width: look.width, height: look.height, foot: -look.y + (kind.height * tileSize) / 2 - 1, places: [{
          x: cx + look.x, y: cy + look.y, clip: { drawings: Array.from({ length: look.drawings }, (_, i) => i), ticks: look.ticks },
          closes: objectCells(config, object).map(([x, y]) => [corner.x + x, corner.y + y] as const),
        }],
      }];
    }) : [];
  });
