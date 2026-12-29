/** La agenda del Pokégear tal como está en HeartGold: los contactos, lo que dice cada llamada y desde dónde se puede llamar. */
import type { HeartGoldSource } from './source';

/** Un contacto de la agenda (`files/tel/pmtel_book.json`). */
export interface PhoneEntry {
  /** `PHONE_CONTACT_JOEY`. */
  readonly id: string;
  /** Cómo se le responde: 0, un entrenador cualquiera; del 1 al 14, alguien con su propia conversación. */
  readonly type: number;
  readonly trainerClass: string;
  readonly trainerId: string;
  readonly mapId: string;
  /** Lo que regala tras una revancha. */
  readonly gift: string;
  /** Lo que dice si se le llama estando a su lado (`PHONE_SCRIPT_029`). */
  readonly phoneScriptIfLocal: string;
  /** Su juego de saludos; 255, ninguno. */
  readonly unkC: number;
  /** El día y el momento en que acepta una revancha. */
  readonly rematchWeekday: string;
  readonly rematchTimeOfDay: string;
  /** Lo a menudo que llama: 0, más; 2, menos. */
  readonly unkF: number;
  /** Su puesto al ordenar por clase, por nombre y por sitio. */
  readonly sortParam: readonly number[];
}

/** Un texto: su banco (`0675`) y su número. */
export type Message = readonly [bank: string, index: number];

/** Lo que dice una llamada y lo que deja hecho (`gPhoneCallScriptDef`). */
export interface PhoneSpeech {
  /** Lo que se le dice a él y a ella. */
  readonly male: Message;
  readonly female: Message;
  readonly kind: 'NONE' | 'FLAG' | 'REMATCH' | 'ITEM' | 'WORD';
  readonly param0: number;
  /** La bandera, el objeto o el primer texto de las palabras al azar. */
  readonly param1: string;
}

/** Una de las cosas que puede contar un entrenador, y cuándo (`sGenericPhoneCallHeaders`). */
export interface PhoneTopic {
  readonly when: string;
  readonly chance: number;
  /** 2, un texto al azar de once. */
  readonly style: number;
  readonly speech: number;
}

/** Todo lo de la agenda. */
export interface PhoneData {
  readonly entries: readonly PhoneEntry[];
  /** El banco de textos de cada contacto. */
  readonly banks: readonly string[];
  /** Lo que se dice en cada `PHONE_SCRIPT_nnn`, por su número. */
  readonly speeches: ReadonlyMap<number, PhoneSpeech>;
  /** Los ocho temas al llamarlo y los ocho cuando llama él, por contacto. */
  readonly topics: readonly { readonly outgoing: readonly PhoneTopic[]; readonly incoming: readonly PhoneTopic[] }[];
  /** Cada juego de saludos: mañana, día y noche, él y ella; y otra vez cuando llama el contacto. */
  readonly greetings: readonly (readonly Message[])[];
  /** Los sitios de los que habla el amigo de la infancia, en orden, y qué hace falta para que cuente algo de cada uno. */
  readonly friendMaps: readonly string[];
  readonly friendLevels: readonly number[];
  /** Los equipos de revancha de cada entrenador, del primero al último; `null` en los huecos. */
  readonly rematches: ReadonlyMap<string, readonly (string | null)[]>;
}

const PHONE = 'src/application/pokegear/phone';
/** Cuántos temas tiene cada contacto en cada sentido. */
const TOPICS = 8;

/** Un `msg_0675_00006` como banco y número. */
export const messageOf = (text: string): Message => {
  const m = /msg_(\d{4})_(\d{5})/.exec(text);
  return [m?.[1] ?? '0000', Number(m?.[2] ?? 0)];
};

/** Lo que dice cada llamada, por su número. */
const readSpeeches = (text: string): Map<number, PhoneSpeech> => {
  const pattern = /\/\/ PHONE_SCRIPT_(\d+)\s*\{\s*\.msgIds = \{ (\w+), (\w+) \},\s*\.scriptType = PHONESCRIPTTYPE_(\w+),\s*\.param0 = ([^,]+),\s*\.param1 = ([^,]+),/g;
  return new Map([...text.matchAll(pattern)].map((m) => [Number(m[1]), {
    male: messageOf(m[2] ?? ''), female: messageOf(m[3] ?? ''),
    kind: (m[4] === 'UNK1' ? 'FLAG' : m[4]) as PhoneSpeech['kind'], param0: Number(m[5]), param1: (m[6] ?? '').trim(),
  }]));
};

/** Los temas de todos los contactos: cada fila, y las vacías que cierran la lista de cada uno. */
const readTopics = (text: string): PhoneData['topics'] => {
  const table = text.split('sGenericPhoneCallHeaders[] = {')[1] ?? '';
  const row = /PHONE_GENERIC_(?:TERM|NULL)|\.type = PHONECALLGENERIC_(\w+),\s*\.chance = (\w+),\s*\.scriptType = (\w+),\s*\.scriptID = PHONE_SCRIPT_(\w+)/g;
  const rows = [...table.matchAll(row)].map((m) => (m[1] ? { when: m[1], chance: Number(m[2]), style: Number(m[3]), speech: Number(m[4]) } : null));
  /** Los temas desde `from` hasta el primer hueco. */
  const until = (from: number): PhoneTopic[] => {
    const part = rows.slice(from, from + TOPICS);
    const end = part.indexOf(null);
    return (end < 0 ? part : part.slice(0, end)) as PhoneTopic[];
  };
  return Array.from({ length: Math.floor(rows.length / (TOPICS * 2)) }, (_, i) => ({ outgoing: until(i * TOPICS * 2), incoming: until(i * TOPICS * 2 + TOPICS) }));
};

/** Los equipos de revancha (`sTrainerRematchSets`): el primero de la fila es a quién pertenece. */
const readRematches = (text: string): Map<string, (string | null)[]> => {
  const table = /sTrainerRematchSets\[\]\[6\] = \{([\s\S]*?)\n\};/.exec(text)?.[1] ?? '';
  return new Map([...table.matchAll(/\{([^}]*)\}/g)].map((m) => {
    const [base = '', ...teams] = (m[1] ?? '').split(',').map((t) => t.trim()).filter(Boolean);
    // La lista acaba en el primer TRAINER_NONE; los 0xFFFF son saltos.
    const end = teams.indexOf('TRAINER_NONE');
    return [base, (end < 0 ? teams : teams.slice(0, end)).map((t) => (t.startsWith('TRAINER_') ? t : null))];
  }));
};

/** Lee la agenda entera. Sin ella en el decompilado, sale vacía. */
export const readPhone = (source: HeartGoldSource): PhoneData | null => {
  if (!source.exists('files/tel/pmtel_book.json')) return null;
  const headers = source.text(`${PHONE}/phone_generic_headers.c`);
  const greetings = /sGreetingMsgIDs\[\]\[12\] = \{([\s\S]*?)\n\};/.exec(headers)?.[1] ?? '';
  const friend = source.text(`${PHONE}/scripts/phone_scripts_childhood_friend.c`);
  const messageBanks = /sPhoneMessageGmm\[\] = \{([\s\S]*?)\n\};/.exec(source.text('src/phonebook_dat.c'))?.[1] ?? '';
  const levels = /gEthanLyraRandomMsgConditions\[\] = \{([\s\S]*?)\n\};/.exec(source.text(`${PHONE}/extra_ethan_lyra_data.c`))?.[1] ?? '';
  return {
    entries: source.json<{ readonly pmtel_book: readonly PhoneEntry[] }>('files/tel/pmtel_book.json').pmtel_book,
    banks: [...messageBanks.matchAll(/NARC_msg_msg_(\d{4})_bin/g)].map((m) => m[1] ?? ''),
    speeches: readSpeeches(source.text(`${PHONE}/phone_script_defs.c`)),
    topics: readTopics(headers),
    greetings: [...greetings.matchAll(/\{([^}]*)\}/g)].map((m) => (m[1] ?? '').split(',').filter((t) => t.trim()).map(messageOf)),
    friendMaps: [...(/u16 ov101_021F86CC\[\] = \{([\s\S]*?)\};/.exec(friend)?.[1] ?? '').matchAll(/MAP_\w+/g)].map((m) => m[0]),
    friendLevels: [...levels.matchAll(/\d+/g)].map((m) => Number(m[0])),
    rematches: readRematches(source.text('src/trainer_rematch.c')),
  };
};
