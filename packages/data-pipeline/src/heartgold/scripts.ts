/** Todos los guiones del juego: los de HeartGold traducidos y, de la base (Rojo Fuego), los comunes que usan el motor y ellos. */
import { dexRatings } from './ratings';
import { itemsByNumber, nameItems } from './itemVars';
import type { ScriptCommand } from '@pokejs/core';
import type { Pickups } from './events';
import { RIDE_SCRIPT, itemId, moveId, speciesId } from './ids';
import type { MapHeader } from './headers';
import { fitText, type Messages } from './messages';
import { bankNumber, scriptLabel, textLabel, type ScriptRefs } from './refs';
import { readBanks, readMapHeaders, type RawBank } from './scriptSource';
import type { HeartGoldSource } from './source';
import { translateBank, variableName, type Label, type Origin } from './translate';
import { readContestants } from './bugContest';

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
  /** Los contactos del teléfono, por su número, y sus guiones. */
  readonly contacts?: readonly string[];
  readonly phone?: RawBank;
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
  // Los objetos, las especies y los movimientos, todos: el motor también los pone en variables por su cuenta (lo que compra mamá o lo que se captura en el concurso, o un movimiento de los aliados de la Torre).
  for (const [name, n] of own) if (/^(ITEM|SPECIES|MOVE)_/.test(name) && !(name in out)) out[name] = n;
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
  const contestants = readContestants(source);
  const translate = (bank: RawBank, textBank: string, origin: Origin, place?: string): void => {
    const named = [...eventConstants(source, bank.code)];
    const people = new Map(named.filter(([name]) => name.startsWith('obj_')).map(([name, n]) => [name, n + 1] as const));
    const done = translateBank({ ...bank, blocks: nameItems(bank.blocks, items) }, {
      refs, messages: textBank, origin, ...(place ? { place } : {}), people, missing, ratings, contestants, ...(options.contacts ? { contacts: options.contacts } : {}), constants: new Map(named.filter(([name]) => /^[A-Z]/.test(name))),
      item: (c) => itemId(c, machines), itemName: (n) => items.get(n), species: speciesId, move: moveId,
      // Casi siempre por su nombre; el tren, por su número.
      map: (constant) => byConstant.get(constant) ?? maps.find((m) => String(m.header.number) === constant) ?? null,
      message: (b, i) => fitText(messages.bank(b)[i] ?? '', glyphs).replace(/\\[nlp]/g, ' '),
    });
    Object.assign(labels, done.labels);
    Object.assign(multichoices, done.multichoices);
  };
  for (const map of maps) {
    const bank = banks.get(bankNumber(map.header.fields['scriptsBank'] ?? ''));
    if (bank) translate(bank, bankNumber(map.header.fields['msgBank'] ?? ''), map.origin, map.name);
  }
  for (const common of refs.banks) {
    const bank = banks.get(common.scripts);
    if (bank && !labels[scriptLabel(bank.code, 0)]) translate(bank, common.messages, { x: 0, z: 0 });
  }
  // Las llamadas del Pokégear.
  if (options.phone) translate(options.phone, '0271', { x: 0, z: 0 });
  // Los objetos del suelo: el motor tiene su propia orden.
  pickups.balls.forEach(({ item, quantity }, i) => {
    labels[scriptLabel('0141', i)] = { kind: 'script', commands: [{ op: 'finditem', args: [`ITEM_${item.toUpperCase()}`, quantity] }, { op: 'end', args: [] }] as ScriptCommand[] };
  });
  // Los botones de las plataformas.
  labels[RIDE_SCRIPT] = { kind: 'script', commands: [{ op: 'lockall', args: [] }, { op: 'special', args: ['RideMachine'] }, { op: 'releaseall', args: [] }, { op: 'end', args: [] }] as ScriptCommand[] };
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
    return [[map.name, {
      onTransition: label(h.onTransition), onLoad: label(h.onLoad), onResume: label(h.onResume),
      onFrame: h.onFrame.flatMap((f) => (label(f.script) ? [{ variable: variableName(f.variable), value: Number(f.value), script: label(f.script) ?? '' }] : [])), onWarpInto: [],
    }]];
  }));

  // De la base, solo lo que se usa: lo que piden el motor y la configuración, y lo que llaman los propios.
  const all = { ...base.labels, ...labels };
  const wanted = reachableLabels(all, [...options.roots, ...Object.values(base.stdScripts), ...Object.keys(labels)]);
  const kept = Object.fromEntries([...wanted].sort().map((name) => [name, all[name] as AnyLabel]));
  return { variants: base.variants, labels: kept, mapScripts, multichoices, constants: constantsOf(options, kept, sprites), stdScripts: base.stdScripts, textGroups: base.textGroups };
};
