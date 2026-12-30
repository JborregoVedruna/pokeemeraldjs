import type { GameConfig, InGameTrade } from '../../domain/config/GameConfig';
import { EC_EMPTY_WORD } from '../../domain/easychat/EasyChat';
import { isMailItem } from '../../domain/items/Mail';
import { markCaught, markSeen } from '../../domain/pokedex/Pokedex';
import { unownLetter, withForm } from '../../domain/pokemon/FormChanges';
import { MoveId, maxPp, type Move } from '../../domain/pokemon/Move';
import { canHyperTrain, hyperTrain } from '../../domain/pokemon/HyperTraining';
import { monStats } from '../../domain/pokemon/MonStats';
import { NATURES, natureFromPersonality } from '../../domain/pokemon/Nature';
import { PokemonInstance, canBattle, type PokemonData } from '../../domain/pokemon/PokemonInstance';
import { monSize, sizeHash, sizeInTenths } from '../../domain/pokemon/SizeRecord';
import { TOKENS, tokenCount } from '../../domain/world/FollowerTalk';
import { SpeciesId, type Species } from '../../domain/pokemon/Species';
import { STAT_NAMES, type StatName } from '../../domain/pokemon/Stats';
import { statusFromBits } from '../../domain/pokemon/StatusCondition';
import { teraTypeOf } from '../../domain/services/impl/battle/Gimmicks';
import { hiddenPowerType } from '../../domain/services/impl/battle/MoveEffects';
import type { PokemonFactory } from '../../domain/services/PokemonFactory';
import type { IDataRepositoryPort } from '../ports/driven/IDataRepositoryPort';
import type { IRandomPort } from '../ports/driven/IRandomPort';
import type { GameSession } from '../session/GameSession';
import { pokedexId } from './pokedexIds';

/** Un argumento de la orden: un número o el nombre de una constante (`SPECIES_…`, `MOVE_…`, `RIBBON_…`). */
export type MonOrderArg = number | string;

/** Lo que deja una orden: el número para su variable y, si los hay, los textos de los huecos. */
export interface MonOrderOutcome {
  readonly value?: number;
  readonly strVars?: Readonly<Record<number, string>>;
}

/** Lo que las órdenes necesitan del resto del juego. */
export interface MonOrdersHost {
  config(): Promise<GameConfig>;
  /** El nombre de la constante con ese prefijo y ese número (`MOVE_`, 29 → `MOVE_HEADBUTT`). */
  constantName(prefix: string, value: number): string | undefined;
  /** El número de una constante. */
  constant(name: string): number | undefined;
  /** El equipo ha cambiado. */
  partyChanged(): void;
  /** Enseña un movimiento con sus pantallas; si lo aprende. */
  learnMove(mon: PokemonData, moveId: MoveId): Promise<boolean>;
  /** Abre el recordador para el del hueco; si recuerda alguno. */
  relearn(slot: number): Promise<boolean>;
  /** Cuántos movimientos puede recordar el del hueco. */
  relearnable(slot: number): Promise<number>;
  /** La ficha para elegir un movimiento (con el nuevo, si lo hay); fuera de rango, ninguno. */
  chooseMove(mon: PokemonData, newMove: MoveId | null): Promise<number>;
  /** Una lista con su precio al lado: la fila elegida, o -1. */
  chooseRow?(rows: readonly { readonly label: string; readonly value: string }[]): Promise<number>;
  /** Enseña el diploma de la amistad con un Pokémon. */
  showBond?(bond: { readonly name: string; readonly speciesId: string }): Promise<void>;
  /** La zona del mapa en la que se está. */
  section(): string | null;
}

/** El número de cada tipo en los juegos de GBA y de DS; el hada va detrás. */
const TYPE_NUMBERS = ['normal', 'fighting', 'flying', 'poison', 'ground', 'rock', 'bug', 'ghost', 'steel', 'mystery', 'fire', 'water', 'grass', 'electric', 'psychic', 'ice', 'dragon', 'dark', 'fairy'] as const;
/** Las características por su número en expansion (STAT_HP, STAT_ATK…): la velocidad va antes que las especiales. */
const STATS: Readonly<Record<string, StatName>> = { STAT_HP: 'hp', STAT_ATK: 'attack', STAT_DEF: 'defense', STAT_SPEED: 'speed', STAT_SPATK: 'spAttack', STAT_SPDEF: 'spDefense' };
/** Una característica, por su nombre o por su número. */
const statOf = (arg: MonOrderArg | undefined): StatName | undefined => (typeof arg === 'string' ? STATS[arg] ?? STAT_NAMES.find((name) => name === arg) : STAT_NAMES[arg ?? -1]);
/** Los valores de concurso, en el orden de sus números. */
const CONDITIONS = ['cool', 'beauty', 'cute', 'smart', 'tough', 'sheen'] as const;
/** No se ha elegido nada (o no hay ninguno). */
const NONE = 255;
/** Los huecos del equipo y el tope de los valores que caben en un byte. */
const [PARTY_SIZE, FULL] = [6, 255] as const;
/** Lo que contesta la lista de un tutor al salir sin elegir. */
const NO_LESSON = 0xfffe;
/** Los movimientos que caben. */
const MOVE_SLOTS = 4;
/** Las letras de Unown que son letras, y no signos. */
const ALPHABET = 26;
/** Lo que contesta `loan_check`: se puede devolver, no es ese, lleva un objeto, lleva una cápsula o es el único que puede luchar. */
const LOAN = { ok: 0, other: 1, item: 2, capsule: 3, alone: 4 } as const;
/** Una carta sin palabras: la de un préstamo solo dice de quién es. */
const EMPTY_LETTER = Array.from({ length: 9 }, () => EC_EMPTY_WORD);

/** Cuántas cifras del final son iguales (LotoId_CountDigitsMatched). */
const matchingDigits = (one: number, other: number): number => {
  const [a, b] = [one, other & 0xffff].map((n) => String(n).padStart(5, '0')) as [string, string];
  let count = 0;
  while (count < a.length && a[a.length - 1 - count] === b[b.length - 1 - count]) count++;
  return count;
};

/**
 * Consultas y cambios sueltos sobre los Pokémon del jugador que piden los guiones con `mon <función> <variable> <argumentos>`: cintas, tipos, amistad,
 * formas, movimientos, préstamos… Los juegos que no usan la orden no notan nada.
 */
export class MonOrders {
  constructor(private readonly session: GameSession, private readonly repository: IDataRepositoryPort, private readonly factory: PokemonFactory, private readonly random: IRandomPort, private readonly host: MonOrdersHost) {}

  /** El equipo del jugador. */
  private get party(): readonly PokemonData[] {
    return this.session.requirePlayer().data.party;
  }

  /** Todos los del jugador: el equipo y las cajas. */
  private get everyone(): readonly PokemonData[] {
    return [...this.party, ...this.session.requirePlayer().data.boxes.flatMap((box) => box.flatMap((mon) => (mon ? [mon] : [])))];
  }

  /** El nombre interno de una constante, venga por su nombre o por su número: `MOVE_HEADBUTT` o 29 → `headbutt`. */
  private id(prefix: string, arg: MonOrderArg | undefined): string {
    const name = typeof arg === 'number' ? this.host.constantName(prefix, arg) : arg;
    return (name ?? '').replace(new RegExp(`^${prefix}`), '').toLowerCase();
  }

  /** La ficha de una especie, o `null` si no está. */
  private species(id: string): Promise<Species | null> {
    return this.repository.getSpecies(SpeciesId(id)).catch(() => null);
  }

  /** ¿Es de esa especie, o de una de sus formas? Los huevos no cuentan. */
  private isOf(mon: PokemonData, species: Species | null): boolean {
    return !mon.isEgg && !!species && (mon.speciesId === species.id || (species.forms ?? []).some((form) => String(form) === String(mon.speciesId)));
  }

  /** El número de la forma: 0, la normal. */
  private formOf(mon: PokemonData, species: Species | null): number {
    return (species?.forms ?? []).findIndex((form) => String(form) === String(mon.speciesId)) + 1;
  }

  /** Cambia a uno del equipo. */
  private replace(slot: number, change: (mon: PokemonData) => PokemonData): void {
    const player = this.session.requirePlayer();
    const updated = player.withParty(this.party.map((mon, i) => PokemonInstance.create(i === slot ? change(mon) : mon)));
    // Si no vale (no debería), se queda como estaba.
    if (!updated.ok) return;
    this.session.player = updated.value;
    this.host.partyChanged();
  }

  /** Lo cambia y vuelve a calcular sus estadísticas (CalculateMonStats); los PS, sin pasar de los nuevos. */
  private async reshape(slot: number, change: (mon: PokemonData) => PokemonData): Promise<void> {
    const mon = this.party[slot];
    const species = mon ? await this.species(String(mon.speciesId)) : null;
    if (!mon || !species) return;
    const next = change(mon);
    const stats = monStats(species, next);
    // Lo que suben los PS se le da también (si no está debilitado).
    const currentHp = next.currentHp === 0 ? 0 : Math.max(1, Math.min(stats.hp, next.currentHp + Math.max(0, stats.hp - next.stats.hp)));
    this.replace(slot, () => ({ ...next, stats, currentHp }));
  }

  /** El número de un tipo en los guiones de expansion (TYPE_*): normal, el 1. */
  private typeNumber(type: string): number {
    return this.host.constant(`TYPE_${type.toUpperCase()}`) ?? (type === 'stellar' ? TYPE_NUMBERS.length + 1 : TYPE_NUMBERS.indexOf(type as (typeof TYPE_NUMBERS)[number]) + 1);
  }

  /** El tipo de un argumento, por su nombre o por su número; vacío si no lo hay. */
  private typeId(arg: MonOrderArg | undefined): string {
    return typeof arg === 'number' ? TYPE_NUMBERS[arg - 1] ?? (arg === TYPE_NUMBERS.length + 1 ? 'stellar' : '') : this.id('TYPE_', arg);
  }

  /** Lo que se le hace o se le mira y expansion trae para guiones propios (script_pokemon_util.c). `null`: no es una de esas. */
  private async trainMon(name: string, slot: number, args: readonly MonOrderArg[]): Promise<MonOrderOutcome | null> {
    const mon = this.party[slot];
    const [a] = args;
    const stat = statOf(a);
    switch (name) {
      // Entrenamiento extremo: si se puede con esa característica, y hacerlo.
      case 'can_hyper_train': return { value: mon && stat && canHyperTrain(mon, stat) ? 1 : 0 };
      case 'hyper_train':
        if (stat) await this.reshape(slot, (one) => hyperTrain(one, stat));
        return {};
      // El factor Gigamax: si lo tiene, y ponérselo o quitárselo (a un singular no se puede).
      case 'gigantamax': return { value: mon?.gigantamaxFactor ? 1 : 0 };
      case 'toggle_gigantamax': {
        if (!mon || (await this.species(String(mon.speciesId)))?.mythical) return { value: 0 };
        this.replace(slot, (one) => ({ ...one, gigantamaxFactor: !one.gigantamaxFactor }));
        return { value: 1 };
      }
      // El teratipo.
      case 'tera_type': {
        const species = mon ? await this.species(String(mon.speciesId)) : null;
        return { value: mon && species ? this.typeNumber(teraTypeOf(mon, { species: new Map([[mon.speciesId, species]]) })) : 0 };
      }
      case 'set_tera_type': {
        const type = this.typeId(a);
        if (type && type !== 'none') this.replace(slot, (one) => ({ ...one, teraType: type }));
        return {};
      }
      // La naturaleza que cuenta para las estadísticas, como con una menta, y la habilidad de su especie que diga el número.
      case 'set_mint': {
        const nature = NATURES[Number(a)];
        if (nature) await this.reshape(slot, (one) => ({ ...one, mintNature: nature }));
        return {};
      }
      case 'set_ability': {
        const species = mon ? await this.species(String(mon.speciesId)) : null;
        const ability = species ? [species.abilities[0], species.abilities[1], species.hiddenAbility][Number(a)] : null;
        if (ability) this.replace(slot, (one) => ({ ...one, abilityId: ability }));
        return {};
      }
      // El estado: fuera del equipo, a todos los que no estén debilitados (menos los huevos).
      case 'set_status':
        for (const [i, one] of this.party.entries()) if (slot < PARTY_SIZE ? i === slot : canBattle(one)) this.replace(i, (it) => ({ ...it, status: statusFromBits(a ?? 0) }));
        return {};
      case 'set_ko': this.replace(slot, (one) => ({ ...one, currentHp: 0 })); return {};
      // Tres de sus IV o de sus EV, a los tres primeros huecos de texto.
      case 'show_stats': return { strVars: Object.fromEntries(args.slice(1).map((which, i) => [i, String((a === 'evs' ? mon?.evs : mon?.ivs)?.[statOf(which) ?? 'hp'] ?? 0)])) };
      default: return null;
    }
  }

  /** Lo que ese tutor le puede enseñar a uno (GetLearnableTutorMoves): lo suyo que aprende la especie y aún no sabe. */
  private async lessons(mon: PokemonData | undefined, tutor: MonOrderArg | undefined): Promise<readonly { readonly move: string; readonly cost: number }[]> {
    const all = (await this.host.config()).moveTutors?.[String(tutor)] ?? [];
    const species = mon && !mon.isEgg ? await this.species(String(mon.speciesId)) : null;
    return all.filter(({ move }) => (species?.teachableMoves ?? []).some((id) => String(id) === move) && !mon?.moves.some((known) => String(known.moveId) === move));
  }

  /** Pone al del hueco en una de las formas de su especie. */
  private async setForm(slot: number, form: number): Promise<void> {
    const mon = this.party[slot];
    if (!mon) return;
    const base = await this.species(await pokedexId(this.repository, String(mon.speciesId)));
    const [from, to] = await Promise.all([this.species(String(mon.speciesId)), form === 0 ? base : this.species(String(base?.forms?.[form - 1] ?? ''))]);
    if (from && to) this.replace(slot, (one) => withForm(one, from, to));
  }

  /** Cambia de forma y, con ella, el movimiento que le toca (Mon_UpdateRotomForm): ocupa el sitio del de la forma de antes, uno libre o el que se diga. */
  private async setFormMove(slot: number, form: number, fallbackSlot: number, [last = '', ...own]: readonly string[]): Promise<void> {
    await this.setForm(slot, form);
    const [wanted, spare] = await Promise.all([own[form - 1] ?? '', last].map((id) => this.repository.getMove(MoveId(id)).catch(() => null)));
    const fresh = (move: Move): PokemonData['moves'][number] => ({ moveId: move.id, pp: maxPp(move, 0), ppUps: 0 });
    this.replace(slot, (mon) => {
      let pending = wanted ?? null;
      // El de otra forma se cambia por el nuevo o, si ya está puesto o no hay, se olvida.
      const moves = mon.moves.flatMap((known) => {
        if (!own.includes(String(known.moveId))) return [known];
        const now = pending;
        pending = null;
        return now ? [fresh(now)] : [];
      });
      // Si no tenía ninguno: al hueco libre o en el sitio elegido.
      if (pending) moves[moves.length < MOVE_SLOTS ? moves.length : fallbackSlot] = fresh(pending);
      if (moves.length === 0 && spare) moves.push(fresh(spare));
      return { ...mon, moves };
    });
  }

  /** El intercambio con ese número, que también vale para los que se prestan. */
  private async trade(index: MonOrderArg | undefined): Promise<InGameTrade | undefined> {
    return (await this.host.config()).inGameTrades[Number(index)];
  }

  /** ¿Es el Pokémon de ese intercambio? (MonIsInGameTradePoke): su especie, su dueño y su número. */
  private isTraded(mon: PokemonData, trade: InGameTrade): boolean {
    return String(mon.speciesId) === trade.species && mon.originalTrainer?.id === trade.otId && mon.originalTrainer.name === trade.otName;
  }

  /** ¿Es la carta que traía ese préstamo? */
  private async isLetter(mail: PokemonData['mail'], index: MonOrderArg | undefined): Promise<boolean> {
    const trade = await this.trade(index);
    return !!mail && !!trade && mail.author === trade.otName && mail.species === trade.species;
  }

  /** Presta un Pokémon (NPCTrade_MakeAndGiveLoanMon): el del intercambio, a ese nivel y con su carta si lleva una. */
  private async lend(index: MonOrderArg | undefined, level: number): Promise<number> {
    const [trade, { mail: letters }] = [await this.trade(index), await this.host.config()];
    const player = this.session.requirePlayer();
    if (!trade || player.data.party.length >= PARTY_SIZE) return 0;
    const [species, moves] = await Promise.all([this.repository.getSpecies(SpeciesId(trade.species)), this.repository.getAllMoves()]);
    const created = this.factory.create({
      species, level, moves, originalTrainer: { name: trade.otName, id: trade.otId },
      template: { speciesId: species.id, level, ivs: trade.ivs, nature: natureFromPersonality(trade.personality) },
    }, this.random).toJSON();
    const mon: PokemonData = {
      ...created, nickname: trade.nickname, personality: trade.personality, heldItemId: trade.heldItem, met: { level, mapSection: this.host.section() },
      ...(trade.heldItem && isMailItem(letters, trade.heldItem) ? { mail: { itemId: trade.heldItem, words: EMPTY_LETTER, ...(trade.letter ? { letter: trade.letter } : {}), author: trade.otName, authorId: trade.otId, species: trade.species } } : {}),
    };
    const updated = player.withParty([...player.data.party, mon].map((one) => PokemonInstance.create(one)));
    if (!updated.ok) return 0;
    this.session.player = markCaught(updated.value, trade.species);
    this.host.partyChanged();
    return 1;
  }

  /** ¿Se puede devolver el préstamo? (NPCTrade_CanGiveUpLoanMon). */
  private async checkLoan(index: MonOrderArg | undefined, mon: PokemonData | undefined): Promise<number> {
    const trade = await this.trade(index);
    if (!mon || !trade || !this.isTraded(mon, trade)) return LOAN.other;
    if (mon.capsule) return LOAN.capsule;
    if (this.party.filter(canBattle).length < 2) return LOAN.alone;
    return mon.heldItemId ? LOAN.item : LOAN.ok;
  }

  /**
   * El Pokémon cuyo número de entrenador acierta más cifras del final del número de la lotería (ScrCmd_LotoIDSearch): cuántas, si está en las cajas (1) y su
   * sitio. A igualdad, el del equipo; los huevos no cuentan.
   */
  private lottery(number: number): readonly [digits: number, boxed: number, position: number] {
    /** El que más acierta de una lista, con su sitio. */
    const best = (mons: readonly (PokemonData | null)[]): readonly [number, number] => mons.reduce<readonly [number, number]>((top, mon, i) => {
      const digits = mon && !mon.isEgg ? matchingDigits(number, mon.originalTrainer?.id ?? this.session.requirePlayer().data.trainerId) : 0;
      return digits > top[0] ? [digits, i] : top;
    }, [0, 0]);
    const [party, stored] = [best(this.party), best(this.session.requirePlayer().data.boxes.flat())];
    return stored[0] > party[0] ? [stored[0], 1, stored[1]] : [party[0], 0, party[1]];
  }

  /** Las letras de Unown que se han tenido (de la A a la Z, ! y ?): las que hay ahora y las que ya estaban apuntadas. */
  private letters(): readonly number[] {
    const player = this.session.requirePlayer();
    const known = player.data.unownLetters ?? [];
    const now = this.everyone.filter((mon) => !mon.isEgg && String(mon.speciesId).startsWith('unown')).map((mon) => unownLetter(mon.personality));
    const all = [...new Set([...known, ...now])].sort((a, b) => a - b);
    if (all.length > known.length) this.session.player = player.with({ unownLetters: all });
    return all;
  }

  /** Lo que se pregunta de un hueco del equipo, o se le hace. `null`: no es una función de esas. */
  private async ofMon(name: string, slot: number, args: readonly MonOrderArg[], silent: boolean): Promise<MonOrderOutcome | null> {
    const mon = this.party[slot];
    const [a, b, c] = args;
    /** Con un hueco vacío, el resultado de no tener nada. */
    const of = (read: (one: PokemonData) => number): MonOrderOutcome => ({ value: mon ? read(mon) : 0 });
    switch (name) {
      // Cintas.
      case 'has_ribbon': return of((one) => ((one.ribbons ?? []).includes(this.id('RIBBON_', a)) ? 1 : 0));
      case 'give_ribbon':
        this.replace(slot, (one) => ({ ...one, ribbons: [...new Set([...(one.ribbons ?? []), this.id('RIBBON_', a)])] }));
        return {};
      // Su tamaño: el número del que sale, si es menor (0), igual (1) o mayor (2) que el de un récord, y lo que mide, en pulgadas y décimas.
      case 'size': return of(sizeHash);
      case 'compare_size': {
        const height = mon ? (await this.species(String(mon.speciesId)))?.heightDm ?? 0 : 0;
        const [own, record] = [mon ? sizeHash(mon) : 0, Number(a)].map((value) => sizeInTenths(monSize(height, value))) as [number, number];
        return { value: own === record ? 1 : own > record ? 2 : 0 };
      }
      // Macho 0, hembra 1 y sin sexo 2.
      case 'gender': return of((one) => (one.gender === 'male' ? 0 : one.gender === 'female' ? 1 : 2));
      // El primer tipo (0) o el segundo (1); con uno solo, los dos son ese.
      case 'type': {
        const types = mon ? (await this.species(String(mon.speciesId)))?.types ?? [] : [];
        return { value: Math.max(0, TYPE_NUMBERS.indexOf((types[Number(a)] ?? types[0] ?? 'normal') as (typeof TYPE_NUMBERS)[number])) };
      }
      case 'hidden_power': return of((one) => (one.isEgg ? 0xffff : TYPE_NUMBERS.indexOf(hiddenPowerType(one) as (typeof TYPE_NUMBERS)[number])));
      case 'ev_total': return of((one) => Object.values(one.evs).reduce((sum, value) => sum + value, 0));
      case 'nature': return of((one) => NATURES.indexOf(one.nature));
      case 'friendship': return of((one) => one.friendship);
      case 'add_friendship':
        this.replace(slot, (one) => (one.isEgg ? one : { ...one, friendship: Math.min(FULL, Math.max(0, one.friendship + Number(a))) }));
        return {};
      // Los valores de concurso: con el brillo al máximo ya no suben (ScrCmd_MonAddContestValue).
      case 'add_condition': {
        const which = CONDITIONS[Number(a)];
        if (which) this.replace(slot, (one) => {
          const now = one.condition ?? { cool: 0, beauty: 0, cute: 0, smart: 0, tough: 0, sheen: 0 };
          return now.sheen >= FULL ? one : { ...one, condition: { ...now, [which]: Math.min(FULL, now[which] + Number(b)) } };
        });
        return {};
      }
      // 0 si lo consiguió el jugador y 1 si es de otro.
      case 'from_other': {
        const { name: own, trainerId } = this.session.requirePlayer().data;
        return of((one) => (one.originalTrainer && (one.originalTrainer.id !== trainerId || one.originalTrainer.name !== own) ? 1 : 0));
      }
      // Formas.
      case 'form': return { value: mon ? this.formOf(mon, await this.species(await pokedexId(this.repository, String(mon.speciesId)))) : 0 };
      case 'set_form': await this.setForm(slot, Number(a)); return {};
      // La forma y el movimiento que va con ella: <forma> <hueco del movimiento si no cabe> <el que aprende si se queda sin ninguno> <los de cada forma>.
      case 'set_form_move': await this.setFormMove(slot, Number(a), Number(b), args.slice(2).map((move) => this.id('MOVE_', move))); return {};
      // Movimientos.
      case 'count_moves': return of((one) => (one.isEgg ? 0 : one.moves.length));
      case 'knows': return of((one) => (!one.isEgg && one.moves.some((move) => String(move.moveId) === this.id('MOVE_', a)) ? 1 : 0));
      case 'move_at': return of((one) => this.host.constant(`MOVE_${String(one.moves[Number(a)]?.moveId ?? 'none').toUpperCase()}`) ?? 0);
      case 'move_name': {
        // El nombre del movimiento, al hueco de texto que se diga.
        const moveId = mon?.moves[Number(a)]?.moveId;
        const move = moveId ? await this.repository.getMove(moveId).catch(() => null) : null;
        return { strVars: { [Number(b)]: move?.name ?? '' } };
      }
      case 'set_move': {
        const move = await this.repository.getMove(MoveId(this.id('MOVE_', b))).catch(() => null);
        if (move) this.replace(slot, (one) => {
          // En un hueco vacío, detrás de los que ya sabe.
          const at = Math.min(Number(a), one.moves.length);
          const moves = [...one.moves];
          moves[at] = { moveId: move.id, pp: maxPp(move, 0), ppUps: 0 };
          return { ...one, moves };
        });
        return {};
      }
      // De dónde viene: un sitio (`METLOC_…`) y si es de un evento.
      case 'set_met': this.replace(slot, (one) => ({ ...one, met: { level: one.met?.level ?? 0, mapSection: String(a) } })); return {};
      case 'set_fateful': this.replace(slot, (one) => ({ ...one, fatefulEncounter: true })); return {};
      case 'fateful': return of((one) => (one.fatefulEncounter ? 1 : 0));
      // ¿Es el de un evento? Si tiene que ser variocolor, dónde se consiguió (`METLOC_…`) y las especies que valen.
      case 'is_gift': return { value: mon && !mon.isEgg && (Number(a) === 0 || mon.shiny) && mon.met?.mapSection === b && args.slice(2).some((one) => this.id('SPECIES_', one) === String(mon.speciesId)) ? 1 : 0 };
      case 'forget_move':
        if (mon && mon.moves.length > 1) this.replace(slot, (one) => ({ ...one, moves: one.moves.filter((_, i) => i !== Number(a)) }));
        return {};
      // Los que enseñan por Puntos de Batalla: si le sirve alguno, elegirlo de la lista (su número) y lo que cuesta.
      case 'tutor_teaches': return { value: (await this.lessons(mon, a)).length > 0 ? 1 : 0 };
      case 'tutor_choose': {
        const lessons = silent ? [] : await this.lessons(mon, a);
        const names = await Promise.all(lessons.map(({ move }) => this.repository.getMove(MoveId(move)).then(({ name }) => name, () => move)));
        const picked = lessons.length > 0 ? await this.host.chooseRow?.(lessons.map(({ cost }, i) => ({ label: names[i] ?? '', value: String(cost) }))) : undefined;
        const lesson = lessons[picked ?? -1];
        return { value: lesson ? this.host.constant(`MOVE_${lesson.move.toUpperCase()}`) ?? NO_LESSON : NO_LESSON };
      }
      case 'tutor_price': {
        const wanted = this.id('MOVE_', a);
        return { value: Object.values((await this.host.config()).moveTutors ?? {}).flat().find(({ move }) => move === wanted)?.cost ?? 0 };
      }
      // Las que abren una pantalla: qué movimiento se elige (255, ninguno), recordar uno y enseñar uno.
      case 'choose_move': {
        if (silent || !mon) return { value: NONE };
        const chosen = await this.host.chooseMove(mon, a === undefined || a === 0 ? null : MoveId(this.id('MOVE_', a)));
        return { value: chosen >= 0 && chosen < mon.moves.length ? chosen : Number(c ?? NONE) };
      }
      // Si lo puede aprender de alguien que enseña.
      case 'can_learn': {
        const learner = mon && !mon.isEgg ? await this.species(String(mon.speciesId)) : null;
        const wanted = this.id('MOVE_', a);
        return { value: [...(learner?.teachableMoves ?? []), ...(learner?.levelUpMoves ?? []).map((move) => move.moveId)].some((move) => String(move) === wanted) ? 1 : 0 };
      }
      case 'relearnable': return { value: mon && !mon.isEgg ? await this.host.relearnable(slot) : 0 };
      case 'relearn': return { value: !silent && mon && (await this.host.relearn(slot)) ? 0 : NONE };
      case 'teach': return { value: !silent && mon && (await this.host.learnMove(mon, MoveId(this.id('MOVE_', a)))) ? 0 : NONE };
      // Cartas: si lleva una, si es la de un préstamo, y quitársela.
      case 'has_mail': return { value: mon?.heldItemId && isMailItem((await this.host.config()).mail, mon.heldItemId) ? 1 : 0 };
      case 'has_letter': return { value: (await this.isLetter(mon?.mail, a)) ? 1 : 0 };
      case 'take_mail': this.replace(slot, (one) => (one.mail ? { ...one, heldItemId: null, mail: null } : one)); return {};
      // Préstamos.
      case 'loan_check': return { value: await this.checkLoan(a, mon) };
      case 'give_back': {
        const updated = this.session.requirePlayer().withParty(this.party.filter((_, i) => i !== slot).map((one) => PokemonInstance.create(one)));
        if (updated.ok && mon) {
          this.session.player = updated.value;
          this.host.partyChanged();
        }
        return {};
      }
      default: return null;
    }
  }

  /** Hace una de las funciones. `null` si no la conoce. `silent`: sin pantallas (los guiones que corren al cargar un mapa). */
  async run(name: string, args: readonly MonOrderArg[], silent = false): Promise<MonOrderOutcome | null> {
    const [a, b] = args;
    switch (name) {
      // Cuántos pueden luchar sin contar a uno, y cuántos hay en total con los de las cajas.
      case 'alive_without': return { value: this.party.filter((mon, i) => i !== Number(a) && canBattle(mon)).length };
      case 'alive_and_stored': return { value: this.party.filter(canBattle).length + this.everyone.length - this.party.length };
      // ¿Es de ese tipo el primero que puede luchar?
      case 'lead_has_type': {
        const lead = this.party.find(canBattle);
        const types = lead ? (await this.species(String(lead.speciesId)))?.types ?? [] : [];
        return { value: types.some((type) => type === TYPE_NUMBERS[Number(a)]) ? 1 : 0 };
      }
      case 'seen': return { value: (this.session.requirePlayer().data.pokedex.seen as readonly string[]).includes(this.id('SPECIES_', a)) ? 1 : 0 };
      // La Pokédex, con la especie base si es una forma: si se ha visto o capturado, y apuntarlo (Scrcmd_getsetpokedexflag).
      case 'dex_seen': case 'dex_caught': {
        const { seen, caught } = this.session.requirePlayer().data.pokedex;
        return { value: ((name === 'dex_seen' ? seen : caught) as readonly string[]).includes(await pokedexId(this.repository, this.id('SPECIES_', a))) ? 1 : 0 };
      }
      case 'dex_set_seen': case 'dex_set_caught': {
        const id = await pokedexId(this.repository, this.id('SPECIES_', a));
        if (await this.species(id)) this.session.player = name === 'dex_set_seen' ? markSeen(this.session.requirePlayer(), [id]) : markCaught(this.session.requirePlayer(), id);
        return { value: 0 };
      }
      // Si lleva a uno de esa especie, con esa misma forma (CheckPartyHasSpecies).
      case 'in_party': return { value: this.party.some((mon) => !mon.isEgg && String(mon.speciesId) === this.id('SPECIES_', a)) ? 1 : 0 };
      // El hueco del primero de esa especie que sea de un evento; 255 si no hay ninguno (ScrCmd_GetPartySlotWithFatefulEncounter).
      case 'gift_slot': {
        const slot = this.party.findIndex((mon) => !mon.isEgg && mon.fatefulEncounter && String(mon.speciesId) === this.id('SPECIES_', a));
        return { value: slot < 0 ? 255 : slot };
      }
      // Las hojas brillantes (GetShinyLeafCount), la corona que se hace con las cinco (TryGiveShinyLeafCrown) y el diploma de esa amistad.
      case 'token_count': return { value: this.party[Number(a)] ? tokenCount(this.party[Number(a)] as PokemonData) : 0 };
      case 'give_crown':
        if (this.party[Number(a)]?.tokens?.length === TOKENS) this.replace(Number(a), (one) => ({ ...one, crown: true }));
        return {};
      case 'show_bond': {
        const mon = this.party[Number(a)];
        if (mon && !silent) await this.host.showBond?.({ name: mon.nickname ?? (await this.species(String(mon.speciesId)))?.name ?? '', speciesId: String(mon.speciesId) });
        return {};
      }
      case 'letters': return { value: this.letters().length };
      case 'alphabet': return { value: this.letters().filter((letter) => letter < ALPHABET).length === ALPHABET ? 1 : 0 };
      case 'lend': return { value: await this.lend(a, Number(b)) };
      // La lotería: cuántas cifras acierta el mejor (0), si está en las cajas (1) o su sitio (2); y el nombre de uno de las cajas.
      case 'lottery': return { value: this.lottery(Number(a))[Number(b)] ?? 0 };
      case 'box_name': {
        const { boxes } = this.session.requirePlayer().data;
        const mon = boxes.flat()[Number(a)];
        return { strVars: { [Number(b)]: mon ? mon.nickname ?? (await this.species(String(mon.speciesId)))?.name.toUpperCase() ?? '' : '' } };
      }
      // La carta de un préstamo, en el equipo o en el buzón.
      case 'any_letter': {
        const mails = [...this.party.map((mon) => mon.mail), ...(this.session.requirePlayer().data.mailbox ?? [])];
        for (const mail of mails) if (await this.isLetter(mail, a)) return { value: 1 };
        return { value: 0 };
      }
      // Lo que mide uno de esa especie con ese número: las pulgadas a un texto y la décima a otro.
      case 'write_size': {
        const tenths = sizeInTenths(monSize((await this.species(this.id('SPECIES_', a)))?.heightDm ?? 0, Number(b)));
        return { strVars: { [Number(args[2])]: String(Math.floor(tenths / 10)), [Number(args[3])]: String(tenths % 10) } };
      }
      default:
    }
    if (/_species$/.test(name)) return this.ofSpecies(name, args);
    return (await this.trainMon(name, Number(a), args.slice(1))) ?? this.ofMon(name, Number(a), args.slice(1), silent);
  }

  /** Las que preguntan por una especie, con todas sus formas. */
  private async ofSpecies(name: string, [a, b]: readonly MonOrderArg[]): Promise<MonOrderOutcome | null> {
    const species = await this.species(this.id('SPECIES_', a));
    const slotOf = (test: (mon: PokemonData) => boolean): number => {
      const at = this.party.findIndex((mon) => this.isOf(mon, species) && test(mon));
      return at < 0 ? NONE : at;
    };
    switch (name) {
      case 'count_species': return { value: this.party.filter((mon) => this.isOf(mon, species)).length };
      case 'slot_species': return { value: slotOf(() => true) };
      // Los que han cambiado de forma: cuántos y el primero.
      case 'changed_species': return { value: this.party.filter((mon) => this.isOf(mon, species) && this.formOf(mon, species) > 0).length };
      case 'changed_slot_species': return { value: slotOf((mon) => this.formOf(mon, species) > 0) };
      // ¿Hay alguno, también en las cajas, con esa forma?
      case 'owned_species': return { value: this.everyone.some((mon) => this.isOf(mon, species) && this.formOf(mon, species) === Number(b)) ? 1 : 0 };
      // Todos los del equipo, a esa forma.
      case 'change_species':
        for (const [slot, mon] of this.party.entries()) if (this.isOf(mon, species)) await this.setForm(slot, Number(b));
        return {};
      default: return null;
    }
  }
}
