import { COMMANDS } from '../../src/heartgold/roomScripts';
import { narcOf, rgb, u16, u32 } from './nitro';

/** Una pieza de un guion de sala: una marca (`'aquí:'`), una orden con lo que lleva, un movimiento o una lista de gente. */
export type Piece = string | readonly [op: string, ...args: (number | string)[]] | { readonly steps: readonly (readonly [number, number])[] } | { readonly people: readonly Person[] };
/** Alguien de una lista: su número, su dibujo, hacia dónde mira, dónde está y si se ve. */
type Person = readonly [id: number, sprite: number, facing: number, x: number, y: number, visible: number];

/** El dibujo del jugador, el de un jugador enlazado y las variables de una sala. */
export const PLAYER = 0xeeee;
export const LINKED = 0xeeef;
export const local = (n: number): number => 0x8000 + n;
const END = 0xfd13;

/** Escribe un guion de sala en binario, como los del cartucho: la tabla con su principio y, detrás, las piezas. */
export const roomFile = (...pieces: readonly Piece[]): Buffer => {
  const parts: Buffer[] = [u32(2), u16(END)];
  const marks = new Map<string, number>();
  /** Los saltos, que se escriben al final, cuando ya se sabe dónde ha quedado cada marca. */
  const jumps: (readonly [at: number, mark: string])[] = [];
  let at = 6;
  const push = (data: Buffer): void => {
    parts.push(data);
    at += data.length;
  };
  for (const piece of pieces) {
    if (typeof piece === 'string') marks.set(piece.replace(':', ''), at);
    else if ('steps' in piece) push(u16(...piece.steps.flat(), END));
    else if ('people' in piece) {
      for (const [id, sprite, facing, x, y, visible] of piece.people) push(Buffer.concat([u16(id, sprite), Buffer.from([facing]), u16(x, y), Buffer.from([visible, 0, ...(sprite === LINKED ? [0] : [])])]));
      push(u16(END));
    } else {
      const [op, ...args] = piece;
      const number = COMMANDS.findIndex(([name]) => name === op);
      if (number < 0) throw new Error(`No existe la orden ${op}`);
      push(u16(number));
      [...(COMMANDS[number]?.[1] ?? '')].forEach((kind, i) => {
        const arg = args[i] ?? 0;
        if (typeof arg === 'string') jumps.push([at, arg]);
        push(kind === 'b' ? Buffer.from([Number(arg)]) : 'hvp'.includes(kind) ? u16(Number(arg)) : u32(0));
      });
    }
  }
  const out = Buffer.concat(parts);
  for (const [from, mark] of jumps) out.writeInt32LE((marks.get(mark) ?? from + 4) - from - 4, from);
  return out;
};

/** Una pantalla de 256 × 192 en la que toda casilla es la pieza 1; las casillas de color 1; y una paleta de ese color. */
const screen = (): Buffer => {
  const out = Buffer.alloc(0x24 + 32 * 24 * 2);
  out.writeUInt16LE(256, 0x18);
  out.writeUInt16LE(192, 0x1a);
  for (let i = 0; i < 32 * 24; i++) out.writeUInt16LE(1, 0x24 + i * 2);
  return out;
};
const tiles = (): Buffer => Buffer.concat([Buffer.alloc(0x30 + 64), Buffer.alloc(64, 1)]);
const palette = (color: number): Buffer => Buffer.concat([Buffer.alloc(0x28), u16(0, color)]);
/** Los ficheros de a/1/8/3 que son pantallas y los que son paletas; los demás, casillas. */
const SCREENS: ReadonlySet<number> = new Set([1, 2, 3, 17, 20, 24, 26, 28, 30, 33, 50, 51, 52, 53, 54, 55, 56, 59, 120, 121]);
export const roomPictures = (): Buffer => narcOf(...Array.from({ length: 187 }, (_, i) => (SCREENS.has(i) ? screen() : i >= 148 ? palette(rgb(i % 32, 31, 0)) : tiles())));

/** Una tabla de bytes como las del decompilado. */
const table = (name: string, bytes: readonly number[]): string => `${name}:\n\t.byte ${bytes.map((b) => `0x${b.toString(16).padStart(2, '0')}`).join(', ')}\n\n`;
/** Lo mismo con números de 16 bits. */
const wide = (name: string, words: readonly number[]): string => table(name, words.flatMap((w) => [w & 255, w >> 8]));

/** Un equipo del Frente: Pidgey con Placaje. */
export const setFile = (species: number, moves: readonly number[], mask: number, nature: number, item: number): Buffer => Buffer.concat([u16(species, ...[0, 1, 2, 3].map((i) => moves[i] ?? 0)), Buffer.from([mask, nature]), u16(item, 0)]);

/** Lo del Frente Batalla en un HeartGold en miniatura: salas con un guion mínimo, dos rivales, tres equipos y las tablas con un par de números. */
export const frontier = (): Record<string, string | Buffer> => {
  /** Entrar, sacar a la gente, hablar y salir. */
  const plain = (): Buffer => roomFile(['FadeScreen', 6, 1, 0, 0], ['CreateObjects', 'gente'], ['ApplyMovement', 1, 'pasos'], ['WaitMovement'], ['PrintMessage', 1], ['CloseMessage'], ['PlaySE', 1], ['Exit'], 'pasos:', { steps: [[5, 2]] }, 'gente:', { people: [[0, PLAYER, 0, 120, 104, 1], [1, 3, 1, 120, 72, 1]] });
  const sets = narcOf(setFile(0, [], 0, 0, 0), setFile(1, [2], 0b11, 3, 3), setFile(2, [1, 2], 0, 0, 0));
  return {
    'files/a/1/8/2': narcOf(...Array.from({ length: 10 }, plain)), 'files/a/1/8/3': roomPictures(), 'files/a/1/8/4': narcOf(Buffer.alloc(0)),
    'files/a/2/0/2': narcOf(u16(2, 2, 1, 2), u16(1, 1, 1)), 'files/a/2/0/3': sets, 'files/a/2/0/4': sets,
    'asm/frontier_script_commands_data.s': wide('gBattleTowerReplacementItems', [3, 9]) + table('gBattleFactoryTradeCountTiers', [1, 0, 0, 0, 2, 0, 0, 0]) + wide('gBattleFactoryRoundTrainerRanges', [0, 99, 100, 119])
      + table('gBattleFactoryLevel50SetRanges', [99, 0, 1, 0, 150, 0, 4, 1]) + table('gBattleFactoryOpenLevelRentalRanges', [99, 1, 1, 0, 2, 0, 31, 0]) + table('gBattleFactoryOpenLevelTrainerSetRanges', [99, 0, 1, 0, 2, 0, 31, 0])
      + wide('gBattleHallMatronSetRanges', [1, 2, 3, 4, 5, 6, 7, 8]) + wide('gBattleHallGoldMatronSetRange', [9, 10]) + table('gBattleHallRankIVs', [8, 0, 0, 0]) + wide('gBattleHallRankSetRanges', [1, 2])
      + wide('gBattleHallCellTrainerClasses', [1, 2, 1, 2]) + wide('gBattleHallRankTrainerClasses', [1, 2, 1, 2, 1, 2, 1, 2]) + wide('gBattleHallTrainerClasses', [2, 1]) + wide('gBattleHallSetTypes', [0, 2, 10, 10])
      + ['Berries', 'Items'].flatMap((kind) => [0, 3, 6].map((rank) => wide(`gBattleArcade${kind}_Rank${rank}`, [3]))).join(''),
    'asm/battle_castle_data.s': ['Item', 'Berr'].map((kind) => (kind === 'Item' ? wide('gBattleCastleRentalItems', [3, 4, 200]) + wide('gBattleCastleRentalItemCosts', [5, 10, 1]) + wide('gBattleCastlePartyAppItemCounts', [1, 2, 3])
      : wide('gBattleCastleRentalBerries', [3]) + wide('gBattleCastleRentalBerryCosts', [2]) + wide('gBattleCastlePartyAppBerryCounts', [1, 1, 1]))).join(''),
    'asm/battle_arcade_game_board_data.s': table('gBattleArcadeEventColorThresholds', [3, 6, 9, 12]) + table('gBattleArcadeEventColorOdds', [10, 20, 30, 40]) + table('gBattleArcadeEventStreakFlags', [1, 2, 3, 4, 5, 6, 7, 0]) + table('gBattleArcadeEventRoundFlags', [1, 1]) + table('gBattleArcadeCursorDelays', [16, 0, 8, 0]),
    'src/frontier/frontier_trainers.c': 'static const x[] = {\n    { TRAINERCLASS_YOUNGSTER, SPRITE_GSMAMA },\n};\n',
    'src/frontier/frontier_link_lobby.c': `const u8 gBattleHallCellTypes[20] = { ${Array.from({ length: 17 }, (_, i) => `0x${i.toString(16)}`).join(', ')} };\n`,
    'src/scrcmd_battle_hall.c': 'static const x battleHallWinStreakBP[] = {\n    { 10, 1 },\n    { 30, 3 },\n};\n',
    'include/constants/sndseq.h': '#define SEQ_NADA 0\n#define SEQ_SE_DP_SELECT 1\n', 'include/constants/vars.h': '#define VAR_BATTLE_FACTORY 0x4143\n',
  };
};
