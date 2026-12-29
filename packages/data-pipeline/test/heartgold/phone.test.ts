import { describe, expect, it } from 'vitest';
import type { MapHeader } from '../../src/heartgold/headers';
import { readPhone, type PhoneData, type PhoneEntry, type PhoneSpeech } from '../../src/heartgold/phone';
import { phoneConfig } from '../../src/heartgold/phoneConfig';
import { isPhoneTrainer, phoneBank, trainerPhone } from '../../src/heartgold/phoneScripts';
import { translateBank, type Label } from '../../src/heartgold/translate';
import { sourceOf } from './nitro';
import { contextOf, lineOf } from './translate.kit';

/** Un contacto; sin decir más, Joey. */
const entryOf = (id: string, extra: Partial<PhoneEntry> = {}): PhoneEntry => ({
  id: `PHONE_CONTACT_${id}`, type: 0, trainerClass: 'TRAINERCLASS_YOUNGSTER', trainerId: 'TRAINER_JOEY', mapId: 'MAP_ROUTE_30', gift: 'ITEM_HP_UP', phoneScriptIfLocal: 'PHONE_SCRIPT_029', unkC: 0,
  rematchWeekday: 'RTC_WEEK_MONDAY', rematchTimeOfDay: 'TIMEOFDAY_WILD_DAY', unkF: 1, sortParam: [3, 2, 1, 0], ...extra,
});
/** Alguien que no combate. */
const someone = (id: string, type: number, extra: Partial<PhoneEntry> = {}): PhoneEntry => entryOf(id, { type, trainerId: 'TRAINER_NONE', gift: 'ITEM_NONE', unkC: 255, ...extra });
const topic = (when: string, speech: number, style = 0) => ({ when, chance: 50, style, speech });
const speechOf = (n: number, extra: Partial<PhoneSpeech> = {}): PhoneSpeech => ({ male: ['0675', n], female: ['0675', n + 1], kind: 'NONE', param0: 0, param1: '0', ...extra });

const ENTRIES = [
  entryOf('JOEY'), someone('MOTHER', 1), someone('PROF__ELM', 2), someone('PROF__OAK', 3), someone('KURT', 4), someone('BIKE_SHOP', 5), entryOf('KENJI', { type: 6, trainerId: 'TRAINER_KENJI' }), someone('BILL', 7),
  someone('DAY_C_MAN', 8), someone('DAY_C_LADY', 9), someone('BUENA', 10, { unkF: 1 }), someone('ETHAN', 11), someone('LYRA', 11), entryOf('FALKNER', { type: 12, trainerId: 'TRAINER_FALKNER', gift: 'ITEM_NONE' }), someone('BAOBA', 13),
  someone('IRWIN', 14), entryOf('TWINS', { trainerClass: 'TRAINERCLASS_TWINS', trainerId: 'TRAINER_TWINS', gift: 'ITEM_CHERI_BERRY', mapId: 'MAP_NATIONAL_PARK' }),
  entryOf('RALPH', { trainerClass: 'TRAINERCLASS_FISHERMAN', trainerId: 'TRAINER_RALPH', gift: 'ITEM_NONE' }),
];
/** Todas las clases de tema, y todo lo que puede dejar hecho una llamada. */
const TOPICS = [
  topic('FIGHTPOSTROCKETS', 60), topic('FIGHTPOSTROCKETS', 61), topic('POSTROCKETWEEKTIME', 62), topic('FIGHTPOSTROCKETSNOTBUGCONTEST', 63), topic('GIFTNOTBUGCONTEST', 64), topic('BUGCONTESTDAYS', 65), topic('DURINGROCKETS', 66),
  topic('NONE', 67, 2),
];
const DATA: PhoneData = {
  entries: ENTRIES, banks: ENTRIES.map((_, i) => String(700 + i).padStart(4, '0')),
  speeches: new Map(Array.from({ length: 200 }, (_, n) => [n, speechOf(n)] as [number, PhoneSpeech]).concat([
    [60, speechOf(60, { kind: 'REMATCH', param0: 1 })], [61, speechOf(61, { kind: 'REMATCH', female: ['0675', 61] })], [62, speechOf(62, { kind: 'FLAG', param0: 1, param1: 'FLAG_A' })], [63, speechOf(63, { kind: 'FLAG', param1: 'FLAG_A' })],
    [64, speechOf(64, { kind: 'ITEM', param1: 'ITEM_CHERI_BERRY' })], [65, speechOf(65, { kind: 'ITEM', param1: 'ITEM_POKE_BALL' })], [66, speechOf(66, { kind: 'ITEM', param1: 'ITEM_NUGGET' })], [67, speechOf(67, { kind: 'WORD', param0: 2, param1: 'msg_0675_00090' })],
  ])),
  topics: ENTRIES.map((e) => (e.type === 0 && e.id !== 'PHONE_CONTACT_RALPH' ? { outgoing: TOPICS, incoming: TOPICS.slice(0, 2) } : { outgoing: [], incoming: [] })),
  greetings: [Array.from({ length: 12 }, (_, i) => ['0675', 100 + i] as const)], friendMaps: ['MAP_ROUTE_30', 'MAP_LOST'], friendLevels: [0, 1, 2, 3],
  rematches: new Map([['TRAINER_JOEY', ['TRAINER_JOEY', null, 'TRAINER_JOEY_3']]]),
};
/** Los guiones de esa agenda, ya traducidos. */
const labels: Readonly<Record<string, Label>> = translateBank(phoneBank(DATA), contextOf({ contacts: ENTRIES.map((e) => e.id) })).labels;

describe('leer la agenda del Pokégear', () => {
  const PHONE = 'src/application/pokegear/phone';
  const row = (when: string, speech: string): string => `{ .type = PHONECALLGENERIC_${when}, .chance = 100, .scriptType = 0, .scriptID = PHONE_SCRIPT_${speech} },\n`;
  const files = {
    'files/tel/pmtel_book.json': JSON.stringify({ pmtel_book: [entryOf('JOEY')] }),
    [`${PHONE}/phone_generic_headers.c`]: `x sGenericPhoneCallHeaders[] = {\n${row('NONE', '003')}${row('DURINGROCKETS', '004')}${'PHONE_GENERIC_NULL,\n'.repeat(6)}${row('NONE', '005').repeat(8)}};\nx sGreetingMsgIDs[][12] = {\n    { msg_0675_00001, msg_0675_00002 },\n};\n`,
    [`${PHONE}/scripts/phone_scripts_childhood_friend.c`]: 'const u16 ov101_021F86CC[] = {\n    MAP_ROUTE_30,\n    MAP_ROUTE_31,\n};\n',
    [`${PHONE}/extra_ethan_lyra_data.c`]: 'const u8 gEthanLyraRandomMsgConditions[] = {\n    0, 3,\n};\n',
    [`${PHONE}/phone_script_defs.c`]: '    // PHONE_SCRIPT_003\n    {\n        .msgIds = { msg_0675_00006, msg_0675_00007 },\n        .scriptType = PHONESCRIPTTYPE_UNK1,\n        .param0 = 1,\n        .param1 = FLAG_A,\n    },\n',
    'src/phonebook_dat.c': 'x sPhoneMessageGmm[] = {\n    NARC_msg_msg_0675_bin,\n    raro,\n};\n',
    'src/trainer_rematch.c': 'x sTrainerRematchSets[][6] = {\n    { TRAINER_JOEY, TRAINER_JOEY, 0xFFFF, TRAINER_JOEY_3, TRAINER_NONE, TRAINER_NONE },\n    { TRAINER_DOS, TRAINER_DOS },\n};\n',
  };

  it('saca los contactos, los temas, los saludos y los equipos de revancha', () => {
    const data = readPhone(sourceOf(files))!;
    expect(data.entries.map((e) => e.id)).toEqual(['PHONE_CONTACT_JOEY']);
    expect(data.banks).toEqual(['0675']);
    expect(data.speeches.get(3)).toEqual({ male: ['0675', 6], female: ['0675', 7], kind: 'FLAG', param0: 1, param1: 'FLAG_A' });
    // Una lista se corta en el primer hueco; la otra está llena.
    expect(data.topics.map((t) => [t.outgoing.map((x) => x.speech), t.incoming.length])).toEqual([[[3, 4], 8]]);
    expect(data.greetings).toEqual([[['0675', 1], ['0675', 2]]]);
    expect([data.friendMaps, data.friendLevels]).toEqual([['MAP_ROUTE_30', 'MAP_ROUTE_31'], [0, 3]]);
    expect([...data.rematches]).toEqual([['TRAINER_JOEY', ['TRAINER_JOEY', null, 'TRAINER_JOEY_3']], ['TRAINER_DOS', ['TRAINER_DOS']]]);
  });

  it('sin agenda no hay teléfono, y con los ficheros vacíos sale vacía', () => {
    expect(readPhone(sourceOf({}))).toBeNull();
    const empty = Object.fromEntries(Object.keys(files).map((f) => [f, f.endsWith('.json') ? '{"pmtel_book":[]}' : '']));
    expect(readPhone(sourceOf(empty))).toMatchObject({ entries: [], banks: [], topics: [], greetings: [], friendMaps: [], friendLevels: [] });
  });
});

describe('los guiones de las llamadas', () => {
  it('ninguno salta a otro que no existe, y todos acaban colgando', () => {
    const lost = Object.entries(labels).flatMap(([name, label]) => (label.kind === 'script' ? label.commands.flatMap((c) => c.args.filter((a) => typeof a === 'string' && a.startsWith('Script_Phone_') && !labels[a]).map((a) => `${name} → ${a}`)) : []));
    expect(lost).toEqual([]);
    expect(lineOf(labels, 'Script_Phone_HangUp')).toMatch(/^playse SEQ_SE_GS_PHONE_OFF; .*releaseall; end$/);
  });

  it('cada contacto tiene el suyo, y empieza con el tono', () => {
    for (const { id } of ENTRIES) expect(lineOf(labels, `Script_Phone_${id.replace('PHONE_CONTACT_', '')}`), id).toContain('special PreparePhoneCall');
    expect(lineOf(labels, 'Script_Phone_JOEY')).toMatch(/^lockall; setvar VAR_0x8004 0; .*setspeaker Text_0700_000; call Script_Phone_Ring; call Script_Phone_Clock; goto_if_eq VAR_0x8005 1 Script_Phone_JOEY_In0/);
  });

  it('un entrenador propone una revancha solo si no hay otra pendiente, ni un regalo, ni están los Rockets', () => {
    expect(lineOf(labels, 'Script_Phone_JOEY_Out0')).toMatch(/^goto_if_set FLAG_PHONE_SEEKING_JOEY Script_Phone_JOEY_Out1; goto_if_ne VAR_PHONE_GIFT_JOEY 0 Script_Phone_JOEY_Out1; goto_if_unset FLAG_BEAT_RADIO_TOWER_ROCKETS Script_Phone_JOEY_Out1/);
    // El último tema no tiene condiciones.
    expect(lineOf(labels, 'Script_Phone_JOEY_OutLast')).toBe('goto Script_Phone_Speech67_Any');
    // En el Parque Nacional, no durante el concurso.
    expect(lineOf(labels, 'Script_Phone_TWINS_Out4')).toContain('goto_if_set FLAG_UNK_996');
  });

  it('una llamada deja hecho lo suyo: la revancha, una bandera, un regalo o una palabra', () => {
    expect(lineOf(labels, 'Script_Phone_Speech60')).toMatch(/^setflag FLAG_PHONE_SEEKING_JOEY; call Script_Phone_Greeting0/);
    expect(lineOf(labels, 'Script_Phone_Speech61')).toMatch(/^clearflag FLAG_PHONE_SEEKING_JOEY/);
    expect(lineOf(labels, 'Script_Phone_Speech62')).toMatch(/^setflag FLAG_A/);
    expect(lineOf(labels, 'Script_Phone_Speech63')).toMatch(/^clearflag FLAG_A/);
    expect(lineOf(labels, 'Script_Phone_Speech64')).toContain('ITEM_SITRUS_BERRY');
    expect(lineOf(labels, 'Script_Phone_Speech65')).toContain('ITEM_ULTRA_BALL');
    expect(lineOf(labels, 'Script_Phone_Speech66')).toMatch(/^setvar VAR_PHONE_GIFT_JOEY ITEM_NUGGET/);
    expect(lineOf(labels, 'Script_Phone_Speech67_Any')).toContain('Text_0675_091');
  });

  it('sin temas, se cuelga', () => expect(lineOf(labels, 'Script_Phone_RALPH')).toMatch(/goto Script_Phone_HangUp$/));

  it('un entrenador vencido da su número, combate con el equipo que toque y entrega su regalo', () => {
    const name = trainerPhone('TRAINER_JOEY', '');
    expect(name).toEqual({ met: 'Script_Phone_Trainer_JOEY', won: 'Script_Phone_Trainer_JOEY_Won' });
    expect(lineOf(labels, name.won)).toContain('goto_if_set FLAG_PHONE_CONTACT_JOEY');
    expect(lineOf(labels, `${name.met}_Yes`)).toContain('setflag FLAG_PHONE_CONTACT_JOEY');
    // El hueco se salta, y el tercero espera a que la historia lo abra.
    expect(lineOf(labels, `${name.met}_Team2`)).toBe('goto Script_Phone_Trainer_JOEY_Team3');
    expect(lineOf(labels, `${name.met}_Team3`)).toBe('goto_if_defeated TRAINER_JOEY_3 Script_Phone_Trainer_JOEY_Fight3; goto_if_unset FLAG_UNK_97E Script_Phone_Trainer_JOEY_Fight1; goto Script_Phone_Trainer_JOEY_Fight3');
    expect(lineOf(labels, `${name.met}_Fight3`)).toContain('setvar VAR_PHONE_GIFT_JOEY ITEM_HP_UP');
    // Los dos de una pareja tienen el suyo; quien no regala nada, solo se despide.
    expect(labels['Script_Phone_Trainer_TWINS_Second']).toBeDefined();
    expect(labels['Script_Phone_Trainer_JOEY_Second']).toBeUndefined();
    expect(lineOf(labels, 'Script_Phone_Trainer_RALPH_Fight1')).toMatch(/goto Script_Phone_Trainer_RALPH_End$/);
    // Los líderes combaten en el Dojo, con sus guiones.
    expect(labels['Script_Phone_Trainer_FALKNER']).toBeUndefined();
    expect(ENTRIES.filter(isPhoneTrainer).map((e) => e.trainerId)).toEqual(['TRAINER_JOEY', 'TRAINER_KENJI', 'TRAINER_TWINS', 'TRAINER_RALPH']);
  });
});

describe('la agenda en la configuración', () => {
  const headerOf = (constant: string, fields: Record<string, string>): MapHeader => ({ constant, fields }) as unknown as MapHeader;
  const headers = [headerOf('MAP_ROUTE_30', { mapsec: 'MAPSEC_ROUTE_30', momCallIntroParam: '4' }), headerOf('MAP_CAVE', { outgoingCalls: 'FALSE', incomingCalls: 'FALSE', momCallIntroParam: '12' }), headerOf('MAP_LOST', { outgoingCalls: 'FALSE', momCallIntroParam: '3' })];
  const { config, texts } = phoneConfig({
    data: DATA, headers, mapName: (c) => ({ MAP_ROUTE_30: 'Route30', MAP_CAVE: 'Cave' })[c] ?? null, message: (bank, i) => `${bank}:${i}`, className: (c) => c.replace('TRAINERCLASS_', ''),
  }, 'FLAG_HUEVO');
  const contact = (id: string) => config.contacts.find((c) => c.id === id)!;

  it('cada contacto con lo suyo', () => {
    expect(contact('JOEY')).toEqual({
      id: 'JOEY', name: 'phone.name.joey', job: 'phone.job.youngster', flag: 'FLAG_PHONE_CONTACT_JOEY', map: 'Route30', section: 'MAPSEC_ROUTE_30', script: 'Script_Phone_JOEY', group: 1, trainer: 'TRAINER_JOEY', sort: [3, 2, 1],
    });
    expect(contact('BUENA')).toMatchObject({ busyHours: expect.arrayContaining([2, 23]), busyVar: { from: 2, to: 4 } });
    expect(contact('TWINS')).toMatchObject({ busyFlag: 'FLAG_UNK_996', map: '', section: '' });
    expect(contact('RALPH').fishes).toBe(true);
    expect(contact('MOTHER').flag).toBe('FLAG_GOT_POKEGEAR');
    expect([contact('MOTHER').places, contact('ETHAN').places, contact('MOTHER').group]).toEqual(['mother', 'friend', undefined]);
  });

  it('los mapas sin cobertura y los sitios de los que hablan', () => {
    expect([config.noOutgoing, config.noIncoming]).toEqual([['Cave'], ['Cave']]);
    expect(config.places).toEqual({ mother: { maps: { Route30: 4 }, elsewhere: 12 }, friend: { maps: { Route30: 0 }, elsewhere: 2 } });
  });

  it('las llamadas por lo que pasa, con la bandera del huevo del juego', () => {
    expect(config.triggers.filter((t) => t.contact === 'DAY_C_MAN').map((t) => t.when.flags?.[0])).toEqual(['FLAG_HUEVO', 'FLAG_HUEVO']);
    expect(config.triggers.filter((t) => t.contact === 'PROF__OAK').map((t) => t.when.caught)).toEqual([...Array.from({ length: 8 }, (_, i) => [(i + 1) * 50, (i + 2) * 50]), [450, 10_000]]);
    // Todas llaman a un guion que está.
    for (const t of config.triggers) expect(labels[t.script], t.script).toBeDefined();
    expect(config.daily).toEqual({ flags: ['FLAG_PHONE_KENJI_ACTIVE', 'FLAG_PHONE_SEEKING_KENJI'], zero: ['VAR_PHONE_GIFT_KENJI'], countdowns: [{ variable: 'VAR_PHONE_KENJI_WAIT', days: 6 }] });
  });

  it('los nombres y los oficios, en mayúsculas', () => {
    expect(texts).toMatchObject({ 'phone.out_of_area': '0271:37', 'phone.name.joey': '0700:0', 'phone.job.youngster': 'YOUNGSTER' });
  });

  it('sin Kenji no hay nada que cambiar cada día', () => {
    const parts = { headers, mapName: () => null, message: () => '', className: () => '' };
    expect(phoneConfig({ ...parts, data: { ...DATA, entries: [ENTRIES[0]!] } }, '').config.daily).toBeUndefined();
  });
});
