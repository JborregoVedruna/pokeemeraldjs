/**
 * Las llamadas del Pokégear, escritas como guiones en el idioma del original (`RawBlock`): el original las lleva en C, y así las traduce y las ejecuta
 * el motor como cualquier otra conversación. Cada contacto tiene el suyo (`JOEY`), que mira si llama él (`PHONE_VARS.incoming`) o el jugador.
 */
import { KURT } from './apricorns';
import { SAVINGS_VARS } from './savings';
import { badgeFlag } from './translate';
import { messageOf, type Message, type PhoneData, type PhoneEntry, type PhoneSpeech, type PhoneTopic } from './phone';
import type { RawBank, RawBlock, RawCommand } from './scriptSource';

/** El nombre del banco de estos guiones: `Script_Phone_JOEY`. */
export const PHONE_BANK = 'Phone';
/** Un contacto sin el prefijo: `PHONE_CONTACT_JOEY` → `JOEY`. */
export const contactName = (id: string): string => id.replace('PHONE_CONTACT_', '');
/** El guion de un contacto (o de una llamada suya concreta). */
export const phoneScript = (name: string): string => `Script_${PHONE_BANK}_${name}`;
/** La bandera que dice que un contacto está apuntado. */
export const contactFlag = (id: string): string => `FLAG_${id}`;
/** La que dice que espera una revancha. */
export const seekingFlag = (id: string): string => `FLAG_PHONE_SEEKING_${contactName(id)}`;
/** La variable con el regalo que guarda. */
export const giftVar = (id: string): string => `VAR_PHONE_GIFT_${contactName(id)}`;
/** Una llamada de la historia pendiente de hacerse (`CALL_TRIGGER_*`). */
export const triggerFlag = (trigger: string): string => `FLAG_PHONE_${trigger}`;

/** Si llama el contacto, si está en el mismo mapa que el jugador y de qué sitio se habla: lo deja puesto el motor. */
export const PHONE_VARS = { incoming: 'VAR_SPECIAL_x8005', nearby: 'VAR_SPECIAL_x8006', place: 'VAR_SPECIAL_x8007' } as const;
/** Lo que se espera a Kenji, si ya ha quedado y hasta dónde llega el mapa del Pokégear. */
export const KENJI = { wait: 'VAR_PHONE_KENJI_WAIT', active: 'FLAG_PHONE_KENJI_ACTIVE' } as const;
export const MAP_LEVEL = 'VAR_POKEGEAR_MAP';
/** Lo ahorrado con mamá. */
export const SAVINGS = SAVINGS_VARS.balance;
/** La del concurso de bichos. */
const BUG_CONTEST = 'FLAG_UNK_996';
/** La toma de la Torre Radio: entre 2 y 4. */
const TAKEOVER = 'VAR_SCENE_ROCKET_TAKEOVER';
const RADIO_CLEARED = 'FLAG_BEAT_RADIO_TOWER_ROCKETS';

/** Variables de paso, que no son de ningún mapa: lo sacado al azar, el momento del día (0 mañana, 1 día, 2 noche), el día de la semana y una cuenta. */
const [ROLL, TIME, DAY, COUNT] = ['VAR_SPECIAL_x8000', 'VAR_SPECIAL_x8001', 'VAR_SPECIAL_x8002', 'VAR_SPECIAL_x8003'] as const;
const RESULT = 'VAR_SPECIAL_RESULT';

/** El banco de los textos del teléfono (menús, «......» y «Click!»). */
const MENUS = '0271';
const SOUNDS = { ring: 'SEQ_SE_GS_PHONE0', incoming: 'SEQ_SE_GS_PHONE1', hangUp: 'SEQ_SE_GS_PHONE_OFF' } as const;
const WEEK = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];
const TIMES = ['MORN', 'DAY', 'NITE'];

/** Una orden. */
const o = (op: string, ...args: (string | number)[]): RawCommand => ({ op, args: args.map(String) });
/** Un texto por su nombre del original. */
const msg = ([bank, index]: Message, offset = 0): string => `msg_${bank}_${String(index + offset).padStart(5, '0')}`;
/** Salta a `to` si `variable` cumple la comparación. */
const jump = (variable: string, test: 'Eq' | 'Ne' | 'Lt' | 'Le' | 'Gt' | 'Ge', value: string | number, to: string): RawCommand[] => [o('Compare', variable, value), o(`GoToIf${test}`, to)];
/** Dice un texto y espera a que se pulse A. */
const say = (message: Message): RawCommand[] => [o('NonNPCMsg', msg(message)), o('WaitButton')];
/** Dice uno a él y otro a ella. */
const sayTo = (male: Message, female: Message): RawCommand[] => [...(msg(male) === msg(female) ? [o('NonNPCMsg', msg(male))] : [o('GenderMsgBox', msg(male), msg(female))]), o('WaitButton')];
/** Dice uno al azar de `count` seguidos. */
const sayAny = (first: Message, count: number): RawCommand[] => [o('Random', ROLL, count), o('MsgFrom', msg(first), count, ROLL), o('WaitButton')];

/** Va juntando los guiones. */
class PhoneWriter {
  readonly blocks: RawBlock[] = [];
  private readonly written = new Set<string>();

  constructor(private readonly data: PhoneData) {}

  /** Añade un guion si no está ya. */
  add(name: string, ...commands: readonly RawCommand[]): string {
    if (!this.written.has(name)) {
      this.written.add(name);
      this.blocks.push({ name, commands });
    }
    return name;
  }

  /** Lo que deja hecho una llamada (`PhoneCall_ApplyGenericNPCcallSideEffect`). */
  effects({ kind, param0, param1 }: PhoneSpeech, entry: PhoneEntry): RawCommand[] {
    switch (kind) {
      // Ha quedado para la revancha.
      case 'REMATCH': return [o(param0 ? 'SetFlag' : 'ClearFlag', seekingFlag(entry.id))];
      case 'FLAG': return [o(param0 ? 'SetFlag' : 'ClearFlag', param1)];
      // Guarda un regalo: las bayas son una de las diez primeras, y las Balls, una de las tres buenas.
      case 'ITEM': return param1 === 'ITEM_CHERI_BERRY' || param1 === 'ITEM_POKE_BALL' ? [o('SetVarAny', giftVar(entry.id), ...(param1 === 'ITEM_POKE_BALL' ? BALLS : BERRIES))] : [o('SetVar', giftVar(entry.id), param1)];
      // Una palabra al azar de su lista.
      case 'WORD': {
        return [o('Random', ROLL, param0), o('BufferMsgFrom', 4, msg(messageOf(param1)), param0, ROLL)];
      }
      default: return [];
    }
  }

  /** El trozo que dice `PHONE_SCRIPT_<number>` y cuelga. `style` 2, un texto al azar de once. */
  speech(entry: PhoneEntry, number: number, style = 0): string {
    const speech = this.data.speeches.get(number);
    if (!speech) return 'HangUp';
    const greets = entry.type === 0 && entry.unkC !== 255;
    const text = style !== 2 ? sayTo(speech.male, speech.female) : [o('Random', ROLL, 11), o('MsgFrom', msg(speech.male), 11, ROLL), o('WaitButton')];
    return this.add(`Speech${number}${style === 2 ? '_Any' : ''}`, ...this.effects(speech, entry), ...(greets ? [o('Call', this.greeting(entry.unkC))] : []), ...text, o('GoTo', 'HangUp'));
  }

  /** Un saludo según la hora y quién llame (`PhoneCall_PrintGreeting`). */
  greeting(set: number): string {
    const messages = this.data.greetings[set] ?? [];
    const name = `Greeting${set}`;
    for (const [i, side] of ['Out', 'In'].entries()) {
      for (const [t] of TIMES.entries()) {
        const [male, female] = [messages[(i * 3 + t) * 2], messages[(i * 3 + t) * 2 + 1]];
        this.add(`${name}_${side}${t}`, ...(male && female ? sayTo(male, female) : []), o('Return'));
      }
      this.add(`${name}_${side}`, ...jump(TIME, 'Eq', 0, `${name}_${side}0`), ...jump(TIME, 'Eq', 1, `${name}_${side}1`), o('GoTo', `${name}_${side}2`));
    }
    return this.add(name, ...jump(PHONE_VARS.incoming, 'Eq', 1, `${name}_In`), o('GoTo', `${name}_Out`));
  }

  /** El principio de una llamada: lo que se mete en los textos, el tono y con quién se habla. Con `script`, una llamada concreta, que es siempre del contacto. */
  open(index: number, name: string, ...commands: readonly RawCommand[]): string {
    const bank = this.data.banks[index] ?? '';
    return this.add(name,
      o('LockAll'), o('PreparePhoneCall', index), o('BufferPlayersName', 0), o('BufferMsgFrom', 1, msg([bank, 0])), o('PhoneSpeaker', msg([bank, 0])),
      o('Call', 'Ring'), o('Call', 'Clock'), ...commands);
  }

  /** Lo de todas: el tono, la hora y colgar. */
  common(): void {
    // Al llamar suena dos veces; si llama el otro, una.
    this.add('Ring', ...jump(PHONE_VARS.incoming, 'Eq', 1, 'RingIn'), o('PlaySE', SOUNDS.ring), o('NonNPCMsg', msg([MENUS, 30])), o('WaitSE'), o('PlaySE', SOUNDS.ring), o('NonNPCMsg', msg([MENUS, 31])), o('WaitSE'), o('Return'));
    this.add('RingIn', o('PlaySE', SOUNDS.incoming), o('NonNPCMsg', msg([MENUS, 30])), o('WaitSE'), o('Return'));
    // La tarde cuenta como día y la madrugada como noche.
    this.add('Clock', o('GetWeekday', DAY), o('GetCurrentTimeOfDay', TIME), ...jump(TIME, 'Le', 1, 'ClockDone'), o('SubVar', TIME, 1), ...jump(TIME, 'Le', 2, 'ClockDone'), o('SetVar', TIME, 2));
    this.add('ClockDone', o('Return'));
    // El mapa del aparato: el de la pared, sin decir nada antes.
    this.add('Map', o('LockAll'), o('FadeScreen', 6, 1, 0, 'RGB_BLACK'), o('Special', 'FieldShowRegionMap'), o('ReleaseAll'), o('End'));
    this.add('HangUp', o('PlaySE', SOUNDS.hangUp), ...say([MENUS, 34]), o('CloseMsg'), o('PhoneSpeaker', 'NULL'), o('ReleaseAll'), o('End'));
    this.add('CountBadges', o('SetVar', COUNT, 0), ...Array.from({ length: 16 }, (_, i) => o('CallIfSet', badgeFlag(String(i)), 'OneMore')), o('Return'));
    this.add('OneMore', o('AddVar', COUNT, 1), o('Return'));
  }

  /** Los temas de un entrenador: el primero cuya condición se cumpla y, si ninguna, el último. */
  topics(entry: PhoneEntry, name: string, topics: readonly PhoneTopic[]): string {
    const last = topics.at(-1);
    if (!last) return 'HangUp';
    topics.forEach((topic, i) => {
      const next = i + 1 < topics.length ? `${name}${i + 1}` : `${name}Last`;
      this.add(`${name}${i}`, ...this.condition(topic, entry, next), o('Random', ROLL, 100), ...jump(ROLL, 'Gt', topic.chance, next), o('GoTo', this.speech(entry, topic.speech, topic.style)));
    });
    this.add(`${name}Last`, o('GoTo', this.speech(entry, last.speech, last.style)));
    return `${name}0`;
  }

  /** Lo que tiene que pasar para hablar de un tema; si no, se va a `next`. */
  private condition({ when, style, speech }: PhoneTopic, entry: PhoneEntry, next: string): RawCommand[] {
    const inContest = entry.mapId === 'MAP_NATIONAL_PARK' ? [o('GoToIfSet', BUG_CONTEST, next)] : [];
    switch (when) {
      // Proponer una revancha: ni con una pendiente, ni con un regalo guardado, ni antes de echar al Team Rocket de la Torre Radio.
      case 'FIGHTPOSTROCKETS': return [
        o('GoToIfSet', seekingFlag(entry.id), next), ...jump(giftVar(entry.id), 'Ne', 0, next),
        ...(style === 0 && this.data.speeches.get(speech)?.kind === 'REMATCH' ? [o('GoToIfUnset', RADIO_CLEARED, next)] : []),
      ];
      // Su día y su hora.
      case 'POSTROCKETWEEKTIME': return [
        o('GoToIfUnset', RADIO_CLEARED, next), ...jump(DAY, 'Ne', WEEK.indexOf(entry.rematchWeekday.replace('RTC_WEEK_', '')), next),
        ...jump(TIME, 'Ne', TIMES.indexOf(entry.rematchTimeOfDay.replace('TIMEOFDAY_WILD_', '')), next),
      ];
      // Recordar que hay una revancha pendiente, o que guarda un regalo.
      case 'FIGHTPOSTROCKETSNOTBUGCONTEST': return [o('GoToIfUnset', RADIO_CLEARED, next), ...inContest, o('GoToIfUnset', seekingFlag(entry.id), next)];
      case 'GIFTNOTBUGCONTEST': return [...inContest, ...jump(giftVar(entry.id), 'Eq', 0, next)];
      // Los días de concurso de bichos: martes, jueves y sábado.
      case 'BUGCONTESTDAYS': return [...jump(DAY, 'Eq', 0, next), ...jump(DAY, 'Eq', 1, next), ...jump(DAY, 'Eq', 3, next), ...jump(DAY, 'Eq', 5, next)];
      case 'DURINGROCKETS': return [...jump(TAKEOVER, 'Lt', 2, next), ...jump(TAKEOVER, 'Gt', 4, next)];
      default: return [];
    }
  }
}

/** Las bayas y las Balls que puede regalar un entrenador cuando el original dice solo una. */
export const BERRIES = ['CHERI', 'CHESTO', 'PECHA', 'RAWST', 'ASPEAR', 'LEPPA', 'ORAN', 'PERSIM', 'LUM', 'SITRUS'].map((b) => `ITEM_${b}_BERRY`);
/** La Ultra Ball, la Super Ball o la Poké Ball. */
const BALLS = ['ITEM_ULTRA_BALL', 'ITEM_GREAT_BALL', 'ITEM_POKE_BALL'];

/** Lo que se le pasa a la conversación de un contacto con la suya propia. */
interface Talk {
  readonly w: PhoneWriter;
  readonly entry: PhoneEntry;
  /** Su nombre corto y su banco de textos. */
  readonly name: string;
  readonly bank: string;
}
/** Va a un `PHONE_SCRIPT_nnn`. */
const goTo = ({ w, entry }: Talk, number: number): RawCommand => o('GoTo', w.speech(entry, number));
/** Va a uno al azar de `count` seguidos. */
const goToAny = ({ w, entry }: Talk, first: number, count: number): RawCommand[] => [
  o('Random', ROLL, count), ...Array.from({ length: count - 1 }, (_, i) => jump(ROLL, 'Eq', i, w.speech(entry, first + i))).flat(), o('GoTo', w.speech(entry, first + count - 1)),
];
/** Salta a un `PHONE_SCRIPT_nnn` si la bandera está puesta (o quitada). */
const whenFlag = ({ w, entry }: Talk, set: boolean, flag: string, number: number): RawCommand => o(set ? 'GoToIfSet' : 'GoToIfUnset', flag, w.speech(entry, number));
/** Lo que dice si está al lado. */
const local = (talk: Talk, number: number): RawCommand[] => jump(PHONE_VARS.nearby, 'Eq', 1, talk.w.speech(talk.entry, number));
/** Lo que se dice cuando llama el contacto: el resto de la conversación es de cuando llama el jugador. */
const incoming = (name: string): RawCommand[] => jump(PHONE_VARS.incoming, 'Eq', 1, `${name}_In`);

/** Mamá (`PhoneCall_GetScriptId_Mother`, `GearPhoneCall_Mother`): cómo va el viaje, según el sitio, y si sigue guardando dinero. */
const mother = (talk: Talk): RawCommand[] => {
  const { w, bank } = talk;
  const at = (n: number): Message => [bank, n];
  // Cuatro formas de preguntarlo: según guarde o no y haya o no algo ahorrado.
  w.add('MomAsks', o('BufferInt', 10, SAVINGS), o('GoToIfSet', 'FLAG_SYS_MOMS_SAVINGS', 'MomAsksSaving'), ...jump(SAVINGS, 'Ne', 0, 'MomAsks24'), o('NonNPCMsg', msg(at(28))), o('GoTo', 'MomMenu'));
  w.add('MomAsks24', o('NonNPCMsg', msg(at(24))), o('GoTo', 'MomMenu'));
  w.add('MomAsksSaving', ...jump(SAVINGS, 'Ne', 0, 'MomAsks23'), o('NonNPCMsg', msg(at(27))), o('GoTo', 'MomMenu'));
  w.add('MomAsks23', o('NonNPCMsg', msg(at(23))), o('GoTo', 'MomMenu'));
  w.add('MomMenu', o('YesNo', RESULT), ...jump(RESULT, 'Eq', 0, 'MomSaves'), o('ClearFlag', 'FLAG_SYS_MOMS_SAVINGS'), ...say(at(26)), o('GoTo', 'HangUp'));
  w.add('MomSaves', o('SetFlag', 'FLAG_SYS_MOMS_SAVINGS'), ...say(at(25)), o('GoTo', 'HangUp'));
  w.add('MomFull', ...say(at(21)), o('GoTo', 'HangUp'));
  return [
    ...local(talk, 23), whenFlag(talk, false, 'FLAG_GAVE_RIVAL_NAME_TO_OFFICER', 25), whenFlag(talk, false, 'FLAG_TALKED_TO_MOM_AFTER_NAMING_RIVAL', 26),
    o('MsgFrom', msg(at(7)), 14, PHONE_VARS.place), o('WaitButton'),
    // Con todo lo que ha comprado sin recoger, solo recuerda que hay que ir a por ello.
    ...jump(SAVINGS_VARS.waiting.at(-1) ?? '', 'Ne', 0, 'MomFull'), o('GoTo', 'MomAsks'),
  ];
};

/** El profesor Elm (`PhoneCall_GetScriptId_ProfElm`): por dónde va la aventura. */
const elm = (talk: Talk): RawCommand[] => {
  const { w } = talk;
  w.add('ElmFewBadges', whenFlag(talk, false, 'FLAG_SYS_HATCHED_TOGEPI_EGG', 12), whenFlag(talk, false, 'FLAG_GOT_EVERSTONE_FROM_ELM', 13), ...goToAny(talk, 14, 2));
  w.add('ElmNoStone', whenFlag(talk, true, 'FLAG_SYS_HATCHED_TOGEPI_EGG', 13), goTo(talk, 12));
  w.add('ElmPokerus', ...goToAny(talk, 20, 3));
  w.add('ElmLater', ...jump(COUNT, 'Lt', 8, w.speech(talk.entry, 17)), whenFlag(talk, false, 'FLAG_GAME_CLEAR', 18), whenFlag(talk, false, 'FLAG_GOT_SS_TICKET_FROM_ELM', 19), o('GoToIfUnset', 'FLAG_GOT_EVERSTONE_FROM_ELM', 'ElmNoStone'), o('GoToIfSet', 'FLAG_WAS_TOLD_ABOUT_POKERUS', 'ElmPokerus'), ...goToAny(talk, 20, 2));
  return [
    ...local(talk, 1), whenFlag(talk, false, 'FLAG_GOT_ELMS_PANIC_CALL', 8), whenFlag(talk, false, 'FLAG_GAVE_RIVAL_NAME_TO_OFFICER', 9), whenFlag(talk, false, 'FLAG_GOT_PICK_UP_EGG_CALL_FROM_ELM', 10),
    whenFlag(talk, false, 'FLAG_GOT_EGG_FROM_ELMS_ASSISTANT', 11), o('Call', 'CountBadges'), ...jump(COUNT, 'Lt', 7, 'ElmFewBadges'), ...takeover('ElmLater'), goTo(talk, 16),
  ];
};
/** Sigue solo mientras el Team Rocket tiene la Torre Radio; si no, va a `otherwise`. */
const takeover = (otherwise: string): RawCommand[] => [...jump(TAKEOVER, 'Lt', 2, otherwise), ...jump(TAKEOVER, 'Gt', 4, otherwise)];

/** El profesor Oak (`phone_scripts_prof_oak.c`): valora la Pokédex. */
const oak = (talk: Talk): RawCommand[] => {
  const { w, bank } = talk;
  const at = (n: number): Message => [bank, n];
  w.add('OakBye', ...say(at(21)), o('GoTo', 'HangUp'));
  // Lo visto y lo capturado, y su opinión: 0, la región; 1, todos.
  for (const [n, dex] of ['Johto', 'National'].entries()) {
    w.add(`OakRates${n}`, o(`Count${dex}DexSeen`, ROLL), o(`Count${dex}DexOwned`, COUNT), o('BufferInt', 5, ROLL), o('BufferInt', 6, COUNT), ...say(at(20)), o('GetDexEvalResult', n, RESULT), o('NonNPCMsgVar', RESULT), o('WaitButton'), o('GoTo', 'OakBye'));
  }
  // Con la Pokédex Nacional se elige cuál.
  w.add('OakAsksBoth', o('MenuInit', 1, 1, 0, 1, RESULT), o('MenuItemAdd', msg([MENUS, 12]), 255, 0), o('MenuItemAdd', msg([MENUS, 13]), 255, 1), o('MenuItemAdd', msg([MENUS, 14]), 255, 2), o('MenuExec'), ...jump(RESULT, 'Eq', 0, 'OakRates0'), ...jump(RESULT, 'Eq', 1, 'OakRates1'), o('GoTo', 'OakBye'));
  return [
    ...local(talk, 68), ...sayTo(at(13), at(14)), o('NonNPCMsg', msg(at(15))), o('NatDexFlagAction', 2, RESULT), ...jump(RESULT, 'Eq', 1, 'OakAsksBoth'),
    o('YesNo', RESULT), ...jump(RESULT, 'Eq', 0, 'OakRates0'), o('GoTo', 'OakBye'),
  ];
};

/** Kurt: los encargos son de sus Balls; sin ninguno, que le lleven Bonguris. */
const kurt = (talk: Talk): RawCommand[] => {
  const { w, bank } = talk;
  w.add('KurtGirl', ...say([bank, 6]), ...jump(KURT_READY, 'Ne', 0, 'KurtReady'), o('GoToIfSet', KURT_BUSY, 'KurtBusy'), ...say([bank, 5]), o('GoTo', 'HangUp'));
  w.add('KurtReady', o('BufferInt', 11, KURT_READY), o('BufferItemName', 10, KURT_BALL), ...say([bank, 3]), o('GoTo', 'HangUp'));
  w.add('KurtBusy', ...say([bank, 4]), o('GoTo', 'HangUp'));
  return [...local(talk, 83), o('GoToIfSet', 'FLAG_UNK_127', 'KurtGirl'), ...say([bank, 2]), ...jump(KURT_READY, 'Ne', 0, 'KurtReady'), o('GoToIfSet', KURT_BUSY, 'KurtBusy'), ...say([bank, 5]), o('GoTo', 'HangUp')];
};
/** Cuántas Balls ha hecho, cuál, y si aún está en ello. */
export const { balls: KURT_READY, ball: KURT_BALL, busy: KURT_BUSY } = KURT;

/** La tienda de bicis: solo llama ella, y si se le llama contesta lo mismo. */
const bikeShop = (talk: Talk): RawCommand[] => [...local(talk, 84), goTo(talk, 85)];

/** Kenji (`PhoneCall_GetScriptId_Kenji`): entrena unos días y después queda para combatir. */
const kenji = (talk: Talk): RawCommand[] => {
  const { w, entry } = talk;
  w.add('KenjiOpen', o('GoToIfUnset', KENJI.active, 'KenjiHour'), o('GoToIfUnset', seekingFlag(entry.id), w.speech(entry, 87)));
  // Por la tarde y por la noche está descansando.
  w.add('KenjiHour', o('GetCurrentHour', ROLL), ...jump(ROLL, 'Ge', 17, w.speech(entry, 91)), ...jump(ROLL, 'Lt', 4, 'KenjiMeets'));
  w.add('KenjiMeets', o('SetFlag', KENJI.active), o('SetFlag', seekingFlag(entry.id)), ...jump(TIME, 'Eq', 1, w.speech(entry, 90)), goTo(talk, 89));
  return [...local(talk, 86), ...jump(KENJI.wait, 'Gt', 1, w.speech(entry, 87)), ...jump(KENJI.wait, 'Eq', 1, w.speech(entry, 88)), o('GoTo', 'KenjiOpen')];
};

/** Bill: cuánto sitio queda en las cajas del PC. */
const bill = (talk: Talk): RawCommand[] => {
  const { w, bank } = talk;
  w.add('BillFull', ...say([bank, 9]), o('GoTo', 'HangUp'));
  return [
    ...local(talk, 92), ...sayTo([bank, 3], [bank, 4]), o('SpecialVar', RESULT, 'GetPhoneBoxSpace'), ...jump(RESULT, 'Eq', 0, 'BillFull'), ...sayAny([bank, 5], 3), ...say([bank, 8]), o('GoTo', 'HangUp'),
  ];
};

/** La señora de la guardería: cuánto ha crecido cada Pokémon. */
const dayCareLady = (talk: Talk): RawCommand[] => {
  const { w, bank } = talk;
  const at = (n: number): Message => [bank, n];
  w.add('LadyNobody', ...say(at(10)), o('GoTo', 'HangUp'));
  w.add('LadyBoth', o('Call', 'LadyFirst'), o('SetVar', 'VAR_SPECIAL_x8004', 1), o('SpecialVar', COUNT, 'GetNumLevelsGainedFromDaycare'), ...jump(COUNT, 'Eq', 0, 'LadyVisit'), o('BufferCopy', 12, 0), o('BufferInt', 13, COUNT), ...say(at(7)));
  w.add('LadyVisit', ...say(at(9)), o('GoTo', 'HangUp'));
  w.add('LadyFirst', o('SetVar', 'VAR_SPECIAL_x8004', 0), o('SpecialVar', COUNT, 'GetNumLevelsGainedFromDaycare'), ...jump(COUNT, 'Eq', 0, 'ClockDone'), o('BufferCopy', 10, 0), o('BufferInt', 11, COUNT), ...say(at(6)), o('Return'));
  // El especial de la guardería usa el primer hueco: se devuelve a su sitio el nombre del jugador para lo que quede por decir.
  return [
    ...local(talk, 97), ...sayTo(at(3), at(4)), o('SpecialVar', RESULT, 'GetDaycareState'), ...jump(RESULT, 'Eq', 0, 'LadyNobody'), ...say(at(5)), ...jump(RESULT, 'Eq', 3, 'LadyBoth'), o('Call', 'LadyFirst'),
    o('SpecialVar', RESULT, 'GetDaycareState'), ...jump(RESULT, 'Eq', 1, 'LadyVisit'), ...say(at(8)), o('GoTo', 'HangUp'),
  ];
};

/** El de la guardería: cómo se llevan, o que hay un huevo; y llama él cuando aparece uno. */
const dayCareMan = (talk: Talk): RawCommand[] => {
  const { w, bank } = talk;
  const at = (n: number): Message => [bank, n];
  w.add(`${talk.name}_In`, whenFlag(talk, true, 'FLAG_SYS_TRIGGER_EGG_CALL', 96), goTo(talk, 95));
  w.add('ManEgg', ...say(at(3)), o('GoTo', 'HangUp'));
  w.add('ManNobody', ...say(at(4)), o('GoTo', 'ManBye'));
  w.add('ManBye', ...say(at(11)), o('GoTo', 'HangUp'));
  w.add('ManOne', o('BufferCopy', 10, 0), ...say(at(5)), o('GoTo', 'ManBye'));
  // Lo bien que se llevan, de mejor a peor.
  const bond = [70, 50, 20].map((score, i) => jump(COUNT, 'Ge', score, w.add(`ManBond${i}`, ...say(at(7 + i)), o('GoTo', 'ManBye'))));
  w.add('ManTwo', o('BufferCopy', 10, 0), o('BufferCopy', 11, 1), ...say(at(6)), o('SpecialVar', COUNT, 'SetDaycareCompatibilityString'), ...bond.flat(), ...say(at(10)), o('GoTo', 'ManBye'));
  return [
    ...incoming(talk.name), ...local(talk, 94), ...say(at(2)), o('SpecialVar', RESULT, 'GetDaycareState'), ...jump(RESULT, 'Eq', 1, 'ManEgg'), ...jump(RESULT, 'Eq', 0, 'ManNobody'),
    o('Special', 'GetDaycareMonNicknames'), ...jump(RESULT, 'Eq', 2, 'ManOne'), o('GoTo', 'ManTwo'),
  ];
};

/** Buena (`phone_scripts_buena.c`): no se pone mientras está en el aire. */
const buena = (talk: Talk): RawCommand[] => {
  const { w, bank, name } = talk;
  /** El saludo del momento, a él y a ella. */
  const hello = (first: number, prefix: string): RawCommand[] => {
    TIMES.forEach((_, t) => w.add(`${prefix}${t}`, ...sayTo([bank, first + t * 2], [bank, first + t * 2 + 1]), o('Return')));
    return [...[0, 1].flatMap((t) => [o('Compare', TIME, t), o('CallIfEq', `${prefix}${t}`)]), o('Compare', TIME, 2), o('CallIfEq', `${prefix}2`)];
  };
  // Su programa es a las 2, 5, 8 y 11.
  const onAir = (to: string): RawCommand[] => [o('GetCurrentHour', COUNT), ...[2, 5, 8, 11, 14, 17, 20, 23].flatMap((h) => jump(COUNT, 'Eq', h, to))];
  w.add('BuenaAsks', ...say([bank, 36]), o('GoTo', 'HangUp'));
  w.add('BuenaChats', o('GoToIfSet', 'FLAG_GAME_CLEAR', 'BuenaChatsMore'), ...sayAny([bank, 21], 11), o('GoTo', 'HangUp'));
  w.add('BuenaChatsMore', o('Random', ROLL, 14), ...jump(ROLL, 'Eq', 13, 'BuenaTrip'), o('MsgFrom', msg([bank, 21]), 13, ROLL), o('WaitButton'), o('GoTo', 'HangUp'));
  w.add('BuenaTrip', ...sayTo([bank, 34], [bank, 35]), o('GoTo', 'HangUp'));
  w.add(`${name}_In`, ...hello(15, 'BuenaCalls'), ...onAir('BuenaAsks'), o('GoTo', 'BuenaChats'));
  w.add('BuenaFree', ...incoming(name), ...onAir(w.speech(talk.entry, 100)), ...local(talk, 98), ...hello(3, 'BuenaHello'), ...sayAny([bank, 10], 3), o('GoTo', 'HangUp'));
  return [...takeover('BuenaFree'), goTo(talk, 99)];
};

/** El amigo de la infancia: comenta el sitio por el que se va o cuenta algo de otro (`GearPhoneCall_EthanLyra`). */
const friend = (talk: Talk, data: PhoneData): RawCommand[] => {
  const { w, bank, name } = talk;
  const at = (n: number): Message => [bank, n];
  const [chat, region] = [`${name}_Chat`, `${name}_Region`];
  w.add(chat, ...sayAny(at(10), 3), o('GoTo', 'HangUp'));
  // De lo que aún no se ha visto no se habla: se saca otro. Los de 1 dependen de volar a un sitio que no está en el juego.
  const hidden = (level: number): RawCommand[] => data.friendLevels.flatMap((l, i) => (l === level ? jump(ROLL, 'Eq', i, region) : []));
  w.add(region, o('Random', ROLL, data.friendLevels.length), ...hidden(1), ...jump(MAP_LEVEL, 'Ge', 2, `${region}Say`), ...hidden(3), ...jump(MAP_LEVEL, 'Ge', 1, `${region}Say`), ...hidden(2));
  w.add(`${region}Say`, o('MsgFrom', msg(at(86)), data.friendLevels.length, ROLL), o('WaitButton'), o('GoTo', 'HangUp'));
  w.add(`${name}_In`, o('MsgFrom', msg(at(7)), 3, TIME), o('WaitButton'), o('Random', ROLL, 2), ...jump(ROLL, 'Eq', 0, chat), o('GoTo', region));
  return [
    ...incoming(name), ...local(talk, talk.entry.id.endsWith('ETHAN') ? 101 : 102), o('MsgFrom', msg(at(4)), 3, TIME), o('WaitButton'), ...jump(PHONE_VARS.place, 'Ge', data.friendMaps.length, chat),
    o('MsgFrom', msg(at(13)), data.friendMaps.length, PHONE_VARS.place), o('WaitButton'), o('GoTo', 'HangUp'),
  ];
};

/** Un líder de gimnasio (`phone_scripts_gym_leader.c`): con las dieciséis medallas, en su día y a su hora queda en el Dojo. */
const gymLeader = (talk: Talk): RawCommand[] => {
  const { w, bank, name, entry } = talk;
  const line = (n: number): string => w.add(`${name}_Line${n}`, ...say([bank, n]), o('GoTo', 'HangUp'));
  w.add(`${name}_In`, ...say([bank, 10]), o('GoToIfSet', seekingFlag(entry.id), line(11)), ...sayAny([bank, 12], 3), o('GoTo', 'HangUp'));
  w.add(`${name}_Yes`, o('SetFlag', seekingFlag(entry.id)), ...say([bank, 6]), o('GoTo', 'HangUp'));
  return [
    ...incoming(name), ...jump(PHONE_VARS.nearby, 'Eq', 1, line(1)), ...say([bank, 2]), o('Call', 'CountBadges'), ...jump(COUNT, 'Lt', 16, line(3)), o('GoToIfSet', seekingFlag(entry.id), line(9)),
    ...jump(DAY, 'Ne', WEEK.indexOf(entry.rematchWeekday.replace('RTC_WEEK_', '')), line(4)), ...jump(TIME, 'Ne', TIMES.indexOf(entry.rematchTimeOfDay.replace('TIMEOFDAY_WILD_', '')), line(4)),
    o('NonNPCMsg', msg([bank, 5])), o('YesNo', RESULT), ...jump(RESULT, 'Eq', 0, `${name}_Yes`), o('GoTo', line(7)),
  ];
};

/** El guarda de la Zona Safari: por dónde van sus pruebas (`VAR_UNK_4057`). */
const baoba = (talk: Talk): RawCommand[] => [...local(talk, 140), ...Array.from({ length: 7 }, (_, i) => jump('VAR_UNK_4057', 'Eq', i, talk.w.speech(talk.entry, 147 + i))).flat(), goTo(talk, 154)];

/** La bandera con la que la Zona Safari pide una llamada del guarda (`AreaCall`). */
export const safariCallFlag = (call: string): string => triggerFlag(`BAOBA_${call.toUpperCase()}`);
/** La variable de sus pruebas, y cómo queda después de llamar para que se vuelva. */
const [SAFARI_STORY, SECOND_TEST, NEW_OBJECTS] = ['VAR_UNK_4057', 4, 7] as const;
/** Una llamada suya con objetos nuevos: cuántos lotes trae. */
const objects = (call: string, lots: number): readonly RawCommand[] => [o('ClearFlag', safariCallFlag(call)), o('SetVar', SAFARI_STORY, NEW_OBJECTS), o('AddSafariLots', lots)];
/** Los Pokémon nuevos (PhoneScript_Baoba_NewPokemon): dice en qué zonas, hasta cinco; con seis, en todas. Los nombres van en los huecos 10 en adelante. */
const safariNews = (w: PhoneWriter, bank: string): RawCommand[] => {
  /** El texto `n` y colgar. */
  const tell = (name: string, n: number): string => w.add(name, ...sayTo([bank, n], [bank, n + 1]), o('GoTo', 'HangUp'));
  return [
    o('ClearFlag', safariCallFlag('news')), o('GetSafariNews', COUNT, 11), ...jump(COUNT, 'Eq', 0, tell('SafariNews0', 38)),
    ...[1, 2, 3, 4, 5].flatMap((zones) => jump(COUNT, 'Eq', zones, tell(`SafariNews${zones}`, 14 + (zones - 1) * 2))), o('GoTo', tell('SafariNews6', 24)),
  ];
};

/** Los sucesos de los que habla Irwin, del último al primero: qué lo dispara, qué bandera dice que ya se ha hablado y qué dice. */
const IRWIN: readonly (readonly [event: string, told: string | null, speech: number])[] = [
  [badgeFlag('BADGE_MARSH'), 'FLAG_UNK_9A3', 167], ['FLAG_SNORLAX_MEET', 'FLAG_UNK_9A2', 166], ['FLAG_UNK_087', 'FLAG_UNK_9A1', 165], ['FLAG_VISITED_VERMILION', null, 164], ['FLAG_GAME_CLEAR', 'FLAG_UNK_9A5', 163],
  [badgeFlag('BADGE_RISING'), null, 162], [RADIO_CLEARED, null, 161], ['FLAG_ROCKET_HIDEOUT_CLEARED', 'FLAG_UNK_9A0', 160], ['FLAG_UNK_96A', 'FLAG_UNK_99F', 159], [badgeFlag('BADGE_FOG'), null, 158], [badgeFlag('BADGE_PLAIN'), null, 157],
];
/** Irwin el malabarista: comenta la última hazaña del jugador, una sola vez cada una. */
const irwin = (talk: Talk): RawCommand[] => {
  const { w, entry, name } = talk;
  const [news, usual] = ['IrwinNews', 'IrwinUsual'];
  w.add(usual, whenFlag(talk, false, badgeFlag('BADGE_PLAIN'), 169), ...jump(COUNT, 'Lt', 16, w.speech(entry, 170)), goTo(talk, 171));
  w.add('IrwinAll', o('GoToIfSet', 'FLAG_UNK_9A4', usual), o('SetFlag', 'FLAG_UNK_9A4'), goTo(talk, 168));
  IRWIN.forEach(([, told, speech], i) => w.add(`${news}${i}`, ...(told ? [o('GoToIfSet', told, usual), o('SetFlag', told)] : []), goTo(talk, speech)));
  w.add(news, o('ClearFlag', 'FLAG_UNK_998'), ...jump(COUNT, 'Ge', 16, 'IrwinAll'), ...IRWIN.map(([event], i) => o('GoToIfSet', event, `${news}${i}`)), o('GoTo', usual));
  w.add(`${name}_In`, o('Call', 'CountBadges'), o('GoToIfSet', 'FLAG_UNK_998', news), o('GoTo', usual));
  w.add('IrwinChats', ...local(talk, 155), ...goToAny(talk, 172, 3));
  return [...incoming(name), ...takeover('IrwinChats'), goTo(talk, 156)];
};

/** La conversación de cada tipo de contacto, en el orden del original; el 0 es un entrenador cualquiera. */
const TALKS: readonly (((talk: Talk, data: PhoneData) => RawCommand[]) | null)[] = [null, mother, elm, oak, kurt, bikeShop, kenji, bill, dayCareMan, dayCareLady, buena, friend, gymLeader, baoba, irwin];

/** ¿Es un entrenador de los que están por el mapa? Los líderes quedan en el Dojo, con sus propios guiones. */
export const isPhoneTrainer = (entry: PhoneEntry): boolean => entry.trainerId !== 'TRAINER_NONE' && entry.type !== 12;

/** Las llamadas concretas que hace un contacto cuando pasa algo: su nombre, de quién es y qué dice. */
const CALLS: readonly (readonly [name: string, contact: string, speech: number, ...after: RawCommand[]])[] = [
  ['ELM_Hatched', 'PROF__ELM', 13], ['ELM_Pokerus', 'PROF__ELM', 7, o('ClearFlag', triggerFlag('CALL_TRIGGER_ELM_POKERUS'))], ['BILL_Full', 'BILL', 93],
  ['MOTHER_Bought', 'MOTHER', 27, o('ClearFlag', SAVINGS_VARS.notice)],
  ['BAOBA_Test', 'BAOBA', 142, o('ClearFlag', safariCallFlag('test')), o('SetVar', SAFARI_STORY, SECOND_TEST)],
  ['BAOBA_First', 'BAOBA', 143, ...objects('first', 1)], ['BAOBA_More', 'BAOBA', 144, ...objects('more', 1)],
  ['BAOBA_Last', 'BAOBA', 145, ...objects('last', 1)], ['BAOBA_All', 'BAOBA', 146, ...objects('all', 4)],
  ...Array.from({ length: 9 }, (_, i) => [`OAK_Caught${i + 1}`, 'PROF__OAK', 69 + i] as const),
];

/** La orden de revancha de cada entrenador con su número: qué guion sigue al suyo cuando ya está vencido, y cuál al vencerlo. */
export const trainerPhone = (trainer: string, suffix: string): { readonly met: string; readonly won: string } => {
  const name = `Trainer_${trainer.replace('TRAINER_', '')}${suffix}`;
  return { met: phoneScript(name), won: phoneScript(`${name}_Won`) };
};
/** El texto con el que recibe una revancha y el de cuando ya está vencido. */
const [REMATCH_TEXT, AFTER_TEXT] = ['Text_Rematch_', 'Text_After_'];

/**
 * Lo que hace un entrenador de la agenda (`scr_seq_0953_736`): al vencerlo pide el número; después, si ha quedado, combate con el equipo que toque; si
 * guarda un regalo, lo da; si no se tiene su número, lo vuelve a ofrecer; y si no, dice lo de siempre. `suffix`, el del otro de una pareja.
 */
const trainerTalks = (w: PhoneWriter, data: PhoneData, entry: PhoneEntry, bank: string, suffix: string): void => {
  const short = entry.trainerId.replace('TRAINER_', '');
  const name = `Trainer_${short}${suffix}`;
  const at = (n: number): Message => [bank, n];
  const gift = giftVar(entry.id);
  const teams = data.rematches.get(entry.trainerId) ?? [entry.trainerId];
  // Se vence: si no está apuntado, ofrece su número.
  w.add(`${name}_Won`, o('GoToIfSet', contactFlag(entry.id), `${name}_End`), o('NonNPCMsg', msg(at(1))), o('GoTo', `${name}_Ask`));
  w.add(`${name}_Again`, o('NonNPCMsg', msg(at(4))), o('GoTo', `${name}_Ask`));
  w.add(`${name}_Ask`, o('YesNo', RESULT), ...jump(RESULT, 'Eq', 0, `${name}_Yes`), ...say(at(3)), o('GoTo', `${name}_End`));
  w.add(`${name}_Yes`, o('PlayFanfare', 'SEQ_ME_POKEGEAR_REGIST'), o('NPCMsg', 'msg_0040_00101'), o('WaitFanfare'), o('RegisterGearNumber', entry.id), ...say(at(2)), o('GoTo', `${name}_End`));
  w.add(`${name}_End`, o('CloseMsg'), o('ReleaseAll'), o('End'));
  // Ya estaba vencido. Kenji solo combate de día.
  w.add(name, o('LockAll'), o('FacePlayer'), o('GoToIfUnset', seekingFlag(entry.id), `${name}_Gift`), ...(entry.type === 6 ? [o('Call', 'Clock'), ...jump(TIME, 'Ne', 1, `${name}_Gift`)] : []), o('SayText', `${REMATCH_TEXT}${short}${suffix}`), o('WaitButton'), o('CloseMsg'), o('GoTo', `${name}_Team1`));
  w.add(`${name}_Gift`, ...jump(gift, 'Ne', 0, `${name}_Gives`), o('GoToIfUnset', contactFlag(entry.id), `${name}_Again`), o('SayText', `${AFTER_TEXT}${short}${suffix}`), o('WaitButton'), o('GoTo', `${name}_End`));
  // El primer equipo sin vencer, si la historia ya ha abierto ese nivel; si no, el anterior. Con todos vencidos, el último.
  teams.forEach((team, i) => {
    const last = i === teams.length - 1;
    const fight = `${name}_Fight${i + 1}`;
    const before = teams.findLastIndex((t, j) => j < i && t !== null);
    if (team) w.add(fight, o('TrainerBattle', team, 0, 0, 0), o('ClearFlag', seekingFlag(entry.id)), ...(entry.gift === 'ITEM_NONE' ? [o('GoTo', `${name}_End`)] : [entry.gift === 'ITEM_CHERI_BERRY' ? { op: 'SetVarAny', args: [gift, ...BERRIES] } : { op: 'SetVar', args: [gift, entry.gift] }, o('GoTo', `${name}_Gives`)]));
    const next = last ? `${name}_Fight${i + 1}` : `${name}_Team${i + 2}`;
    w.add(`${name}_Team${i + 1}`, ...(team ? [o('GoToIfDefeated', team, next), ...(before >= 0 ? [o('GoToIfUnset', `FLAG_UNK_${(REMATCH_LEVEL + i + 1).toString(16).toUpperCase()}`, `${name}_Fight${before + 1}`)] : []), o('GoTo', fight)] : [o('GoTo', next)]));
  });
  // El regalo se guarda hasta que quepa.
  w.add(`${name}_Gives`, ...say(at(5)), o('GiveItemNoCheck', gift, 1), ...jump(RESULT, 'Eq', 0, `${name}_End`), o('SetVar', gift, 0), o('GoTo', `${name}_End`));
};
/** La primera de las banderas que abren cada nivel de revancha (`EventFlagCheck_RematchGroup`). */
const REMATCH_LEVEL = 0x97b;

/** Todos los guiones del teléfono, como un banco más. */
export const phoneBank = (data: PhoneData): RawBank => {
  const w = new PhoneWriter(data);
  w.common();
  data.entries.forEach((entry, index) => {
    const name = contactName(entry.id);
    const talk: Talk = { w, entry, name, bank: data.banks[index] ?? '' };
    const own = TALKS[entry.type];
    if (own) {
      w.open(index, name, ...own(talk, data));
      return;
    }
    // Un entrenador: sus temas al llamarlo, otros cuando llama él, y una regañina si está al lado.
    const { outgoing, incoming: calls } = data.topics[index] ?? { outgoing: [], incoming: [] };
    w.open(index, name, ...jump(PHONE_VARS.incoming, 'Eq', 1, w.topics(entry, `${name}_In`, calls)), ...local(talk, Number(entry.phoneScriptIfLocal.slice(-3))), o('GoTo', w.topics(entry, `${name}_Out`, outgoing)));
  });
  // Los entrenadores, cuando se habla con ellos en su sitio; los de las parejas, cada uno.
  data.entries.forEach((entry, index) => {
    if (!isPhoneTrainer(entry)) return;
    for (const suffix of /_(TWINS|YOUNG_COUPLE)$/.test(entry.trainerClass) ? ['', '_Second'] : ['']) trainerTalks(w, data, entry, data.banks[index] ?? '', suffix);
  });
  for (const [name, contact, speech, ...after] of CALLS) {
    const index = data.entries.findIndex((e) => contactName(e.id) === contact);
    const entry = data.entries[index];
    if (entry) w.open(index, name, ...after, o('GoTo', w.speech(entry, speech)));
  }
  const warden = data.entries.findIndex((e) => contactName(e.id) === 'BAOBA');
  if (warden >= 0) w.open(warden, 'BAOBA_News', ...safariNews(w, data.banks[warden] ?? ''));
  return { code: PHONE_BANK, number: '', blocks: w.blocks };
};
