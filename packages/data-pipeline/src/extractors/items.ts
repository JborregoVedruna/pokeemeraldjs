import { changedDescriptions } from '../lib/descriptions';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ItemId, type Item, type ItemEffect, type ItemUsageContext, type Pocket } from '@pokejs/core';
import { designatedEntries, parseFields, stringLiterals } from '../lib/c/structs';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { writeBinary, writeJson } from '../lib/io';
import { loadPalette, spriteRgba } from '../lib/gbaGraphics';
import { encodeRgba } from '../lib/png';
import { exportedMachines } from '../lib/machines';
import { constToId, isNoneConstant } from '../lib/names';

/**
 * Objetos jugables en esta fase. Nombre, precio, bolsillo y descripción salen de
 * src/data/items.h; el efecto se modela en el dominio (las tablas gItemEffect_* son bytecode).
 */
const EFFECTS: Readonly<Record<string, { effect: ItemEffect; usage: ItemUsageContext }>> = {
  ITEM_POKE_BALL: { effect: { kind: 'poke_ball', catchMultiplier: 1 }, usage: 'battle' },
  ITEM_GREAT_BALL: { effect: { kind: 'poke_ball', catchMultiplier: 1.5 }, usage: 'battle' },
  ITEM_ULTRA_BALL: { effect: { kind: 'poke_ball', catchMultiplier: 2 }, usage: 'battle' },
  ITEM_MASTER_BALL: { effect: { kind: 'poke_ball', catchMultiplier: 255 }, usage: 'battle' },
  // Zona Safari: B_SAFARI_BALL_MODIFIER = GEN_LATEST (×1; ×1,5 hasta la 7ª generación). Solo se lanza en su combate.
  ITEM_SAFARI_BALL: { effect: { kind: 'poke_ball', catchMultiplier: 1 }, usage: 'none' },
  // Bayas que se pueden usar desde la MOCHILA (los efectos al llevarlas equipadas en combate son aparte).
  ITEM_ORAN_BERRY: { effect: { kind: 'heal_hp', amount: 10 }, usage: 'both' },
  ITEM_CHERI_BERRY: { effect: { kind: 'cure_status', statuses: ['paralysis'] }, usage: 'both' },
  ITEM_CHESTO_BERRY: { effect: { kind: 'cure_status', statuses: ['sleep'] }, usage: 'both' },
  ITEM_PECHA_BERRY: { effect: { kind: 'cure_status', statuses: ['poison', 'toxic'] }, usage: 'both' },
  ITEM_RAWST_BERRY: { effect: { kind: 'cure_status', statuses: ['burn'] }, usage: 'both' },
  ITEM_ASPEAR_BERRY: { effect: { kind: 'cure_status', statuses: ['freeze', 'frostbite'] }, usage: 'both' },
  ITEM_LUM_BERRY: { effect: { kind: 'cure_status', statuses: 'all' }, usage: 'both' },
  // Los de Kanto que expansion no hace (su fieldUseFunc es ItemUseOutOfBattle_CannotUse); el Saco Bayas, también en combate.
  ITEM_FAME_CHECKER: { effect: { kind: 'dossier' }, usage: 'field' },
  ITEM_TEACHY_TV: { effect: { kind: 'lessons' }, usage: 'field' },
  ITEM_TM_CASE: { effect: { kind: 'case', pocket: 'tm_hm' }, usage: 'field' },
  ITEM_BERRY_POUCH: { effect: { kind: 'case', pocket: 'berries' }, usage: 'both' },
  // Regalo de las tiendas al comprar 10 Balls.
  ITEM_PREMIER_BALL: { effect: { kind: 'poke_ball', catchMultiplier: 1 }, usage: 'battle' },
  ITEM_POTION: { effect: { kind: 'heal_hp', amount: 20 }, usage: 'both' },
  ITEM_SUPER_POTION: { effect: { kind: 'heal_hp', amount: 60 }, usage: 'both' },
  ITEM_HYPER_POTION: { effect: { kind: 'heal_hp', amount: 120 }, usage: 'both' },
  ITEM_MAX_POTION: { effect: { kind: 'heal_hp', amount: 'full' }, usage: 'both' },
  ITEM_ANTIDOTE: { effect: { kind: 'cure_status', statuses: ['poison', 'toxic'] }, usage: 'both' },
  ITEM_PARALYZE_HEAL: { effect: { kind: 'cure_status', statuses: ['paralysis'] }, usage: 'both' },
  ITEM_AWAKENING: { effect: { kind: 'cure_status', statuses: ['sleep'] }, usage: 'both' },
  ITEM_BURN_HEAL: { effect: { kind: 'cure_status', statuses: ['burn'] }, usage: 'both' },
  ITEM_ICE_HEAL: { effect: { kind: 'cure_status', statuses: ['freeze', 'frostbite'] }, usage: 'both' },
  ITEM_FULL_HEAL: { effect: { kind: 'cure_status', statuses: 'all' }, usage: 'both' },
  ITEM_REVIVE: { effect: { kind: 'revive', hpFraction: 0.5 }, usage: 'both' },
  ITEM_MAX_REVIVE: { effect: { kind: 'revive', hpFraction: 1 }, usage: 'both' },
  ITEM_REPEL: { effect: { kind: 'repel', steps: 100 }, usage: 'field' },
  ITEM_SUPER_REPEL: { effect: { kind: 'repel', steps: 200 }, usage: 'field' },
  ITEM_MAX_REPEL: { effect: { kind: 'repel', steps: 250 }, usage: 'field' },
  ITEM_ESCAPE_ROPE: { effect: { kind: 'escape' }, usage: 'field' },
};

/**
 * holdEffectParam y secondaryId del objeto al llevarlo: el número (porcentaje, fracción…), el tipo (TYPE_*: los
 * objetos que potencian un tipo y las bayas que lo resisten) y el sabor (FLAVOR_*: las bayas que confunden).
 */
const holdDetails = (param: string | undefined, secondary: string | undefined, number: (v: string) => number): Partial<Item> => {
  const out: { holdParam?: number; holdType?: string; holdFlavor?: string } = {};
  for (const raw of [param, secondary]) {
    const v = raw?.trim();
    if (!v) continue;
    if (/^TYPE_[A-Z]+$/.test(v) && v !== 'TYPE_NONE') out.holdType = v.slice(5).toLowerCase();
    else if (/^FLAVOR_[A-Z]+$/.test(v)) out.holdFlavor = v.slice(7).toLowerCase();
    else if (raw === param) {
      const n = number(v);
      if (Number.isFinite(n) && n !== 0) out.holdParam = n;
    }
  }
  return out as Partial<Item>;
};

const STATS: Readonly<Record<string, NonNullable<Item['holdStat']>>> = {
  STAT_HP: 'hp', STAT_ATK: 'attack', STAT_DEF: 'defense', STAT_SPEED: 'speed', STAT_SPATK: 'spAttack', STAT_SPDEF: 'spDefense',
};

const POCKETS: Readonly<Record<string, Pocket>> = {
  POCKET_ITEMS: 'items',
  POCKET_POKE_BALLS: 'poke_balls',
  POCKET_TM_HM: 'tm_hm',
  POCKET_BERRIES: 'berries',
  POCKET_KEY_ITEMS: 'key_items',
};

const VITAMINS: Readonly<Record<string, 'hp' | 'attack' | 'defense' | 'speed' | 'spAttack' | 'spDefense'>> = {
  gItemEffect_HPUp: 'hp', gItemEffect_Protein: 'attack', gItemEffect_Iron: 'defense',
  gItemEffect_Calcium: 'spAttack', gItemEffect_Zinc: 'spDefense', gItemEffect_Carbos: 'speed',
};

/** Objetos que se usan en el equipo según su fieldUseFunc / effect (piedras, Caramelo Raro, vitaminas, Más PP). */
const fieldUseEffect = (body: string, source: ExtractContext['source'], tables?: Map<string, Map<number, string>>): { effect: ItemEffect; usage: 'field' | 'both' } | undefined => {
  const use = /\.fieldUseFunc\s*=\s*(\w+)/.exec(body)?.[1];
  const effect = /\.effect\s*=\s*(\w+)/.exec(body)?.[1] ?? '';
  if (use === 'ItemUseOutOfBattle_EvolutionStone') return { effect: { kind: 'evolution' }, usage: 'field' };
  // Objetos que cambian la forma (Meteorito…); la forma de destino está en Species.formChanges.
  if (use === 'ItemUseOutOfBattle_FormChange' || use === 'ItemUseOutOfBattle_FormChange_ConsumedOnUse') return { effect: { kind: 'form_change' }, usage: 'field' };
  if (use === 'ItemUseOutOfBattle_Fusion') return { effect: { kind: 'fusion' }, usage: 'field' };
  if (use === 'ItemUseOutOfBattle_RotomCatalog' || use === 'ItemUseOutOfBattle_ZygardeCube') return { effect: { kind: 'form_menu' }, usage: 'field' };
  // Caramelos Exp.: holdEffectParam es el índice (desde 1) en sExpCandyExperienceTable.
  if (use === 'ItemUseOutOfBattle_RareCandy') {
    const param = /\.holdEffectParam\s*=\s*(\w+)/.exec(body)?.[1] ?? '';
    const index = Number(new RegExp(`#define ${param}\\s+(\\d+)`).exec(source.read('include/constants/items.h'))?.[1] ?? 0);
    const amounts = [...(/sExpCandyExperienceTable\[\]\s*=\s*\{([\s\S]*?)\};/.exec(source.read('src/pokemon.c'))?.[1] ?? '').matchAll(/=\s*(\d+)/g)].map((m) => Number(m[1]));
    if (amounts[index - 1]) return { effect: { kind: 'exp_candy', amount: amounts[index - 1]! }, usage: 'field' };
  }
  if (use === 'ItemUseOutOfBattle_RareCandy' && effect === 'gItemEffect_RareCandy') return { effect: { kind: 'level_up' }, usage: 'field' };
  if (use === 'ItemUseOutOfBattle_PokeFlute') return { effect: { kind: 'poke_flute' }, usage: 'both' };
  if (use === 'ItemUseOutOfBattle_Mint') return { effect: { kind: 'mint', nature: constToId(/\.secondaryId\s*=\s*(\w+)/.exec(body)?.[1] ?? '', 'NATURE_') }, usage: 'field' };
  if (use === 'ItemUseOutOfBattle_AbilityCapsule') return { effect: { kind: 'ability', with: 'capsule' }, usage: 'field' };
  if (use === 'ItemUseOutOfBattle_AbilityPatch') return { effect: { kind: 'ability', with: 'patch' }, usage: 'field' };
  if (use === 'ItemUseOutOfBattle_DynamaxCandy') return { effect: { kind: 'dynamax_candy' }, usage: 'field' };
  if (use === 'ItemUseOutOfBattle_ResetEVs') return { effect: { kind: 'ev_reset' }, usage: 'field' };
  if (use === 'ItemUseOutOfBattle_Honey') return { effect: { kind: 'honey' }, usage: 'field' };
  if (use === 'ItemUseOutOfBattle_Lure') return { effect: { kind: 'lure', steps: source.number(/\.holdEffectParam\s*=\s*(\w+)/.exec(body)?.[1] ?? '0') }, usage: 'field' };
  if (use === 'ItemUseOutOfBattle_TownMap') return { effect: { kind: 'field_script', script: 'townMap' }, usage: 'field' };
  if (use === 'ItemUseOutOfBattle_PokemonBoxLink') return { effect: { kind: 'field_script', script: 'boxLink' }, usage: 'field' };
  if (use === 'ItemUseOutOfBattle_PPUp') return { effect: { kind: 'pp_up', max: effect === 'gItemEffect_PPMax' }, usage: 'field' };
  // Cañas: la caña la dice secondaryId (OLD_ROD, GOOD_ROD, SUPER_ROD).
  if (use === 'ItemUseOutOfBattle_Rod') {
    const rod = ({ OLD_ROD: 'old', GOOD_ROD: 'good', SUPER_ROD: 'super' } as const)[/\.secondaryId\s*=\s*(\w+)/.exec(body)?.[1] ?? ''];
    if (rod) return { effect: { kind: 'fishing', rod }, usage: 'field' };
  }
  if (use === 'ItemUseOutOfBattle_Itemfinder') return { effect: { kind: 'itemfinder' }, usage: 'field' };
  if (use === 'ItemUseOutOfBattle_BlackWhiteFlute') return { effect: { kind: 'encounter_flute', rate: /ITEM_NAME\("White/.test(body) ? 'up' : 'down' }, usage: 'field' };
  if (use === 'ItemUseOutOfBattle_CoinCase') return { effect: { kind: 'counter', of: 'coins' }, usage: 'field' };
  if (use === 'ItemUseOutOfBattle_PowderJar') return { effect: { kind: 'counter', of: 'berry_powder' }, usage: 'field' };
  if (use === 'ItemUseOutOfBattle_ReduceEV') {
    // El índice 4 lleva los EV de PS y Ataque; el 5, los demás; del 7 al 9, la amistad (EV_BERRY_FRIENDSHIP_CHANGE).
    const table = tables?.get(effect);
    const bits = `${table?.get(4) ?? ''} ${table?.get(5) ?? ''}`;
    const reduced = ([['HP', 'hp'], ['ATK', 'attack'], ['DEF', 'defense'], ['SPEED', 'speed'], ['SPATK', 'spAttack'], ['SPDEF', 'spDefense']] as const).find(([c]) => new RegExp(`ITEM[45]_EV_${c}\\b`).test(bits))?.[1];
    const amount = Math.abs(source.number((table?.get(6) ?? '-10').replace('ITEM6_SUBTRACT_EV', '-10')));
    const friendship = [7, 8, 9].map((i) => Number(table?.get(i) ?? [10, 5, 2][i - 7])) as [number, number, number];
    if (reduced) return { effect: { kind: 'ev_reduce', stat: reduced, amount, friendship }, usage: 'field' };
  }
  if (use === 'ItemUseOutOfBattle_PokeblockCase') return { effect: { kind: 'pokeblock_case' }, usage: 'field' };
  if (use === 'ItemUseOutOfBattle_Bike') {
    const bike = ({ MACH_BIKE: 'mach', ACRO_BIKE: 'acro', STANDARD_BIKE: 'mach' } as const)[/\.secondaryId\s*=\s*(\w+)/.exec(body)?.[1] ?? ''];
    if (bike) return { effect: { kind: 'bike', bike }, usage: 'field' };
  }
  const stat = VITAMINS[effect];
  // EV_ITEM_RAISE_LIMIT (pokemon.h): hasta 100 o hasta el máximo por estadística según I_VITAMIN_EV_CAP.
  // Plumas (+1 y su propia amistad) y mochis (+10, sin tocarla).
  const small = /^gItemEffect_(Hp|Atk|Def|Speed|Spatk|Spdef)(Feather|Mochi)$/.exec(effect);
  if (small) {
    const table = tables?.get(effect);
    const which = ({ Hp: 'hp', Atk: 'attack', Def: 'defense', Speed: 'speed', Spatk: 'spAttack', Spdef: 'spDefense' } as const)[small[1] as 'Hp'];
    const feather = small[2] === 'Feather';
    return {
      effect: { kind: 'ev_boost', stat: which, amount: table?.get(6)?.includes('ONE') ? 1 : 10, limit: source.number('EV_ITEM_RAISE_LIMIT'), friendship: feather ? [3, 2, 1] : null },
      usage: 'field',
    };
  }
  if (stat) return { effect: { kind: 'ev_boost', stat, amount: 10, limit: source.number('EV_ITEM_RAISE_LIMIT') }, usage: 'field' };
  return undefined;
};

/** Campos de cada gItemEffect_X de item_effects.h: índice -> expresión. */
const itemEffectTables = (text: string): Map<string, Map<number, string>> => {
  const out = new Map<string, Map<number, string>>();
  for (const m of text.matchAll(/const u8 (gItemEffect_\w+)\[[^\]]*\]\s*=\s*\{([\s\S]*?)\};/g)) {
    const fields = new Map<number, string>();
    for (const f of (m[2] ?? '').matchAll(/\[(\d+)\]\s*=\s*([^,\n]+?)\s*,?\s*(?:\/\/.*)?$/gm)) fields.set(Number(f[1]), (f[2] ?? '').trim());
    out.set(m[1] ?? '', fields);
  }
  return out;
};

const STATUS_BITS: Readonly<Record<string, readonly string[]>> = {
  ITEM3_PARALYSIS: ['paralysis'], ITEM3_FREEZE: ['freeze', 'frostbite'], ITEM3_BURN: ['burn'], ITEM3_POISON: ['poison', 'toxic'], ITEM3_SLEEP: ['sleep'],
};
const X_STATS: Readonly<Record<string, string>> = {
  ITEM1_X_ATTACK: 'attack', ITEM1_X_DEFENSE: 'defense', ITEM1_X_SPEED: 'speed', ITEM1_X_SPATK: 'spAttack', ITEM1_X_SPDEF: 'spDefense', ITEM1_X_ACCURACY: 'accuracy',
};

/**
 * Medicinas y objetos de combate a partir de su gItemEffect y su battleUsage: pociones y bebidas (con la amistad
 * que quitan las hierbas), curas de estado, Restaurar Todo, revivir (y Ceniza Sagrada), Éter/Elixir, objetos X,
 * Directo, Protección X y Muñeco Poké. Devuelve también dónde se pueden usar.
 */
const medicineEffect = (body: string, tables: Map<string, Map<number, string>>, num: (v: string) => number): { effect: ItemEffect; usage: 'field' | 'battle' | 'both' } | undefined => {
  const battleUsage = /\.battleUsage\s*=\s*(\w+)/.exec(body)?.[1] ?? '';
  const use = /\.fieldUseFunc\s*=\s*(\w+)/.exec(body)?.[1] ?? '';
  const field = ['ItemUseOutOfBattle_Medicine', 'ItemUseOutOfBattle_PPRecovery', 'ItemUseOutOfBattle_SacredAsh'].includes(use);
  const battle = battleUsage !== '' && battleUsage !== 'EFFECT_ITEM_THROW_BALL' && battleUsage !== 'EFFECT_ITEM_USE_POKE_FLUTE';
  if (!field && !battle) return undefined;
  const usage = field && battle ? 'both' : field ? 'field' : 'battle';
  if (battleUsage === 'EFFECT_ITEM_ESCAPE') return { effect: { kind: 'battle_escape' }, usage };
  const name = /\.effect\s*=\s*(gItemEffect_\w+)/.exec(body)?.[1] ?? '';
  const t = tables.get(name);
  if (!t) return undefined;
  const at = (i: number): string => t.get(i) ?? '';
  const bits = (i: number): string[] => at(i).split('|').map((x) => x.trim()).filter(Boolean);
  const x = X_STATS[at(1)];
  if (x) return { effect: { kind: 'stat_boost', stat: x as never, stages: 2 }, usage };
  if (at(0).includes('1 << 5') || at(0).includes('DIRE_HIT')) return { effect: { kind: 'dire_hit' }, usage };
  const i3 = bits(3);
  // Flautas Amarilla y Roja: solo quitan la confusión o el enamoramiento.
  if (at(3).trim() === 'ITEM3_CONFUSION') return { effect: { kind: 'cure_volatile', what: 'confusion' }, usage };
  if (at(0).includes('ITEM0_INFATUATION')) return { effect: { kind: 'cure_volatile', what: 'infatuation' }, usage };
  if (i3.includes('ITEM3_GUARD_SPEC')) return { effect: { kind: 'guard_spec' }, usage };
  const i4 = bits(4);
  const i5 = bits(5);
  const statuses = i3.includes('ITEM3_STATUS_ALL') ? 'all' : [...new Set(i3.flatMap((b) => STATUS_BITS[b] ?? []))];
  const hasStatus = statuses === 'all' || statuses.length > 0;
  const amountIndex = 6;
  const friendshipStart = i4.some((b) => b === 'ITEM4_HEAL_HP' || b === 'ITEM4_HEAL_PP' || b === 'ITEM4_REVIVE') ? 7 : 6;
  const friendship = i5.some((b) => b.includes('FRIENDSHIP')) ? ([0, 1, 2].map((k) => num(at(friendshipStart + k) || '0')) as [number, number, number]) : undefined;
  const extra = friendship ? { friendship } : {};
  const raw = at(amountIndex);
  const fraction = raw === 'ITEM6_HEAL_HP_FULL' ? 1 : raw === 'ITEM6_HEAL_HP_HALF' ? 0.5 : raw === 'ITEM6_HEAL_HP_QUARTER' ? 0.25 : null;
  if (i4.includes('ITEM4_REVIVE')) return { effect: { kind: 'revive', hpFraction: fraction ?? 0.5, ...(at(0).includes('SACRED_ASH') ? { all: true } : {}), ...extra }, usage };
  if (i4.includes('ITEM4_HEAL_PP')) {
    const amount = raw === 'ITEM6_HEAL_PP_FULL' ? 'full' : num(raw || '10');
    return { effect: { kind: 'restore_pp', amount, allMoves: !i4.includes('ITEM4_HEAL_PP_ONE') }, usage };
  }
  if (i4.includes('ITEM4_HEAL_HP')) {
    const amount = fraction === 1 ? 'full' : fraction !== null ? 0 : num(raw || '0');
    return {
      effect: { kind: 'heal_hp', amount, ...(fraction !== null && fraction < 1 ? { fraction } : {}), ...(hasStatus ? { cure: statuses } : {}), ...extra } as ItemEffect,
      usage,
    };
  }
  if (hasStatus) return { effect: { kind: 'cure_status', statuses, ...extra } as ItemEffect, usage };
  return undefined;
};

/** gItemsInfo (src/data/items.h) -> items.json */
export const itemsExtractor: Extractor = {
  name: 'items',
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const { source } = ctx;
    const { text, defines: resolved } = source.readWithDefines('src/data/items.h');
    // MT y MO: enseñan su movimiento; las MO no se gastan (importance = 1, I_REUSABLE_TMS = FALSE).
    const machines = exportedMachines(source.root);
    const tms = [...machines.keys()].filter((k) => k.startsWith('ITEM_TM'));
    const hms = [...machines.keys()].filter((k) => k.startsWith('ITEM_HM'));
    const sortTypes = [...(/enum\s+(?:PACKED\s+)?ItemSortType\s*\{([\s\S]*?)\};/.exec(source.read('include/item.h'))?.[1] ?? '').matchAll(/\b(ITEM_TYPE_\w+)/g)].map((m) => m[1] ?? '');
    const items: Item[] = [];
    // Los #define del propio items.h (TYPE_BOOST_PARAM, GEM_BOOST_PARAM…) para resolver holdEffectParam.
    const localDefines = new Map(source.defines);
    for (const m of source.read('src/data/items.h').matchAll(/^#define\s+(\w+)\s+(.+)$/gm)) localDefines.set(m[1] ?? '', (m[2] ?? '').replace(/\/\/.*$/, '').trim());
    // Los que dependen de un #if (APRICORN_PRICE, GEM_PRICE…), con la rama que vale.
    for (const [k, v] of resolved) localDefines.set(k, v);
    const itemNumbers = source.enumValues(source.read('include/constants/items.h'), 'ITEM_NONE');
    const berryBase = itemNumbers.get('FIRST_BERRY_INDEX') ?? 0;
    // Iconos (src/data/graphics/items.h): símbolo -> fichero; cada icono se exporta con su paleta a items/<id>.png.
    const gfx = source.read('src/data/graphics/items.h');
    const files = new Map([...gfx.matchAll(/const u(?:32|16)\s+(\w+)\[\]\s*=\s*INCGFX_U(?:32|16)\("([^"]+)"/g)].map((m) => [m[1] ?? '', m[2] ?? '']));
    const outputs: string[] = [];
    // MT y MO (GetItemIconPic / GetItemIconPalette): el disco de MT o MO con la paleta del tipo de su movimiento.
    const moveTypes = new Map<string, string>();
    try {
      for (const m of JSON.parse(readFileSync(join(ctx.dataDir, 'moves.json'), 'utf8')) as { id: string; type: string }[]) moveTypes.set(m.id, m.type);
    } catch {
      // Sin moves.json todavía: los discos salen con la paleta normal.
    }
    const iconOf = (id: string, body: string): string => {
      const machine = /^(tm|hm)_(.+)$/.exec(id);
      const pic = machine ? `graphics/items/icons/${machine[1]}.png` : files.get(/\.iconPic\s*=\s*(\w+)/.exec(body)?.[1] ?? '');
      const pal = machine
        ? `graphics/items/icon_palettes/${moveTypes.get(machine[2] ?? '') ?? 'normal'}_tm_hm.pal`
        : files.get(/\.iconPalette\s*=\s*(\w+)/.exec(body)?.[1] ?? '');
      if (!pic || !pal || !existsSync(join(source.root, pic)) || !existsSync(join(source.root, pal))) return '';
      const path = `items/${id}.png`;
      const img = spriteRgba(join(source.root, pic), loadPalette(join(source.root, pal)));
      const file = join(ctx.assetsDir, path);
      writeBinary(file, encodeRgba(img.width, img.height, img.rgba));
      outputs.push(file);
      return path;
    };
    // Don Natural (gBerries de berry.c): tipo y potencia según la baya que lleve.
    const naturalGift = new Map<string, { type: string; power: number }>();
    const berryC = source.read('src/berry.c');
    for (const m of berryC.matchAll(/\[BERRY_ID_(\w+)\]\s*=\s*\{([\s\S]*?)\n    \},/g)) {
      const type = /\.naturalGiftType\s*=\s*TYPE_(\w+)/.exec(m[2] ?? '')?.[1];
      const power = Number(/\.naturalGiftPower\s*=\s*(\d+)/.exec(m[2] ?? '')?.[1] ?? 0);
      if (type && power > 0) naturalGift.set(`ITEM_${m[1]}_BERRY`, { type: type.toLowerCase(), power });
    }
    // Descripciones que cambian al encender una función opcional (las de los abonos).
    const changed = changedDescriptions(source, 'src/data/items.h', 'ITEM_[A-Z0-9_]+');
    const withFeature = new Map<string, { feature: 'berries.mulch' | 'expShare.keyItem'; description: string }>();
    for (const m of source.read('src/data/items.h').matchAll(/\[(ITEM_\w+)\] =\s*\{[^[]*?#if OW_BERRY_MULCH_USAGE == TRUE\s*\.description = COMPOUND_STRING\(([\s\S]*?)\),\s*#else/g)) {
      withFeature.set(m[1] ?? '', { feature: 'berries.mulch', description: stringLiterals(m[2] ?? '').replace(/\n/g, ' ') });
    }
    const share = /\[ITEM_EXP_SHARE\] =[\s\S]*?#if I_EXP_SHARE_ITEM >= GEN_6\s*\.description = COMPOUND_STRING\(([\s\S]*?)\),/.exec(source.read('src/data/items.h'))?.[1];
    if (share) withFeature.set('ITEM_EXP_SHARE', { feature: 'expShare.keyItem', description: stringLiterals(share).replace(/\n/g, ' ') });
    const tables = itemEffectTables(source.readPreprocessed('src/data/pokemon/item_effects.h'));
    for (const { key, body } of designatedEntries(text, 'ITEM_[A-Z0-9_]+')) {
      // Todos los objetos del juego: los reparten los scripts, las bolas del suelo, los salvajes, los entrenadores y los
      // premios. Fuera, los huecos sin nombre (ITEM_NONE y las MT que no existen).
      const machine = machines.get(key);
      if (key === 'ITEM_NONE' || (/^ITEM_[TH]M(?!_CASE)/.test(key) && !machine)) continue;
      const fieldEffect = fieldUseEffect(body, source, tables);
      const holdEffect = /\.holdEffect\s*=\s*(\w+)/.exec(body)?.[1] ?? '';
      // Todas las Poké Balls (EFFECT_ITEM_THROW_BALL); lo que hace cada una está en ballModifier de core.
      const ball = /\.battleUsage\s*=\s*EFFECT_ITEM_THROW_BALL\b/.test(body) ? { effect: { kind: 'poke_ball' as const, catchMultiplier: 1 }, usage: 'battle' as const } 
        // Setas Máximas: +1 a todas (EFFECT_ITEM_INCREASE_ALL_STATS).
        : /\.battleUsage\s*=\s*EFFECT_ITEM_INCREASE_ALL_STATS\b/.test(body) ? { effect: { kind: 'all_stats' as const }, usage: 'battle' as const } : undefined;
      const known = machine
        ? { effect: { kind: 'teach_move' as const, moveId: constToId(machine, 'MOVE_') }, usage: 'field' as const }
        : (/_BERRY$/.test(key) ? EFFECTS[key] ?? medicineEffect(body, tables, (v) => source.number(v, localDefines)) : medicineEffect(body, tables, (v) => source.number(v, localDefines)) ?? EFFECTS[key] ?? ball) ?? fieldEffect ?? { effect: { kind: 'none' as const }, usage: 'none' as const };
      // FieldUseFunc_VsSeeker está tras I_VS_SEEKER_CHARGING: se puede intentar siempre y el motor dice si va.
      if (key === 'ITEM_VS_SEEKER') Object.assign(known, { effect: { kind: 'vs_seeker' as const }, usage: 'field' as const });
      const f = parseFields(body);
      const number = machine ? (key.startsWith('ITEM_HM') ? hms : tms).indexOf(key) + 1 : /_BERRY$/.test(key) ? (itemNumbers.get(key) ?? 0) - berryBase + 1 : 0;
      const sortType = sortTypes.indexOf(f.get('sortType') ?? '');
      const gift = naturalGift.get(key);
      items.push({
        id: ItemId(constToId(key, 'ITEM_')),
        name: stringLiterals(f.get('name') ?? '""'),
        // El nombre en plural, si lo tiene (CopyItemNameHandlePlural; si no, el nombre con "s").
        ...(f.has('pluralName') ? { pluralName: stringLiterals(f.get('pluralName') ?? '""') } : {}),
        pocket: POCKETS[source.resolve(f.get('pocket') ?? 'POCKET_ITEMS')] ?? 'items',
        price: f.has('price') ? source.number(f.get('price') ?? '0', localDefines) : 0,
        usage: known.usage,
        effect: known.effect,
        description: stringLiterals(f.get('description') ?? '""').replace(/\n/g, ' '),
        ...(withFeature.has(key) || changed.has(key) ? { descriptionWith: [...(withFeature.has(key) ? [withFeature.get(key)!] : []), ...(changed.get(key) ?? [])] } : {}),
        icon: iconOf(constToId(key, 'ITEM_'), body),
        ...(source.number(f.get('importance') ?? '0') || f.get('notConsumed') === 'TRUE' ? { reusable: true } : {}),
        ...(source.number(f.get('importance') ?? '0') ? { important: true } : {}),
        ...(/\.fieldUseFunc\s*=\s*EVO_HELD_ITEM_FIELD_FUNC/.test(body) ? { heldEvolution: true } : {}),
        ...(f.get('holdEffect') && !isNoneConstant(f.get('holdEffect') ?? '') ? { holdEffect: constToId(f.get('holdEffect') ?? '', 'HOLD_EFFECT_') } : {}),
        ...(holdEffect === 'HOLD_EFFECT_POWER_ITEM' && STATS[f.get('secondaryId') ?? ''] ? { holdStat: STATS[f.get('secondaryId') ?? ''] } : {}),
        ...holdDetails(f.get('holdEffectParam'), f.get('secondaryId'), (v) => source.number(v, localDefines)),
        // Lanzamiento: potencia al lanzarlo (flingPower).
        ...(source.number(f.get('flingPower') ?? '0', localDefines) > 0 ? { flingPower: source.number(f.get('flingPower') ?? '0', localDefines) } : {}),
        ...(gift ? { naturalGift: gift } : {}),
        ...(number > 0 ? { number } : {}),
        // ITEM_TYPE_UNCATEGORIZED (el 0) va al final.
        ...(sortType > 0 ? { sortType } : {}),
      });
    }
    // Flecha de "volver" (ITEM_LIST_END en la mochila).
    iconOf('return_to_field_arrow', '.iconPic = gItemIcon_ReturnToFieldArrow, .iconPalette = gItemIconPalette_ReturnToFieldArrow');
    const missing = Object.keys(EFFECTS).filter((k) => !items.some((i) => i.id === constToId(k, 'ITEM_')));
    const out = join(ctx.dataDir, 'items.json');
    writeJson(out, items);
    return { name: 'items', outputs: [out, ...outputs], count: items.length, warnings: missing.map((m) => `Objeto no encontrado: ${m}`) };
  },
};
