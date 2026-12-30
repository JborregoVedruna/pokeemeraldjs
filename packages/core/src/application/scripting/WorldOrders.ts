import type { GameConfig } from '../../domain/config/GameConfig';
import { ItemId } from '../../domain/items/Item';
import { randomItem, randomSpecies } from '../../domain/pokemon/RandomPools';
import type { Species } from '../../domain/pokemon/Species';
import { addPcItem } from '../../domain/storage/PokemonStorage';
import type { ActiveOutbreak } from '../../domain/tv/TvNews';
import type { Trainer } from '../../domain/trainer/Trainer';
import { TIMES_OF_DAY, timeOfDay } from '../../domain/world/TimeOfDay';
import type { IDataRepositoryPort } from '../ports/driven/IDataRepositoryPort';
import type { IRandomPort } from '../ports/driven/IRandomPort';
import type { GameSession } from '../session/GameSession';

/** Lo que contesta una orden: qué deja en las variables y en los textos. */
export interface WorldAnswer {
  readonly vars?: Readonly<Record<string, number>>;
  readonly strVars?: Readonly<Record<number, string>>;
}

/** Lo que estas órdenes le piden a quien ejecuta los guiones. */
export interface WorldOrdersHost {
  config(): Promise<GameConfig>;
  /** La hora del dispositivo. */
  now(): Date;
  /** El número de una constante, o `undefined`. */
  constant(name: string): number | undefined;
  trainer(id: string): Promise<Trainer | null>;
  /** El id del mapa de una constante `MAP_X`, o `null`. */
  mapId(constant: string): Promise<string | null>;
  /** Dónde está un personaje ahora, y dónde pone el mapa que sale. */
  whereIs(target: number | string): { readonly x: number; readonly y: number } | null;
  whereStarts(target: number | string): { readonly x: number; readonly y: number } | null;
  /** ¿Hay alguien en esa casilla, aunque sea el jugador? */
  occupied(x: number, y: number): boolean;
  stopDowsing(): Promise<void>;
  /** La vista previa del sitio donde se está, esos fotogramas. */
  preview(frames: number): Promise<void>;
  save(): Promise<void>;
  /** La bolsa ha cambiado. */
  bagChanged(id: string): void;
}

/** Lo que se puede preguntar de una aparición masiva (enum MassOutbreakData). */
const OUTBREAK_DATA = ['SPECIES', 'MOVE1', 'MOVE2', 'MOVE3', 'MOVE4', 'LEVEL', 'PROBABILITY', 'DAYS_LEFT', 'MAP'] as const;

/** `SPECIES_ABRA` → `abra`. */
const idOf = (constant: unknown, prefix: string): string => String(constant).replace(prefix, '').toLowerCase();

/**
 * Órdenes de guion de expansion sobre el mundo que no usa ningún juego del original: la hora, el azar, dónde está cada uno, el PC de
 * objetos, los nombres de los entrenadores y las apariciones masivas.
 */
export class WorldOrders {
  constructor(
    private readonly session: GameSession,
    private readonly repository: IDataRepositoryPort,
    private readonly random: IRandomPort,
    private readonly host: WorldOrdersHost,
  ) {}

  /** Hace una de las órdenes. `null`, no es ninguna. `silent`: el mapa aún no se ve, así que no se enseña nada. */
  async run(name: string, args: readonly (number | string)[], silent = false): Promise<WorldAnswer | null> {
    const [first = 0, second = 0, third = 0, fourth = 0] = args;
    const num = (arg: number | string): number => (typeof arg === 'number' ? arg : this.host.constant(arg) ?? 0);
    const answer = (value: number | boolean): WorldAnswer => ({ vars: { VAR_RESULT: Number(value) } });
    switch (name) {
      case 'time': {
        const now = this.host.now();
        return { vars: { VAR_0x8000: now.getHours(), VAR_0x8001: now.getMinutes(), VAR_0x8002: now.getSeconds() } };
      }
      case 'time_of_day': return { vars: { VAR_0x8000: TIMES_OF_DAY.indexOf(timeOfDay(this.host.now().getHours(), (await this.host.config()).timesOfDay)) } };
      case 'random_element': return answer(num(args[this.random.nextInt(Math.max(1, args.length))] ?? 0));
      case 'random_percentage': return answer(this.random.nextInt(100) < num(first));
      case 'random_species': return { vars: { [String(first)]: await this.anySpecies(num(second), num(third), num(fourth)) } };
      case 'random_item': return { vars: { [String(first)]: await this.anyItem(num(second)) } };
      case 'pc_item': return answer(await this.toPc(idOf(first, 'ITEM_'), num(second)));
      case 'remove_all': return answer(await this.dropAll(idOf(first, 'ITEM_')));
      case 'trainer_name': return { strVars: { [num(first)]: (await this.host.trainer(String(second)))?.name ?? '' } };
      case 'trainer_class': return { strVars: { [num(first)]: (await this.host.trainer(String(second)))?.trainerClass ?? '' } };
      case 'template_xy':
      case 'current_xy': {
        const at = name === 'template_xy' ? this.host.whereStarts(first) : this.host.whereIs(first);
        return at ? { vars: { [String(second)]: at.x, [String(third)]: at.y } } : {};
      }
      case 'object_at': return { vars: { [String(third)]: Number(this.host.occupied(num(first), num(second))) } };
      case 'stop_dowsing': await this.host.stopDowsing(); return {};
      case 'map_preview': if (!silent) await this.host.preview(num(first)); return {};
      case 'save': if (!silent) await this.host.save(); return {};
      default: return name.startsWith('outbreak_') ? this.outbreakOrder(name, args) : null;
    }
  }

  /** getrandomspecies: el número de la que sale; 0, ninguna vale o no hay esas reglas. `total` y `margin`, -1 sin decir. */
  private async anySpecies(index: number, total: number, margin: number): Promise<number> {
    const config = await this.host.config();
    const option = config.randomSpecies?.[index];
    if (!option) return 0;
    const fused = new Set((config.formItems?.fusions ?? []).flatMap((rule) => [rule.first, rule.second, rule.into]));
    const all = await this.repository.getAllSpecies() as unknown as ReadonlyMap<string, Species>;
    const found = randomSpecies(all, option, (n) => this.random.nextInt(n), { around: total < 0 || margin < 0 ? null : { total, margin }, fused });
    return found ? this.host.constant(`SPECIES_${String(found.id).toUpperCase()}`) ?? found.nationalDex : 0;
  }

  /** getrandomitem: el número del que sale; 0, ninguno. */
  private async anyItem(index: number): Promise<number> {
    const option = (await this.host.config()).randomItems?.[index];
    const found = option && randomItem(await this.repository.getAllItems() as never, option, (n) => this.random.nextInt(n));
    return found ? this.host.constant(`ITEM_${String(found.id).toUpperCase()}`) ?? 0 : 0;
  }

  /** AddPCItem: lo deja en el PC de objetos, sin pasar por la bolsa. */
  private async toPc(id: string, quantity: number): Promise<boolean> {
    const item = await this.repository.getItem(ItemId(id)).catch(() => null);
    const added = item && addPcItem(this.session.requirePlayer(), item.id, quantity);
    if (!added?.ok) return false;
    this.session.player = added.value;
    return true;
  }

  /** removeallitem: quita todos los que haya y dice cuántos eran. */
  private async dropAll(id: string): Promise<number> {
    const player = this.session.requirePlayer();
    const item = await this.repository.getItem(ItemId(id)).catch(() => null);
    const had = item ? player.inventory.quantityOf(item.id) : 0;
    const left = item && had > 0 ? player.inventory.remove(item.pocket, item.id, had) : null;
    if (!left?.ok) return 0;
    this.session.player = player.withInventory(left.value);
    this.host.bagChanged(id);
    return had;
  }

  /** Las órdenes de las apariciones masivas (mass_outbreak.c). */
  private async outbreakOrder(name: string, args: readonly (number | string)[]): Promise<WorldAnswer | null> {
    const player = this.session.requirePlayer();
    const active = player.data.tv?.outbreak && player.data.tv.outbreak.daysLeft > 0 ? player.data.tv.outbreak : null;
    /** Deja esa aparición como la que hay. */
    const put = (outbreak: ActiveOutbreak): WorldAnswer => {
      this.session.player = player.with({ tv: { ...player.data.tv, outbreak } });
      return {};
    };
    /** Lo que se ha dicho, por su nombre. */
    const said = new Map(args.map((arg) => { const [key = '', ...rest] = String(arg).split('='); return [key, rest.join('=')] as const; }));
    const num = (raw: number | string | undefined): number => (raw === undefined ? 0 : Number.isNaN(Number(raw)) ? this.host.constant(String(raw)) ?? 0 : Number(raw));
    /** Una de las que trae el juego (gPokeOutbreakSpeciesList), con sus días. */
    const ready = async (index: string | number): Promise<ActiveOutbreak | null> => {
      const list = (await this.host.config()).tv?.outbreaks ?? [];
      // Por su número o por el nombre de su sitio (OUTBREAK_ID_*).
      const at = Number.isNaN(Number(index)) ? list.findIndex((one) => `OUTBREAK_ID_${one.mapId.toUpperCase()}` === index) : Number(index);
      const found = list[at];
      return found ? { ...found, daysLeft: found.duration } : null;
    };
    switch (name) {
      case 'outbreak_active': return { vars: { VAR_RESULT: Number(active !== null) } };
      case 'outbreak_data': return { vars: { [String(args[0])]: this.outbreakField(player.data.tv?.outbreak ?? null, args[1] ?? 0) } };
      case 'outbreak_static': {
        // Con una en marcha, no se pone otra encima si no se dice.
        const next = active && num(args[1]) !== 0 ? null : await ready(args[0] ?? 0);
        return next ? put(next) : {};
      }
      case 'outbreak_edit': return active ? put(await this.edited(active, said, num)) : {};
      case 'outbreak_start': {
        if (active && (!said.has('noReplacement') || num(said.get('noReplacement')) !== 0)) return {};
        const index = said.get('outbreakIndex');
        // Una de las hechas, retocada, o una entera.
        const base = index !== undefined && index !== 'OUTBREAK_COUNT' ? await ready(index) : { species: '', moves: [], level: 0, probability: 0, duration: 0, daysLeft: 0, mapId: '' };
        const next = base && await this.edited(base, said, num);
        // Sin especie o con un nivel imposible, el original avisa y no hace nada.
        return next && next.species !== '' && next.level >= 1 && next.level <= 100 && next.probability <= 100 ? put(next) : {};
      }
      default: return null;
    }
  }

  /** editoutbreak: cambia solo lo que se ha dicho. */
  private async edited(outbreak: ActiveOutbreak, said: ReadonlyMap<string, string>, num: (raw: string | undefined) => number): Promise<ActiveOutbreak> {
    const species = said.get('species');
    const level = num(said.get('level'));
    // Los movimientos van por su hueco; los que no se dicen se quedan.
    const moves = [0, 1, 2, 3].map((i) => {
      const move = said.get(`move${i + 1}`);
      return move === undefined || move === 'MOVES_COUNT' ? outbreak.moves[i] ?? '' : move === 'MOVE_NONE' ? '' : idOf(move, 'MOVE_');
    });
    const map = said.get('map');
    const mapId = map === undefined || map === 'MAP_UNDEFINED' ? null : await this.host.mapId(map);
    return {
      ...outbreak, moves: moves.filter((move) => move !== ''),
      ...(species !== undefined && species !== 'SPECIES_NONE' ? { species: idOf(species, 'SPECIES_') } : {}),
      ...(level > 0 && level <= 100 ? { level } : {}),
      ...(said.has('probability') && num(said.get('probability')) <= 100 ? { probability: num(said.get('probability')) } : {}),
      ...(said.has('daysLeft') ? { daysLeft: num(said.get('daysLeft')) } : {}),
      ...(mapId ? { mapId } : {}),
    };
  }

  /** getmassoutbreakdata: uno de sus datos, como número. */
  private outbreakField(outbreak: ActiveOutbreak | null, field: number | string): number {
    const name = typeof field === 'number' ? OUTBREAK_DATA[field] : field.replace('OUTBREAK_DATA_', '');
    if (!outbreak || !name) return 0;
    const move = /^MOVE([1-4])$/.exec(name);
    if (move) return this.host.constant(`MOVE_${(outbreak.moves[Number(move[1]) - 1] ?? 'none').toUpperCase()}`) ?? 0;
    switch (name) {
      case 'SPECIES': return this.host.constant(`SPECIES_${outbreak.species.toUpperCase()}`) ?? 0;
      case 'LEVEL': return outbreak.level;
      case 'PROBABILITY': return outbreak.probability;
      case 'DAYS_LEFT': return outbreak.daysLeft;
      // Los mapas no tienen número en el motor: van por su nombre.
      default: return 0;
    }
  }
}
