import { afterAll, describe, expect, it } from 'vitest';
import { ROOMS, extractRoom, isCamera, isPlayer, isRoomMap, lookVariable, paintLayer, playerLooks, readRooms, roomSpot } from '../../src/heartgold/rooms';
import { isPlayerSprite, readRoomScript, roomVariable, type RoomScript } from '../../src/heartgold/roomScripts';
import { isMapVariable, roomSteps, slotIndex, translateRooms, type RoomContext } from '../../src/heartgold/roomTranslate';
import { LINKED, PLAYER, frontier, local, roomFile, roomPictures, type Piece } from './frontierKit';
import { cleanUp, sourceOf } from './nitro';
import { lineOf } from './translate.kit';
import { readNarc } from '../../src/heartgold/narc';

afterAll(cleanUp);

/** Las órdenes de cada trozo, en una línea. */
const read = (...pieces: readonly Piece[]): RoomScript => readRoomScript(roomFile(...pieces));
const linesOf = (script: RoomScript): string[] => script.blocks.map((b) => b.commands.map(({ op, args }) => [op, ...args].join(' ')).join('; ').replace(/\b[LMC]\d+/g, (m) => m[0] ?? ''));
const context: RoomContext = { sound: (n) => `SEQ_${n}`, sprite: (n) => `SPRITE_${n}`, saved: (n) => `VAR_SAVED_${n}` };
/** Lo que sale de unas órdenes en la sala de ese guion (la Fábrica, si no se dice), desde donde se entra. */
const roomed = (pieces: readonly Piece[], number = 1): string => {
  const labels = translateRooms(new Map([[number, read(...pieces)]]), context);
  return lineOf(labels, Object.keys(labels).find((name) => /_L\d+$/.test(name)) ?? '').replace(new RegExp(String.raw`Room${number}_`, 'g'), '').replace(/\b[LM]\d+/g, (m) => m[0] ?? '');
};
/** Una sola orden, sin el final. */
const one = (piece: Piece, number?: number): string => roomed([piece, ['End']], number).replace(/(; )?end$/, '');

describe('las partículas de una sala', () => {
  it('cada hueco suelta las de su fichero', () => {
    expect(roomed([['CreateParticleSystem', 0, 5, 1], ['CreateParticleEmitter', 0, 2], ['WaitParticles'], ['DestroyParticleSystem', 0], ['End']])).toBe('particles play 5 2 0; particles wait; particles clear 5; end');
    // Las del arcade, en espejo si lo pide.
    expect(roomed([['CreateParticleSystem', 0, 3, 1], ['ArcadeAction', 39, 4, 1, local(1)], ['End']], 2)).toMatch(/particles play 3 4 1; end/);
    // Sin abrir ningún fichero, el primero.
    expect(one(['CreateParticleEmitter', 3, 1])).toBe('particles play 0 1 0');
    expect(one(['DestroyParticleSystem', 3])).toBe('particles clear 0');
    expect(one(['ArcadeAction', 39, 4, 0, local(1)], 2)).toBe('particles play 0 4 0');
  });
});

describe('leer el guion de una sala', () => {
  it('sigue los saltos, saca los movimientos y la gente, y junta los trozos por sus marcas', () => {
    const script = read(['CreateObjects', 'g'], ['Call', 'sub'], 'bucle:', ['Wait', 3, local(1)], ['CompareVarToValue', local(1), 4], ['GoToIf', 1, 'bucle'], ['ApplyMovement', 2, 'm'], ['End'], 'sub:', ['Return'], 'm:', { steps: [[4, 2]] }, 'g:', { people: [[0, PLAYER, 0, 16, 32, 1], [1, LINKED, 1, 0, 0, 0], [2, local(3), 2, 8, 8, 1]] });
    expect(linesOf(script)).toEqual(['CreateObjects C; Call L; GoTo L', 'Wait 3 VAR_ROOM_1; CompareVarToValue VAR_ROOM_1 4; GoToIf 1 L; ApplyMovement 2 M; End', 'Return', '4 2']);
    expect([...script.people.values()][0]).toEqual([{ id: 0, sprite: PLAYER, facing: 0, x: 16, y: 32, visible: true }, { id: 1, sprite: LINKED, facing: 1, x: 0, y: 0, visible: false }, { id: 2, sprite: 0x8003, facing: 2, x: 8, y: 8, visible: true }]);
  });

  it('un número fijo no se confunde con una variable, y una orden que no existe se dice', () => {
    expect(linesOf(read(['FadeScreen', 1, 1, 0, 0xffff], ['End']))).toEqual(['FadeScreen 1 1 0 65535; End']);
    expect(() => readRoomScript(Buffer.from([2, 0, 0, 0, 0, 0, 0xff, 0x7f]))).toThrow('la orden 32767 no existe');
  });

  it('quita lo que solo pasa con otra consola delante', () => {
    // La pregunta de si hay otra consola se contesta que no: un salto se quita y el otro es fijo.
    expect(linesOf(read(['FactoryAction', 28, 0, 0, local(1)], ['CompareVarToValue', local(1), 1], ['GoToIf', 1, 'otra'], ['CallIf', 5, 'sub'], ['GoToIf', 0, 'fin'], ['Nop'], 'fin:', ['End'], 'otra:', ['LinkSync', 1], ['End'], 'sub:', ['Return'])))
      .toEqual(['FactoryAction 28 0 0 VAR_ROOM_1; CompareVarToValue VAR_ROOM_1 1; Call L; GoTo L', 'End', 'Return']);
    // Con un tope solo se sabe si se compara con algo mayor.
    expect(linesOf(read(['GetSaveVar', 16707, local(1)], ['CompareVarToValue', local(1), 2], ['GoToIf', 1, 'otra'], ['CompareVarToValue', local(1), 1], ['GoToIf', 1, 'fin'], 'fin:', ['End'], 'otra:', ['LinkSync', 1], ['End'])))
      .toEqual(['GetSaveVar 16707 VAR_ROOM_1; CompareVarToValue VAR_ROOM_1 2; CompareVarToValue VAR_ROOM_1 1; GoToIf 1 L; GoTo L', 'End']);
    expect(linesOf(read(['TowerAction', 43, 0, local(1)], ['CompareVarToValue', local(1), 3], ['GoToIf', 3, 'fin'], ['Nop'], 'fin:', ['End']))[0]).toBe('TowerAction 43 0 VAR_ROOM_1; CompareVarToValue VAR_ROOM_1 3; GoTo L');
  });

  it('lo que haga un guion llamado, o escribirla otra vez, deja de saberse', () => {
    const asks = (...between: Piece[]): string => linesOf(read(['SetVar', local(1), 0], ...between, ['CompareVarToValue', local(1), 0], ['GoToIf', 1, 'fin'], ['Nop'], 'fin:', ['End'], 'sub:', ['Random', local(1), 5], ['Return']))[0] ?? '';
    expect(asks()).toMatch(/GoTo L$/);
    expect(asks(['Call', 'sub'])).toContain('GoToIf 1 L; Nop');
    expect(asks(['Random', local(1), 2])).toContain('GoToIf 1 L; Nop');
    expect(asks(['CopyVar', local(1), local(2)])).toContain('GoToIf 1 L; Nop');
    // Compararla con otra variable o preguntar en otra no la toca.
    expect(asks(['CompareVarToVar', local(1), local(2)], ['YesNo', 1, local(2)])).toMatch(/GoTo L$/);
  });

  it('nunca se guarda el vídeo de un combate', () => {
    expect(linesOf(read(['CheckBattleRecordAiFlagsValid', local(4)], ['CheckBattleRecordSlotValid', local(1)], ['PrintMessage', 5], ['YesNo', local(2), 0], ['CompareVarToValue', local(2), 0], ['GoToIf', 1, 'guardar'], ['End'], 'guardar:', ['CreateBattleRecord'], ['End'])))
      .toEqual(['CheckBattleRecordAiFlagsValid VAR_ROOM_4; SetVar VAR_ROOM_2 1; CompareVarToValue VAR_ROOM_2 0; End']);
    expect(linesOf(read(['CheckBattleRecordSlotValid', local(1)], ['End']))).toEqual(['SetVar  1; End']);
  });
});

describe('las salas hechas mapa', () => {
  const source = sourceOf(frontier());

  it('el dibujo se corre para que la gente caiga en una casilla, y lo de delante la tapa', () => {
    const scripts = readRooms(source);
    const [factory, single] = [ROOMS.find((r) => r.mode === 3)!, ROOMS.find((r) => r.mode === 5)!];
    const { data, sheet, tiled } = extractRoom(source, factory, scripts.get(1)!, (n) => `dibujo${n}`);
    expect(data).toMatchObject({ id: 'ChallengeRoom3', width: 17, height: 12, warps: [], music: 'seq_gs_bf_factory' });
    // El jugador no es de la sala; la persona del guion, sí, escondida hasta que la saquen.
    expect(data.events).toEqual([{ kind: 'npc', localId: 2, at: { x: 8, y: 3 }, graphicsId: 'dibujo3', scriptId: null, hideFlag: 'FLAG_HIDE_CHALLENGE_PERSON_1', movement: 'static', facing: 'down' }]);
    expect(isRoomMap(data.name)).toBe(true);
    expect(isRoomMap('Route1')).toBe(false);
    // Media casilla negra a la izquierda.
    expect(new Set(data.metatileIds)).toHaveProperty('size', 3);
    expect(sheet.width * sheet.height).toBeGreaterThan(0);
    expect(JSON.stringify(tiled)).toContain('ChallengeRoom3.png');
    // Sin correrse, la sala mide lo que su dibujo.
    expect(extractRoom(source, single, scripts.get(6)!, String).data.width).toBe(16);
  });

  it('quien lleva un dibujo por una variable, y quién es el jugador y quién la cámara', () => {
    const script = read(['GetPlayerSpriteId', local(1)], ['TowerAction', 55, 0, local(2)], ['TowerAction', 55, 1, local(3)], ['CreateObjects', 'g'], ['End'], 'g:', { people: [[0, local(1), 0, 8, 24, 1], [1, local(3), 1, 40, 40, 1], [2, PLAYER, 0, 0, 0, 0]] });
    const looks = playerLooks(script);
    expect([...looks]).toEqual(['VAR_ROOM_1', 'VAR_ROOM_2']);
    const [me, ally, camera] = [...script.people.values()][0]!;
    expect([me!, ally!, camera!].map((p) => [isPlayer(p, looks), isCamera(p)])).toEqual([[true, false], [false, false], [false, true]]);
    expect(extractRoom(source, ROOMS[0]!, script, String).data.events).toMatchObject([{ localId: 2, graphicsId: 'var_3' }]);
    expect([lookVariable(0x800b), roomVariable(0x8010), isPlayerSprite(PLAYER), roomSpot({ shift: 8, drop: 8 }, { x: 24, y: 40 })]).toEqual(['VAR_OBJ_GFX_ID_B', 'VAR_ROOM_10', true, { x: 2, y: 2 }]);
  });

  it('una casilla puede ir del revés y con otra paleta', () => {
    const screen = Buffer.alloc(0x24 + 4);
    screen.writeUInt16LE(16, 0x18);
    screen.writeUInt16LE(8, 0x1a);
    // La primera, girada en los dos sentidos; la segunda, con la paleta 1.
    screen.writeUInt16LE(0xc00, 0x24);
    screen.writeUInt16LE(0x1000, 0x26);
    const tiles = Buffer.alloc(0x30 + 64);
    tiles[0x30] = 1;
    const colors = Buffer.alloc(0x28 + 512 + 4);
    colors.writeUInt16LE(31, 0x2a);
    colors.writeUInt16LE(31 << 10, 0x28 + 512 + 2);
    const { rgba } = paintLayer([screen, tiles, colors], [0, 1, 2]);
    expect([...rgba.subarray((7 * 16 + 7) * 4, (7 * 16 + 8) * 4)]).toEqual([255, 0, 0, 255]);
    expect([...rgba.subarray(8 * 4, 9 * 4)]).toEqual([0, 0, 255, 255]);
    expect(rgba[3]).toBe(0);
    expect(readNarc(roomPictures())).toHaveLength(187);
  });
});

describe('el guion de una sala, con las órdenes del motor', () => {
  it.each<[Piece, string, number?]>([
    [['Nop'], ''], [['Exit'], 'special RemoveCameraObject; return'], [['Wait', 30, local(1)], 'delay 30'],
    [['SetVar', local(1), 4], 'setvar VAR_ROOM_1 4'], [['CopyVar', local(1), local(2)], 'copyvar VAR_ROOM_1 VAR_ROOM_2'], [['AddVar', local(1), 2], 'addvar VAR_ROOM_1 2'], [['SubVar', local(1), local(2)], 'subvar VAR_ROOM_1 VAR_ROOM_2'],
    [['GetSaveVar', 0x4002, local(1)], 'copyvar VAR_ROOM_1 VAR_ROOM_ENTRY_2'], [['GetSaveVar', 0x4143, local(1)], 'copyvar VAR_ROOM_1 VAR_SAVED_16707'],
    [['SetSaveVar', 0x4143, 2], 'setvar VAR_SAVED_16707 2'], [['SetSaveVar', 0x4143, local(1)], 'copyvar VAR_SAVED_16707 VAR_ROOM_1'], [['Random', local(1), 5], 'random 5; copyvar VAR_ROOM_1 VAR_RESULT'],
    [['CloseMessage'], 'closemessage'], [['WaitButton'], 'waitbuttonpress'], [['YesNo', local(1), 0], 'yesnobox 20 8; setvar VAR_ROOM_1 1; subvar VAR_ROOM_1 VAR_RESULT'],
    [['BufferItemName', 0, 3], 'bufferitemname STR_VAR_1 3'], [['BufferInt', 1, local(1)], 'buffernumberstring STR_VAR_2 VAR_ROOM_1'], [['BufferPlayersName', 0], 'bufferstring STR_VAR_1 {PLAYER}'], [['BufferMoveName', 0, 1], 'buffermovename STR_VAR_1 1'],
    [['BufferSpeciesName', 0, 1, 0, 0], 'bufferspeciesname STR_VAR_1 1'], [['BufferTypeName', 1, 4], 'challenge type_name 0 1 4'], [['BufferRivalsName', 0], 'challenge rival_name 0 0 0'],
    [['CreatePartyMonSprite', 0, 0, 0, 0, 0, 0], 'challenge own_species VAR_0x8011 0; showmonpic VAR_0x8011 10 3'], [['DeleteMonSprite', 0], 'hidemonpic'],
    [['FadeScreen', 6, 1, 0, 0], 'fadescreen FADE_TO_BLACK'], [['FadeScreen', 6, 1, 16, 0x7fff], 'fadescreen FADE_FROM_WHITE'],
    [['ShakeMap', 1, 2, 3, 4], 'setvar VAR_0x8004 2; setvar VAR_0x8005 1; setvar VAR_0x8006 4; setvar VAR_0x8007 3; special ShakeCamera'],
    [['PlaySE', 7], 'playse SEQ_7'], [['WaitSE', 0], 'waitse'], [['PlayFanfare', 7], 'playfanfare SEQ_7'], [['WaitFanfare'], 'waitfanfare'], [['PlayBGM', 7], 'playbgm SEQ_7 0'],
    [['SaveGameNormal', local(1)], 'challenge save 0; setvar VAR_ROOM_1 1'], [['HallUpdateSpeciesRecord', local(1)], 'setvar VAR_ROOM_1 0'],
    [['GetBattlePoints', local(1)], 'challenge battle_points VAR_ROOM_1'], [['GiveBattlePoints', 3], 'challenge give_points 0 3'], [['CastleGetPoints', 0, local(1)], 'challenge castle_points VAR_ROOM_1', 0], [['CastleSpendPoints', 0, 5], 'challenge spend 0 5', 0], [['CastleSendLinkMessage', 1, 0, local(1)], 'setvar VAR_ROOM_1 1', 0],
    [['FactoryStartBattle'], 'challenge fight 0'], [['FactoryGetBattleResult', local(1)], 'challenge result VAR_ROOM_1'], [['FactoryPrintMsg', 2], 'challenge rival_line 0 2'],
    [['FactoryAlloc', 1, 2, 3], 'challenge open 0 1 2 1 3'], [['CastleAlloc', 1, 2, 3, 4, 5, local(1)], 'challenge open 0 3 2 1 3 4 5', 0],
    [['FactoryAction', 4, 0, 0, local(1)], 'challenge streak VAR_ROOM_1'], [['FactoryAction', 15, 1, 0, local(1)], 'challenge hint_species VAR_ROOM_1 1'], [['ArcadeAction', 38, 0, 1, local(1)], 'challenge event_name VAR_ROOM_1 0 1', 2], [['FactoryAction', 99, 0, 0, local(1)], 'setvar VAR_ROOM_1 0'],
    [['TowerAction', 55, 0, local(1)], '', 6], [['TowerAction', 55, 1, local(1)], 'challenge ally_object VAR_ROOM_1', 6],
    [['DeleteObject', 4], 'removeobject 5'], [['DeleteObject', local(1)], 'removeobject VAR_ROOM_1'], [['PrintMessage', 3], 'message Text_0195_003; waitmessage'],
  ])('%j', (piece, line, number) => {
    expect(one(piece, number)).toBe(line);
  });

  it('las preguntas y los saltos', () => {
    expect(roomed([['CompareVarToValue', local(1), 2], ['CallIf', 4, 'b'], ['CompareVarToVar', local(1), local(2)], ['GoToIf', 5, 'b'], ['Call', 'b'], ['GoTo', 'b'], 'b:', ['Return']])).toBe('call_if_ge VAR_ROOM_1 2 L; goto_if_ne VAR_ROOM_1 VAR_ROOM_2 L; call L; goto L');
  });

  it('un menú, sin la opción de mirar el vídeo; y uno que abre el trozo al que se llama', () => {
    expect(roomed([['MenuInit', 1, 1, 0, 2, local(1)], ['MenuItemAdd', 4, 0], ['MenuItemAdd', 32, 1], ['MenuItemAddWithDescription', 5, 6, 2], ['MenuExec'], ['End']]))
      .toBe('menuclear; menuitem Text_0195_004 0; menuitem Text_0195_005 2; menushow 2; copyvar VAR_ROOM_1 VAR_RESULT; end');
    expect(roomed([['Call', 'abre'], ['ListMenuItemAdd', 4, 0, 7], ['ListMenuExec'], ['End'], 'abre:', ['ListMenuInitStdGmm', 1, 1, 0, 1, local(5)], ['Return']]))
      .toBe('call L; menuitem Text_0191_004 7; menushow 1; copyvar VAR_ROOM_5 VAR_RESULT; end');
    expect(roomed([['CompareVarToValue', local(1), 1], ['CallIf', 1, 'abre'], ['MenuExec'], ['End'], 'abre:', ['MenuInit', 1, 1, 0, 1, local(5)], ['Return']])).toMatch(/copyvar VAR_ROOM_5 VAR_RESULT; end$/);
  });

  it('la gente: el jugador, la cámara, los de siempre y quien lleva un dibujo cambiante', () => {
    const line = roomed([['SetVar', local(3), 9], ['CreateObjects', 'g'], ['ApplyMovement', 0, 'm'], ['ApplyMovement', 1, 'm'], ['ApplyMovement', 2, 'm'], ['ApplyMovement', local(1), 'm'], ['WaitMovement'], ['DeleteObject', 0], ['DeleteObject', 1], ['End'], 'm:', { steps: [[4, 1]] },
      'g:', { people: [[0, PLAYER, 3, 8, 24, 1], [1, PLAYER, 0, 40, 40, 0], [2, local(3), 2, 24, 40, 1], [3, 4, 7, 24, 24, 0]] }]);
    expect(line.split('; ')).toEqual([
      // El dibujo que lleva alguien se nombra como en el motor.
      'setvar VAR_ROOM_3 SPRITE_9',
      'setobjectxy 255 1 0', 'turnobject 255 DIR_EAST', 'applymovement 255 {set_visible}', 'waitmovement 0',
      'setvar VAR_0x8004 3', 'setvar VAR_0x8005 1', 'special PlaceCameraObject',
      'copyvar VAR_OBJ_GFX_ID_3 VAR_ROOM_3', 'setobjectxy 3 2 1', 'addobject 3', 'turnobject 3 DIR_WEST',
      'setobjectxy 4 2 0', 'addobject 4', 'applymovement 4 {set_invisible}', 'waitmovement 4', 'turnobject 4 DIR_SOUTH',
      'applymovement 255 M', 'applymovement 127 M', 'applymovement 3 M', 'applymovement VAR_ROOM_1 M', 'waitmovement 0', 'applymovement 255 {set_invisible}', 'waitmovement 0', 'end',
    ]);
  });

  it('se entra con la gente escondida y en la casilla del jugador; a otra sala con su guion, por su principio', () => {
    const pieces: Piece[] = [['Call', 'dentro'], ['ChangeMode', 4, 0], ['GoTo', 'fin'], 'fin:', ['CreateObjects', 'cam'], ['End'], 'dentro:', ['CreateObjects', 'g'], ['Return'], 'g:', { people: [[0, PLAYER, 0, 72, 88, 1], [1, 5, 0, 0, 0, 1]] }, 'cam:', { people: [[0, PLAYER, 0, 40, 56, 0]] }];
    const labels = translateRooms(new Map([[1, read(...pieces)]]), context);
    expect(lineOf(labels, 'Room_Start3')).toMatch(/^setflag FLAG_HIDE_CHALLENGE_PERSON_0; setflag FLAG_HIDE_CHALLENGE_PERSON_1; warpsilent ChallengeRoom3 5 4; goto Room1_L\d+$/);
    expect(roomed(pieces)).toContain('warpsilent ChallengeRoom4 3 2');
    expect(one(['ChangeModeWithTask', 7, 0])).toBe('goto Room_Start7');
    expect(one(['ChangeModeWithTask', 14, 0])).toBe('special RemoveCameraObject; return');
    // Sin nadie a la vista, por el medio.
    expect(roomed([['ChangeMode', 4], ['End']])).toContain('ChallengeRoom4 8 6');
  });

  it('una orden que no se conoce se dice', () => {
    expect(() => one(['LaunchNamingScreen'])).toThrow('no se sabe qué hacer con LaunchNamingScreen');
  });

  it('los pasos de los movimientos', () => {
    const steps = (...list: readonly (readonly [number, number])[]): string => roomSteps(list.map(([op, n]) => ({ op: String(op), args: [String(n)] }))).join(' ');
    expect(steps([0, 3], [5, 2], [14, 1], [36, 2], [38, 1], [39, 5], [40, 5], [90, 1])).toBe('face_up walk_down walk_down walk_fast_left delay_16 delay_16 delay_16 delay_16 set_visible set_invisible');
    expect([isMapVariable(0x4005), isMapVariable(0x4010), slotIndex('1')]).toEqual([true, false, 1]);
  });
});
