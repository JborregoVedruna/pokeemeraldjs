/**
 * Los guiones de las salas del Frente Batalla (a/1/8/2). No son los del campo: van en binario y tienen su propio juego de órdenes
 * (gFrontierCommandTable). Aquí se leen, se les quita lo que solo pasa con otra consola delante y quedan como los demás, listos para traducirse.
 */
import type { RawBlock, RawCommand } from './scriptSource';

/** Dónde van en el cartucho. */
export const ROOM_SCRIPTS = 'a/1/8/2';
/** Con esto acaba la tabla de guiones de un fichero, un movimiento y las listas de personas y dibujos. */
const LIST_END = 0xfd13;
/** Los números que en vez de un dibujo nombran al jugador y a los jugadores enlazados. */
const PLAYER_SPRITE = 0xeeee;
const LINKED_SPRITE = 0xeeef;
/** Desde aquí un número es una variable. */
const FIRST_VARIABLE = 0x8000;

/**
 * Las órdenes por su número, con lo que lleva cada una detrás: `b` un byte, `h` un número de 16 bits, `v` un número o una variable, `p` la variable donde
 * dejar algo, `w` a dónde saltar, `M` un movimiento, `O` una lista de dibujos, `C` una de personas, `R` una de recursos y `S` una de dibujos sueltos.
 */
export const COMMANDS: readonly (readonly [name: string, args: string])[] = (
  'Nop End Exit ChangeMode/v ChangeModeWithTask/vv Wait/hh SetVar/ph CopyVar/pp AddVar/pv SubVar/pv GoTo/w GoToIf/bw Call/w Return CallIf/bw '
  + 'PrintMessageInstant/h PrintMessage/h PrintMessageCanSpeedUp/h CloseMessage FadeScreen/hhhh WaitFade MenuInitStdGmm/bbbbh MenuInit/bbbbh MenuItemAdd/hh '
  + 'MenuItemAddWithDescription/hhh MenuExec ListMenuInitStdGmm/bbbbh ListMenuInit/bbbbh ListMenuItemAdd/hhh ListMenuExec ListMenuCancel YesNo/hb '
  + 'CompareVarToValue/vh CompareVarToVar/pp LoadObjectGfx/O RemoveObjectGfx/v CreateObjects/C DeleteObject/v SetObjectVisible/vb Dummy039 ApplyMovement/vM '
  + 'WaitMovement LoadSpriteResources/R UnloadSpriteResources/v CreateSprites/S DeleteSprite/v SetSpriteDrawFlag/vb SetSpriteFlip/v SetSpriteTranslucent/vv '
  + 'StartSpriteAnim/vv StopSpriteAnim/v WaitSpriteAnim/v LaunchNamingScreen LinkSync/v ClearLinkSyncPackets ExitClubLink Random/pv HealParty WaitButton '
  + 'WaitButtonOrDelay/v Dummy060/p SetSaveVar/hv GetSaveVar/hp BattleTransition/v GetPlayerSpriteId/p CreateParticleSystem/vvv DestroyParticleSystem/v '
  + 'CreateParticleEmitter/vv WaitParticles CreatePartyMonSprite/vvvhhh DeleteMonSprite/h BrainIntro/h IncGameStat/h AddGameStat/hv AddGameScore/h '
  + 'CheckPlayerOrPartnerVersion0/p ShakeMap/vvvv WaitShakeMap SetWindowDelayed/vvvvvv WaitWindowDelayed CastleShowPoints CastleHidePoints '
  + 'CastlePrintPoints ClearObjectMovement/v SetObjectLookAround PlaySE/v StopSE/v WaitSE/v PlayFanfare/h WaitFanfare PlayBGM/h StopBGM/h FactoryAlloc/vvv '
  + 'FactoryInit/v FactoryFree FactoryLaunchRentalApp FactoryEndBattle FactoryStartBattle FactoryLaunchTradeApp FactorySetRentalParty '
  + 'FactoryGenerateOpponent FactoryTradeMon FactorySetOpponentParty FactoryAction/bbbp FactoryGetBattleResult/p FactorySendBuffer/vvp '
  + 'FactoryReceiveBuffer/h FactoryPrintMsg/b CreateBattleRecord SaveBattleRecord/hvvp PlayBattleRecord DeleteBattleRecord CheckBattleRecordSlotValid/p '
  + 'CheckBattleRecordAiFlagsValid/p SaveGameNormal/p SaveGameAsync/p SaveWipeExtraChunks CheckExtraSaveChunksExist/p HallUpdateSpeciesRecord/p '
  + 'AddWaitingIcon RemoveWaitingIcon BufferItemName/bv BufferInt/bv BufferPlayersName/b BufferPartnersName/b BufferMoveName/bv BufferSpeciesName/bvhb '
  + 'BufferTypeName/bv BufferRivalsName/b GetBattlePoints/p GiveBattlePoints/v TakeBattlePoints/v TowerAction/hvp TowerPrintTrainerMessage/b TowerFreeData '
  + 'TowerStartBattle TowerEndBattle/p TowerSendLinkMessage/vvp TowerWaitLink/hh HallAlloc/vvvv HallInit/v HallFree HallLaunchApp HallEndBattle '
  + 'HallStartBattle HallAction/bbbp HallGetBattleResult/p HallSendLinkMessage/vvp HallWaitLink/h HallPrintTrainerMessage/b Dummy150/h CastleAlloc/vvvvvp '
  + 'CastleInit/v CastleFree CastleLaunchPartyApp CastleEndBattle CastleStartBattle CastleLaunchOpponentApp CastleSetPartyBeforeBattle '
  + 'CastleGenerateOpponents CastleAction/bbbp CastleGetBattleResult/p CastleSendLinkMessage/vvp CastleWaitLink/h CastleLaunchEmptyApp '
  + 'CastleWaitLinkChoice/h CastleGetPoints/vp CastleSpendPoints/vv CastleAddPoints/vv CastlePrintTrainerMessage/b LinkLobbyAlloc LinkLobbyFree '
  + 'LinkLobbySend/vvvp LinkLobbyWaitReceive/h LinkLobbyCheckPartnerFacility/vp LinkLobbyRunPartyApp/vvp LinkLobbyGetPartyMenuResult/pp '
  + 'LinkLobbyGetPartnerChoice/p LinkLobbyAction/bbbp LinkLobbyStartTower TowerLinkSendTrainers/p TowerLinkWaitReceive TowerFree UpdateWifiFriendDate '
  + 'ArcadeAlloc/vvvvvp ArcadeInit/v ArcadeFree ArcadeEndBattle ArcadeStartBattle ArcadeSetPartyBeforeBattle ArcadeSetPartyAfterBattle ArcadeAction/bvvp '
  + 'ArcadeGetBattleResult/p ArcadeSendBuffer/vvp ArcadeReceiveBuffer/h LaunchGameBoard ArcadePrintMsg/b ArcadeSetEvent ArcadeSetItemIconVisible/vvv '
  + 'Dummy199 Dummy200/v SetWifiContinuousSend/v LinkLobbyWaitReceiveOrAbort/h LinkSyncOrAbort/v GetSyncAborted/p ClearSyncAborted MenuSetAlignRight/b '
  + 'MenuSetAlignBottom/b'
).trim().split(' ').map((entry) => {
  const [name = '', args = ''] = entry.split('/');
  return [name, args] as const;
});

/** Una persona de la sala, como la pone su guion. */
export interface RoomPerson {
  readonly id: number;
  /** Su dibujo: un número, o la variable que lo dice. */
  readonly sprite: number;
  /** Arriba 0, abajo 1, izquierda 2 y derecha 3. */
  readonly facing: number;
  readonly x: number;
  readonly y: number;
  readonly visible: boolean;
}

/** Un guion de una sala, ya partido en trozos. */
export interface RoomScript {
  readonly blocks: readonly RawBlock[];
  /** Las personas de cada `CreateObjects`, por el nombre que se le pone a la lista. */
  readonly people: ReadonlyMap<string, readonly RoomPerson[]>;
}

/** El nombre de una variable: las que gasta el guion son suyas, para no pisar las del campo. */
export const roomVariable = (n: number): string => `VAR_ROOM_${(n - FIRST_VARIABLE).toString(16).toUpperCase()}`;

/** Un número suelto, o la variable que nombra. */
const operand = (n: number): string => (n >= FIRST_VARIABLE ? roomVariable(n) : String(n));

/** Lee un fichero siguiendo sus saltos: entre los trozos hay movimientos y listas, y no se puede leer seguido. */
class Reader {
  /** Lo leído, por la posición de cada orden. */
  private readonly found = new Map<number, { readonly command: RawCommand; readonly next: number | null }>();
  private readonly marks = new Set<number>();
  private readonly movements = new Map<string, RawCommand[]>();
  readonly people = new Map<string, readonly RoomPerson[]>();

  constructor(private readonly data: Buffer) {}

  /** Los trozos del guion que empieza donde dice la primera entrada de la tabla. */
  blocks(): RawBlock[] {
    const start = 4 + this.data.readUInt32LE(0);
    const queue = [start];
    this.marks.add(start);
    // Se sigue cada camino hasta donde ya se ha pasado o hasta que el guion no continúa.
    for (let at = queue.pop(); at !== undefined; at = queue.pop()) {
      for (let next: number | null = at; next !== null && !this.found.has(next);) next = this.command(next, queue);
    }
    return this.split(start);
  }

  /** Un número de 16 bits. */
  private half(at: number): number {
    return this.data.readUInt16LE(at);
  }

  /** Lee la orden de `at`, apunta a dónde salta y devuelve dónde sigue, o `null` si ahí se acaba. */
  private command(at: number, queue: number[]): number | null {
    const entry = COMMANDS[this.half(at)];
    if (!entry) throw new Error(`Guion de sala: la orden ${this.half(at)} no existe (en ${at})`);
    const [name, kinds] = entry;
    const args: string[] = [];
    let p = at + 2;
    for (const kind of kinds) {
      if (kind === 'b') args.push(String(this.data[p++]));
      else if (kind === 'h' || kind === 'v' || kind === 'p') {
        // Un `h` es siempre un número, aunque pase de 0x8000 (el color blanco de un fundido).
        args.push(kind === 'h' && this.half(p) >= 0x8020 ? String(this.half(p)) : operand(this.half(p)));
        p += 2;
      } else {
        // Lo demás es una distancia desde detrás de ella misma.
        const target = p + 4 + this.data.readInt32LE(p);
        p += 4;
        if (kind === 'w') {
          queue.push(target);
          this.marks.add(target);
        }
        args.push(kind === 'w' ? `L${target}` : this.list(kind, target));
      }
    }
    const next = name === 'End' || name === 'Exit' || name === 'GoTo' || name === 'Return' || name === 'ChangeModeWithTask' ? null : p;
    this.found.set(at, { command: { op: name, args }, next });
    return next;
  }

  /** Lee una lista de las que van aparte y devuelve cómo nombrarla. */
  private list(kind: string, target: number): string {
    if (kind === 'M') {
      const steps: RawCommand[] = [];
      for (let p = target; this.half(p) !== LIST_END; p += 4) steps.push({ op: String(this.half(p)), args: [String(this.half(p + 2))] });
      this.movements.set(`M${target}`, steps);
      return `M${target}`;
    }
    if (kind !== 'C') return `${kind}${target}`;
    const people: RoomPerson[] = [];
    for (let p = target; this.half(p) !== LIST_END; p += 11) {
      const sprite = this.half(p + 2);
      people.push({ id: this.half(p), sprite, facing: this.data[p + 4] ?? 0, x: this.half(p + 5), y: this.half(p + 7), visible: this.data[p + 9] !== 0 });
      // A los jugadores enlazados los sigue cuál es de ellos.
      if (sprite === LINKED_SPRITE) p++;
    }
    this.people.set(`C${target}`, people);
    return `C${target}`;
  }

  /** Lo leído, en trozos que empiezan en cada marca. El primero es por donde se entra. */
  private split(start: number): RawBlock[] {
    const blocks = [...this.marks].sort((a, b) => (a === start ? -1 : b === start ? 1 : a - b)).map((mark): RawBlock => {
      const commands: RawCommand[] = [];
      for (let at: number | null = mark; at !== null;) {
        const { command, next } = this.found.get(at) as { command: RawCommand; next: number | null };
        commands.push(command);
        at = next;
        // Al llegar a otra marca se dice que sigue por ella: los trozos ya no van en el orden del fichero.
        if (at !== null && this.marks.has(at)) {
          commands.push({ op: 'GoTo', args: [`L${at}`] });
          at = null;
        }
      }
      return { name: `L${mark}`, commands };
    });
    return [...blocks, ...[...this.movements].map(([name, commands]) => ({ name, commands }))];
  }
}

/** Lo que se sabe de una variable: que vale eso, o que no pasa de ahí. */
interface Known { readonly value?: number; readonly most?: number }

/** Las acciones que preguntan si se juega con otra consola, por la orden y su número. */
const LINKED_QUESTIONS: Readonly<Record<string, string>> = { FactoryAction: '28', HallAction: '30', CastleAction: '35', ArcadeAction: '28' };
/** Las variables guardadas que dicen con qué reglas se juega: 0 individual y 1 doble; más allá, con otra consola. */
const RULES_VARIABLES: ReadonlySet<string> = new Set(['16707', '16710', '16712', '16713']);
/** TowerAction 43: individual 0, doble 1 y con un aliado del juego 2; más allá, con otra consola. */
const TOWER_RULES = '43';

/** Lo que deja una orden en su variable, si se sabe de antemano. */
const learned = ({ op, args }: RawCommand): Known | null => {
  if (LINKED_QUESTIONS[op] !== undefined && args[0] === LINKED_QUESTIONS[op]) return { value: 0 };
  if (op === 'GetSaveVar' && RULES_VARIABLES.has(args[0] ?? '')) return { most: 1 };
  if (op === 'TowerAction' && args[0] === TOWER_RULES) return { most: 2 };
  if (op === 'SetVar' && /^\d+$/.test(args[1] ?? '')) return { value: Number(args[1]) };
  // Los vídeos de combate no existen aquí: siempre se podrían guardar, y nunca se quiere.
  if (op === 'CheckBattleRecordAiFlagsValid') return { value: 1 };
  return null;
};

/** La variable que escribe una orden, o `null`. */
const written = ({ op, args }: RawCommand): string | null => {
  const kinds = COMMANDS.find(([name]) => name === op)?.[1] ?? '';
  // Compararlas no las cambia; copiar escribe en la primera.
  if (op === 'CompareVarToValue' || op === 'CompareVarToVar') return null;
  const at = op === 'YesNo' || op === 'Wait' ? (op === 'YesNo' ? 0 : 1) : op.includes('Menu') ? args.length - 1 : kinds.indexOf('p');
  const name = at < 0 ? undefined : args[at];
  return name?.startsWith('VAR_') ? name : null;
};

/** Las comparaciones de GoToIf y CallIf, por su número. */
const COMPARISONS: readonly ((a: number, b: number) => boolean)[] = [(a, b) => a < b, (a, b) => a === b, (a, b) => a > b, (a, b) => a <= b, (a, b) => a >= b, (a, b) => a !== b];

/** Si una comparación se cumple siempre (`true`), nunca (`false`) o no se sabe. */
const decided = (known: Known | undefined, value: number, condition: number): boolean | null => {
  if (known?.value !== undefined) return COMPARISONS[condition]?.(known.value, value) ?? null;
  // Con un tope, solo se sabe si se compara con algo mayor.
  if (known?.most === undefined || value <= known.most) return null;
  return condition === 0 || condition === 3 || condition === 5;
};

/** Quita de un trozo lo que nunca pasa sin otra consola y lo de guardar vídeos de combate. */
const trim = (block: RawBlock, fixed: ReadonlyMap<string, Known>): RawBlock => {
  const known = new Map(fixed);
  let compared: readonly [string, number] = ['', 0];
  const commands: RawCommand[] = [];
  for (let i = 0; i < block.commands.length; i++) {
    const command = block.commands[i] as RawCommand;
    const { op, args } = command;
    if (op === 'CheckBattleRecordSlotValid') {
      // Toda la pregunta de si guardar el vídeo, hasta la respuesta: se contesta que no.
      const answer = block.commands.findIndex((c, k) => k > i && c.op === 'YesNo');
      const variable = block.commands[answer]?.args[0] ?? '';
      if (answer > 0) i = answer;
      commands.push({ op: 'SetVar', args: [variable, '1'] });
      known.set(variable, { value: 1 });
      continue;
    }
    if (op === 'CompareVarToValue') compared = [args[0] ?? '', Number(args[1])];
    if (op === 'GoToIf' || op === 'CallIf') {
      const always = decided(known.get(compared[0]), compared[1], Number(args[0]));
      if (always === false) continue;
      if (always) {
        commands.push({ op: op === 'GoToIf' ? 'GoTo' : 'Call', args: [args[1] ?? ''] });
        if (op === 'GoToIf') break;
        continue;
      }
    }
    commands.push(command);
    const variable = written(command);
    const news = learned(command);
    if (variable && news) known.set(variable, news);
    else if (variable && !(fixed.has(variable))) known.delete(variable);
    // Lo que haga un guion llamado no se sabe.
    if (op === 'Call' || op === 'CallIf') for (const name of [...known.keys()]) if (!fixed.has(name)) known.delete(name);
  }
  return { ...block, commands };
};

/** Las variables que solo se escriben una vez en todo el guion y de las que ya se sabe algo. */
const settled = (blocks: readonly RawBlock[]): ReadonlyMap<string, Known> => {
  const writes = new Map<string, RawCommand[]>();
  for (const command of blocks.flatMap((b) => b.commands)) {
    const name = written(command);
    if (name) writes.set(name, [...(writes.get(name) ?? []), command]);
  }
  return new Map([...writes].flatMap(([name, commands]): [string, Known][] => {
    const news = commands.length === 1 && commands[0] && commands[0].op !== 'SetVar' ? learned(commands[0]) : null;
    return news ? [[name, news]] : [];
  }));
};

/** Lee un guion de las salas: sus trozos a los que se llega sin otra consola, y su gente. */
export const readRoomScript = (data: Buffer): RoomScript => {
  const reader = new Reader(data);
  const all = reader.blocks();
  const isMovement = (block: RawBlock): boolean => block.name.startsWith('M');
  const trimmed = new Map(all.map((b) => [b.name, isMovement(b) ? b : trim(b, settled(all.filter((o) => !isMovement(o))))] as const));
  // Se queda lo que todavía se usa, en su orden.
  const used = new Set<string>();
  const queue = [all[0]?.name ?? ''];
  for (let name = queue.pop(); name !== undefined; name = queue.pop()) {
    const block = trimmed.get(name);
    if (!block || used.has(name)) continue;
    used.add(name);
    if (!isMovement(block)) queue.push(...block.commands.flatMap(({ args }) => args.filter((arg) => trimmed.has(arg))));
  }
  const blocks = [...trimmed.values()].filter(({ name }) => used.has(name));
  const lists = new Set(blocks.flatMap((b) => b.commands.flatMap(({ args }) => args)));
  return { blocks, people: new Map([...reader.people].filter(([name]) => lists.has(name))) };
};

/** Si ese dibujo es el del jugador. */
export const isPlayerSprite = (sprite: number): boolean => sprite === PLAYER_SPRITE;
