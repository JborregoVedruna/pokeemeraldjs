import type { GameConfig } from '../../domain/config/GameConfig';
import {
  checkPhoneTriggers, freeBoxSpace, movePhoneContact, phoneBook, randomCaller, sortPhoneBook, type PhoneConfig, type PhoneContact, type PhoneSort,
} from '../../domain/phone/Phone';
import { isOnBike } from '../../domain/player/PlayerState';
import { boxName, currentBox } from '../../domain/storage/PokemonStorage';
import type { TrainerId } from '../../domain/trainer/Trainer';
import { timeOfDay } from '../../domain/world/TimeOfDay';
import type { MapId } from '../../domain/world/WorldMap';
import { text } from '../../shared/Texts';
import type { IDataRepositoryPort } from '../ports/driven/IDataRepositoryPort';
import type { IRandomPort } from '../ports/driven/IRandomPort';
import type { GameSession } from '../session/GameSession';

/** Un contacto como sale en la agenda. */
export interface PhoneListing {
  readonly id: string;
  readonly name: string;
  readonly job: string;
  readonly place: string;
}

/** Lo que se le deja listo al guion de una llamada. */
export interface PhoneCallData {
  readonly temps: Readonly<Record<string, number>>;
  /** Por su puesto: el 0 es STR_VAR_1. */
  readonly strVars: Readonly<Record<number, string>>;
}

/** Lo que el teléfono necesita de quien lo usa. */
export interface PhoneEnvironment {
  readonly config: () => Promise<GameConfig>;
  readonly now: () => number;
  /** Lanza un guion con esas variables puestas. */
  readonly run: (script: string, temps: Readonly<Record<string, number>>) => Promise<void>;
}

/** Cuántos de los que han llamado se recuerdan, para que no repitan. */
const RECENT = 20;

/** El teléfono: la agenda, llamar y que llamen. Lo que se dice va en los guiones del juego. */
export class PhoneService {
  /** El minuto de la última vez que pudo llamar alguien, y quiénes lo han hecho ya. */
  private last: number | null = null;
  private recent: readonly string[] = [];

  constructor(private readonly session: GameSession, private readonly repository: IDataRepositoryPort, private readonly random: IRandomPort, private readonly env: PhoneEnvironment) {}

  /** ¿Tiene el jugador un teléfono? */
  async available(): Promise<boolean> {
    return (await this.phone()) !== null;
  }

  /** El teléfono del juego, si lo hay y el jugador ya lo tiene. */
  private async phone(): Promise<PhoneConfig | null> {
    const { phone } = await this.env.config();
    return phone && this.session.requirePlayer().hasFlag(phone.flag) ? phone : null;
  }

  /** La agenda, en su orden. */
  async list(): Promise<readonly PhoneListing[]> {
    const phone = await this.phone();
    if (!phone) return [];
    const { sections } = await this.repository.getRegionMap();
    return phoneBook(this.session.requirePlayer(), phone).map((c) => ({ id: c.id, name: text(c.name), job: text(c.job), place: sections[c.section]?.name ?? '' }));
  }

  /** Ordena la agenda. */
  async sort(by: PhoneSort): Promise<void> {
    const phone = await this.phone();
    if (phone) this.session.player = sortPhoneBook(this.session.requirePlayer(), phone, by);
  }

  /** Cambia un contacto de sitio en la agenda. */
  async move(from: number, to: number): Promise<void> {
    const phone = await this.phone();
    if (phone) this.session.player = movePhoneContact(this.session.requirePlayer(), phone, from, to);
  }

  /** Llama a un contacto. Devuelve lo que se dice si no se puede, o `null` si se ha hablado. */
  async call(id: string): Promise<string | null> {
    const phone = await this.phone();
    const contact = phone?.contacts.find((c) => c.id === id);
    if (!phone || !contact) return null;
    if (phone.noOutgoing.includes(String(this.session.requirePlayer().mapId))) return text(phone.outOfArea);
    await this.env.run(contact.script, { [phone.vars.incoming]: 0 });
    return null;
  }

  /**
   * Un paso del jugador (`GearPhoneRingManager_Update`): mira si ha pasado algo por lo que alguien llame y, cada pocos minutos, si llama alguien porque sí.
   * Devuelve si ha sonado.
   */
  async step(): Promise<boolean> {
    const phone = await this.phone();
    if (!phone) return false;
    const { bikeSteps, incoming } = phone.vars;
    let player = this.session.requirePlayer();
    if (isOnBike(player.data.movementMode)) player = player.setVar(bikeSteps, Math.min(0xffff, player.getVar(bikeSteps) + 1));
    this.session.player = player;
    // Sin cobertura no llama nadie, y lo que haya pasado se cuenta después.
    if (phone.noIncoming.includes(String(player.mapId))) return false;
    const minute = Math.floor(this.env.now() / 60_000);
    // La primera vez se empieza a contar.
    this.last ??= minute;
    const ready = minute - this.last >= phone.incoming.minutes || minute < this.last;
    const checked = checkPhoneTriggers(player, phone, player.data.pokedex.caught.length, ready);
    this.session.player = checked.player;
    if (checked.call) {
      this.last = minute;
      await this.env.run(checked.call.script, { [incoming]: 1 });
      return true;
    }
    if (!ready) return false;
    this.last = minute;
    // Aun tocando, la mitad de las veces no llama nadie.
    if (this.random.nextInt(100) >= phone.incoming.chance) return false;
    const caller = randomCaller(checked.player, phone, String(player.mapId), new Date(this.env.now()).getHours(), this.recent, this.random);
    if (!caller) return false;
    // Si ya habían llamado todos, la lista vuelve a empezar con él.
    this.recent = this.recent.includes(caller.id) ? [caller.id] : [...this.recent, caller.id].slice(-RECENT);
    await this.env.run(caller.script, { [incoming]: 1 });
    return true;
  }

  /** Prepara una llamada: dónde está cada uno y de qué Pokémon hablar. `index`, el puesto del contacto en la configuración. */
  async prepare(index: number): Promise<PhoneCallData> {
    const { phone } = await this.env.config();
    const contact = phone?.contacts[index];
    if (!phone || !contact) return { temps: {}, strVars: {} };
    const { slots, vars } = phone;
    const { sections } = await this.repository.getRegionMap();
    const here = this.session.currentMap;
    const places = contact.places ? phone.places[contact.places] : undefined;
    const strVars: Record<number, string> = { [slots.here - 1]: here?.data.regionName ?? '', [slots.there - 1]: sections[contact.section]?.name ?? '' };
    const mon = await this.trainerMon(contact);
    const wild = contact.trainer ? await this.wildMon(contact) : null;
    // Lo que no se sepa no se toca: puede ser de otra cosa.
    if (mon) strVars[slots.mon - 1] = mon;
    if (wild) strVars[slots.wild - 1] = wild;
    return {
      temps: { [vars.nearby]: contact.map === String(here?.id) ? 1 : 0, [vars.place]: places ? places.maps[String(here?.id)] ?? places.elsewhere : 0 },
      strVars,
    };
  }

  /** La caja abierta y cuánto queda libre en todas. */
  async boxSpace(): Promise<{ readonly free: number; readonly strVars: PhoneCallData['strVars'] }> {
    const { phone } = await this.env.config();
    const player = this.session.requirePlayer();
    const free = freeBoxSpace(player);
    return { free, strVars: phone ? { [phone.slots.box - 1]: boxName(player, currentBox(player)), [phone.slots.free - 1]: String(free) } : {} };
  }

  /** El nombre de una especie, en mayúsculas como en los guiones. */
  private async nameOf(id: string | undefined): Promise<string | null> {
    return id ? (await this.repository.getAllSpecies()).get(id as never)?.name.toUpperCase() ?? null : null;
  }

  /** Uno del equipo de su entrenador. */
  private async trainerMon({ trainer }: PhoneContact): Promise<string | null> {
    if (!trainer) return null;
    const { party } = await this.repository.getTrainer(trainer as TrainerId);
    return this.nameOf(party[this.random.nextInt(Math.max(1, party.length))]?.speciesId);
  }

  /** Un salvaje de su mapa a esta hora: de la hierba o, si pesca, de la caña buena. */
  private async wildMon(contact: PhoneContact): Promise<string | null> {
    const config = await this.env.config();
    const map = await this.repository.getMap(contact.map as MapId);
    const now = timeOfDay(new Date(this.env.now()).getHours(), config.timesOfDay);
    const table = map.encounterTable(contact.fishes ? 'fishing_good' : 'land', { now, fallback: null });
    const slots = table?.slots ?? [];
    // Donde no hay salvajes, el original dice siempre el mismo; aquí, uno de los suyos.
    return (await this.nameOf(slots[this.random.nextInt(Math.max(1, slots.length))]?.speciesId)) ?? this.trainerMon(contact);
  }
}
