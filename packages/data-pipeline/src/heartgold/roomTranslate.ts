/**
 * Pasa los guiones de las salas del Frente Batalla a las órdenes del motor. Lo que decide un reto lo hace la orden `challenge`; lo demás (hablar,
 * andar, menús) son las órdenes de siempre. Las partículas, los dibujos sueltos y las ventanas que se abren poco a poco no tienen sitio en el motor.
 */
import type { ChallengeFacility, ScriptArg, ScriptCommand } from '@pokejs/core';
import { carried } from './challengeScripts';
import { particleFiles } from './challengeShows';
import { textSlot } from './messages';
import { textLabel } from './refs';
import { ROOMS, isCamera, isOwnLook, isPlayer, lookVariable, personFlag, personId, playerLooks, roomLabel, roomMap, roomSpot, type Room } from './rooms';
import { roomVariable, type RoomPerson, type RoomScript } from './roomScripts';
import type { RawBlock, RawCommand } from './scriptSource';
import type { Label } from './translate';

/** Una orden del motor. */
const cmd = (op: string, ...args: ScriptArg[]): ScriptCommand => ({ op, args }) as ScriptCommand;

/** Lo que hay que saber del juego. */
export interface RoomContext {
  /** Los números del cartucho, por su nombre: lo que suena, los dibujos y las variables guardadas. */
  readonly sound: (n: number) => string;
  readonly sprite: (n: number) => string;
  readonly saved: (n: number) => string;
}

/** El objeto que sigue la cámara y el jugador, en los movimientos. */
const CAMERA = 127;
const PLAYER = 255;
/** Los textos de menú que valen para todo. */
const STANDARD_MENUS = '0191';
/** Las opciones que se quitan: guardar el vídeo del combate y mirarlo no existe aquí. */
const RECORDS: ReadonlySet<string> = new Set(['0195:32', '0441:20', '0032:46', '0426:73', '0191:263']);
/** Variables que solo gasta la traducción. */
const PICK = 'VAR_0x8011';
/** Las variables que se borran al cambiar de mapa. */
export const isMapVariable = (n: number): boolean => n >= 0x4000 && n < 0x4010;

/** Las comparaciones, por su número. */
const COMPARE = ['lt', 'eq', 'gt', 'le', 'ge', 'ne'] as const;
/** Los pasos, por su grupo de cuatro (arriba, abajo, izquierda y derecha). */
const WALKS = ['face', 'walk', 'walk_slow', 'walk_fast', 'walk_in_place', 'walk_in_place_slow', 'walk_faster', 'walk_fast'] as const;
const DIRECTIONS = ['up', 'down', 'left', 'right'] as const;
/** Las esperas de un movimiento, desde la número 32. */
const WAITS = [[1], [2], [4], [8], [16], [16], [16, 16]] as const;
const SHOW = 39;
const HIDE = 40;

/** Una función de los retos: su nombre, y qué números lleva de los de la orden (los demás sobran). */
type Call = readonly [name: string, ...args: (number | 'first' | 'second')[]];

/** Lo que hacen las acciones numeradas que comparten las cuatro instalaciones con sala propia. */
const SHARED: Readonly<Record<number, Call>> = {
  4: ['streak'], 7: ['reset'], 10: ['rest'], 14: ['next'], 19: ['round'], 20: ['rival_object'], 21: ['lose'], 22: ['complete'], 23: ['battle'],
};
/** Y las de cada una. Las que no están no hacen nada aquí: son de la otra consola, de los iconos o de sus pantallas. */
const ACTIONS: Readonly<Record<ChallengeFacility, Readonly<Record<number, Call>>>> = {
  tower: {
    2: ['reset'], 33: ['battle_number'], 34: ['next'], 35: ['round_won'], 36: ['streak'], 37: ['lose'], 38: ['complete'], 39: ['rest'], 40: ['call_rivals'],
    41: ['rival_object', 'first'], 43: ['mode'], 44: ['defeat_brain'], 46: ['award'], 55: ['ally_object'],
  },
  factory: { ...SHARED, 15: ['hint_species', 'first'], 16: ['hint_move'], 18: ['hint_type'], 35: ['points'], 37: ['brain'], 41: ['warned'] },
  hall: { ...SHARED, 15: ['own_species', 'first'], 28: ['hall_raise'], 33: ['cell_rank'], 34: ['points'], 37: ['brain'] },
  castle: { ...SHARED, 25: ['lost_someone'], 27: ['earn'], 38: ['points'], 39: ['continuing'], 40: ['brain'], 43: ['warned'] },
  arcade: { ...SHARED, 12: ['event_points'], 15: ['event_gift'], 16: ['event'], 38: ['event_name', 'first', 'second'], 45: ['points'], 48: ['brain'], 51: ['warned'] },
};

/** La acción del arcade que suelta partículas, en espejo o no. */
const MIRRORED_PARTICLES = 39;

/** Las órdenes que son una función de los retos sin más. */
const PLAIN: Readonly<Record<string, string>> = {
  FactoryStartBattle: 'fight', TowerStartBattle: 'fight', HallStartBattle: 'fight', CastleStartBattle: 'fight', ArcadeStartBattle: 'fight',
  FactoryLaunchRentalApp: 'rent', FactoryLaunchTradeApp: 'trade', FactoryGenerateOpponent: 'call_rivals', CastleGenerateOpponents: 'call_rivals', ArcadeSetPartyAfterBattle: 'call_rivals',
  HallLaunchApp: 'hall_board', CastleLaunchPartyApp: 'heal_counter', CastleLaunchOpponentApp: 'scout_counter', LaunchGameBoard: 'arcade_board', HealParty: 'heal',
};
/** Las que dejan cómo ha acabado el combate. */
const RESULTS: ReadonlySet<string> = new Set(['FactoryGetBattleResult', 'TowerEndBattle', 'HallGetBattleResult', 'CastleGetBattleResult', 'ArcadeGetBattleResult']);
/** Las que empiezan o siguen el reto, y dónde llevan si se sigue, las reglas y lo que se elige al entrar. */
const OPENINGS: Readonly<Record<string, number>> = { FactoryAlloc: 1, HallAlloc: 2, CastleAlloc: 3, ArcadeAlloc: 4 };
/** Las que solo existen en DS: no hacen nada, y no es que falten. */
const SILENT = /^(Nop|Dummy\w+|WaitFade|MenuSetAlign\w+|LoadObjectGfx|RemoveObjectGfx|\w*SpriteResources|CreateSprites|DeleteSprite|\w*SpriteAnim|SetSprite\w+|SetWindowDelayed|WaitWindowDelayed|WaitShakeMap|\w+WaitingIcon|\w*BattleRecord\w*|(Factory|Tower|Hall|Castle|Arcade)(Init|Free|FreeData|EndBattle)|FactorySetRentalParty|FactoryTradeMon|FactorySetOpponentParty|\w+SetPartyBeforeBattle|Castle(Show|Hide|Print)Points|ArcadeSet(Event|ItemIconVisible)|BattleTransition|BrainIntro|IncGameStat|AddGameStat|AddGameScore|ClearObjectMovement|SetObjectLookAround|StopSE|StopBGM|GetPlayerSpriteId|FactoryFree|CastleWaitLink|ClearLinkSyncPackets|LinkSync)$/;
/** La sala de los récords entre amigos: aquí se acaba sin pasar por ella. */
const RECORD_ROOM = 14;

/** Los pasos de un movimiento. */
export const roomSteps = (commands: readonly RawCommand[]): string[] => commands.flatMap(({ op, args }) => {
  const n = Number(op);
  const times = Math.max(1, Number(args[0]) || 1);
  const steps = n === SHOW ? ['set_visible'] : n === HIDE ? ['set_invisible'] : n < 32 ? [`${WALKS[n >> 2]}_${DIRECTIONS[n & 3]}`] : (WAITS[n - 32] ?? []).map((frames) => `delay_${frames}`);
  // Mirar o aparecer varias veces es lo mismo que una.
  return n < 4 || n === SHOW || n === HIDE ? steps : Array.from({ length: times }, () => steps).flat();
});

/** Traduce el guion de unas salas. */
export class RoomTranslator {
  private readonly labels: Record<string, Label> = {};
  private readonly blocks: ReadonlyMap<string, RawBlock>;
  private readonly rooms: readonly Room[];
  private readonly looks: ReadonlySet<string>;
  /** Las variables que llevan un dibujo: sus números son otros en el motor. */
  private readonly faces: ReadonlySet<string>;
  private compared: readonly [string, ScriptArg] = ['VAR_RESULT', 0];
  private menu = 'VAR_RESULT';
  /** Los textos de sus menús: cada guion los coge siempre del mismo sitio. */
  private readonly menuBank: string;
  /** El fichero de partículas de cada hueco. */
  private readonly particles: ReadonlyMap<string, number>;
  private menuCancel = 0;

  constructor(private readonly number: number, private readonly script: RoomScript, private readonly context: RoomContext) {
    this.blocks = new Map(script.blocks.map((block) => [block.name, block]));
    this.rooms = ROOMS.filter((room) => room.script === number);
    this.looks = playerLooks(script);
    this.particles = particleFiles(script.blocks.flatMap(({ commands }) => commands));
    this.menuBank = script.blocks.some((block) => block.commands.some(({ op }) => op.endsWith('StdGmm'))) ? STANDARD_MENUS : this.room.messages;
    this.faces = new Set([...script.people.values()].flat().filter((p) => p.sprite >= 0x8000 && !isPlayer(p, this.looks) && !isCamera(p)).map((p) => roomVariable(p.sprite)));
  }

  /** La sala de la que es el guion (la primera, si hay varias: comparten los textos y las medidas). */
  private get room(): Room {
    return this.rooms[0] as Room;
  }

  /** Todas sus marcas. */
  run(): Readonly<Record<string, Label>> {
    for (const block of this.script.blocks) {
      const name = roomLabel(this.number, block.name);
      if (block.name.startsWith('M')) {
        this.labels[name] = { kind: 'movement', steps: roomSteps(block.commands) };
        continue;
      }
      const commands = block.commands.flatMap((command, i) => this.command(command, block, i));
      this.labels[name] = { kind: 'script', commands };
    }
    return this.labels;
  }

  /** Por dónde se entra. */
  get entry(): string {
    return roomLabel(this.number, this.script.blocks[0]?.name ?? '');
  }

  /** Un número o una variable. */
  private value(arg: string | undefined): ScriptArg {
    return /^\d+$/.test(arg ?? '') ? Number(arg) : arg ?? 0;
  }

  /** A quién se mueve o se quita, por su número en la sala. */
  private person(arg: string | undefined): ScriptArg {
    if ((arg ?? '').startsWith('VAR_')) return arg as string;
    const id = Number(arg);
    const all = [...this.script.people.values()].flat().filter((p) => p.id === id);
    if (all.some((p) => isPlayer(p, this.looks))) return PLAYER;
    return all.some(isCamera) ? CAMERA : personId(id);
  }

  /** Una frase, y a esperar a que se lea. */
  private say(index: string | undefined): ScriptCommand[] {
    return [cmd('message', textLabel(this.room.messages, Number(index))), cmd('waitmessage')];
  }

  /** Si el trozo al que se llama abre un menú, lo que se añada después es de ese. */
  private follow(mark: string | undefined): void {
    const opened = this.blocks.get(mark ?? '')?.commands.find(({ op }) => /MenuInit/.test(op));
    if (!opened) return;
    this.menu = opened.args[4] ?? '';
    this.menuCancel = Number(opened.args[3]);
  }

  /** Una función de los retos que deja algo en `to` (o en ninguna parte). */
  private challenge(name: string, to: string | null, ...args: ScriptArg[]): ScriptCommand {
    return cmd('challenge', name, to ?? 0, ...args);
  }

  /** La gente de la próxima lista que se cree desde ahí, siguiendo el camino derecho. */
  private ahead(block: RawBlock, from: number, depth = 0): readonly RoomPerson[] | null {
    for (let i = from; i < block.commands.length; i++) {
      const { op, args } = block.commands[i] as RawCommand;
      if (op === 'CreateObjects') return this.script.people.get(args[0] ?? '') ?? null;
      const next = op === 'GoTo' || op === 'Call' ? this.blocks.get(args[0] ?? '') : undefined;
      // Una sala no salta a más de unos pocos trozos antes de sacar a su gente.
      const found = next && depth < 6 ? this.ahead(next, 0, depth + 1) : null;
      if (found || op === 'GoTo') return found;
    }
    return null;
  }

  /** La casilla en la que se entra en una sala: donde vaya a estar el jugador o, si no sale, la cámara. */
  private spot(room: Room, people: readonly RoomPerson[] | null): { readonly x: number; readonly y: number } {
    const who = people?.find((p) => isPlayer(p, this.looks)) ?? people?.find(isCamera);
    return who ? roomSpot(room, who) : { x: 8, y: 6 };
  }

  /** Lo que hace falta para entrar en una sala: su gente, escondida, y el viaje. */
  private enter(mode: number, people: readonly RoomPerson[] | null): ScriptCommand[] {
    const room = ROOMS.find((r) => r.mode === mode) as Room;
    const at = this.spot(room, people);
    const ids = new Set([...this.script.people.values()].flat().map((p) => p.id));
    return [...[...ids].map((id) => cmd('setflag', personFlag(id))), cmd('warpsilent', roomMap(mode), at.x, at.y)];
  }

  /** Para entrar desde el campo. */
  arrive(mode: number): ScriptCommand[] {
    return this.enter(mode, this.ahead(this.script.blocks[0] as RawBlock, 0));
  }

  /** Saca a una lista de gente: la cámara a su sitio, y cada uno con su dibujo, en su casilla y mirando a donde toca. */
  private create(list: string | undefined): ScriptCommand[] {
    const { room } = this;
    return (this.script.people.get(list ?? '') ?? []).flatMap((p) => {
      const at = roomSpot(room, p);
      const facing = `DIR_${['NORTH', 'SOUTH', 'WEST', 'EAST'][p.facing] ?? 'SOUTH'}`;
      if (isCamera(p)) return [cmd('setvar', 'VAR_0x8004', at.x), cmd('setvar', 'VAR_0x8005', at.y), cmd('special', 'PlaceCameraObject')];
      if (isPlayer(p, this.looks)) {
        const seen = roomLabel(this.number, p.visible ? 'Appear' : 'Vanish');
        this.labels[seen] = { kind: 'movement', steps: [p.visible ? 'set_visible' : 'set_invisible'] };
        return [cmd('setobjectxy', PLAYER, at.x, at.y), cmd('turnobject', PLAYER, facing), cmd('applymovement', PLAYER, seen), cmd('waitmovement', 0)];
      }
      const id = personId(p.id);
      // El dibujo se mira al salir: hay que tenerlo puesto antes. Los que salen escondidos ya se enseñarán.
      const look = p.sprite >= 0x8000 ? [cmd('copyvar', lookVariable(p.sprite), roomVariable(p.sprite))] : [];
      return [...look, cmd('setobjectxy', id, at.x, at.y), ...(p.visible ? [cmd('addobject', id)] : [cmd('addobject', id), cmd('applymovement', id, this.vanish()), cmd('waitmovement', id)]), cmd('turnobject', id, facing)];
    });
  }

  /** El movimiento de esconderse. */
  private vanish(): string {
    const name = roomLabel(this.number, 'Vanish');
    this.labels[name] = { kind: 'movement', steps: ['set_invisible'] };
    return name;
  }

  /** Una acción numerada de una instalación. */
  private action(facility: ChallengeFacility, [number, first, second]: readonly string[], to: string | undefined): ScriptCommand[] {
    const call = ACTIONS[facility][Number(number)];
    // Las que solo tienen sentido con otra consola contestan que no.
    if (!call) return to ? [cmd('setvar', to, 0)] : [];
    const [name, ...args] = call;
    return [this.challenge(name, to ?? null, ...args.map((arg) => (arg === 'first' ? this.value(first) : arg === 'second' ? this.value(second) : arg)))];
  }

  /** Una orden, con dónde está. */
  private command({ op, args }: RawCommand, block: RawBlock, at: number): ScriptCommand[] {
    const [a, b, c, d] = args;
    const v = (arg: string | undefined): ScriptArg => this.value(arg);
    const to = (mark: string | undefined): string => roomLabel(this.number, mark ?? '');
    const slot = (n: string | undefined): string => textSlot(Number(n));
    if (PLAIN[op]) return [this.challenge(PLAIN[op], null)];
    if (RESULTS.has(op)) return [this.challenge('result', a ?? null)];
    if (op in OPENINGS) return [this.challenge('open', null, OPENINGS[op] ?? 0, v(b), v(a), ...args.slice(2).filter((_, i, rest) => op === 'FactoryAlloc' || op === 'HallAlloc' || i < rest.length - 1).map(v))];
    // El jugador ya lleva puesto su dibujo.
    if (isOwnLook(op, args)) return [];
    const facility = /^(Factory|Tower|Hall|Castle|Arcade)Action$/.exec(op)?.[1]?.toLowerCase() as ChallengeFacility | undefined;
    // La máquina del arcade suelta las suyas, y las del lado de la derecha van en espejo (BattleArcade_CreateParticleEmitter).
    if (op === 'ArcadeAction' && Number(a) === MIRRORED_PARTICLES) return [cmd('particles', 'play', this.particles.get('0') ?? 0, v(b), v(c))];
    if (facility) return this.action(facility, args, args.at(-1));
    if (/PrintTrainerMessage$|PrintMsg$/.test(op)) return [this.challenge('rival_line', null, v(a))];
    switch (op) {
      // Por dónde se sigue.
      case 'End': return [cmd('end')];
      // Se acaba: la cámara vuelve con el jugador y el guion del campo sigue donde estaba.
      case 'Exit': return [cmd('special', 'RemoveCameraObject'), cmd('return')];
      case 'ChangeMode': return this.enter(Number(a), this.ahead(block, at + 1));
      case 'ChangeModeWithTask': {
        if (Number(a) === RECORD_ROOM) return [cmd('special', 'RemoveCameraObject'), cmd('return')];
        // Otra sala con su propio guion.
        const next = ROOMS.find((room) => room.mode === Number(a)) as Room;
        return [cmd('goto', `Room_Start${next.mode}`)];
      }
      case 'GoTo': return [cmd('goto', to(a))];
      case 'Call':
        this.follow(a);
        return [cmd('call', to(a))];
      case 'Return': return [cmd('return')];
      case 'CompareVarToValue': case 'CompareVarToVar':
        this.compared = [a ?? '', v(b)];
        return [];
      case 'GoToIf': return [cmd(`goto_if_${COMPARE[Number(a)] ?? 'eq'}`, ...this.compared, to(b))];
      case 'CallIf':
        this.follow(b);
        return [cmd(`call_if_${COMPARE[Number(a)] ?? 'eq'}`, ...this.compared, to(b))];
      case 'Wait': return [cmd('delay', Number(a))];

      // Variables.
      case 'SetVar': return [cmd('setvar', a ?? '', this.faces.has(a ?? '') ? this.context.sprite(Number(b)) : v(b))];
      case 'CopyVar': return [cmd('copyvar', a ?? '', b ?? '')];
      case 'AddVar': return [cmd('addvar', a ?? '', v(b))];
      case 'SubVar': return [cmd('subvar', a ?? '', v(b))];
      case 'GetSaveVar': return [cmd('copyvar', b ?? '', isMapVariable(Number(a)) ? carried(Number(a)) : this.context.saved(Number(a)))];
      case 'SetSaveVar': return [cmd(/^\d/.test(b ?? '') ? 'setvar' : 'copyvar', this.context.saved(Number(a)), v(b))];
      case 'Random': return [cmd('random', v(b)), cmd('copyvar', a ?? '', 'VAR_RESULT')];

      // Hablar y preguntar.
      case 'PrintMessage': case 'PrintMessageCanSpeedUp': case 'PrintMessageInstant': return this.say(a);
      case 'CloseMessage': return [cmd('closemessage')];
      case 'WaitButton': return [cmd('waitbuttonpress')];
      case 'YesNo': return [cmd('yesnobox', 20, 8), cmd('setvar', a ?? '', 1), cmd('subvar', a ?? '', 'VAR_RESULT')];
      case 'MenuInit': case 'MenuInitStdGmm': case 'ListMenuInit': case 'ListMenuInitStdGmm':
        this.menu = args[4] ?? '';
        this.menuCancel = Number(d);
        return [cmd('menuclear')];
      case 'MenuItemAdd': case 'ListMenuItemAdd': case 'MenuItemAddWithDescription':
        return RECORDS.has(`${this.menuBank}:${a}`) ? [] : [cmd('menuitem', textLabel(this.menuBank, Number(a)), v(args.at(-1)))];
      case 'MenuExec': case 'ListMenuExec': return [cmd('menushow', this.menuCancel), cmd('copyvar', this.menu, 'VAR_RESULT')];

      // Los huecos de los textos.
      case 'BufferItemName': return [cmd('bufferitemname', slot(a), v(b))];
      case 'BufferInt': return [cmd('buffernumberstring', slot(a), v(b))];
      case 'BufferPlayersName': return [cmd('bufferstring', slot(a), '{PLAYER}')];
      case 'BufferMoveName': return [cmd('buffermovename', slot(a), v(b))];
      case 'BufferSpeciesName': return [cmd('bufferspeciesname', slot(a), v(b))];
      case 'BufferTypeName': return [this.challenge('type_name', null, slotIndex(a), v(b))];
      case 'BufferRivalsName': return [this.challenge('rival_name', null, slotIndex(a), 0)];

      // La gente.
      case 'CreateObjects': return this.create(a);
      case 'DeleteObject': {
        const who = this.person(a);
        // La cámara sigue donde está, y al jugador solo se le esconde.
        return who === CAMERA ? [] : who === PLAYER ? [cmd('applymovement', PLAYER, this.vanish()), cmd('waitmovement', 0)] : [cmd('removeobject', who)];
      }
      case 'ApplyMovement': return [cmd('applymovement', this.person(a), to(b))];
      case 'WaitMovement': return [cmd('waitmovement', 0)];
      case 'CreatePartyMonSprite': return [this.challenge('own_species', PICK, 0), cmd('showmonpic', PICK, 10, 3)];
      case 'DeleteMonSprite': return [cmd('hidemonpic')];

      // Lo que se ve y se oye.
      case 'FadeScreen': return [cmd('fadescreen', `FADE_${Number(c) === 0 ? 'TO' : 'FROM'}_${Number(d) === 0 ? 'BLACK' : 'WHITE'}`)];
      // Sin `waitstate`: tras un viaje, el motor acaba el guion en el primero que ve.
      case 'ShakeMap': return [cmd('setvar', 'VAR_0x8004', v(b)), cmd('setvar', 'VAR_0x8005', v(a)), cmd('setvar', 'VAR_0x8006', v(d)), cmd('setvar', 'VAR_0x8007', v(c)), cmd('special', 'ShakeCamera')];
      case 'PlaySE': return [cmd('playse', this.context.sound(Number(a)).replace(/^SEQ_SE_DP_SELECT$/, 'SE_SELECT'))];
      // Las partículas: cada hueco tiene su fichero, y sus emisores ya vienen pintados.
      case 'CreateParticleSystem': return [];
      case 'CreateParticleEmitter': return [cmd('particles', 'play', this.particles.get(a ?? '') ?? 0, v(b), 0)];
      case 'WaitParticles': return [cmd('particles', 'wait')];
      case 'DestroyParticleSystem': return [cmd('particles', 'clear', this.particles.get(a ?? '') ?? 0)];
      case 'WaitSE': return [cmd('waitse')];
      case 'PlayFanfare': return [cmd('playfanfare', this.context.sound(Number(a)))];
      case 'WaitFanfare': return [cmd('waitfanfare')];
      case 'PlayBGM': return [cmd('playbgm', this.context.sound(Number(a)), 0)];

      // La partida y los puntos.
      case 'SaveGameNormal': case 'SaveGameAsync': return [this.challenge('save', null), cmd('setvar', a ?? '', 1)];
      // El récord de cada Pokémon ya se apunta al acabar la racha: queda guardar.
      case 'HallUpdateSpeciesRecord': return [cmd('setvar', a ?? '', 0)];
      case 'GetBattlePoints': return [this.challenge('battle_points', a ?? null)];
      case 'GiveBattlePoints': return [this.challenge('give_points', null, v(a))];
      case 'CastleGetPoints': return [this.challenge('castle_points', b ?? null)];
      case 'CastleSpendPoints': return [this.challenge('spend', null, v(b))];
      // Los puestos del Castillo comparten camino con el de dos consolas: aquí todo está siempre dicho.
      case 'CastleSendLinkMessage': return [cmd('setvar', c ?? '', 1)];
      default:
        if (!SILENT.test(op)) throw new Error(`Guion de sala ${this.number}: no se sabe qué hacer con ${op}`);
        return [];
    }
  }

  /** Lo que arranca cada una de sus salas, para saltar a ella desde otra. */
  starts(): Readonly<Record<string, Label>> {
    return Object.fromEntries(this.rooms.map(({ mode }) => [`Room_Start${mode}`, { kind: 'script', commands: [...this.arrive(mode), cmd('goto', this.entry)] } as const]));
  }
}

/** El hueco de un texto, contado como lo cuenta `challenge`. */
export const slotIndex = (n: string | undefined): number => Number(textSlot(Number(n)).replace('STR_VAR_', '')) - 1;

/** Todos los guiones de las salas. */
export const translateRooms = (scripts: ReadonlyMap<number, RoomScript>, context: RoomContext): Readonly<Record<string, Label>> => {
  const out: Record<string, Label> = {};
  for (const [number, script] of scripts) {
    const translator = new RoomTranslator(number, script, context);
    Object.assign(out, translator.run(), translator.starts());
  }
  return out;
};
