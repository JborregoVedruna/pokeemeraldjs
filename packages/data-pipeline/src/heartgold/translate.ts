/**
 * Pasa los guiones de HeartGold a las órdenes del motor. Lo que el motor no sabe hacer se deja fuera y se apunta (`missing`), para saber qué falta;
 * si la orden dejaba un resultado, vale 0.
 */
import type { DexRating } from './ratings';
import { WATERFALL_SPOT, effectNumber, isStageMap, spotNumber, type StageMap } from './mapStage';
import { LEGEND_FILM } from './films';
import type { ScriptArg, ScriptCommand } from '@pokejs/core';
import { movementType } from './events';
import { textSlot } from './messages';
import { VOICE_BANK } from './fieldMoves';
import { innerLabel, namedScript, textLabel, type ScriptRefs } from './refs';
import { isMovement, stepsOf } from './movements';
import type { RawBank, RawBlock, RawCommand } from './scriptSource';
import { SAVINGS_VARS } from './savings';
import { CONTEST_BANK, CONTEST_NAMES, type Contestant } from './bugContest';
import { CLASS_NAME_BANK, HALL_EFFECT, HEAL_EFFECT, MACHINE_VARS, OUTFITS } from './ids';
import { athleticsCommand } from './athleticsScripts';
import { challengeCommand, splitMenu, withoutLink } from './challengeScripts';
import { SWARMS } from './encounters';
import { HOUSE_FLAGS, TRAINER_HOUSE } from './trainerHouse';
import { TUTOR_BANK, TUTOR_LINES, TUTOR_NUMBERS } from './moveTutors';
import { FOSSIL_NAMES, monCommand, withDaycareMenu } from './monScripts';
import { APRICORN_SCRIPTS, APRICORN_VARS, KURT } from './apricorns';
import { SCRATCH_VARS } from './scratchCards';
import { EVENT_MONS, SPIKY_EARED_PICHU } from './gifts';

/** Una marca ya traducida. */
export type Label = { readonly kind: 'script'; readonly commands: readonly ScriptCommand[] } | { readonly kind: 'movement'; readonly steps: readonly string[] };

/** Las coordenadas de los guiones cuentan desde la esquina de la matriz, y las del motor desde la del mapa. */
export interface Origin {
  readonly x: number;
  readonly z: number;
}

/** Lo que necesita de fuera un banco para traducirse. */
export interface TranslateContext {
  readonly refs: ScriptRefs;
  /** El banco de textos del mapa (o del guion común). */
  readonly messages: string;
  readonly origin: Origin;
  /** El mapa del guion, si es de uno. */
  readonly place?: string;
  /** El número de cada persona (`obj_T20_gsrivel` → 1), para las variables que la nombran. */
  readonly people: ReadonlyMap<string, number>;
  /** Los números con nombre propio de sus guiones (`event_*.h`). */
  readonly constants: ReadonlyMap<string, number>;
  readonly item: (constant: string) => string;
  /** La constante de un objeto por su número en el original. */
  readonly itemName?: (number: number) => string | undefined;
  readonly species: (constant: string) => string;
  readonly move: (constant: string) => string;
  /** El nombre de otro mapa y su esquina, o `null` si no se saca. */
  readonly map: (constant: string) => { readonly name: string; readonly origin: Origin } | null;
  /** El texto de un banco: para las opciones de los menús, que van sueltas. */
  readonly message: (bank: string, index: number) => string;
  readonly missing: (op: string) => void;
  /** Los contactos de la agenda, por su número: hay guiones que los nombran así. */
  readonly contacts?: readonly string[];
  /** Los que se presentan al concurso de bichos, por su número. */
  readonly contestants?: readonly Contestant[];
  /** Lo que opina el profesor de la Pokédex de la región y de la entera. */
  readonly ratings: readonly DexRating[];
}

/** Lo que sale de un banco. */
export interface Translated {
  readonly labels: Readonly<Record<string, Label>>;
  readonly multichoices: Readonly<Record<string, readonly string[]>>;
}

/** Variables que solo usa la traducción: para no perder VAR_RESULT cuando el original no la toca. */
/** En qué parada empieza cada araña de Azalea (InitAzaleaGym). */
const SPIDER_STARTS = [0, 1, 2, 7] as const;
/** Los cubos de al lado de cada uno (sTrashCans, gymmick_init.c), donde puede estar el segundo interruptor de Carmín. */
const CANS_BESIDE: readonly (readonly number[])[] = [[1, 5], [0, 2, 6], [1, 3, 7], [2, 4, 8], [3, 9], [0, 6, 10], [1, 5, 7, 11], [2, 6, 8, 12], [3, 7, 9, 13], [4, 8, 14], [5, 11], [6, 10, 12], [7, 11, 13], [8, 12, 14], [9, 13]];
const KEEP = 'VAR_0x8010';
const PICK = 'VAR_0x8011';
/** Los capturados que se están valorando. */
const RATED = 'VAR_0x8015';
/** Si el elegido es un huevo. */
const IS_EGG = 'VAR_0x8016';
const LOCAL_X = 'VAR_0x8012';
const LOCAL_Y = 'VAR_0x8013';
/** El intercambio que se está haciendo. */
const TRADE = 'VAR_0x8014';
/** El Pokémon con el que se empezó (Save_VarsFlags_SetStarter). */
const STARTER = 'VAR_STARTER_SPECIES';
/** Lo que devuelve un menú al salir con B: 0xFFFE en HeartGold, 127 en el motor. */
const CANCELLED = { theirs: 65534, engine: 127 } as const;

/** Los textos sueltos de los menús de sí o no y demás (MenuInitStdGmm). */
const STANDARD_MENU_BANK = '0191';
/** En ese banco, los nombres de los pisos de unos grandes almacenes. */
const FLOORS = { first: 116, basement: 122 } as const;
/** El texto que se pone en un hueco que no se sabe rellenar. */
export const UNKNOWN_TEXT = 'Text_Unknown';
/** `gScriptStdMsgBanks`: los bancos que se piden con GetStdMsgNaix. */
export const STANDARD_BANKS: readonly string[] = ['0752', '0211', '0030', '0435'];

const FACINGS: Readonly<Record<string, string>> = { DIR_NORTH: 'DIR_NORTH', DIR_SOUTH: 'DIR_SOUTH', DIR_WEST: 'DIR_WEST', DIR_EAST: 'DIR_EAST', 0: 'DIR_NORTH', 1: 'DIR_SOUTH', 2: 'DIR_WEST', 3: 'DIR_EAST' };
const COMPARE: Readonly<Record<string, string>> = { Eq: 'eq', Ne: 'ne', Lt: 'lt', Le: 'le', Gt: 'gt', Ge: 'ge' };

/** Las variables del original en las del motor. */
export const variableName = (name: string): string => {
  if (name === 'VAR_SPECIAL_RESULT') return 'VAR_RESULT';
  if (name === 'VAR_SPECIAL_LAST_TALKED') return 'VAR_LAST_TALKED';
  const special = /^VAR_SPECIAL_x(80[0-9A-F]{2})$/i.exec(name)?.[1];
  if (special) return `VAR_0x${special}`;
  const temp = /^VAR_TEMP_x40([0-9A-F]{2})$/i.exec(name)?.[1];
  if (temp) return `VAR_TEMP_${temp.replace(/^0/, '')}`;
  const gfx = /^VAR_OBJ_(\d+)$/.exec(name)?.[1];
  return gfx ? `VAR_OBJ_GFX_ID_${Number(gfx).toString(16).toUpperCase()}` : name;
};

/** Las banderas del original en las del motor: las de un solo mapa llevan el prefijo de las que se borran al salir; las medallas, su número. */
export const flagName = (name: string): string => (name === 'FLAG_GAME_CLEAR' ? 'FLAG_SYS_GAME_CLEAR' : name.replace(/^FLAG_MAPTEMP_/, 'FLAG_TEMP_'));

const BADGES = ['ZEPHYR', 'HIVE', 'PLAIN', 'FOG', 'STORM', 'MINERAL', 'GLACIER', 'RISING', 'BOULDER', 'CASCADE', 'THUNDER', 'RAINBOW', 'SOUL', 'MARSH', 'VOLCANO', 'EARTH'] as const;
/** La bandera de una medalla: las ocho de Johto y después las ocho de Kanto. */
export const badgeFlag = (badge: string): string => {
  const n = /^\d+$/.test(badge) ? Number(badge) : BADGES.indexOf(badge.replace(/^BADGE_/, '') as (typeof BADGES)[number]);
  return `FLAG_BADGE${String(n + 1).padStart(2, '0')}_GET`;
};

/** Lo que preguntan los guiones al reloj: el día de la semana (0, domingo), la hora y el momento del día (0 mañana, 1 día, 2 tarde, 3 noche y 4 madrugada). */
export const CLOCK = { weekday: 'GetWeekday', hour: 'GetCurrentHour', moment: 'Script_TimeOfDay' } as const;
/** La bandera de tener la radio (la segunda tarjeta del Pokégear). */
export const RADIO_FLAG = 'FLAG_GOT_POKEGEAR_RADIO';
/** La contraseña de Buena de hoy, cuántas hay y dónde empiezan en su banco: van de tres en tres, y cada trío son las respuestas que se ofrecen. */
export const PASSWORD = { variable: 'VAR_BUENAS_PASSWORD_SET', count: 30, bank: '0066', first: 40, group: 3 } as const;
/** La variable que dice a qué errante se suelta: 0, Raikou; 1, Entei; 2, Latias; 3, Latios. */
export const ROAMER_VAR = 'VAR_ROAMER_RELEASED';

/** Lo que suena al valorar la Pokédex. */
const RATING_FANFARE = 'SEQ_ME_HYOUKA1';

/** La bandera que hace variocolor al salvaje que salga (`shiny.alwaysFlag`). */
export const SHINY_FLAG = 'FLAG_SHINY_ENCOUNTER';

/** El texto con el que pierde un entrenador, y el compañero de un combate por parejas. */
export const defeatText = (trainer: string | undefined): string => `Text_Defeat_${(trainer ?? '').replace(/^TRAINER_/, '')}`;
/** El compañero de un combate doble, por la constante de su entrenador. */
export const partnerOf = (trainer: string | undefined): string => `PARTNER_${(trainer ?? '').replace(/^TRAINER_/, '')}`;

/** Una orden de guion del motor. */
const cmd = (op: string, ...args: ScriptArg[]): ScriptCommand => ({ op, args }) as ScriptCommand;
/** Órdenes tras las que no se sigue con lo de debajo. */
const ENDS: ReadonlySet<string> = new Set(['End', 'Return', 'GoTo', 'RestartCurrentScript']);

/** Guiones comunes que hace el motor a su manera. */
const STANDARD: Readonly<Record<string, readonly ScriptCommand[]>> = {
  std_give_item_verbose: [cmd('giveitem', 'VAR_0x8004', 'VAR_0x8005')],
  std_obtain_item_verbose: [cmd('giveitem', 'VAR_0x8004', 'VAR_0x8005')],
  std_receive_accessory: [], std_receive_background: [], std_signpost: [],
};

/** Las llamadas de la historia (gPhoneCallScriptDef): el banco del texto y cuál es para él y para ella. */
const CALLS: Readonly<Record<string, readonly (readonly [bank: string, male: number, female: number])[]>> = {
  PHONE_CONTACT_PROF__ELM: [['0716', 33, 34], ['0716', 35, 36], ['0716', 37, 38], ['0716', 39, 40], ['0716', 41, 42]],
  PHONE_CONTACT_PROF__OAK: [['0666', 12, 12]],
  PHONE_CONTACT_BAOBA: [['0667', 2, 3]],
};
/** La de mamá (GearPhoneCall_Mother). */
const MOM_CALL = { bank: '0664', ask: 22, yes: 25, no: 26, savings: 'FLAG_SYS_MOMS_SAVINGS', talked: 'FLAG_TALKED_TO_MOM_AFTER_NAMING_RIVAL' } as const;

/** El trozo que hace desaparecer al Pokémon quieto con el que se ha combatido. */
const AFTER = '_AfterBattle';
/**
 * Tras combatir con un Pokémon quieto, el original vuelve a cargar el mapa y su guion de carga lo quita (FLAG_ENGAGING_STATIC_POKEMON). El
 * motor no lo recarga: esos trozos se copian aparte, acabando en vuelta en vez de en fin, y se llaman al acabar el combate.
 */
export const afterStatic = (blocks: readonly RawBlock[]): RawBlock[] => {
  const first = blocks.flatMap((b) => b.commands).find((c) => c.op === 'GoToIfSet' && c.args[0] === 'FLAG_ENGAGING_STATIC_POKEMON')?.args[1];
  if (!first) return [];
  const byName = new Map(blocks.map((b, i) => [b.name, i] as const));
  const found = new Map<string, RawBlock>();
  const queue = [first];
  for (let name = queue.pop(); name !== undefined; name = queue.pop()) {
    const index = byName.get(name);
    const block = index === undefined ? undefined : blocks[index];
    if (index === undefined || !block || found.has(name)) continue;
    const renamed = (arg: string): string => (byName.has(arg) ? (arg === first ? AFTER : `${AFTER}${arg}`) : arg);
    const commands = block.commands.map((c) => (c.op === 'End' ? { op: 'Return', args: [] } : { op: c.op, args: c.args.map(renamed) }));
    queue.push(...block.commands.flatMap((c) => c.args.filter((arg) => byName.has(arg))));
    // El que sigue por el de debajo lo dice, porque las copias van en otro orden.
    const below = blocks[index + 1]?.name;
    if (!commands.some((c) => ENDS.has(c.op)) && below) {
      commands.push({ op: 'GoTo', args: [renamed(below)] });
      queue.push(below);
    }
    found.set(name, { name: renamed(name), commands });
  }
  return [...found.values()];
};

/** El banco de textos de la Caja Bonguris. */
const APRICORN_BANK = '0021';
/** Las pantallas aparte de DS que aquí van sobre el mapa o traen su propio fundido. */
const ON_MAP = new Set(['LaunchApricornBoxForKurt', 'CasinoGame']);
/** Quita el fundido a negro de antes de esas pantallas y el de después. */
const withoutFades = (commands: readonly RawCommand[]): readonly RawCommand[] => commands.filter((c, i) => {
  if (!/^(FadeScreen|WaitFade)$/.test(c.op)) return true;
  // Son las dos órdenes de antes y las tres de después (con RestoreOverworld en medio).
  return ![1, 2, -1, -2, -3].some((step) => ON_MAP.has(commands[i + step]?.op ?? '') && commands.slice(Math.min(i, i + step) + 1, Math.max(i, i + step)).every((o) => /^(FadeScreen|WaitFade|RestoreOverworld)$/.test(o.op)));
});

/** Las órdenes que mueven a alguien cuyo número va en una variable. */
const MOVES_PERSON = new Set(['MovePersonFacing', 'ChangeObjectMovement']);
/** Los guiones que recorren a la gente contando desde un número suelto: en el motor, cada uno tiene uno más. */
export const numberedPeople = (blocks: readonly RawBlock[]): readonly RawBlock[] => blocks.map((block, i) => {
  // El número se pone en el mismo trozo en que se usa o en el de antes.
  const who = new Set([block, blocks[i + 1]].flatMap((b) => (b?.commands ?? []).filter((c) => MOVES_PERSON.has(c.op) && c.args[0]?.startsWith('VAR_')).map((c) => c.args[0])));
  return who.size === 0 ? block : { ...block, commands: block.commands.map((c) => (c.op === 'SetVar' && who.has(c.args[0]) && /^\d+$/.test(c.args[1] ?? '') ? { ...c, args: [c.args[0] ?? '', String(Number(c.args[1]) + 1)] } : c)) };
});

/** El guion que lanza el ala de colores mientras se ve: vuelve a donde estaba en vez de acabar. Va desde su marca hasta su `End`. */
const queued = (blocks: readonly RawBlock[]): readonly RawBlock[] => {
  if (!blocks.some((block) => block.commands.some(({ op }) => op === 'ShowLegendaryWing'))) return blocks;
  let inside = false;
  return blocks.map((block) => {
    inside ||= /_002$/.test(block.name) && block.name.startsWith('scr_seq_');
    if (!inside) return block;
    // El primer `End` desde ahí es el suyo.
    inside = !block.commands.some(({ op }) => op === 'End');
    return { ...block, commands: block.commands.map((command) => (command.op === 'End' ? { op: 'Return', args: [] } : command)) };
  });
};

/** Traduce un banco. */
class BankTranslator {
  readonly labels: Record<string, Label> = {};
  readonly multichoices: Record<string, readonly string[]> = {};
  private readonly code: string;
  private readonly names: ReadonlySet<string>;
  /** Los textos que se dicen por su número: los de la última valoración de la Pokédex o los de quienes enseñan movimientos. */
  private rated: readonly number[] = [];
  /** Lo último que se comparó, el banco de textos ajeno y el menú que se está montando. */
  private compared: readonly [ScriptArg, ScriptArg] = ['VAR_RESULT', 0];
  private external = STANDARD_BANKS[0] ?? '';
  private menu: { readonly result: string; readonly bank: string; readonly cancel: boolean; readonly items: { text: string; value: number }[] } | null = null;
  private extra = 0;
  /** El menú que se está montando es el de la contraseña de Buena. */
  private passwordMenu = false;
  /** El menú de este trozo se monta entre varios: va opción a opción. */
  private pieces = false;
  /** El banco de sus opciones y la variable donde deja lo elegido. */
  private piece: { readonly bank: string; readonly result: string | undefined } = { bank: '', result: undefined };

  private readonly bank: RawBank;

  constructor(bank: RawBank, private readonly context: TranslateContext) {
    const blocks = queued(numberedPeople(withDaycareMenu(withoutLink(bank.code, bank.blocks))));
    this.bank = { ...bank, blocks: [...blocks, ...afterStatic(blocks)] };
    this.code = bank.code;
    if (this.code === TUTOR_BANK) this.rated = TUTOR_LINES;
    this.names = new Set(this.bank.blocks.map((b) => b.name));
  }

  /** Traduce el banco entero. */
  run(): Translated {
    this.bank.blocks.forEach((block, i) => {
      const name = this.label(block.name);
      if (isMovement(block.commands)) {
        this.labels[name] = { kind: 'movement', steps: stepsOf(block.commands, (op) => this.context.missing(op)) };
        return;
      }
      const commands: ScriptCommand[] = [];
      this.pieces = splitMenu(block);
      for (const raw of withoutFades(block.commands)) {
        commands.push(...this.command(raw));
        if (ENDS.has(raw.op)) break;
      }
      const next = this.bank.blocks[i + 1];
      if (!ENDS.has(block.commands.find((c) => ENDS.has(c.op))?.op ?? '')) commands.push(next ? cmd('goto', this.label(next.name)) : cmd('end'));
      this.labels[name] = { kind: 'script', commands };
    });
    return { labels: this.labels, multichoices: this.multichoices };
  }

  /** El nombre en el juego de una marca de este fichero. */
  private label(name: string): string {
    const script = /^scr_seq_([A-Za-z\d]+)_(\w+)$/.exec(name);
    return script ? namedScript(script[1] ?? '', script[2] ?? '') : innerLabel(this.code, name);
  }

  /** El guion al que se salta: uno de este fichero o uno común. */
  private target(name: string): string {
    return this.names.has(name) ? this.label(name) : (this.context.refs.resolve(name)?.label ?? innerLabel(this.code, name));
  }

  /** Un valor: un número, una variable o una constante, con los nombres del motor. */
  private value(arg: string | undefined): ScriptArg {
    const text = (arg ?? '0').trim();
    if (/^-?\d+$/.test(text) || /^0x[\da-f]+$/i.test(text)) return Number(text);
    if (text.startsWith('VAR_')) return variableName(text);
    if (text.startsWith('obj_')) return this.person(text, true);
    if (text.startsWith('ITEM_')) return `ITEM_${this.context.item(text).toUpperCase()}`;
    if (text.startsWith('SPECIES_')) return `SPECIES_${this.context.species(text).toUpperCase()}`;
    // Quién enseña movimientos se llama MOVE_TUTOR_NPC_*, pero es un número.
    if (text in TUTOR_NUMBERS) return TUTOR_NUMBERS[text as keyof typeof TUTOR_NUMBERS];
    if (text.startsWith('MOVE_')) return `MOVE_${this.context.move(text).toUpperCase()}`;
    // Las MT, por el movimiento que enseñan (TM_EXPLOSION).
    if (/^(TM|HM)_/.test(text)) return `ITEM_${text}`;
    const known = this.context.constants.get(text) ?? SHARED_VALUES[text];
    if (known !== undefined) return known;
    if (text === 'TRUE' || text === 'FALSE') return text === 'TRUE' ? 1 : 0;
    // Las direcciones se cuentan de otra forma en DS (arriba, abajo, izquierda, derecha desde 0).
    if (/^DIR_/.test(text)) return ['DIR_NORTH', 'DIR_SOUTH', 'DIR_WEST', 'DIR_EAST'].indexOf(text);
    if (text.startsWith('msg_')) return Number(/_(\d{5})$/.exec(text)?.[1] ?? 0);
    return text.startsWith('MAP_') ? (this.context.map(text)?.name ?? text) : text;
  }

  /** Alguien del mapa: por su nombre donde el motor pide una persona, o por su número (`asNumber`) si va a una variable. */
  private person(arg: string | undefined, asNumber = false): ScriptArg {
    const text = (arg ?? '').trim();
    if (text === 'obj_player') return 255;
    if (text === 'obj_partner_poke') return 254;
    if (/^\d+$/.test(text)) return Number(text) >= 240 ? Number(text) : Number(text) + 1;
    if (text.startsWith('VAR_')) return variableName(text);
    return asNumber ? (this.context.people.get(text) ?? 0) : text;
  }

  /** El texto que nombra una orden: `msg_0543_T20R0101_00007` o su número en el banco del mapa. */
  private text(arg: string | undefined, bank = this.context.messages): string {
    const named = /^msg_(\d{4})(?:_\w+?)?_(\d{5})$/.exec((arg ?? '').trim());
    return named ? textLabel(named[1] ?? '', Number(named[2])) : textLabel(bank, Number(arg) || 0);
  }

  /** Pasa a `to` la dirección que `read` deja en PICK. El motor cuenta abajo 1, arriba 2, izquierda 3 y derecha 4; el original, arriba 0, abajo 1, izquierda 2 y derecha 3. */
  private direction(to: string | undefined, ...read: ScriptCommand[]): ScriptCommand[] {
    return [...read, ...[1, 0, 2, 3].map((theirs, i) => cmd('call_if_eq', PICK, i + 1, this.helper(cmd('setvar', variableName(to ?? ''), theirs))))];
  }

  /** Deja en `to` lo que `commands` ponen en VAR_RESULT, sin tocar VAR_RESULT si no era ahí. */
  private into(to: string | undefined, ...commands: ScriptCommand[]): ScriptCommand[] {
    const variable = variableName(to ?? 'VAR_RESULT');
    if (variable === 'VAR_RESULT') return commands;
    return [cmd('copyvar', KEEP, 'VAR_RESULT'), ...commands, cmd('copyvar', variable, 'VAR_RESULT'), cmd('copyvar', 'VAR_RESULT', KEEP)];
  }

  /** Un guion de ayuda, que sale de partir una orden en varias. */
  private helper(...commands: ScriptCommand[]): string {
    const name = `Script_${this.code}_Extra${this.extra++}`;
    this.labels[name] = { kind: 'script', commands: [...commands, cmd('return')] };
    return name;
  }

  /** `variable` = 1 si la bandera está puesta. */
  private flagInto(flag: string, to: string | undefined): ScriptCommand[] {
    const variable = variableName(to ?? 'VAR_RESULT');
    return [cmd('setvar', variable, 0), cmd('call_if_set', flag, this.helper(cmd('setvar', variable, 1)))];
  }

  /** `to` = 1 si hay ahorrado por lo menos eso. */
  private savedInto(to: string | undefined, amount: ScriptArg): ScriptCommand[] {
    const variable = variableName(to ?? 'VAR_RESULT');
    return [cmd('setvar', variable, 0), cmd('call_if_ge', SAVINGS_VARS.balance, amount, this.helper(cmd('setvar', variable, 1)))];
  }

  /** Una coordenada del original en la del mapa: si va en una variable, se le resta aparte. */
  private local(arg: string | undefined, origin: number, into: string): { readonly before: ScriptCommand[]; readonly value: ScriptArg } {
    const value = this.value(arg);
    if (typeof value === 'number') return { before: [], value: value - origin };
    return { before: [cmd('copyvar', into, value), cmd('subvar', into, origin)], value: into };
  }

  /** Mueve a alguien a una casilla del original y, si se le sigue la pista, apunta dónde queda. */
  private position(op: string, who: ScriptArg, x: string | undefined, z: string | undefined): ScriptCommand[] {
    const [px, py] = [this.local(x, this.context.origin.x, LOCAL_X), this.local(z, this.context.origin.z, LOCAL_Y)];
    return [...px.before, ...py.before, cmd(op, who, px.value, py.value)];
  }

  /** Enseña un texto y espera a que acabe. */
  private message(label: string): ScriptCommand[] {
    return [cmd('message', label), cmd('waitmessage')];
  }

  /** La bandera de que un contacto espera una revancha, por su nombre o por su número. */
  private seeking(contact: string | undefined): string {
    const id = /^\d+$/.test(contact ?? '') ? (this.context.contacts?.[Number(contact)] ?? '') : (contact ?? '');
    return `FLAG_PHONE_SEEKING_${id.replace('PHONE_CONTACT_', '')}`;
  }

  /** El texto que va `offset` detrás de uno. */
  private after(message: string | undefined, offset: number): string {
    const [, bank = '', index = '0'] = /^Text_(\d+)_(\d+)$/.exec(this.text(message)) ?? [];
    return textLabel(bank, Number(index) + offset);
  }

  /** Hace una cosa distinta por cada valor de `variable`, de 0 a `count` − 1. */
  private oneOf(variable: string | undefined, count: number, each: (n: number) => ScriptCommand[]): ScriptCommand[] {
    return Array.from({ length: count }, (_, n) => cmd('call_if_eq', variableName(variable ?? ''), n, this.helper(...each(n))));
  }

  /** Una llamada de la historia: sale en la ventana de llamadas de GBA. La de mamá además pregunta si guarda dinero. */
  private phoneCall(contact: string, index: number): ScriptCommand[] {
    const name = cmd('bufferstring', 'STR_VAR_1', '{PLAYER}');
    if (contact === 'PHONE_CONTACT_MOTHER') {
      const [yes, no] = [this.helper(...this.message(textLabel(MOM_CALL.bank, MOM_CALL.yes)), cmd('setflag', MOM_CALL.savings)), this.helper(...this.message(textLabel(MOM_CALL.bank, MOM_CALL.no)), cmd('clearflag', MOM_CALL.savings))];
      return [
        name, ...this.message(textLabel(MOM_CALL.bank, MOM_CALL.ask)), cmd('setflag', MOM_CALL.talked), ...this.into(PICK, cmd('yesnobox', 20, 8)),
        cmd('call_if_eq', PICK, 1, yes), cmd('call_if_eq', PICK, 0, no), cmd('waitbuttonpress'), cmd('closemessage'),
      ];
    }
    const call = CALLS[contact]?.[index];
    if (!call) return [];
    const [bank, male, female] = call;
    return [name, ...this.into(PICK, cmd('checkplayergender')), ...[male, female].map((n, i) => cmd('call_if_eq', PICK, i, this.helper(cmd('pokenavcall', textLabel(bank, n)))))];
  }

  /** Menús: las opciones se apuntan y salen todas juntas al abrirlo. */
  private openMenu(args: readonly string[], bank: string): ScriptCommand[] {
    if (this.pieces) {
      this.piece = { bank, result: args[4] };
      return [cmd('menuclear')];
    }
    this.menu = { result: variableName(args[4] ?? 'VAR_SPECIAL_RESULT'), bank, cancel: this.value(args[3]) !== 0, items: [] };
    return [];
  }

  /** Abre el menú apuntado y deja en su variable el valor de lo elegido. */
  private runMenu(): ScriptCommand[] {
    const { menu } = this;
    if (this.pieces) return this.into(this.piece.result, cmd('menushow', 1));
    if (!menu) return [];
    this.menu = null;
    if (this.passwordMenu) return this.askPassword(menu.result);
    const id = `MULTI_${this.code}_${Object.keys(this.multichoices).length}`;
    this.multichoices[id] = menu.items.map((i) => i.text);
    const values = menu.items.map((item, i) => ({ from: i, to: item.value })).filter((v) => v.from !== v.to);
    if (menu.cancel) values.push({ from: CANCELLED.engine, to: CANCELLED.theirs });
    const ask = cmd('multichoice', 0, 0, id, menu.cancel ? 0 : 1);
    if (values.length === 0) return this.into(menu.result, ask);
    return [...this.into(PICK, ask), cmd('copyvar', menu.result, PICK), ...values.map((v) => cmd('call_if_eq', PICK, v.from, this.helper(cmd('setvar', menu.result, v.to))))];
  }

  /** Los números de las contraseñas, con lo que hace cada uno. */
  private passwords(make: (n: number) => ScriptCommand[]): ScriptCommand[] {
    return Array.from({ length: PASSWORD.count }, (_, n) => cmd('call_if_eq', PASSWORD.variable, n, this.helper(...make(n))));
  }

  /** La contraseña de hoy (ScrCmd_GetBuenasPassword): su primera respuesta y cuál es la buena. */
  private password(first: string | undefined, answer: string | undefined): ScriptCommand[] {
    return this.passwords((n) => [cmd('setvar', variableName(first ?? ''), PASSWORD.first + n - (n % PASSWORD.group)), cmd('setvar', variableName(answer ?? ''), n % PASSWORD.group)]);
  }

  /** El menú con las tres respuestas del trío de hoy. */
  private askPassword(result: string): ScriptCommand[] {
    this.passwordMenu = false;
    return this.passwords((n) => {
      const id = `MULTI_${this.code}_Password${Math.floor(n / PASSWORD.group)}`;
      this.multichoices[id] = Array.from({ length: PASSWORD.group }, (_, i) => this.context.message(PASSWORD.bank, PASSWORD.first + n - (n % PASSWORD.group) + i));
      return this.into(result, cmd('multichoice', 0, 0, id, 1));
    });
  }

  /** Cómo ha acabado el combate, con los números del original (`values`); los que no estén valen `other` o, si no se dice, igual que en el motor. */
  private outcome(to: string | undefined, values: Readonly<Record<number, number>>, other?: number): ScriptCommand[] {
    const variable = variableName(to ?? 'VAR_RESULT');
    return [
      ...this.into(PICK, cmd('specialvar', 'VAR_RESULT', 'GetBattleOutcome')), other === undefined ? cmd('copyvar', variable, PICK) : cmd('setvar', variable, other),
      ...Object.entries(values).map(([ours, theirs]) => cmd('call_if_eq', PICK, Number(ours), this.helper(cmd('setvar', variable, theirs)))),
    ];
  }

  /** Cuántos se han visto (`field` 0) o capturado (1) de la región (`dex` 0) o de todos (1). El motor lo cuenta en las variables de los `special`. */
  private dexCount(dex: number, field: number, to: string | undefined): ScriptCommand[] {
    const used = [['VAR_0x8004', PICK], ['VAR_0x8005', LOCAL_X], ['VAR_0x8006', LOCAL_Y]] as const;
    return [
      ...used.map(([from, keep]) => cmd('copyvar', keep, from)), cmd('setvar', 'VAR_0x8004', dex), cmd('specialvar', KEEP, 'ScriptGetPokedexInfo'),
      cmd('copyvar', KEEP, field === 0 ? 'VAR_0x8005' : 'VAR_0x8006'), ...used.map(([from, keep]) => cmd('copyvar', from, keep)), cmd('copyvar', variableName(to ?? 'VAR_RESULT'), KEEP),
    ];
  }

  /** Lo que opina el profesor (GetDexEvalResult): deja en `to` el número del texto. */
  private rate(dex: number, to: string | undefined): ScriptCommand[] {
    const rating = this.context.ratings[dex];
    if (!rating) return [];
    const variable = variableName(to ?? 'VAR_RESULT');
    const { male, female } = rating.complete;
    this.rated = [...rating.upTo.map(([, message]) => message), male, female];
    return [
      ...this.into(RATED, cmd('specialvar', 'VAR_RESULT', dex === 0 ? 'CountRatedRegional' : 'CountRatedNational')), ...this.into(PICK, cmd('checkplayergender')), cmd('setvar', variable, male), cmd('call_if_eq', PICK, 1, this.helper(cmd('setvar', variable, female))),
      ...[...rating.upTo].reverse().map(([count, message]) => cmd('call_if_le', RATED, count, this.helper(cmd('setvar', variable, message)))),
    ];
  }

  /** Si se ha ganado el combate (CheckBattleWon). */
  private battleResult(to: string | undefined): ScriptCommand[] {
    // Si se pierde, el motor ya lleva al jugador al Centro Pokémon: aquí solo se llega ganando.
    return [cmd('setvar', variableName(to ?? 'VAR_RESULT'), 1)];
  }

  /** Llama a un guion común (`CallStd`). */
  private standard(name: string): ScriptCommand[] {
    const own = STANDARD[name];
    if (own) return [...own];
    const ref = this.context.refs.resolve(name);
    return ref ? [cmd('call', ref.label)] : [];
  }

  /** Una orden del original. */
  private command({ op, args }: RawCommand): ScriptCommand[] {
    const [a, b, c, d, e] = args;
    const v = (arg: string | undefined): ScriptArg => this.value(arg);
    const slot = (arg: string | undefined): string => textSlot(Number(arg) || 0);
    const branch = /^(GoTo|Call)If(Eq|Ne|Lt|Le|Gt|Ge)$/.exec(op);
    if (branch) return [cmd(`${branch[1] === 'GoTo' ? 'goto' : 'call'}_if_${COMPARE[branch[2] ?? '']}`, ...this.compared, this.target(a ?? ''))];
    switch (op) {
      case 'End': return [cmd('end')];
      case 'Return': case 'RestartCurrentScript': return [cmd('return')];
      case 'GoTo': return [cmd('goto', this.target(a ?? ''))];
      case 'Call': return [cmd('call', this.target(a ?? ''))];
      case 'CallStd': return this.standard(a ?? '');
      case 'GoToIf': case 'CallIf': return [cmd(`${op === 'GoToIf' ? 'goto' : 'call'}_if_${a}`, ...this.compared, this.target(b ?? ''))];
      case 'Compare': case 'CompareVarToValue': case 'CompareVarToVar': this.compared = [v(a), v(b)]; return [];
      case 'Switch': return [cmd('copyvar', 'VAR_0x8008', v(a))];
      case 'Case': return [cmd('goto_if_eq', 'VAR_0x8008', v(a), this.target(b ?? ''))];
      case 'GoToIfSet': case 'GoToIfUnset': case 'CallIfSet': case 'CallIfUnset':
        return [cmd(`${op.startsWith('GoTo') ? 'goto' : 'call'}_if_${op.endsWith('Unset') ? 'unset' : 'set'}`, flagName(a ?? ''), this.target(b ?? ''))];
      case 'GoToIfDefeated': case 'GoToIfNotDefeated': case 'CallIfDefeated': case 'CallIfNotDefeated':
        return [cmd(`${op.startsWith('GoTo') ? 'goto' : 'call'}_if_${op.endsWith('NotDefeated') ? 'not_defeated' : 'defeated'}`, a ?? '', this.target(b ?? ''))];
      case 'SetVar': return [cmd('setvar', variableName(a ?? ''), v(b))];
      case 'CopyVar': case 'SetOrCopyVar': return [cmd('copyvar', variableName(a ?? ''), v(b))];
      case 'AddVar': return [cmd('addvar', variableName(a ?? ''), v(b))];
      case 'SubVar': return [cmd('subvar', variableName(a ?? ''), v(b))];
      case 'SetFlag': return [cmd('setflag', flagName(a ?? ''))];
      case 'ClearFlag': return [cmd('clearflag', flagName(a ?? ''))];
      case 'CheckFlag': return this.flagInto(flagName(a ?? ''), b);
      case 'SetTrainerFlag': return [cmd('settrainerflag', a ?? '')];
      case 'ClearTrainerFlag': return [cmd('cleartrainerflag', a ?? '')];
      case 'Random': return this.into(a, cmd('random', v(b)));
      case 'Wait': case 'WaitButtonOrDelay': return [cmd('delay', v(a))];

      // Textos.
      case 'NPCMsg': case 'NonNPCMsg': case 'NPCMsgAutoScrollInLink': return this.message(this.text(a));
      // El texto que dice una variable solo se sabe si es una valoración de la Pokédex o lo dice un tutor.
      case 'NPCMsgVar': case 'NonNPCMsgVar': return /^msg_|^\d+$/.test(a ?? '') ? this.message(this.text(a)) : this.rated.map((n) => cmd('call_if_eq', variableName(a ?? ''), n, this.helper(...this.message(this.text(String(n))))));
      case 'SimpleNPCMsg':
        return [cmd('playse', 'SE_SELECT'), cmd('lockall'), cmd('faceplayer'), ...this.message(this.text(a)), cmd('waitbuttonpress'), cmd('closemessage'), cmd('releaseall')];
      case 'GenderMsgBox':
        return [
          cmd('copyvar', KEEP, 'VAR_RESULT'), cmd('checkplayergender'), cmd('copyvar', PICK, 'VAR_RESULT'), cmd('copyvar', 'VAR_RESULT', KEEP),
          cmd('call_if_eq', PICK, 0, this.helper(...this.message(this.text(a)))), cmd('call_if_eq', PICK, 1, this.helper(...this.message(this.text(b)))),
        ];
      case 'TrainerTipsEx': case 'TrainerTips': case 'DirectionSignpostEx': case 'DirectionSignpost':
        return [cmd('lockall'), cmd('msgbox', this.text(op === 'DirectionSignpostEx' ? c : op === 'DirectionSignpost' ? a : op === 'TrainerTips' ? a : b), 'MSGBOX_DEFAULT'), cmd('releaseall')];
      case 'GetStdMsgNaix': this.external = STANDARD_BANKS[Number(a)] ?? this.external; return [];
      case 'MsgBoxExtern': case 'NonNPCMsgExtern': return this.message(textLabel(this.external, Number(b) || 0));
      case 'WaitButton': case 'WaitABPress': case 'WaitButtonOrWalkAway': return [cmd('waitbuttonpress')];
      case 'CloseMsg': return [cmd('closemessage')];
      case 'GetMenuChoice': case 'YesNo': {
        // En DS, sí es 0 y no es 1; en el motor, al revés.
        const to = variableName(a ?? 'VAR_SPECIAL_RESULT');
        return [...this.into(PICK, cmd('yesnobox', 20, 8)), cmd('setvar', to, 1), cmd('subvar', to, PICK)];
      }
      case 'PhoneCall': return this.phoneCall(a ?? '', Number(c) || 0);
      case 'MenuInit': case 'MultichoiceInit': return this.openMenu(args, this.context.messages);
      case 'MenuInitStdGmm': case 'MultichoiceInitStdGmm': return this.openMenu(args, STANDARD_MENU_BANK);
      case 'MenuItemAdd': case 'MultichoiceItemAdd': {
        const { menu } = this;
        const named = /^msg_(\d{4})(?:_\w+?)?_(\d{5})$/.exec(a ?? '');
        const value = v(op === 'MenuItemAdd' ? c : b);
        // Los mostradores del Frente empiezan el menú en un trozo y lo acaban en otro.
        if (this.pieces) {
          const add = (label: string): ScriptCommand => cmd('menuitem', label, value);
          // El nombre de un fósil va en una variable: el que toque de los siete.
          if ((a ?? '').startsWith('VAR_')) return Array.from({ length: FOSSIL_NAMES.count }, (_, n) => cmd('call_if_eq', v(a), FOSSIL_NAMES.first + n, this.helper(add(textLabel(this.piece.bank, FOSSIL_NAMES.first + n)))));
          return [add(named ? textLabel(named[1] ?? '', Number(named[2])) : textLabel(this.piece.bank, Number(a)))];
        }
        // Las respuestas de la contraseña de Buena van en una variable: se montan todos los menús posibles.
        if (menu && (a ?? '').startsWith('VAR_')) {
          this.passwordMenu = true;
          return [];
        }
        menu?.items.push({ text: this.context.message(named?.[1] ?? menu.bank, Number(named?.[2] ?? a) || 0), value: typeof value === 'number' ? value : menu.items.length });
        return [];
      }
      case 'MenuExec': case 'MultichoiceExec': return this.runMenu();

      // Gente.
      case 'LockAll': return [cmd('lockall')];
      case 'ReleaseAll': return [cmd('releaseall')];
      case 'Lock': case 'Release': return [];
      case 'FacePlayer': return [cmd('faceplayer')];
      case 'ApplyMovement': return this.person(a) === 254 ? [] : [cmd('applymovement', this.person(a), this.label(b ?? ''))];
      case 'WaitMovement': return [cmd('waitmovement', 0)];
      case 'HidePerson': return [cmd('removeobject', this.person(a))];
      case 'ShowPerson': return [cmd('addobject', this.person(a))];
      case 'MakeObjectInvisible': case 'MakeObjectVisible': {
        // Los `stop` ya son invisibles; en el motor, esconderlos los quitaría del todo y dejarían de cerrar el paso y de atender.
        if (/_stop(_\d+)?$/.test(a ?? '')) return [];
        const label = `Script_${this.code}_${op === 'MakeObjectVisible' ? 'Appear' : 'Vanish'}`;
        this.labels[label] = { kind: 'movement', steps: [op === 'MakeObjectVisible' ? 'set_visible' : 'set_invisible'] };
        return this.person(a) === 254 ? [] : [cmd('applymovement', this.person(a), label), cmd('waitmovement', 0)];
      }
      // Las entradas que comparten sitio: el guion deja en la puerta la que toca y aparta las demás.
      case 'MoveWarp': return this.position('movewarp', Number(a), b, c);
      case 'MovePersonFacing':
        return [...this.position('setobjectxyperm', this.person(a), b, d), ...this.position('setobjectxy', this.person(a), b, d), ...(FACINGS[e ?? ''] ? [cmd('turnobject', this.person(a), FACINGS[e ?? ''] ?? '')] : [])];
      case 'MovePerson': return [...this.position('setobjectxyperm', this.person(a), b, c), ...this.position('setobjectxy', this.person(a), b, c)];
      case 'SetObjectFacing': return [cmd('turnobject', this.person(a), FACINGS[b ?? ''] ?? 'DIR_SOUTH')];
      case 'GetPersonCoords': {
        const [x, z] = [variableName(b ?? ''), variableName(c ?? '')];
        // El Pokémon que sigue al jugador va pegado a él: vale la casilla del jugador.
        const who = this.person(a);
        return [who === 254 ? cmd('getplayerxy', x, z) : cmd('getobjectxy', who, x, z), cmd('addvar', x, this.context.origin.x), cmd('addvar', z, this.context.origin.z)];
      }
      case 'GetPlayerCoords': {
        const [x, z] = [variableName(a ?? ''), variableName(b ?? '')];
        return [cmd('getplayerxy', x, z), cmd('addvar', x, this.context.origin.x), cmd('addvar', z, this.context.origin.z)];
      }
      case 'GetPlayerFacing':
        return this.direction(a, ...this.into(PICK, cmd('specialvar', 'VAR_RESULT', 'GetPlayerFacingDirection')));
      case 'GetObjectFacing': return this.direction(b, cmd('getobjectfacing', this.person(a), PICK));
      case 'GetPlayerGender': return this.into(a, cmd('checkplayergender'));
      case 'GetFriendSprite': {
        const to = variableName(a ?? '');
        return [...this.into(PICK, cmd('checkplayergender')), cmd('call_if_eq', PICK, 0, this.helper(cmd('setvar', to, 'SPRITE_HEROINE'))), cmd('call_if_eq', PICK, 1, this.helper(cmd('setvar', to, 'SPRITE_HERO')))];
      }

      // Pantalla y sonido.
      case 'FadeScreen': return [cmd('fadescreen', `FADE_${Number(c) === 0 ? 'TO' : 'FROM'}_${/WHITE/.test(d ?? '') ? 'WHITE' : 'BLACK'}`)];
      // Los puzles de las ruinas y las palabras de sus salas ocultas. Quien acompaña no se mete en estas escenas: se sigue por lo de ir solo.
      case 'AlphPuzzle': return [...this.keeping(Number(a), cmd('special', 'OpenTilePuzzle'), cmd('waitstate'))];
      case 'OpenAlphHiddenRoom': return [...this.keeping(Number(a), cmd('special', 'ShowPlaque'), cmd('waitstate'))];
      case 'EnableMassOutbreaks': return [cmd('setflag', SWARMS.flag)];
      case 'FollowMonIsActive': return [cmd('setvar', variableName(a ?? ''), 0)];
      case 'ScreenShake': case 'ElevatorAnim': return [cmd('setvar', 'VAR_0x8004', 0), cmd('setvar', 'VAR_0x8005', 2), cmd('setvar', 'VAR_0x8006', 8), cmd('setvar', 'VAR_0x8007', 4), cmd('special', 'ShakeCamera'), cmd('waitstate')];
      // Los ascensores: por qué piso se ha entrado y el viaje, que aquí solo se nota en que tiembla.
      case 'GetDynamicWarpFloorNo': return [cmd('special', 'GetElevatorFloor'), cmd('copyvar', variableName(a ?? ''), 'VAR_ELEVATOR_FLOOR')];
      case 'PlaySE': return [cmd('playse', a === 'SEQ_SE_DP_SELECT' ? 'SE_SELECT' : (a ?? ''))];
      case 'WaitSE': return [cmd('waitse')];
      case 'PlayFanfare': return [cmd('playfanfare', (a ?? '').startsWith('VAR_') ? RATING_FANFARE : a ?? '')];
      case 'WaitFanfare': return [cmd('waitfanfare')];
      case 'PlayCry': return [cmd('playmoncry', v(a), 0)];
      case 'WaitCry': return [cmd('waitmoncry')];
      case 'PlayBGM': case 'TempBGM': return [cmd('playbgm', a ?? '', 0)];
      case 'StopBGM': return [cmd('fadeoutbgm', 0)];
      case 'FadeOutBGM': return [cmd('fadeoutbgm', 1)];
      case 'ResetBGM': case 'FadeInBGM': return [cmd('fadedefaultbgm')];

      // Ir a otro sitio.
      case 'MagnetTrainRide': {
        // El viaje: a negro, la película de ese sentido y el andén de llegada, mirando al sur.
        const map = this.context.map(c ?? '');
        return !map ? [] : [cmd('fadescreen', 'FADE_TO_BLACK'), ...this.keeping(Number(a), cmd('special', 'PlayFilm'), cmd('waitstate')), cmd('warpsilent', map.name, Number(d) - map.origin.x, Number(e) - map.origin.z), cmd('waitstate')];
      }
      // La llegada de Ho-Oh y de Lugia: en cada sitio, sus efectos, sus encuadres y su película.
      case 'LegendCutsceneClearBellRiseFromBag': return this.stage('ShowMapEffect', effectNumber('bell_rise'));
      case 'LegendCutsceneClearBellShimmer': return [...this.stage('ShowMapEffect', effectNumber('bell_shimmer')), ...(a === '0' ? this.stage('ShowMapEffect', effectNumber(this.arrival === 'D40R0107' ? 'bells_cave' : 'bells_tower')) : [])];
      case 'LegendCutsceneClearBellAnimEnd': return this.stage('HideMapEffect', effectNumber('none'));
      case 'LegendCutsceneWavesOrLeavesEffectBegin': return this.stage('ShowMapEffect', effectNumber(this.arrival === 'D40R0107' ? 'waves' : 'leaves'));
      case 'LegendCutsceneWavesOrLeavesEffectEnd': return this.stage('HideMapEffect', effectNumber('leaves'));
      case 'LegendCutsceneMoveCameraTo': return this.stage('PanCameraTo', spotNumber(this.arrival, 'move', Number(a)));
      case 'LegendCutscenePanCameraTo': return this.stage('PanCameraTo', spotNumber(this.arrival, 'pan', Number(a)));
      case 'LegendCutsceneWaitCameraPan': return [cmd('waitstate')];
      case 'LegendCutsceneLugiaEyeGlimmerEffect': return this.stage('ShowMapEffect', effectNumber('eye'), true);
      case 'LegendCutsceneLugiaArrivesEffectBegin': return this.stage('PanCameraTo', spotNumber(this.arrival, 'arrival', 0));
      case 'LegendCutsceneLugiaArrivesEffectCameraPan': return this.stage('PanCameraTo', spotNumber(this.arrival, 'arrival', 1), true);
      // La cámara vuelve al jugador sin que se note.
      case 'LegendCutsceneLugiaArrivesEffectEnd': return this.stage('PanCameraTo', effectNumber('none'));
      case 'LegendCutsceneBirdFinalApproach': {
        // Baja del cielo, se posa, grita y sale de él una onda (Task_BirdFinalApproach).
        const cave = this.arrival === 'D40R0107';
        return [...(cave ? [] : this.stage('PanCameraTo', spotNumber(this.arrival, 'arrival', 2))), ...this.stage('DescendObject', cave ? 1 : 0, true), cmd('delay', 110), cmd('playmoncry', cave ? 'SPECIES_LUGIA' : 'SPECIES_HO_OH', 0), ...this.stage('ShowMapEffect', effectNumber(cave ? 'arrival_cave' : 'arrival_tower'), true), cmd('delay', 30), ...(cave ? [] : [...this.stage('PanCameraTo', spotNumber(this.arrival, 'arrival', 1), true), ...this.stage('PanCameraTo', effectNumber('none'))])];
      }
      // La película, con la cámara otra vez en el jugador mientras no se ve. La de Arceus (2) no está.
      case 'Cinematic': return Number(a) < 2 ? [...this.stage('PanCameraTo', effectNumber('none')), ...this.stage('PlayFilm', LEGEND_FILM + Number(a), true)] : [];
      case 'PlayTrapEffect': return this.stage('ShowMapEffect', effectNumber(['trap_electric', 'trap_poison', 'trap_rock'][Number(a)] ?? ''), true);
      case 'LighthouseLightUp':
        // La luz da vueltas sobre Ampharos hasta que todo se queda en blanco, y al volver ya está encendida.
        return [cmd('setvar', 'VAR_0x8005', this.context.people.get('obj_D27R0107_tsure_poke_static_ampharos') ?? 0), ...this.stage('ShowMapEffect', effectNumber('lighthouse')), cmd('delay', 90), cmd('fadescreen', 'FADE_TO_WHITE'), ...this.stage('HideMapEffect', effectNumber('lighthouse')), cmd('delay', 60), cmd('fadescreen', 'FADE_FROM_WHITE')];
      case 'ShowLegendaryWing': {
        // El ala se abre, y mientras se mueve pasa el tercer guion del mapa (QueueScript); luego se cierra.
        const wing = a === '1' ? 'wing_silver' : 'wing_rainbow';
        return [...this.stage('ShowMapEffect', effectNumber(`${wing}_open`), true), ...this.stage('ShowMapEffect', effectNumber(wing)), cmd('call', this.label(`scr_seq_${this.code}_002`)), ...this.stage('ShowMapEffect', effectNumber(`${wing}_close`), true)];
      }
      case 'Warp': case 'SetDynamicWarp': {
        const map = this.context.map(a ?? '');
        if (!map) return [];
        const [x, y] = [this.local(c, map.origin.x, LOCAL_X), this.local(d, map.origin.z, LOCAL_Y)];
        return [...x.before, ...y.before, cmd(op === 'Warp' ? 'warpsilent' : 'setdynamicwarp', map.name, x.value, y.value)];
      }

      // Bolsa y dinero.
      case 'GiveItemNoCheck': return [cmd('giveitem', v(a), v(b))];
      // Deja apuntado el objeto para el guion común que lo da después.
      case 'GoToIfNoItemSpace': case 'GoToIfNoItemSpace2':
        return [cmd('copyvar', 'VAR_0x8004', v(a)), cmd('copyvar', 'VAR_0x8005', v(b)), cmd('checkitemspace', v(a), v(b)), cmd('goto_if_eq', 'VAR_RESULT', 0, this.target(c ?? ''))];
      case 'TakeItemNoCheck': return [cmd('removeitem', v(a), v(b))];
      case 'GiveItem': return this.into(c, cmd('additem', v(a), v(b)));
      case 'TakeItem': return this.into(c, cmd('removeitem', v(a), v(b)));
      case 'HasItem': return this.into(c, cmd('checkitem', v(a), v(b)));
      case 'HasSpaceForItem': return this.into(c, cmd('checkitemspace', v(a), v(b)));
      case 'HasEnoughMoneyImmediate': case 'HasEnoughMoneyVar': return this.into(a, cmd('checkmoney', v(b)));
      case 'SubMoneyImmediate': case 'SubMoneyVar': return [cmd('removemoney', v(a))];
      case 'AddMoney': return [cmd('addmoney', v(a))];
      case 'ShowMoneyBox': return [cmd('showmoneybox', 0, 0)];
      case 'HideMoneyBox': return [cmd('hidemoneybox')];
      case 'UpdateMoneyBox': return [cmd('updatemoneybox')];
      case 'GetCoinAmount': return this.into(a, cmd('checkcoins', 'VAR_RESULT'));
      // ¿Hay al menos tantas fichas? ¿Caben tantas más?
      case 'CheckCoinsImmediate': case 'CheckCoinsVar': return [...this.into(PICK, cmd('checkcoins', 'VAR_RESULT')), cmd('setvar', v(a), 0), cmd('call_if_ge', PICK, v(b), this.helper(cmd('setvar', v(a), 1)))];
      case 'CheckGiveCoins': return [cmd('copyvar', 'VAR_0x8009', v(b)), ...this.into(a, cmd('specialvar', 'VAR_RESULT', 'CheckAddCoins'))];
      // El fotógrafo: la pantalla ya está en negro, y así se queda.
      case 'PhotoAlbumIsFull': return this.into(a, cmd('specialvar', 'VAR_RESULT', 'PhotoAlbumIsFull'));
      // Los sellos: cuántos hay de uno, darlos, tres al azar y su nombre (en VAR_0x8004, el hueco; de cuatro en adelante, en plural).
      case 'GetSealQuantity': return this.into(b, ...this.keeping(v(a), cmd('specialvar', 'VAR_RESULT', 'CountSeals')));
      case 'GiveOrTakeSeal': return [cmd('copyvar', KEEP, 'VAR_0x8005'), ...this.keeping(v(a), cmd('copyvar', 'VAR_0x8005', v(b)), cmd('special', 'GiveSeals')), cmd('copyvar', 'VAR_0x8005', KEEP)];
      case 'GiveRandomSeal': return [cmd('special', 'GiveRandomSeals'), ...[a, b, c].map((to, i) => cmd('copyvar', variableName(to ?? ''), `VAR_0x800${4 + i}`))];
      case 'BufferSealName': case 'BufferSealNamePlural': return [cmd('copyvar', 'VAR_RESULT', v(b)), ...this.keeping(Number(a) + (op === 'BufferSealName' ? 0 : 4), cmd('special', 'BufferSealName'))];
      // La Zona Safari: entrar y salir, sus objetos, el tablero para cambiar las zonas y las pruebas del guarda.
      case 'SafariZoneAction': return Number(a) === 0 ? [cmd('special', 'EnterSafariMode')] : [cmd('special', 'ExitSafariMode'), cmd('special', 'LeaveSafariAreas')];
      case 'CheckSafariObjectPlacement': return this.into(a, cmd('specialvar', 'VAR_RESULT', 'CheckAreaObject'));
      case 'StartSafariDecoration': return this.into(a, cmd('specialvar', 'VAR_RESULT', 'PlaceAreaObject'));
      case 'BufferSafariZoneObjectName': return [cmd('copyvar', 'VAR_RESULT', v(b)), ...this.keeping(Number(a), cmd('special', 'BufferAreaObjectName'))];
      case 'GetFacingSafariObject': return [cmd('special', 'GetAreaObjectInFront'), cmd('copyvar', variableName(a ?? ''), 'VAR_0x8004'), cmd('copyvar', variableName(b ?? ''), 'VAR_0x8005')];
      case 'RemoveSafariObject': return this.keeping(v(a), cmd('special', 'RemoveAreaObject'));
      case 'LaunchSafariAreaCustomizer': return [cmd('special', 'CustomizeSafariAreas')];
      case 'CheckSafariZoneChallengeCompleted': return this.into(b, ...this.keeping(Number(a), cmd('specialvar', 'VAR_RESULT', 'CheckSafariTest')));
      case 'UpdateSafariZoneIGT': return this.keeping(0, cmd('special', 'WaitForSafariCall'));
      case 'AddSafariLots': return this.keeping(Number(a), cmd('special', 'WaitForSafariCall'));
      case 'GetSafariNews': return this.into(a, ...this.keeping(Number(b), cmd('specialvar', 'VAR_RESULT', 'TakeSafariNews')));
      // Jugar en la zona de un amigo necesita a otro jugador.
      case 'CheckSafariZoneLinked': return [cmd('setvar', variableName(a ?? ''), 0)];
      case 'CameronPhoto': return this.stage('TakePhoto', Number(a));
      // Todas las máquinas y mesas llevan al mismo juego.
      case 'CasinoGame': return [cmd('playslotmachine', 0)];
      case 'GiveCoins': return [cmd('addcoins', v(a))];
      case 'TakeCoins': return [cmd('removecoins', v(a))];

      // Medallas y teléfono: el teléfono no existe en GBA, pero la historia pregunta a quién se tiene apuntado.
      case 'CheckBadge': return this.flagInto(badgeFlag(a ?? ''), b);
      case 'GiveBadge': return [cmd('setflag', badgeFlag(a ?? ''))];
      case 'RegisterGearNumber': return [cmd('setflag', `FLAG_${a}`)];
      case 'CheckRegisteredPhoneNumber': return this.flagInto(`FLAG_${a}`, b);
      // Revanchas por teléfono: si alguien espera una, y ya no.
      case 'GetPhoneBookRematch': return this.flagInto(this.seeking(a), b);
      case 'ClearPhoneRematchSeeking': return [cmd('clearflag', this.seeking(a))];
      case 'SetPhoneCallTrigger': return [cmd('setflag', `FLAG_PHONE_${a}`)];
      case 'UnsetPhoneCallTrigger': return [cmd('clearflag', `FLAG_PHONE_${a}`)];
      // Las tarjetas del Pokégear: la 2 es la radio; el mapa va siempre puesto.
      case 'RegisterPokegearCard': return v(a) === 2 ? [cmd('setflag', RADIO_FLAG)] : [];
      case 'RadioMusicIsPlaying': return this.into(b, ...this.keeping(v(a), cmd('specialvar', 'VAR_RESULT', op)));
      case 'GetBuenasPassword': return this.password(a, b);
      case 'SetPokegearMapUnlockLevel': return [cmd('setvar', 'VAR_POKEGEAR_MAP', v(a))];

      // Las que solo usan los guiones que se escriben aquí (los del teléfono): lo que en el original es código C.
      case 'PreparePhoneCall': return [cmd('setvar', 'VAR_0x8004', v(a)), cmd('special', op)];
      case 'PhoneSpeaker': return [cmd('setspeaker', a === 'NULL' ? 'NULL' : this.text(a))];
      case 'SayText': return this.message(a ?? '');
      case 'Special': return [cmd('special', a ?? '')];
      case 'SpecialVar': return this.into(a, cmd('specialvar', 'VAR_RESULT', b ?? ''));
      // Un texto de una lista seguida, elegido por una variable; enseñado o metido en un hueco.
      case 'MsgFrom': return this.oneOf(c, Number(b), (n) => this.message(this.after(a, n)));
      case 'BufferMsgFrom': return c === undefined ? [cmd('bufferstring', slot(a), this.text(b))] : this.oneOf(d, Number(c), (n) => [cmd('bufferstring', slot(a), this.after(b, n))]);
      case 'BufferCopy': return [cmd('bufferstring', slot(a), `{${slot(b)}}`)];
      // Uno de varios valores al azar.
      case 'SetVarAny': return [...this.into(PICK, cmd('random', args.length - 1)), ...this.oneOf(PICK, args.length - 1, (n) => [cmd('setvar', variableName(a ?? ''), v(args[n + 1]))])];

      // Equipo.
      case 'GiveMon': {
        // Con objeto se escribe por su nombre, que cada juego los numera a su manera; Giratina es el único que se da en otra forma.
        const item = c && c !== '0' && c !== 'ITEM_NONE' ? [v(this.context.itemName?.(Number(c)) ?? c)] : [];
        return this.into(args[5], cmd('givemon', a === 'SPECIES_GIRATINA' && d === '1' ? 'SPECIES_GIRATINA_ORIGIN' : v(a), v(b), ...item));
      }
      case 'GiveEgg': case 'GiveTogepiEgg': return [cmd('giveegg', op === 'GiveEgg' ? v(a) : 'SPECIES_TOGEPI')];
      case 'HealParty': return [cmd('special', 'HealPlayerParty')];
      case 'PokeCenAnim': return [cmd('dofieldeffect', HEAL_EFFECT), cmd('waitfieldeffect', HEAL_EFFECT)];
      case 'HallOfFameAnim': return [cmd('dofieldeffect', HALL_EFFECT), cmd('waitfieldeffect', HALL_EFFECT)];
      case 'GetPartyCount': return this.into(a, cmd('getpartysize'));
      case 'PartyCountNotEgg': return this.into(a, cmd('specialvar', 'VAR_RESULT', 'CountPartyNonEggMons'));
      case 'GetPartyLeadAlive': return [cmd('specialvar', variableName(a ?? ''), 'GetFirstAbleMon')];
      case 'GetFollowPokePartyIndex': return [cmd('setvar', variableName(a ?? ''), 0)];
      case 'GetPartyMonSpecies':
        // Un huevo cuenta como ninguna especie; el motor contesta la que hay dentro.
        return this.into(b, ...this.keeping(v(a), cmd('specialvar', 'VAR_RESULT', 'IsSelectedMonEgg'), cmd('copyvar', IS_EGG, 'VAR_RESULT'), cmd('specialvar', 'VAR_RESULT', 'ScriptGetPartyMonSpecies')), cmd('call_if_eq', IS_EGG, 1, this.helper(cmd('setvar', 'VAR_RESULT', 0))));
      // 255 es el del concurso de bichos.
      case 'NicknameInput': return a === '255' ? [cmd('special', 'NameBugContestMon')] : [...this.keeping(v(a), cmd('special', 'ChangePokemonNickname'), cmd('waitstate')), cmd('setvar', variableName(b ?? ''), 0)];
      case 'ChooseStarter': return [cmd('special', 'ChooseStarter'), cmd('waitstate')];
      case 'SetStarterChoice': return [cmd('copyvar', STARTER, v(a))];
      case 'GetStarterChoice': return [cmd('copyvar', variableName(a ?? ''), STARTER)];
      case 'PartyHasPokerus': return this.into(a, cmd('specialvar', 'VAR_RESULT', 'IsPokerusInParty'));
      case 'GetPartySlotWithMove': return this.into(a, cmd('checkpartymove', v(b)));

      // Combates.
      case 'TrainerBattle': return [cmd('trainerbattle_no_intro', v(a), defeatText(a))];
      case 'CheckBattleWon': return this.battleResult(a);
      case 'WhiteOut': return [cmd('end')];
      case 'WildBattle': {
        const fight = [cmd('setwildbattle', v(a), v(b)), cmd('dowildbattle'), ...(this.names.has(AFTER) ? [cmd('call', this.label(AFTER))] : [])];
        // El tercero dice si es variocolor (el Gyarados rojo).
        return v(c) === 1 ? [cmd('setflag', SHINY_FLAG), ...fight, cmd('clearflag', SHINY_FLAG)] : fight;
      }
      case 'RocketTrapBattle': return [cmd('setwildbattle', v(a), v(b)), cmd('dowildbattle')];
      // El original cuenta capturado 4 y huir 5; el motor, capturado 7 y huir 4 o 5.
      case 'GetStaticEncounterOutcome': return this.outcome(a, { 4: 5, 7: 4 });
      // Valen 0 si se le ha vencido o capturado (el segundo, solo capturado) y 1 si no.
      case 'StaticWildWonOrCaughtCheck': return this.outcome(a, { 1: 0, 7: 0 }, 1);
      case 'LatiCaughtCheck': return this.outcome(a, { 7: 0 }, 1);
      // Los mecanismos de los gimnasios: al entrar, cada uno en su sitio.
      case 'VioletGymInit': return [cmd('setvar', MACHINE_VARS.lift, 0)];
      case 'AzaleaGymInit': return [cmd('setvar', MACHINE_VARS.webs, 0), ...MACHINE_VARS.spiders.map((spider, i) => cmd('setvar', spider, SPIDER_STARTS[i] ?? 0))];
      case 'BlackthornGymInit': return MACHINE_VARS.platforms.map((platform) => cmd('setvar', platform, 0));
      case 'CianwoodGymInit': return [cmd('setvar', MACHINE_VARS.winch, 0), cmd('setvar', MACHINE_VARS.falls, 0)];
      case 'VermilionGymInit': return [...MACHINE_VARS.gates.flatMap((gate) => [cmd('setvar', gate, 0), cmd('call_if_set', badgeFlag('BADGE_THUNDER'), this.helper(cmd('setvar', gate, 1)))]), ...this.hideSwitches()];
      // La plataforma o la araña de la casilla del jugador.
      case 'VioletGymElevator': case 'AzaleaGymSpinarak': return [cmd('lockall'), cmd('special', 'RideMachine'), cmd('releaseall')];
      // Cambia uno de los dos interruptores: la cuerda y las palancas van con él.
      case 'AzaleaGymSwitch': return [
        cmd('lockall'), cmd('playse', 'SEQ_SE_DP_KI_GASYAN'),
        ...this.oneOf(MACHINE_VARS.webs, 4, (n) => [cmd('setvar', 'VAR_0x8005', n ^ (1 << Number(a)))]),
        ...this.stage('MoveMachine', 0), cmd('releaseall'),
      ];
      // La manivela da vueltas y la cámara baja a ver cómo se recoge la cascada.
      case 'CianwoodGymTurnWinch': return [cmd('setvar', 'VAR_0x8005', 1), ...this.stage('MoveMachine', 0), ...this.stage('PanCameraTo', WATERFALL_SPOT, true), cmd('setvar', 'VAR_0x8005', 1), ...this.stage('MoveMachine', 1), cmd('delay', 30), ...this.stage('PanCameraTo', effectNumber('none')), cmd('setvar', variableName(a ?? ''), 1)];
      // Carmín: qué hay en un cubo (4 todo abierto, 1 y 2 un interruptor, 3 ninguno tras el primero y 0 nada), y las verjas.
      case 'VermilionGymCanCheck': return this.checkCan(Number(a), variableName(b ?? 'VAR_RESULT'));
      case 'VermilionGymLockAction': return this.moveGate(Number(a), b === '1');
      case 'ResampleVermilionGymCans': return this.hideSwitches();

      // Lo que se mete en los textos.
      case 'BufferPlayersName': return [cmd('bufferstring', slot(a), '{PLAYER}')];
      case 'BufferRivalsName': return [cmd('bufferstring', slot(a), '{RIVAL}')];
      case 'BufferFriendsName': return [cmd('bufferstring', slot(a), '{FRIEND}')];
      case 'BufferItemName': case 'BufferItemNameIndef': case 'BufferItemNamePlural': return [cmd('bufferitemname', slot(a), v(b))];
      case 'BufferMoveName': case 'BufferTMHMMoveName': return [cmd('buffermovename', slot(a), v(b))];
      case 'BufferSpeciesName': case 'BufferSpeciesNameIndef': return [cmd('bufferspeciesname', slot(a), v(b))];
      case 'BufferPartyMonNick': return [cmd('bufferpartymonnick', slot(a), v(b))];
      case 'BufferMonSpeciesName': case 'BufferPartyMonSpeciesNameIndef':
        return [cmd('copyvar', KEEP, 'VAR_RESULT'), ...this.keeping(v(b), cmd('specialvar', 'VAR_RESULT', 'ScriptGetPartyMonSpecies')), cmd('bufferspeciesname', slot(a), 'VAR_RESULT'), cmd('copyvar', 'VAR_RESULT', KEEP)];
      case 'BufferInt': case 'BufferIntEx': case 'BufferVarNumber': return [cmd('buffernumberstring', slot(a), v(b))];
      case 'BufferPocketName': return [cmd('bufferstring', slot(a), 'BAG')];

      case 'BufferDeptStoreFloorNo': return [cmd('bufferstring', slot(a), textLabel(STANDARD_MENU_BANK, Number(b) === 0 ? FLOORS.basement : FLOORS.first + Number(b) - 1))];

      // Lo que en GBA se hace de otra manera o no puede cambiar.
      case 'GetItemQuantity': return [...this.into(b, cmd('checkitem', v(a), 1))];
      case 'LoadNPCTrade': return [cmd('setvar', TRADE, v(a))];
      case 'NPCTradeGetReqSpecies': return [cmd('copyvar', 'VAR_0x8005', TRADE), ...this.into(a, cmd('specialvar', 'VAR_RESULT', 'GetInGameTradeSpeciesInfo'))];
      case 'NPCTradeExec': return [cmd('copyvar', 'VAR_0x8004', v(a)), cmd('copyvar', 'VAR_0x8005', TRADE), cmd('special', 'CreateInGameTradePokemon'), cmd('special', 'DoInGameTradeScene'), cmd('waitstate')];
      case 'NPCTradeEnd': return [];
      case 'CountPCEmptySpace': return this.into(a, cmd('specialvar', 'VAR_RESULT', 'ScriptCheckFreePokemonStorageSpace'));
      case 'SetObjectFacingAndUpdateDraw': return [cmd('turnobject', this.person(a), FACINGS[b ?? ''] ?? 'DIR_SOUTH')];
      case 'ChangeObjectMovement': case 'SetObjectMovementType': return [cmd('setobjectmovementtype', this.person(a), movementType(Number(b) || 0))];
      case 'SpinObject': return [];
      case 'GetCurrentTimeOfDay': return this.into(a, cmd('call', CLOCK.moment));
      case 'GetCurrentHour': return [cmd('specialvar', variableName(a ?? ''), CLOCK.hour)];
      case 'GetPlayerState': return [cmd('specialvar', variableName(a ?? ''), 'GetPlayerLook')];
      case 'SetAvatarBits': {
        // Se pone un traje, o se quita el que lleve: su bandera va siempre con él (RocketCostumeFlagAction no añade nada). Las posturas de un momento (curar, guardar…) no cambian de ropa.
        const kind = (a ?? '').replace('PLAYER_TRANSITION_', '');
        if (kind === 'WALKING') return Object.values(OUTFITS).map(({ flag }) => cmd('clearflag', flag));
        return kind in OUTFITS ? [cmd('setflag', OUTFITS[kind as keyof typeof OUTFITS].flag)] : [];
      }
      case 'UpdateAvatarState': return [cmd('special', 'RefreshPlayerLook')];
      case 'NameRival': return [cmd('setvar', variableName(a ?? ''), 0)];
      case 'GiveRunningShoes': return [cmd('setflag', 'FLAG_SYS_B_DASH')];
      case 'GivePokedex': return [cmd('setflag', 'FLAG_SYS_POKEDEX_GET')];
      case 'EncounterMusic': case 'TrainerMessage': return [];
      // Aquí siempre se puede guardar: como si todavía no hubiera partida, que lo de machacar otra lo pregunta el menú de guardar.
      case 'GetSaveFileState': case 'CheckExtraSaveChunksExist': return [cmd('setvar', variableName(a ?? ''), 1)];
      // En el Frente ya se ha preguntado antes: se guarda donde se guardó, sin más.
      case 'SaveGameNormal': if (/^D3[12]R/.test(this.code)) return [cmd('challenge', 'save', 0), cmd('setvar', variableName(a ?? ''), 1)];
        return this.into(a, cmd('special', 'SaveGame'), cmd('waitstate'));
      case 'PlayHideoutAlarm': return [cmd('playse', 'SE_PIN')];
      case 'ShowPokemonPicWindow': return [cmd('showmonpic', v(a), 10, 3)];
      case 'ClosePokemonPicWindow': return [cmd('hidemonpic')];
      case 'MultiBattle': return [cmd('multi_2_vs_2', v(b), defeatText(b), v(c), defeatText(c), partnerOf(a))];
      case 'ShipVoyage': {
        const map = this.context.map(c ?? '');
        return map ? this.command({ op: 'Warp', args: [c ?? '', '0', d ?? '0', e ?? '0', '0'] }) : [];
      }
      case 'Surf': return [cmd('goto', 'EventScript_UseSurf')];
      case 'Waterfall': return [cmd('goto', 'EventScript_UseWaterfall')];
      case 'RockClimb': return [cmd('goto', 'EventScript_UseRockClimb')];
      case 'GetWeekday': return [cmd('specialvar', variableName(a ?? ''), CLOCK.weekday)];
      case 'CreateRoamer': return [cmd('setvar', ROAMER_VAR, Number(a)), cmd('special', 'InitRoamer')];
      // El motor hace seguidos el Salón de la Fama, los créditos y el guardado, así que va al final, cuando el guion ya lo ha dejado todo listo.
      case 'HOFCredits': return [cmd('special', 'EnterHallOfFame'), cmd('waitstate')];
      // Los ahorros: si hay por lo menos esa cantidad; si está lleno el bote (0) o la cartera; y meter (0) o sacar.
      case 'CheckBankBalance': return this.savedInto(a, v(b));
      case 'BankOrWalletIsFull': return Number(a) === 0 ? this.savedInto(b, SAVINGS_VARS.max) : this.into(b, cmd('checkmoney', SAVINGS_VARS.max));
      case 'BankTransaction': return this.into(b, ...this.keeping(v(a), cmd('specialvar', 'VAR_RESULT', op)));
      case 'ShowSavingsBox': return this.keeping(1, cmd('special', 'SavingsBox'));
      case 'HideSavingsBox': return this.keeping(0, cmd('special', 'SavingsBox'));
      // Los Bonguris: el árbol, si le queda, lo que da y meterlo en la bolsa.
      case 'AnimApricornTree': return [cmd('copyvar', variableName(a ?? ''), APRICORN_VARS.left), cmd('call_if_eq', APRICORN_VARS.left, 1, APRICORN_SCRIPTS.pick)];
      case 'ApricornTreeGetApricorn': return [cmd('copyvar', variableName(a ?? ''), APRICORN_VARS.item)];
      case 'BufferApricornName': return [cmd('bufferitemname', slot(a), v(b))];
      case 'GiveApricornFromTree': return this.into(c, cmd('additem', v(a), v(b)));
      // Kurt: cuántos se llevan, elegir de cuáles, lo que se le ha encargado y recogerlo.
      case 'GetTotalApricornCount': return [cmd('specialvar', variableName(a ?? ''), APRICORN_SCRIPTS.total)];
      case 'LaunchApricornBoxForKurt': return [...this.message(textLabel(APRICORN_BANK, 35)), cmd('special', APRICORN_SCRIPTS.choose), cmd('closemessage'), cmd('call_if_ne', 'VAR_0x8005', 0, APRICORN_SCRIPTS.order)];
      case 'GetKurtApricornQuantity': return [cmd('copyvar', variableName(a ?? ''), KURT.balls)];
      case 'GetKurtBall': return [cmd('copyvar', variableName(a ?? ''), KURT.ball)];
      case 'ClearKurtApricorn': return [cmd('setvar', KURT.balls, 0)];
      // El concurso de bichos: empezar y acabar, quién se presenta, lo que queda, y los resultados (el puesto, el premio y lo que trae el jugador).
      case 'BugContestAction': return [cmd('special', a === '0' ? 'StartBugContest' : 'EndBugContest')];
      case 'IsBugContestantRegistered': return this.into(b, ...this.keeping(v(a), cmd('specialvar', 'VAR_RESULT', op)));
      case 'BugContestGetTimeLeft': return [cmd('specialvar', PICK, 'GetBugContestTimeLeft'), cmd('buffernumberstring', slot(a), PICK)];
      case 'BufferBugContestMonNick': return this.into(b, ...this.keeping(Number(a) + (Number(a) < 3 ? 0 : 1), cmd('specialvar', 'VAR_RESULT', 'BufferBugContestMon')));
      case 'JudgeBugContest': return [cmd('special', op), ...[a, b, c].map((to, i) => cmd('copyvar', variableName(to ?? ''), `VAR_0x800${4 + i}`))];
      // Quién ha quedado en un puesto: el nombre, lo que trae, su clase y los puntos.
      case 'BufferBugContestWinner': return [
        cmd('setvar', 'VAR_0x8004', Number(a)), cmd('special', 'GetBugContestEntry'), cmd('call_if_eq', 'VAR_0x8005', 255, this.helper(cmd('bufferstring', textSlot(0), '{PLAYER}'))),
        ...(this.context.contestants ?? []).map((who, i) => cmd('call_if_eq', 'VAR_0x8005', i, this.helper(cmd('bufferstring', textSlot(0), textLabel(CONTEST_BANK, CONTEST_NAMES + i)), cmd('bufferstring', textSlot(2), textLabel(CLASS_NAME_BANK, who.trainerClass))))),
        cmd('bufferspeciesname', textSlot(1), 'VAR_0x8006'), cmd('buffernumberstring', textSlot(3), 'VAR_0x8007'),
      ];
      // Las banderas por su número: solo las de los que se presentan.
      case 'SetFlagVar': case 'ClearFlagVar':
        // En la Casa del Entrenador, las de los once que puede haber.
        if (this.code === TRAINER_HOUSE.code) return HOUSE_FLAGS.map(({ number, flag }) => cmd('call_if_eq', v(a), number, this.helper(cmd(op === 'SetFlagVar' ? 'setflag' : 'clearflag', flag))));
        if (this.code !== '0151') return this.unknown(op, args);
        return (this.context.contestants ?? []).map((who) => cmd('call_if_eq', v(a), who.number, this.helper(cmd(op === 'SetFlagVar' ? 'setflag' : 'clearflag', who.flag))));
      case 'CheckFlagVar': return [cmd('setvar', variableName(b ?? ''), 0), ...HOUSE_FLAGS.map(({ number, flag }) => cmd('call_if_eq', v(a), number, this.helper(...this.flagInto(flag, b))))];
      // La Casa del Entrenador: quien espera siempre es el mismo, lo que dice y el combate, del que no queda nada.
      case 'SetTrainerHouseSprite': return [cmd('setvar', variableName(b ?? ''), 0)];
      case 'ShowTrainerHouseIntroMessage': return this.message(TRAINER_HOUSE.intro);
      case 'TrainerHouseBattle': return [cmd('friendlybattle', TRAINER_HOUSE.trainer, TRAINER_HOUSE.defeat, TRAINER_HOUSE.level)];
      // La lotería: el número de hoy.
      // Los récords del Frente: cada instalación, con su número de siempre.
      case 'OpenFrontierRecords': return Object.entries(RECORD_ROOMS).map(([n, facility]) => cmd('call_if_eq', v(b), Number(n), this.helper(cmd('challenge', 'records', 0, facility, v(a)))));
      // Las contraseñas de Primo: se escriben de dos en dos palabras; las hay de fondos de caja (0 a 7) y de huevos (8 a 10).
      case 'PromptEasyChat': return [cmd('password', 'write', variableName(a ?? ''), variableName(b ?? ''), variableName(c ?? ''))];
      case 'PrimoPasswordCheck1': return [cmd('password', 'check', variableName(a ?? ''), ...args.slice(1, 5).map(v), 0, 7), cmd('password', 'wallpaper', variableName(a ?? ''), variableName(a ?? ''))];
      case 'PrimoPasswordCheck2': return [cmd('password', 'check', variableName(a ?? ''), ...args.slice(1, 5).map(v), 8, 10)];
      // Las tarjetas de rascar dejan lo que ha tocado en unas variables, de donde lo coge el guion.
      case 'ScratchOffCard': return [cmd('special', 'PlayScratchCards'), cmd('waitstate')];
      case 'GetScratchOffPrize': return [cmd('copyvar', variableName(b ?? ''), SCRATCH_VARS.items[Number(a)] ?? ''), cmd('copyvar', variableName(c ?? ''), SCRATCH_VARS.counts[Number(a)] ?? '')];
      case 'LotoIDGet': return [cmd('copyvar', variableName(a ?? ''), LOTTERY)];
      case 'LotoIDSet': return [cmd('random', 0x10000), cmd('copyvar', LOTTERY, 'VAR_RESULT')];
      // Quien enseña a capturar es del otro sexo.
      case 'CatchingTutorial': return [...this.into(PICK, cmd('checkplayergender')), ...TUTORIALS.map((name, i) => cmd('call_if_eq', PICK, i, this.helper(cmd('special', name), cmd('waitstate'))))];
      // El de la Pokédex sale según lo que se haya completado; el otro es el de la corona de hojas del que va detrás.
      case 'ShowCertificate': return a === '2' ? [cmd('mon', 'show_bond', 0, 'VAR_0x8006')] : [cmd('special', 'Special_ShowDiploma'), cmd('waitstate')];
      // La Caja Moda: dar accesorios y fondos, si caben, uno al azar y sus nombres.
      case 'GiveAccessory': return [cmd('wardrobe', 'give', 0, v(a), v(b))];
      case 'GiveContestBackground': return [cmd('wardrobe', 'give_backdrop', 0, v(a))];
      case 'CanGiveAccessory': return [cmd('wardrobe', 'room', variableName(c ?? ''), v(a), v(b))];
      case 'CheckGiftAccessoriesFull': return [cmd('wardrobe', 'gifts_full', variableName(a ?? ''))];
      case 'CheckHasAllBackdrops': return [cmd('wardrobe', 'backdrops_full', variableName(a ?? ''))];
      case 'GetRandomGiftAccessory': return [cmd('wardrobe', 'random_gift', variableName(a ?? ''))];
      case 'GetRandomMissingBackdrop': return [cmd('wardrobe', 'random_backdrop', variableName(a ?? ''))];
      case 'BufferFashionName': return [cmd('wardrobe', 'name', 0, v(b), Number(a))];
      case 'BufferBackgroundName': return [cmd('wardrobe', 'backdrop_name', 0, v(b), Number(a))];
      // El vestidor, la foto que queda en su marco y su título.
      case 'OpenDressUp': return [cmd('wardrobe', 'dress', variableName(b ?? ''), v(a), v(c))];
      case 'FashionEntryIsSaved': return [cmd('wardrobe', 'has_photo', variableName(b ?? ''), v(a))];
      case 'OpenAccessoryPortrait': return [cmd('wardrobe', 'show_photo', variableName(b ?? ''), v(a))];
      case 'PromptEasyChatOneWord': return a === '0' ? [cmd('wardrobe', 'title', variableName(b ?? ''), 0)] : this.unknown(op, args);
      // La voz de Chatot. El micrófono se pide mientras sale el aviso de que se está preparando.
      case 'ChatotHasCry': return [cmd('voicecry', 'has', variableName(a ?? ''))];
      case 'AddWaitingIcon': return this.code === VOICE_BANK ? [cmd('voicecry', 'open', 0)] : [];
      case 'ChatotStartRecording': return [cmd('voicecry', 'record', variableName(a ?? ''))];
      case 'ChatotStopRecording': case 'ChatotSaveRecording': case 'AnimateMonPic': return [];
      // Solo él aprende el movimiento.
      case 'ShowPartyMonPic': return [cmd('showmonpic', 'SPECIES_CHATOT', 10, 3)];
      // Eso ya lo deja hecho el título: la palabra en la foto y en el primer hueco de texto.
      case 'FashionEntrySetMailWord': case 'BufferEasyChatWord': return [];
      case 'GetShinyLeafCount': return [cmd('mon', 'token_count', variableName(b ?? ''), v(a))];
      case 'TryGiveShinyLeafCrown': return [cmd('mon', 'give_crown', 0, v(a))];
      case 'FollowMonAddMood': return [cmd('followermood', v(a))];
      // Frases de moda: enseña una que falte, o 65535 si ya se saben todas.
      case 'CheckAllTrendySayingsUnlocked': return [cmd('setvar', variableName(a ?? ''), 0)];
      case 'UnlockRandomTrendySaying': return this.into(a, cmd('special', 'HipsterTryTeachWord'), cmd('call_if_eq', 'VAR_RESULT', 0, this.helper(cmd('setvar', 'VAR_RESULT', 0xffff))));
      // Las MT se cogen con el texto de los demás objetos.
      case 'ItemIsTMOrHM': return [cmd('setvar', variableName(b ?? ''), 0)];
      // Lance se va volando: la pantalla se va a negro mientras desaparecen los dos.
      case 'LanceFlyAway': return [cmd('playse', 'SE_M_FLY'), cmd('fadescreen', 1), ...[a, b].map((who) => cmd('removeobject', this.person(who))), cmd('fadescreen', 0)];
      // El texto en letras Unown se lee en las de siempre.
      case 'MsgFont3': return this.message(this.text(a));
      // El buzón del PC está en el menú de siempre.
      case 'CountMailboxMessages': return [cmd('setvar', variableName(a ?? ''), 1)];
      case 'OpenMailbox': return [cmd('special', 'BedroomPC'), cmd('waitstate')];
      // De dónde se viene: solo lo preguntan los muelles del S.S. Aqua, por el número de su cubierta.
      case 'GetPreviousMapId': return [cmd('setvar', variableName(a ?? ''), 0), ...PIERS.flatMap((number) => {
        const pier = this.context.map(String(number));
        return pier ? [cmd('camefrom', variableName(a ?? ''), pier.name, number)] : [];
      })];
      // ¿Es el Pokémon de ese evento? (evento, hueco del equipo y dónde se contesta).
      case 'FollowerPokeIsEventTrigger': return [cmd('mon', 'is_gift', variableName(c ?? ''), v(b), ...(EVENT_MONS[a ?? ''] ?? []))];
      // La marca que dejaba en la partida un regalo de verdad: aquí lo es todo el que se tenga.
      case 'CheckEventKey': return [cmd('setvar', variableName(args.at(-1) ?? ''), 1)];
      // El repartidor: si tiene algo. Lo de recogerlo va en su propio guion (`giftScripts`).
      case 'MysteryGift': return a === 'SCR_MG_HAS_GIFT' ? [cmd('specialvar', variableName(b ?? ''), 'ValidateSavedWonderCard')] : [];
      case 'GiveSpikyEarPichu': return [SPIKY_EARED_PICHU];
      // El viaje de Celebi: su grito, y todo se queda en blanco hasta llegar.
      case 'CelebiTimeTravel': return [cmd('playmoncry', 'SPECIES_CELEBI', 0), cmd('delay', 30), cmd('fadescreen', 'FADE_TO_WHITE')];
      // Los Unown rodean al jugador y el Huevo toma forma (la película es de DS): a oscuras, y luego el Huevo en su ventana con el grito del que sale.
      case 'UnownCircle': return [cmd('delay', 60), cmd('fadescreen', 'FADE_TO_BLACK')];
      case 'SinjohGetEggCutscene': return [cmd('showmonpic', 'SPECIES_EGG', 10, 3), cmd('delay', 90), cmd('playmoncry', SINJOH_LEGENDS[Number(a)] ?? '', 0), cmd('waitmoncry'), cmd('hidemonpic')];
      case 'GetPartySlotWithFatefulEncounter': return [cmd('mon', 'gift_slot', variableName(a ?? ''), b === '492' ? 'SPECIES_SHAYMIN' : v(b))];
      case 'RandomChance': return [...this.into(b, cmd('random', 101)), cmd('setvar', PICK, 0), cmd('call_if_le', variableName(b ?? ''), v(a), this.helper(cmd('setvar', PICK, 1))), cmd('copyvar', variableName(b ?? ''), PICK)];
      case 'GetItemPocket': return this.into(b, cmd('checkitemtype', v(a)));
      // Lo que ha comprado mamá: si espera algo, qué es y recogerlo.
      case 'MomGiftCheck': return [cmd('setvar', variableName(a ?? ''), 0), cmd('call_if_ne', SAVINGS_VARS.waiting[0], 0, this.helper(cmd('setvar', variableName(a ?? ''), 1)))];
      case 'PeekMomGift': return [cmd('specialvar', KEEP, op)];
      case 'PopMomGift': return [cmd('special', op)];
      case 'GetGameVersion': return [cmd('setvar', variableName(a ?? ''), 7)];
      case 'StrengthFlagAction': return Number(a) === 1 ? [cmd('setflag', 'FLAG_SYS_USE_STRENGTH')] : Number(a) === 0 ? [cmd('clearflag', 'FLAG_SYS_USE_STRENGTH')] : this.flagInto('FLAG_SYS_USE_STRENGTH', b);
      // Lo que se ha visto y capturado, de la región o de todo.
      case 'CountJohtoDexSeen': return this.dexCount(0, 0, a);
      case 'CountJohtoDexOwned': return this.dexCount(0, 1, a);
      case 'CountNationalDexSeen': return this.dexCount(1, 0, a);
      case 'CountNationalDexOwned': return this.dexCount(1, 1, a);
      case 'CheckJohtoDexComplete': return this.into(a, cmd('specialvar', 'VAR_RESULT', 'HasAllHoennMons'));
      case 'CheckNationalDexComplete': return this.into(a, cmd('specialvar', 'VAR_RESULT', 'HasAllMons'));
      case 'GetDexEvalResult': return this.rate(Number(a), b);
      case 'NatDexFlagAction': return Number(a) === 1 ? [cmd('special', 'EnableNationalPokedex')] : this.into(b, cmd('specialvar', 'VAR_RESULT', 'IsNationalPokedexEnabled'));
      case 'SetSpecialSpawnWarp': return [];
      default: return this.ofMons({ op, args }) ?? this.athletics({ op, args }) ?? this.challenge({ op, args }) ?? this.unknown(op, args);
    }
  }

  /** Lo que se pregunta o se hace a los Pokémon del jugador. */
  private ofMons(command: RawCommand): ScriptCommand[] | null {
    return monCommand(command, {
      value: (arg) => this.value(arg), variable: (arg) => variableName(arg ?? ''), text: (n) => textSlot(Number(n)), slot: (n) => Number(textSlot(Number(n)).replace('STR_VAR_', '')) - 1,
      into: (to, ...commands) => this.into(to, ...commands), keeping: (value, ...commands) => this.keeping(value, ...commands), helper: (...commands) => this.helper(...commands),
    });
  }

  /** Las órdenes del Pokéathlon. */
  private athletics(command: RawCommand): ScriptCommand[] | null {
    return athleticsCommand(command, this.code, { value: (arg) => this.value(arg), variable: (arg) => variableName(arg ?? ''), slot: (n) => Number(textSlot(Number(n)).replace('STR_VAR_', '')) - 1, helper: (...commands) => this.helper(...commands) });
  }

  /** Las órdenes de los mostradores del Frente Batalla. */
  private challenge(command: RawCommand): ScriptCommand[] | null {
    return challengeCommand(command, {
      value: (arg) => this.value(arg), variable: (arg) => variableName(arg ?? ''), here: this.context.place ?? '', map: this.context.map,
      slot: (n) => Number(textSlot(Number(n)).replace('STR_VAR_', '')) - 1, say: (n) => this.message(this.text(n)),
    });
  }

  /** Con el hueco del equipo en VAR_0x8004, como lo piden los `special`, sin perder lo que hubiera. Lo que se saque se pasa a su sitio después (`into` por fuera): puede ser la misma variable. */
  private keeping(slot: ScriptArg, ...commands: ScriptCommand[]): ScriptCommand[] {
    return [cmd('copyvar', LOCAL_X, 'VAR_0x8004'), cmd('copyvar', 'VAR_0x8004', slot), ...commands, cmd('copyvar', 'VAR_0x8004', LOCAL_X)];
  }

  /** Una función de las que pasan encima del mapa, con su número en VAR_0x8004; `wait`: hasta que acabe. */
  private stage(special: string, index: number, wait = false): ScriptCommand[] {
    return this.keeping(index, cmd('special', special), ...(wait ? [cmd('waitstate')] : []));
  }

  /** PlaceVermilionGymSwitches: el primer interruptor, en un cubo cualquiera; el segundo, en uno de los de al lado. */
  private hideSwitches(): ScriptCommand[] {
    const [first, second] = MACHINE_VARS.cans;
    return [
      ...this.into(first, cmd('random', CANS_BESIDE.length)),
      ...CANS_BESIDE.map((beside, can) => cmd('call_if_eq', first, can, this.helper(
        ...this.into(PICK, cmd('random', beside.length)), ...this.oneOf(PICK, beside.length, (n) => [cmd('setvar', second, beside[n] ?? 0)]),
      ))),
    ];
  }

  /** VermilionGymmick_SwitchCheck: lo que hay en el cubo `can`. */
  private checkCan(can: number, to: string): ScriptCommand[] {
    const { gates, cans } = MACHINE_VARS;
    // Con la primera abierta: el segundo interruptor o un fallo; y con las dos, ya está todo.
    const second = this.helper(cmd('setvar', to, 3), cmd('call_if_eq', cans[1], can, this.helper(cmd('setvar', to, 2))), cmd('call_if_eq', gates[1], 1, this.helper(cmd('setvar', to, 4))));
    const first = this.helper(cmd('setvar', to, 0), cmd('call_if_eq', cans[0], can, this.helper(cmd('setvar', to, 1))));
    // La verja no cambia mientras se mira, así que solo pasa por una de las dos.
    return [cmd('call_if_eq', gates[0], 0, first), cmd('call_if_eq', gates[0], 1, second)];
  }

  /** Task_VermilionGymmick_AnimateGateAction: quienes cierran el paso se apartan (o vuelven) y la verja se apaga (o se enciende). */
  private moveGate(gate: number, close: boolean): ScriptCommand[] {
    /** Dos pasos hacia un lado. */
    const steps = (direction: 'left' | 'right'): string => {
      const name = `Movement_${this.code}_Gate_${direction}`;
      this.labels[name] = { kind: 'movement', steps: [`walk_fast_${direction}`, `walk_fast_${direction}`] };
      return name;
    };
    const [out, back] = close ? [steps('right'), steps('left')] : [steps('left'), steps('right')];
    const [one, two, three] = (gate === 0 ? ['stop_4', 'stop_5', 'stop_6'] : ['stop', 'stop_2', 'stop_3']).map((name) => `obj_${this.code}_${name}`) as [string, string, string];
    return [
      cmd('applymovement', one, out), cmd('applymovement', two, out), cmd('applymovement', three, back), cmd('waitmovement', 0),
      cmd('setvar', 'VAR_0x8005', close ? 0 : 1), ...this.stage('MoveMachine', gate),
    ];
  }

  /** De quién es la escena que se cuenta en este mapa. */
  private get arrival(): StageMap {
    return isStageMap(this.code) ? this.code : 'D17R0110';
  }

  /** Lo que el motor no hace. Las que no se ven (esperas y preparativos de la pantalla de DS) se quitan sin más. */
  private unknown(op: string, args: readonly string[]): ScriptCommand[] {
    if (SILENT.test(op)) return [];
    this.context.missing(op);
    // Un hueco que no se sabe rellenar no se enseña vacío.
    if (op.startsWith('Buffer')) return /^\d+$/.test(args[0] ?? '') ? [cmd('bufferstring', `STR_VAR_${(Number(args[0]) % 3) + 1}`, UNKNOWN_TEXT)] : [];
    const result = args.at(-1);
    return result && /^VAR_(SPECIAL_RESULT|SPECIAL_x|TEMP_)/.test(result) ? [cmd('setvar', variableName(result), 0)] : [];
  }
}

/** Las cubiertas de los dos muelles (MAP_SS_AQUA_OLIVINE_PORT_EXTERIOR y MAP_SS_AQUA_VERMILION_PORT_EXTERIOR). */
const PIERS = [330, 387] as const;
/** De quién es cada Huevo de las Ruinas Sinjoh. */
const SINJOH_LEGENDS = ['SPECIES_DIALGA', 'SPECIES_PALKIA', 'SPECIES_GIRATINA'] as const;

/** Órdenes que en GBA no hacen falta: la pantalla de abajo, el Pokémon que sigue al jugador (que lo lleva el motor) y preparar o soltar cosas de DS. */
const SILENT = /^(ScriptOverlayCmd|PlayFieldMoveCutIn|StartFieldMoveEffect|FlashAction|FlashEffect|LoadPhoneDat|UpdateMapPropAnimsFromFlag96B|MapEventKeyAction|ProcessSoundplate|LoadEventSoundEffects|(Ecruteak|Fuchsia|Viridian)GymInit|EcruteakGym\w*|SetFlag99A|SetMysteryGiftActive|(Set|Clear)FlagUnk975|WaitButtonOrDpad|SetSpawn|TouchscreenMenu(Show|Hide)|(Toggle|Wait)?FollowingPokemonMovement|FollowMon\w*|SetFollowMonInhibitState|SwapPlayerAndFollowMonPositions|WaitFade|RestoreOverworld|LeaveOverworld|NopVar490|Noop|Dummy\w*|DebugWatch|HoldMsg|ScrDef\w*|(Set|Wait)Signpost\w*|DoorAnimation\w*|StopSE|AddSpecialGameStat2?|IncGameStat|CheckFieldHeapFreeSize|SetSavedBottomScreenApp|(Add|Remove)WaitingIcon|ReopenStartMenuOnEnd|OpenMsg|ElevatorCurFloorBox|(Create|Remove)CameraTarget|SetPhoneCallTrigger|UnsetPhoneCallTrigger|ClearPhoneRematchSeeking|RocketCostumeFlagAction|LegendCutsceneClearBellAnimBegin|MystriStageGymmickInit|SinjohSetChosenLegend|SinjohFreezeAllModels)$/;

/** Los nombres con número que usan guiones que no los definen: los palos del Farfetch'd, cómo acabó el combate y los bolsillos (por el número que tienen en el motor). */
const SHARED_VALUES: Readonly<Record<string, number>> = {
  STICKS_ACTIVE: 1, BATTLE_OUTCOME_WIN: 1, BATTLE_OUTCOME_LOSE: 2, BATTLE_OUTCOME_DRAW: 3, BATTLE_OUTCOME_MON_CAUGHT: 4, BATTLE_OUTCOME_PLAYER_FLED: 5, BATTLE_OUTCOME_FOE_FLED: 6,
  POCKET_ITEMS: 0, POCKET_MEDICINE: 0, POCKET_BATTLE_ITEMS: 0, POCKET_MAIL: 0, POCKET_BALLS: 1, POCKET_TMHMS: 2, POCKET_BERRIES: 3, POCKET_KEY_ITEMS: 4,
};
/** Cada instalación del Frente (CHALLENGES), por el número que les da el guion de sus récords. */
const RECORD_ROOMS: Readonly<Record<number, number>> = { 1: 0, 2: 1, 5: 2, 4: 3, 6: 4 };
/** La variable con el número de la lotería de hoy. */
export const LOTTERY = 'VAR_LOTTERY_NUMBER';
/** El tutorial de captura que ve cada protagonista (0, el chico): lo da quien no es. */
export const TUTORIALS = ['CatchingTutorialWithLyra', 'CatchingTutorialWithEthan'] as const;

/** Los guiones, movimientos y menús de un banco, con los nombres del juego. */
export const translateBank = (bank: RawBank, context: TranslateContext): Translated => new BankTranslator(bank, context).run();
