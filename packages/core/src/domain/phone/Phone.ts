import { BOX_SIZE, TOTAL_BOXES, boxContents } from '../storage/PokemonStorage';
import type { PlayerState } from '../player/PlayerState';
import type { RandomSource } from '../services/RandomSource';

/** Alguien de la agenda del teléfono. Lo que dice lo lleva su guion, que sirve para llamarlo y para cuando llama él. */
export interface PhoneContact {
  readonly id: string;
  /** Claves de texto de su nombre y de a qué se dedica. */
  readonly name: string;
  readonly job: string;
  /** Está apuntado si la tiene puesta. */
  readonly flag: string;
  /** Su mapa y la zona de la región en la que está. */
  readonly map: string;
  readonly section: string;
  readonly script: string;
  /** Llama por su cuenta, y lo a menudo que lo hace: su puesto en `incoming.weights`. Sin él, nunca. */
  readonly group?: number;
  /** A esas horas no llama. */
  readonly busyHours?: readonly number[];
  /** Ni mientras esa variable valga entre esos dos números, o esa bandera esté puesta. */
  readonly busyVar?: { readonly variable: string; readonly from: number; readonly to: number };
  readonly busyFlag?: string;
  /** Su entrenador, del que puede nombrar un Pokémon. */
  readonly trainer?: string;
  /** Pesca: de los salvajes de su mapa nombra uno de caña. */
  readonly fishes?: boolean;
  /** Un número por mapa del jugador, para que hable del sitio; `elsewhere`, en los demás. */
  readonly places?: string;
  /** Su puesto en la agenda al ordenarla por clase, por nombre y por sitio. */
  readonly sort: readonly number[];
}

/** Cuándo pasa algo por lo que alguien llama. Todo lo que se diga tiene que cumplirse. */
export interface PhoneCondition {
  readonly flags?: readonly string[];
  readonly unless?: readonly string[];
  /** Capturados distintos: desde cuántos y hasta cuántos (sin llegar). */
  readonly caught?: readonly [from: number, to: number];
  /** Se ha tenido este Pokémon. */
  readonly owned?: string;
  /** No cabe nada más en las cajas. */
  readonly boxesFull?: boolean;
  /** Pasos dados en bici. */
  readonly bikeSteps?: number;
}

/** Una llamada por algo que ha pasado. */
export interface PhoneTrigger {
  readonly contact: string;
  readonly script: string;
  readonly when: PhoneCondition;
  /** Suena en el acto; si no, cuando toque una llamada. */
  readonly now?: boolean;
  /** Se pone al cumplirse, aunque no se tenga su número. */
  readonly sets?: string;
  /** Ya lo ha contado: se pone al llamar y se quita cuando deja de cumplirse, para poder contarlo otra vez. */
  readonly told?: string;
}

/** El teléfono de un juego. Sin él, no hay. */
export interface PhoneConfig {
  /** Se tiene el aparato. */
  readonly flag: string;
  readonly contacts: readonly PhoneContact[];
  /** El guion que enseña el mapa del aparato; sin él, no lleva mapa. */
  readonly mapScript?: string;
  /** Las variables que miran los guiones: si llama el contacto, si está en el mismo mapa y de qué sitio hablar. */
  readonly vars: { readonly incoming: string; readonly nearby: string; readonly place: string; readonly contact: string; readonly order: string; readonly bikeSteps: string };
  /** Los huecos de texto (STR_VAR_n): dónde está el jugador, dónde el contacto, un Pokémon suyo, un salvaje de su mapa, la caja abierta y lo que queda libre. */
  readonly slots: { readonly here: number; readonly there: number; readonly mon: number; readonly wild: number; readonly box: number; readonly free: number };
  /** Los mapas sin cobertura, para llamar y para que llamen. */
  readonly noOutgoing: readonly string[];
  readonly noIncoming: readonly string[];
  /** Las listas de `places`. */
  readonly places: Readonly<Record<string, { readonly maps: Readonly<Record<string, number>>; readonly elsewhere: number }>>;
  /** Cada cuántos minutos puede llamar alguien, con qué probabilidad (de 100) y el peso de cada grupo. */
  readonly incoming: { readonly minutes: number; readonly chance: number; readonly weights: readonly number[] };
  readonly triggers: readonly PhoneTrigger[];
  /** Lo que cambia cada día: banderas y variables que se quitan, y cuentas de días que, al acabarse, vuelven a empezar por un número al azar. */
  readonly daily?: { readonly flags: readonly string[]; readonly zero: readonly string[]; readonly countdowns: readonly { readonly variable: string; readonly days: number }[] };
  /** Lo que se dice sin cobertura (clave de texto). */
  readonly outOfArea: string;
}

/** Cómo se ordena la agenda: el puesto de `PhoneContact.sort` que manda. */
export type PhoneSort = 0 | 1 | 2;

/** Huecos libres en todas las cajas. */
export const freeBoxSpace = (player: PlayerState): number => {
  let used = 0;
  for (let box = 0; box < TOTAL_BOXES; box++) used += boxContents(player, box).length;
  return TOTAL_BOXES * BOX_SIZE - used;
};

/** Los contactos apuntados, en el orden que les ha dado el jugador; los nuevos van al final. */
export const phoneBook = (player: PlayerState, phone: PhoneConfig): readonly PhoneContact[] => {
  const place = (c: PhoneContact): number => player.getVar(`${phone.vars.order}${c.id}`) || Infinity;
  const known = phone.contacts.filter((c) => player.hasFlag(c.flag));
  // Infinity menos Infinity no es un número: los dos nuevos se quedan como están.
  return [...known].sort((a, b) => (place(a) === place(b) ? 0 : place(a) - place(b)));
};

/** Guarda ese orden: cada contacto apunta su puesto, desde 1. */
const saveOrder = (player: PlayerState, phone: PhoneConfig, contacts: readonly PhoneContact[]): PlayerState =>
  contacts.reduce((p, c, i) => p.setVar(`${phone.vars.order}${c.id}`, i + 1), player);

/** Ordena la agenda por clase, por nombre o por sitio. */
export const sortPhoneBook = (player: PlayerState, phone: PhoneConfig, by: PhoneSort): PlayerState =>
  saveOrder(player, phone, [...phoneBook(player, phone)].sort((a, b) => (a.sort[by] ?? 0) - (b.sort[by] ?? 0)));

/** Lleva un contacto de un puesto a otro. */
export const movePhoneContact = (player: PlayerState, phone: PhoneConfig, from: number, to: number): PlayerState => {
  const book = [...phoneBook(player, phone)];
  const [moved] = book.splice(from, 1);
  if (!moved) return player;
  book.splice(to, 0, moved);
  return saveOrder(player, phone, book);
};

/** ¿Ha pasado lo que dice? `caught`: cuántos Pokémon distintos se han capturado. */
export const phoneConditionMet = (player: PlayerState, phone: PhoneConfig, when: PhoneCondition, caught: number): boolean =>
  (when.flags ?? []).every((f) => player.hasFlag(f)) && !(when.unless ?? []).some((f) => player.hasFlag(f))
  && (!when.caught || (caught >= when.caught[0] && caught < when.caught[1]))
  && (!when.owned || player.data.pokedex.caught.includes(when.owned as never))
  && (!when.boxesFull || freeBoxSpace(player) === 0)
  && (!when.bikeSteps || player.getVar(phone.vars.bikeSteps) >= when.bikeSteps);

/** Lo que devuelve mirar los avisos: cómo queda el jugador y la llamada que toca, si toca. */
export interface PhoneTriggers {
  readonly player: PlayerState;
  readonly call: PhoneTrigger | null;
}

/** Mira lo que ha pasado. `ready`: ya toca una llamada, y vale también lo que no corre prisa. */
export const checkPhoneTriggers = (player: PlayerState, phone: PhoneConfig, caught: number, ready: boolean): PhoneTriggers => {
  let next = player;
  let call: PhoneTrigger | null = null;
  for (const trigger of phone.triggers) {
    const met = phoneConditionMet(next, phone, trigger.when, caught);
    // Lo que ya no pasa se podrá volver a contar.
    if (!met && trigger.told && next.hasFlag(trigger.told)) next = next.clearFlag(trigger.told);
    if (!met) continue;
    if (trigger.sets) next = next.setFlag(trigger.sets);
    const contact = phone.contacts.find((c) => c.id === trigger.contact);
    if (call || !contact || !next.hasFlag(contact.flag) || (trigger.told && next.hasFlag(trigger.told)) || !(trigger.now || ready)) continue;
    call = trigger;
    if (trigger.told) next = next.setFlag(trigger.told);
  }
  return { player: next, call };
};

/** Quién llama porque sí (`PhoneBook_GetRandomCaller`): se sortea el grupo y, de los suyos que pueden, uno que no haya llamado hace poco. */
export const randomCaller = (player: PlayerState, phone: PhoneConfig, map: string, hour: number, recent: readonly string[], random: RandomSource): PhoneContact | null => {
  const { weights } = phone.incoming;
  let roll = random.nextInt(Math.max(1, weights.reduce((sum, w) => sum + w, 0)));
  const group = weights.findIndex((w) => (roll -= w) < 0);
  const able = phone.contacts.filter((c) => c.group === group && player.hasFlag(c.flag) && c.map !== map && !c.busyHours?.includes(hour)
    && !(c.busyFlag && player.hasFlag(c.busyFlag)) && !(c.busyVar && player.getVar(c.busyVar.variable) >= c.busyVar.from && player.getVar(c.busyVar.variable) <= c.busyVar.to));
  // Cuando ya han llamado todos, se empieza otra vez.
  const fresh = able.filter((c) => !recent.includes(c.id));
  const choices = fresh.length > 0 ? fresh : able;
  return choices[random.nextInt(Math.max(1, choices.length))] ?? null;
};

/** Lo que cambia en la agenda con los días. */
export const phoneDaysPassed = (player: PlayerState, phone: PhoneConfig, days: number, random: RandomSource): PlayerState => {
  const { daily } = phone;
  if (!daily) return player;
  let next = daily.flags.reduce((p, f) => p.clearFlag(f), player);
  next = daily.zero.reduce((p, v) => p.setVar(v, 0), next);
  for (const { variable, days: longest } of daily.countdowns) {
    const left = next.getVar(variable) - days;
    next = next.setVar(variable, left >= 0 ? left : random.nextInt(longest) + 1);
  }
  return next;
};
