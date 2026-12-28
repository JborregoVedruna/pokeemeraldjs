/** Todos los guiones del juego: los de HeartGold traducidos y, de la base (Rojo Fuego), los comunes que usan el motor y ellos. */
import { dexRatings } from './ratings';
import { itemsByNumber, nameItems } from './itemVars';
import type { ScriptCommand } from '@pokejs/core';
import type { Pickups } from './events';
import { itemId, moveId, speciesId } from './ids';
import type { MapHeader } from './headers';
import { fitText, type Messages } from './messages';
import { bankNumber, scriptLabel, textLabel, type ScriptRefs } from './refs';
import { readBanks, readMapHeaders, type RawBank } from './scriptSource';
import type { HeartGoldSource } from './source';
import { translateBank, variableName, type Label, type Origin } from './translate';

/** Una marca de scripts.json. */
export type AnyLabel = Label | { readonly kind: 'text'; readonly text: string };

/** Lo que hace un mapa al entrar, como lo lee el motor. */
export interface MapScripts {
  readonly onTransition: string | null;
  readonly onLoad: string | null;
  readonly onResume: string | null;
  readonly onFrame: readonly { readonly variable: string; readonly value: number; readonly script: string }[];
  readonly onWarpInto: readonly never[];
}

/** El fichero de guiones de un juego. */
export interface ScriptFile {
  readonly variants: readonly unknown[];
  readonly labels: Readonly<Record<string, AnyLabel>>;
  readonly mapScripts: Readonly<Record<string, MapScripts>>;
  readonly multichoices: Readonly<Record<string, readonly string[]>>;
  readonly constants: Readonly<Record<string, number>>;
  readonly stdScripts: Readonly<Record<string, string>>;
  readonly textGroups: unknown;
}

/** Un mapa: su nombre, su cabecera y su esquina. */
export interface ScriptMap {
  readonly name: string;
  readonly header: MapHeader;
  readonly origin: Origin;
  /** Dónde está cada persona, por su nombre. */
  readonly places: ReadonlyMap<string, { readonly x: number; readonly y: number }>;
}

export interface ScriptOptions {
  readonly source: HeartGoldSource;
  readonly refs: ScriptRefs;
  readonly messages: Messages;
  readonly machines: ReadonlyMap<string, string>;
  readonly pickups: Pickups;
  readonly maps: readonly ScriptMap[];
  /** Los del juego del que se cogen los guiones comunes. */
  readonly base: ScriptFile;
  /** Los guiones comunes que piden la configuración del juego o el motor. */
  readonly roots: readonly string[];
  /** Los guiones propios (entrenadores, tiendas…), que pasan por delante de los traducidos. */
  readonly own: Readonly<Record<string, AnyLabel>>;
  readonly glyphs: ReadonlyMap<string, number>;
  /** Cada orden que no se ha sabido traducir. */
  readonly missing: (op: string) => void;
}

/** Todas las marcas a las que se llega desde `roots`. */
export const reachableLabels = (labels: Readonly<Record<string, AnyLabel>>, roots: Iterable<string>): Set<string> => {
  const seen = new Set<string>();
  const queue = [...roots];
  for (let name = queue.pop(); name !== undefined; name = queue.pop()) {
    const label = labels[name];
    if (!label || seen.has(name)) continue;
    seen.add(name);
    if (label.kind === 'script') for (const c of label.commands) for (const arg of c.args) if (typeof arg === 'string' && arg in labels) queue.push(arg);
  }
  return seen;
};

/** El número de cada nombre que sale en los guiones: el de la base si lo tiene y, si no, el de HeartGold muy por encima, para que no choquen. */
const HIGH = 10000;

/** Las constantes que usan los guiones, con su número en el motor. */
const constantsOf = ({ source, machines, base }: ScriptOptions, labels: Readonly<Record<string, AnyLabel>>, sprites: ReadonlyMap<string, number>): Record<string, number> => {
  const own = new Map<string, number>(sprites);
  for (const [name, n] of source.constants('include/constants/items.h')) if (name.startsWith('ITEM_')) own.set(`ITEM_${itemId(name, machines).toUpperCase()}`, HIGH + n);
  for (const [name, n] of source.constants('include/constants/species.h')) if (name.startsWith('SPECIES_')) own.set(`SPECIES_${speciesId(name).toUpperCase()}`, n);
  for (const [name, n] of source.constants('include/constants/moves.h')) if (name.startsWith('MOVE_')) own.set(`MOVE_${moveId(name).toUpperCase()}`, n);
  const out: Record<string, number> = { ...base.constants };
  for (const label of Object.values(labels)) {
    if (label.kind !== 'script') continue;
    for (const c of label.commands) for (const arg of c.args) if (typeof arg === 'string' && !(arg in out) && own.has(arg)) out[arg] = own.get(arg) ?? 0;
  }
  return out;
};

/** Los nombres de las personas y los números con nombre de los guiones de un mapa. */
export const eventConstants = (source: HeartGoldSource, code: string): ReadonlyMap<string, number> => {
  const path = `files/fielddata/script/scr_seq/event_${code}.h`;
  return source.exists(path) ? source.constants(path) : new Map();
};

/** El fichero de guiones de HeartGold. `sprites`: el número de cada dibujo, para las variables que eligen uno. */
export const buildScripts = (options: ScriptOptions, sprites: ReadonlyMap<string, number>): ScriptFile => {
  const { source, refs, messages, machines, pickups, maps, base, own, glyphs, missing } = options;
  const banks = readBanks(source);
  const byConstant = new Map(maps.map((m) => [m.header.constant, m]));
  const labels: Record<string, AnyLabel> = {};
  const multichoices: Record<string, readonly string[]> = { ...base.multichoices };
  const items = itemsByNumber(source);
  const ratings = dexRatings(source);
  const translate = (bank: RawBank, textBank: string, origin: Origin, places: ScriptMap['places'] = new Map()): readonly ScriptCommand[] => {
    const named = [...eventConstants(source, bank.code)];
    const people = new Map(named.filter(([name]) => name.startsWith('obj_')).map(([name, n]) => [name, n + 1] as const));
    const done = translateBank({ ...bank, blocks: nameItems(bank.blocks, items) }, {
      refs, messages: textBank, origin, people, places, missing, ratings, constants: new Map(named.filter(([name]) => /^[A-Z]/.test(name))),
      item: (c) => itemId(c, machines), species: speciesId, move: moveId,
      map: (constant) => byConstant.get(constant) ?? null,
      message: (b, i) => fitText(messages.bank(b)[i] ?? '', glyphs).replace(/\\[nlp]/g, ' '),
    });
    Object.assign(labels, done.labels);
    Object.assign(multichoices, done.multichoices);
    return done.onEnter;
  };
  const onEnter = new Map<string, readonly ScriptCommand[]>();
  for (const map of maps) {
    const bank = banks.get(bankNumber(map.header.fields['scriptsBank'] ?? ''));
    if (bank) onEnter.set(map.name, translate(bank, bankNumber(map.header.fields['msgBank'] ?? ''), map.origin, map.places));
  }
  for (const common of refs.banks) {
    const bank = banks.get(common.scripts);
    if (bank && !labels[scriptLabel(bank.code, 0)]) translate(bank, common.messages, { x: 0, z: 0 });
  }
  // Los objetos del suelo: el motor tiene su propia orden.
  pickups.balls.forEach(({ item, quantity }, i) => {
    labels[scriptLabel('0141', i)] = { kind: 'script', commands: [{ op: 'finditem', args: [`ITEM_${item.toUpperCase()}`, quantity] }, { op: 'end', args: [] }] as ScriptCommand[] };
  });
  Object.assign(labels, own);

  // Los textos que se citan.
  for (const label of Object.values(labels)) {
    if (label.kind !== 'script') continue;
    for (const c of label.commands) for (const arg of c.args) {
      const m = typeof arg === 'string' ? /^Text_(\d{4})_(\d+)$/.exec(arg) : null;
      if (m && !labels[m[0]]) labels[textLabel(m[1] ?? '', Number(m[2]))] = { kind: 'text', text: fitText(messages.bank(m[1] ?? '')[Number(m[2])] ?? '', glyphs) };
    }
  }

  const headers = readMapHeaders(source);
  const label = (script: string | null): string | null => (script === null ? null : (refs.resolve(script)?.label ?? null));
  const mapScripts = Object.fromEntries(maps.flatMap((map) => {
    const h = headers.get(bankNumber(map.header.fields['scriptHeaderBank'] ?? ''));
    if (!h) return [];
    const enter = onEnter.get(map.name) ?? [];
    const transition = label(h.onTransition);
    const first = `Script_Enter_${map.name}`;
    if (enter.length > 0) labels[first] = { kind: 'script', commands: [...enter, { op: transition ? 'goto' : 'end', args: transition ? [transition] : [] } as ScriptCommand] };
    return [[map.name, {
      onTransition: enter.length > 0 ? first : transition, onLoad: label(h.onLoad), onResume: label(h.onResume),
      onFrame: h.onFrame.flatMap((f) => (label(f.script) ? [{ variable: variableName(f.variable), value: Number(f.value), script: label(f.script) ?? '' }] : [])), onWarpInto: [],
    }]];
  }));

  // De la base, solo lo que se usa: lo que piden el motor y la configuración, y lo que llaman los propios.
  const all = { ...base.labels, ...labels };
  const wanted = reachableLabels(all, [...options.roots, ...Object.values(base.stdScripts), ...Object.keys(labels)]);
  const kept = Object.fromEntries([...wanted].sort().map((name) => [name, all[name] as AnyLabel]));
  return { variants: base.variants, labels: kept, mapScripts, multichoices, constants: constantsOf(options, kept, sprites), stdScripts: base.stdScripts, textGroups: base.textGroups };
};
