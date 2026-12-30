/** La gente, los carteles, los objetos y los disparadores de cada mapa (zone_event/*.json), como los espera el motor. */
import { statueEvents } from './athleticsScripts';
import { DAYCARE, daycareEvents } from './monScripts';
import { itemsByNumber } from './itemVars';
import type { Direction, MapEvent, NpcMovement } from '@pokejs/core';
import type { Frame } from './frame';
import { itemId } from './ids';
import type { ScriptRefs } from './refs';
import type { HeartGoldSource } from './source';
import { fruitName, pickedFlag, readTrees, treeScript, type ApricornTree } from './apricorns';

/** Alguien o algo del mapa. */
export interface ObjectEntry {
  readonly id: string;
  readonly spriteId: string;
  readonly movement: number;
  readonly type: number;
  readonly eventFlag: string;
  readonly scriptId: string | number;
  readonly facingDirection: number;
  readonly param0: number;
  readonly xRange: number;
  readonly yRange: number;
  readonly x: number;
  readonly z: number;
}
/** Un cartel (1), un sitio donde pulsar A (0) o un objeto escondido (2). */
interface SignEntry {
  readonly scriptId: string | number;
  readonly type: number;
  readonly x: number;
  readonly z: number;
  readonly dir: number;
}
/** Una zona que lanza un guion al pisarla. */
interface CoordEntry {
  readonly scriptId: string | number;
  readonly x: number;
  readonly z: number;
  readonly w: number;
  readonly h: number;
  readonly val: number | string;
  readonly var: string;
}
/** Una salida. */
export interface WarpEntry {
  readonly x: number;
  readonly z: number;
  readonly header: string;
  readonly anchor: number;
}
/** El fichero de eventos de un mapa. */
export interface EventFile {
  readonly bgs?: readonly SignEntry[];
  readonly objects?: readonly ObjectEntry[];
  readonly warps?: readonly WarpEntry[];
  readonly coords?: readonly CoordEntry[];
}

const FACING: readonly Direction[] = ['up', 'down', 'left', 'right'];

/** El número del primer árbol con fruto de un mapa: por encima de los de todos los demás. */
const FRUIT_ID = 200;

/** Los guiones comunes que en el motor ya existen, con el dibujo que les toca. */
const FIELD_SCRIPTS: Readonly<Record<string, { readonly script: string; readonly graphicsId: string }>> = {
  std_field_rock_smash: { script: 'EventScript_RockSmash', graphicsId: 'breakable_rock_frlg' },
  std_field_cut: { script: 'EventScript_CutTree', graphicsId: 'cuttable_tree_frlg' },
  std_field_strength: { script: 'EventScript_StrengthBoulder', graphicsId: 'pushable_boulder_frlg' },
};

/** Los números de movimiento del original que miran a unos lados u otros (6-13, src/map_object_movement.c). */
const LOOKS: Readonly<Record<number, readonly Direction[]>> = {
  2: ['down', 'up', 'left', 'right'], 6: ['up', 'left'], 7: ['up', 'right'], 8: ['down', 'left'], 9: ['down', 'right'],
  10: ['up', 'down', 'left'], 11: ['up', 'down', 'right'], 12: ['up', 'left', 'right'], 13: ['down', 'left', 'right'],
};

const OPPOSITE: Readonly<Record<Direction, Direction>> = { up: 'down', down: 'up', left: 'right', right: 'left' };

/** Cómo se mueve alguien: el número del original pasado al motor. Los que se quedan quietos no tienen movimiento. */
export const movementOf = (o: Pick<ObjectEntry, 'movement' | 'facingDirection' | 'xRange' | 'yRange'>): { readonly movement?: NpcMovement; readonly facing: Direction } => {
  const facing = FACING[o.facingDirection] ?? 'down';
  const n = o.movement;
  if (LOOKS[n]) return { facing, movement: { kind: 'look', directions: LOOKS[n] } };
  if (n >= 14 && n <= 17) return { facing: FACING[n - 14] ?? facing };
  // Los que recorren su zona dando vueltas (21-46, casi todos de una sola persona) pasean por ella.
  if (n === 3 || (n > 20 && n < 47)) return { facing, movement: { kind: 'wander', axes: 'both' } };
  if (n === 4) return { facing, movement: { kind: 'wander', axes: 'vertical' } };
  if (n === 5) return { facing, movement: { kind: 'wander', axes: 'horizontal' } };
  if (n === 18 || n === 19) return { facing, movement: { kind: 'rotate', clockwise: n === 19 } };
  if (n === 20) return { facing, movement: { kind: 'patrol', route: [facing, OPPOSITE[facing]] } };
  return { facing };
};

/** El mismo número, con el nombre que entiende la orden `setobjectmovementtype`. */
export const movementType = (n: number): string => {
  if (n >= 14 && n <= 17) return `MOVEMENT_TYPE_FACE_${(FACING[n - 14] ?? 'down').toUpperCase()}`;
  const wander: Readonly<Record<number, string>> = { 2: 'LOOK_AROUND', 3: 'WANDER_AROUND', 4: 'WANDER_UP_AND_DOWN', 5: 'WANDER_LEFT_AND_RIGHT', 18: 'ROTATE_COUNTERCLOCKWISE', 19: 'ROTATE_CLOCKWISE' };
  return `MOVEMENT_TYPE_${wander[n] ?? 'NONE'}`;
};

/** El dibujo de alguien: `SPRITE_GSRIVEL` → `gsrivel`; los Pokémon, `mon_marill`; los que elige un guion, `var_0`. */
export const graphicsOf = (sprite: string): string => {
  const slot = /^SPRITE_VAR_(\d+)$/.exec(sprite)?.[1];
  if (slot) return `var_${(Number(slot) - 1).toString(16)}`;
  return sprite.replace(/^SPRITE_/, '').toLowerCase().replace(/^follower_mon_static_/, 'mon_');
};

/** Los objetos del suelo y los escondidos, por el número de su guion común. */
export class Pickups {
  /** scr_seq_0141.s: un guion por objeto, que solo dice cuál y cuántos. */
  readonly balls: readonly { readonly item: string; readonly quantity: number }[];
  /** `sHiddenItemParam`, por el número de su bandera. */
  readonly hidden: ReadonlyMap<number, { readonly item: string; readonly quantity: number }>;

  /** Los árboles de Bonguris, por su número. */
  readonly trees: readonly ApricornTree[];

  constructor(source: HeartGoldSource, machines: ReadonlyMap<string, string>) {
    this.trees = readTrees(source);
    const scripts = source.text('files/fielddata/script/scr_seq/scr_seq_0141.s');
    // En los guiones, los objetos van por su número.
    const names = itemsByNumber(source);
    this.balls = [...scripts.matchAll(/SetVar VAR_SPECIAL_x8008, (\w+)\s+SetVar VAR_SPECIAL_x8009, (\d+)/g)].map((m) => ({ item: itemId(names.get(Number(m[1])) ?? m[1] ?? '', machines), quantity: Number(m[2]) }));
    const table = source.text('src/data/fieldmap/hidden_items.h');
    this.hidden = new Map([...table.matchAll(/\{\s*(ITEM_\w+),\s*(\d+),\s*\d+,\s*\d+,\s*(\d+)\s*\}/g)].map((m) => [Number(m[3]), { item: itemId(m[1] ?? '', machines), quantity: Number(m[2]) }]));
  }
}

/** Todos los eventos de un mapa, con sus casillas contadas desde `frame`. `constants`: los nombres propios del mapa (`event_*.h`). */
export const eventsOf = (file: EventFile, frame: Frame, refs: ScriptRefs, pickups: Pickups, warn: (message: string) => void, constants: ReadonlyMap<string, number> = new Map()): MapEvent[] => {
  const at = (e: { readonly x: number; readonly z: number }): { x: number; y: number } => ({ x: e.x - frame.x, y: e.z - frame.z });
  const out: MapEvent[] = [];
  // Van detrás de todos, para que se dibujen encima.
  const fruit: MapEvent[] = [];
  (file.objects ?? []).forEach((o, i) => {
    const ref = refs.resolve(o.scriptId);
    const base = {
      localId: i + 1, localIdName: o.id, at: at(o), graphicsId: graphicsOf(o.spriteId), scriptId: ref?.label ?? null,
      ...movementOf(o), ...(o.xRange > 0 || o.yRange > 0 ? { range: { x: Math.max(0, o.xRange), y: Math.max(0, o.yRange) } } : {}),
      ...(o.eventFlag !== 'FLAG_NOTHING' ? { hideFlag: o.eventFlag } : {}),
      // Los que solo están para hablar con lo que tienen debajo no se ven.
      ...(o.spriteId === 'SPRITE_STOP' ? { invisible: true } : {}),
    };
    if (ref?.kind === 'trainer') return void out.push({ kind: 'trainer', ...base, trainerId: ref.trainer, sightRange: o.type === 0 ? 0 : o.param0 });
    const tree = o.scriptId === 'std_apricorn_tree' ? pickups.trees[o.param0] : undefined;
    if (tree) {
      // El árbol vacío y, encima, el que tiene fruto, que se quita al cogerlo.
      const common = { ...base, scriptId: treeScript(o.param0) };
      out.push({ kind: 'npc', ...common });
      fruit.push({ kind: 'npc', ...common, localId: FRUIT_ID + fruit.length, localIdName: fruitName(o.param0), graphicsId: tree.graphicsId, hideFlag: pickedFlag(o.param0) });
      return;
    }
    const field = ref?.kind === 'common' ? FIELD_SCRIPTS[ref.name] : undefined;
    if (field) return void out.push({ kind: 'npc', ...base, graphicsId: field.graphicsId, scriptId: field.script });
    if (ref?.kind === 'common' && ref.bank === '0141') {
      const item = pickups.balls[ref.index];
      if (!item) return warn(`${o.id}: no se sabe qué objeto es (${o.scriptId})`);
      return void out.push({ kind: 'item_ball', ...base, graphicsId: 'item_ball', item: { id: item.item, quantity: item.quantity } });
    }
    out.push({ kind: o.spriteId === 'SPRITE_MONSTARBALL' ? 'item_ball' : 'npc', ...base });
  });
  out.push(...fruit);
  // En la sala de las estatuas del jugador, las de sus Pokémon campeones.
  if (file.objects?.some(({ spriteId }) => spriteId === 'SPRITE_STATUEHERO')) out.push(...statueEvents());
  // En la casa de la guardería, los que se han dejado.
  if (file.objects?.some(({ id }) => id === DAYCARE.keeper)) out.push(...daycareEvents());
  for (const b of file.bgs ?? []) {
    const ref = refs.resolve(b.scriptId);
    if (b.type === 2) {
      const found = ref?.kind === 'common' ? pickups.hidden.get(ref.index) : undefined;
      if (found) out.push({ kind: 'hidden_item', at: at(b), scriptId: 'EventScript_HiddenItemScript', item: `ITEM_${found.item.toUpperCase()}`, quantity: found.quantity, flag: `FLAG_${b.scriptId.toString().replace(/^std_/, '').toUpperCase()}` });
      else warn(`Objeto escondido sin datos: ${b.scriptId}`);
      continue;
    }
    if (ref) out.push({ kind: 'sign', at: at(b), scriptId: ref.label, facing: FACING[b.dir] ?? 'any' });
  }
  for (const c of file.coords ?? []) {
    const ref = refs.resolve(c.scriptId);
    if (!ref) continue;
    for (let dz = 0; dz < Math.max(1, c.h); dz++) for (let dx = 0; dx < Math.max(1, c.w); dx++) {
      out.push({ kind: 'coord_trigger', at: at({ x: c.x + dx, z: c.z + dz }), scriptId: ref.label, condition: { variable: c.var, value: constants.get(String(c.val)) ?? Number(c.val) } });
    }
  }
  return out;
};
