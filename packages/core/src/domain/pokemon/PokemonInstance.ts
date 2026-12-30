import type { MailMessage } from '../items/Mail';
import type { Brand } from '../../shared/Brand';
import type { AbilityId } from './Ability';
import type { Nature } from './Nature';
import type { MoveSlot } from './Move';
import type { SpeciesId } from './Species';
import type { EffortValues, IndividualValues, StatBlock, StatName } from './Stats';
import { NO_STATUS, type MajorStatus } from './StatusCondition';

export type PokemonUid = Brand<string, 'PokemonUid'>;
/** Marca un texto como identificador de un Pokémon concreto. */
export const PokemonUid = (value: string): PokemonUid => value as PokemonUid;

export type Gender = 'male' | 'female' | 'genderless';

export const MAX_MOVES = 4;
export const MAX_PARTY_SIZE = 6;

/** Snapshot serializable (lo que se guarda en la partida y viaja en los eventos). */
export interface PokemonData {
  readonly uid: PokemonUid;
  readonly speciesId: SpeciesId;
  readonly nickname: string | null;
  readonly level: number;
  readonly experience: number;
  readonly personality: number;
  readonly nature: Nature;
  /** Naturaleza de una menta (MON_DATA_HIDDEN_NATURE): solo cuenta para las estadísticas; los gustos siguen siendo los de `nature`. */
  readonly mintNature?: Nature;
  readonly gender: Gender;
  readonly shiny: boolean;
  readonly abilityId: AbilityId;
  readonly ivs: IndividualValues;
  readonly evs: EffortValues;
  /** Entrenadas al extremo (MON_DATA_HYPER_TRAINED_*): cuentan como si su IV fuera el máximo. */
  readonly hyperTrained?: readonly StatName[];
  /** Stats calculados (se recalculan al subir de nivel o cambiar EVs). */
  readonly stats: StatBlock;
  readonly currentHp: number;
  readonly status: MajorStatus;
  readonly moves: readonly MoveSlot[];
  readonly heldItemId: string | null;
  /** Días que le quedan con esta forma (MON_DATA_DAYS_SINCE_FORM_CHANGE: Furfrou, Hoopa). */
  readonly formChangeDays?: number;
  /** Mensaje de la carta que lleva (si el objeto es una carta). */
  readonly mail?: MailMessage | null;
  readonly friendship: number;
  readonly originalTrainer: { readonly name: string; readonly id: number } | null;
  readonly caughtBall: string | null;
  /** La cápsula con sellos que lleva su bola (MON_DATA_BALL_CAPSULE); solo mientras va en el equipo. */
  readonly capsule?: import('../seals/Seals').BallCapsule;
  /** Lo que le cambia en las competiciones el último zumo que bebió (`JUICE_STATS`); solo mientras va en el equipo. */
  readonly drink?: readonly number[];
  /** Dónde y a qué nivel se consiguió (nota del entrenador de la ficha): zona MAPSEC_*. */
  readonly met?: { readonly level: number; readonly mapSection: string | null };
  /** Pokérus (pokerus.c): cepa y días que le quedan; con días a 0 ya está curado (sigue duplicando los EV). */
  readonly pokerus?: { readonly strain: number; readonly daysLeft: number };
  /** Cintas (effort, las de concursos…). */
  readonly ribbons?: readonly string[];
  /** Las hojas brillantes que tiene (MON_DATA_SHINY_LEAF_*), del 1 al 5, y si le han hecho una corona con las cinco. */
  readonly tokens?: readonly number[];
  readonly crown?: true;
  /** Marcas puestas en el PC o en el POKéNAV (MON_DATA_MARKINGS): un bit por círculo, cuadrado, triángulo y corazón. */
  readonly markings?: number;
  /** MON_DATA_EVOLUTION_TRACKER: la cuenta que pide su evolución (retroceso sufrido, usos de un movimiento, jefes vencidos). */
  readonly evolutionTracker?: number;
  /** Condición de concursos (Carisma, Belleza, Dulzura, Ingenio, Dureza; 0-255) y brillo. */
  readonly condition?: { readonly cool: number; readonly beauty: number; readonly cute: number; readonly smart: number; readonly tough: number; readonly sheen: number };
  /** Es un huevo (MON_DATA_IS_EGG). Mientras lo es, `friendship` cuenta los ciclos que le faltan para eclosionar. */
  /** MON_DATA_MODERN_FATEFUL_ENCOUNTER: viene de un evento. */
  readonly fatefulEncounter?: true;
  readonly isEgg?: boolean;
  /** Nivel Dinamax (0-10) y si puede gigamaxizar (MON_DATA_DYNAMAX_LEVEL, _GIGANTAMAX_FACTOR). En un entrenador, tenerlo dice a la IA que lo use. */
  readonly dynamaxLevel?: number;
  readonly gigantamaxFactor?: boolean;
  /** Teratipo (MON_DATA_TERA_TYPE); sin él, el de su especie (teraTypeOf). En un entrenador, tenerlo dice a la IA que lo use. */
  readonly teraType?: string;
}

/** La naturaleza que cuenta para las estadísticas (la de la menta, si se le ha dado una). */
export const statNature = (mon: Pick<PokemonData, 'nature' | 'mintNature'>): Nature => mon.mintNature ?? mon.nature;

/** Puede combatir: no es un huevo y le quedan PS. */
export const canBattle = (mon: PokemonData): boolean => !mon.isEgg && mon.currentHp > 0;

/**
 * Entidad Pokémon. Inmutable: cada operación devuelve una nueva instancia,
 * lo que simplifica el BattleEngine (estados como valores) y el guardado.
 */
export class PokemonInstance {
  private constructor(readonly data: PokemonData) {}

  /** Un Pokémon con esos datos. Falla si no valen (movimientos, PS, IV o EV imposibles). */
  static create(data: PokemonData): PokemonInstance {
    if (data.moves.length === 0 || data.moves.length > MAX_MOVES) {
      throw new RangeError(`Un Pokémon debe tener entre 1 y ${MAX_MOVES} movimientos`);
    }
    if (data.currentHp < 0 || data.currentHp > data.stats.hp) {
      throw new RangeError(`PS fuera de rango: ${data.currentHp}/${data.stats.hp}`);
    }
    return new PokemonInstance(data);
  }

  /** Su identificador, distinto en cada ejemplar. */
  get uid(): PokemonUid {
    return this.data.uid;
  }
  /** Su especie. */
  get speciesId(): SpeciesId {
    return this.data.speciesId;
  }
  /** Su nivel. */
  get level(): number {
    return this.data.level;
  }
  /** Los PS que le quedan. */
  get currentHp(): number {
    return this.data.currentHp;
  }
  /** Sus PS máximos. */
  get maxHp(): number {
    return this.data.stats.hp;
  }
  /** ¿Está debilitado? */
  get isFainted(): boolean {
    return this.data.currentHp === 0;
  }

  /** Su mote o, si no tiene, el nombre de la especie. */
  displayName(speciesName: string): string {
    return this.data.nickname ?? speciesName;
  }

  /** El mismo con esos PS de menos, sin bajar de 0. */
  takeDamage(amount: number): PokemonInstance {
    const hp = Math.max(0, this.data.currentHp - Math.max(0, Math.floor(amount)));
    return this.with({ currentHp: hp });
  }

  /** El mismo con esos PS de más, sin pasar del máximo. */
  restoreHp(amount: number): PokemonInstance {
    const hp = Math.min(this.maxHp, this.data.currentHp + Math.max(0, Math.floor(amount)));
    return this.with({ currentHp: hp });
  }

  /** El mismo con ese problema de estado. */
  setStatus(status: MajorStatus): PokemonInstance {
    return this.with({ status });
  }

  /** El mismo sin problemas de estado. */
  cureStatus(): PokemonInstance {
    return this.with({ status: NO_STATUS });
  }

  /** El mismo tras gastar PP de un movimiento, sin bajar de 0. */
  consumePp(slotIndex: number, amount = 1): PokemonInstance {
    const moves = this.data.moves.map((slot, i) =>
      i === slotIndex ? { ...slot, pp: Math.max(0, slot.pp - amount) } : slot,
    );
    return this.with({ moves });
  }

  /** Otro igual con esos datos cambiados. */
  with(patch: Partial<PokemonData>): PokemonInstance {
    return PokemonInstance.create({ ...this.data, ...patch });
  }

  /** Los datos, para guardarlos. */
  toJSON(): PokemonData {
    return this.data;
  }
}
