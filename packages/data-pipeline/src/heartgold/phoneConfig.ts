/** La agenda del Pokégear como la lee el motor (`GameConfig.phone`), y los nombres que salen en ella. */
import type { PhoneConfig, PhoneContact, PhoneTrigger } from '@pokejs/core';
import type { MapHeader } from './headers';
import type { PhoneData, PhoneEntry } from './phone';
import { KENJI, PHONE_VARS, contactFlag, contactName, giftVar, isPhoneTrainer, phoneScript, safariCallFlag, seekingFlag, triggerFlag } from './phoneScripts';
import { SAVINGS_VARS } from './savings';
import { variableName } from './translate';

/** El Pokégear, que da mamá. */
const POKEGEAR = 'FLAG_GOT_POKEGEAR';
/** Los que llaman por su cuenta: entrenadores, Buena, el amigo de la infancia, los líderes e Irwin. */
const CALLERS: ReadonlySet<number> = new Set([0, 10, 11, 12, 14]);
const [BUENA, FRIEND, MOTHER] = [10, 11, 1];
/** El banco de textos del teléfono y, en él, a qué se dedican los que no son entrenadores. */
const TEXTS = { bank: '0271', outOfArea: 37 } as const;
const JOBS: Readonly<Record<string, number>> = {
  TRAINERCLASS_PHONE_POKEMON_PROFESSOR: 38, TRAINERCLASS_PHONE_CHILDHOOD_FRIEND: 39, TRAINERCLASS_PHONE_POKE_BALL_CREATOR: 40, TRAINERCLASS_PHONE_DAY_CARE: 41,
  TRAINERCLASS_PHONE_RADIO_PERSONALITY: 42, TRAINERCLASS_PHONE_POKE_MANIAC: 43, TRAINERCLASS_PHONE_SAFARI_WARDEN: 44,
};
/** El texto de mamá para casi todos los sitios. */
const MOM_ELSEWHERE = 12;

export interface PhoneParts {
  readonly data: PhoneData;
  readonly headers: readonly MapHeader[];
  /** El nombre en el motor de un mapa del original, si se saca. */
  readonly mapName: (constant: string) => string | null;
  /** Un texto de un banco. */
  readonly message: (bank: string, index: number) => string;
  /** El nombre de una clase de entrenador. */
  readonly className: (constant: string) => string;
}

/** Lo que sale: la configuración y los textos con sus claves. */
export interface Phone {
  readonly config: PhoneConfig;
  readonly texts: Readonly<Record<string, string>>;
}

/** Un contacto. */
const contactOf = (entry: PhoneEntry, { headers, mapName }: PhoneParts): PhoneContact => {
  const name = contactName(entry.id);
  return {
    id: name, name: `phone.name.${name.toLowerCase()}`, job: `phone.job.${entry.trainerClass.replace('TRAINERCLASS_', '').toLowerCase()}`, 
    // El de mamá viene ya apuntado en el aparato (SavePokegear_PhonebookInit).
    flag: entry.type === MOTHER ? 'FLAG_GOT_POKEGEAR' : contactFlag(entry.id),
    map: mapName(entry.mapId) ?? '', section: headers.find((h) => h.constant === entry.mapId)?.fields['mapsec'] ?? '', script: phoneScript(name),
    ...(CALLERS.has(entry.type) ? { group: entry.unkF } : {}),
    // Buena no llama durante su programa ni con el Team Rocket en la Torre Radio.
    ...(entry.type === BUENA ? { busyHours: [2, 5, 8, 11, 14, 17, 20, 23], busyVar: { variable: 'VAR_SCENE_ROCKET_TAKEOVER', from: 2, to: 4 } } : {}),
    // En el Parque Nacional no se llama durante el concurso.
    ...(entry.mapId === 'MAP_NATIONAL_PARK' ? { busyFlag: 'FLAG_UNK_996' } : {}),
    ...(isPhoneTrainer(entry) ? { trainer: entry.trainerId } : {}), ...(entry.trainerClass === 'TRAINERCLASS_FISHERMAN' ? { fishes: true } : {}),
    ...(entry.type === MOTHER ? { places: 'mother' } : entry.type === FRIEND ? { places: 'friend' } : {}),
    sort: entry.sortParam.slice(0, 3),
  };
};

/** Lo que hace que llame alguien (`GearPhoneRingManager_*`). */
const TRIGGERS: readonly PhoneTrigger[] = [
  // El huevo de Elm se ha abierto: queda apuntado aunque no se tenga su número.
  { contact: 'PROF__ELM', script: phoneScript('ELM_Hatched'), when: { flags: ['FLAG_GOT_EGG_FROM_ELMS_ASSISTANT'], unless: ['FLAG_SYS_HATCHED_TOGEPI_EGG'], owned: 'togepi' }, now: true, sets: 'FLAG_SYS_HATCHED_TOGEPI_EGG' },
  { contact: 'PROF__ELM', script: phoneScript('ELM_Pokerus'), when: { flags: [triggerFlag('CALL_TRIGGER_ELM_POKERUS')] } },
  // Mamá ha comprado algo con los ahorros.
  { contact: 'MOTHER', script: phoneScript('MOTHER_Bought'), when: { flags: [SAVINGS_VARS.notice] } },
  { contact: 'BIKE_SHOP', script: phoneScript('BIKE_SHOP'), when: { unless: ['FLAG_SYS_GOT_BIKE_SHOP_CALL'], bikeSteps: 1024 }, now: true },
  { contact: 'BILL', script: phoneScript('BILL_Full'), when: { unless: ['FLAG_SYS_GOT_BILL_PC_FULL_CALL'], boxesFull: true }, now: true },
  // El guarda de la Zona Safari: la segunda prueba, los objetos y los Pokémon nuevos.
  ...['Test', 'First', 'More', 'Last', 'All', 'News'].map((call): PhoneTrigger => ({ contact: 'BAOBA', script: phoneScript(`BAOBA_${call}`), when: { flags: [safariCallFlag(call)] }, ...(call === 'News' ? {} : { now: true }) })),
  // La guardería avisa del primer huevo; de los demás, solo si se le pide.
  { contact: 'DAY_C_MAN', script: phoneScript('DAY_C_MAN'), when: { flags: ['FLAG_PENDING_DAYCARE_EGG'], unless: ['FLAG_SYS_TRIGGER_EGG_CALL'] }, now: true, told: 'FLAG_PHONE_EGG_TOLD' },
  { contact: 'DAY_C_MAN', script: phoneScript('DAY_C_MAN'), when: { flags: ['FLAG_PENDING_DAYCARE_EGG', 'FLAG_SYS_TRIGGER_EGG_CALL', 'FLAG_SYS_SUBSCRIBED_TO_EGG_CALLS'] }, now: true, told: 'FLAG_PHONE_EGG_TOLD_AGAIN' },
  // Oak, cada cincuenta capturados: de FLAG_UNK_989 en adelante, una por llamada.
  ...Array.from({ length: 9 }, (_, i): PhoneTrigger => ({
    contact: 'PROF__OAK', script: phoneScript(`OAK_Caught${i + 1}`), when: { unless: [`FLAG_UNK_${(0x989 + i).toString(16).toUpperCase()}`], caught: [(i + 1) * 50, i === 8 ? 10_000 : (i + 2) * 50] },
  })),
];

/** La agenda entera, con lo que se lee en ella. */
export const phoneConfig = (parts: PhoneParts, eggFlag: string): Phone => {
  const { data, headers, mapName, message, className } = parts;
  /** Los mapas cuya cabecera cumple algo. */
  const mapsWhere = (test: (fields: MapHeader['fields']) => boolean): string[] => headers.filter((h) => test(h.fields)).flatMap((h) => mapName(h.constant) ?? []);
  /** Un número por mapa, solo de los que se sacan. */
  const numbered = (rows: readonly (readonly [constant: string, n: number])[]): Record<string, number> => Object.fromEntries(rows.flatMap(([constant, n]) => {
    const name = mapName(constant);
    return name ? [[name, n] as const] : [];
  }));
  const contacts = data.entries.map((e) => contactOf(e, parts));
  const kenji = data.entries.find((e) => e.type === 6)?.id ?? '';
  const config: PhoneConfig = {
    flag: POKEGEAR, contacts, mapScript: phoneScript('Map'),
    vars: {
      incoming: variableName(PHONE_VARS.incoming), nearby: variableName(PHONE_VARS.nearby), place: variableName(PHONE_VARS.place), contact: 'VAR_0x8004', order: 'VAR_PHONE_ORDER_', bikeSteps: 'VAR_PHONE_BIKE_STEPS',
    },
    // Los huecos 2, 3, 10 y 11 del original (`textSlot`).
    slots: { here: 3, there: 5, mon: 12, wild: 13, box: 12, free: 13 },
    noOutgoing: mapsWhere((f) => f['outgoingCalls'] === 'FALSE'), noIncoming: mapsWhere((f) => f['incomingCalls'] === 'FALSE'),
    places: {
      mother: { maps: numbered(headers.map((h) => [h.constant, Number(h.fields['momCallIntroParam'] ?? MOM_ELSEWHERE)] as const).filter(([, n]) => n !== MOM_ELSEWHERE)), elsewhere: MOM_ELSEWHERE },
      friend: { maps: numbered(data.friendMaps.map((m, i) => [m, i] as const)), elsewhere: data.friendMaps.length },
    },
    incoming: { minutes: 10, chance: 51, weights: [500, 300, 200] },
    triggers: TRIGGERS.map((t) => ({ ...t, when: { ...t.when, ...(t.when.flags ? { flags: t.when.flags.map((f) => (f === 'FLAG_PENDING_DAYCARE_EGG' ? eggFlag : f)) } : {}) } })),
    ...(kenji ? { daily: { flags: [KENJI.active, seekingFlag(kenji)], zero: [giftVar(kenji)], countdowns: [{ variable: KENJI.wait, days: 6 }] } } : {}),
    outOfArea: 'phone.out_of_area',
  };
  const texts: Record<string, string> = { [config.outOfArea]: message(TEXTS.bank, TEXTS.outOfArea) };
  data.entries.forEach((entry, i) => {
    const contact = contacts[i] as PhoneContact;
    const job = JOBS[entry.trainerClass];
    texts[contact.name] = message(data.banks[i] ?? '', 0).toUpperCase();
    texts[contact.job] = (job === undefined ? className(entry.trainerClass) : message(TEXTS.bank, job)).toUpperCase();
  });
  return { config, texts };
};
