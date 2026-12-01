import { join } from 'node:path';
import { ItemId, type Item, type ItemEffect, type ItemUsageContext, type Pocket } from '@pokejs/core';
import { designatedEntries, parseFields, stringLiterals } from '../lib/c/structs';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { writeJson } from '../lib/io';
import { exportedMachines, scopeItems } from '../lib/machines';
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
  // Bayas que se pueden usar desde la MOCHILA (los efectos al llevarlas equipadas en combate son aparte).
  ITEM_ORAN_BERRY: { effect: { kind: 'heal_hp', amount: 10 }, usage: 'both' },
  ITEM_CHERI_BERRY: { effect: { kind: 'cure_status', statuses: ['paralysis'] }, usage: 'both' },
  ITEM_CHESTO_BERRY: { effect: { kind: 'cure_status', statuses: ['sleep'] }, usage: 'both' },
  ITEM_PECHA_BERRY: { effect: { kind: 'cure_status', statuses: ['poison', 'toxic'] }, usage: 'both' },
  ITEM_RAWST_BERRY: { effect: { kind: 'cure_status', statuses: ['burn'] }, usage: 'both' },
  ITEM_ASPEAR_BERRY: { effect: { kind: 'cure_status', statuses: ['freeze', 'frostbite'] }, usage: 'both' },
  ITEM_LUM_BERRY: { effect: { kind: 'cure_status', statuses: 'all' }, usage: 'both' },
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
const fieldUseEffect = (body: string, source: ExtractContext['source']): { effect: ItemEffect; usage: 'field' } | undefined => {
  const use = /\.fieldUseFunc\s*=\s*(\w+)/.exec(body)?.[1];
  const effect = /\.effect\s*=\s*(\w+)/.exec(body)?.[1] ?? '';
  if (use === 'ItemUseOutOfBattle_EvolutionStone') return { effect: { kind: 'evolution' }, usage: 'field' };
  // Los Caramelos EXP (Gen 8) dan experiencia, no un nivel: no se modelan.
  if (use === 'ItemUseOutOfBattle_RareCandy' && effect === 'gItemEffect_RareCandy') return { effect: { kind: 'level_up' }, usage: 'field' };
  if (use === 'ItemUseOutOfBattle_PPUp') return { effect: { kind: 'pp_up', max: effect === 'gItemEffect_PPMax' }, usage: 'field' };
  // Cañas: la caña la dice secondaryId (OLD_ROD, GOOD_ROD, SUPER_ROD).
  if (use === 'ItemUseOutOfBattle_Rod') {
    const rod = ({ OLD_ROD: 'old', GOOD_ROD: 'good', SUPER_ROD: 'super' } as const)[/\.secondaryId\s*=\s*(\w+)/.exec(body)?.[1] ?? ''];
    if (rod) return { effect: { kind: 'fishing', rod }, usage: 'field' };
  }
  if (use === 'ItemUseOutOfBattle_Bike') {
    const bike = ({ MACH_BIKE: 'mach', ACRO_BIKE: 'acro' } as const)[/\.secondaryId\s*=\s*(\w+)/.exec(body)?.[1] ?? ''];
    if (bike) return { effect: { kind: 'bike', bike }, usage: 'field' };
  }
  const stat = VITAMINS[effect];
  // EV_ITEM_RAISE_LIMIT (pokemon.h): hasta 100 o hasta el máximo por estadística según I_VITAMIN_EV_CAP.
  if (stat) return { effect: { kind: 'ev_boost', stat, amount: 10, limit: source.number('EV_ITEM_RAISE_LIMIT') }, usage: 'field' };
  return undefined;
};

/** gItemsInfo (src/data/items.h) -> items.json */
export const itemsExtractor: Extractor = {
  name: 'items',
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const { source } = ctx;
    const text = source.readPreprocessed('src/data/items.h');
    // Además de los que tienen efecto modelado, los que usan los scripts de los mapas incluidos
    // (regalos, Poké Balls del suelo, tiendas): aunque aún no se puedan usar, deben poder guardarse.
    const referenced = scopeItems(source.root);
    // MT/MO exportadas: enseñan su movimiento; las MO no se gastan (importance = 1, I_REUSABLE_TMS = FALSE).
    const machines = exportedMachines(source.root);
    const items: Item[] = [];
    for (const { key, body } of designatedEntries(text, 'ITEM_[A-Z0-9_]+')) {
      // Todas las bayas: se pueden plantar y recoger aunque no salgan en los mapas exportados.
      const machine = machines.get(key);
      const fieldEffect = fieldUseEffect(body, source);
      const known = machine
        ? { effect: { kind: 'teach_move' as const, moveId: constToId(machine, 'MOVE_') }, usage: 'field' as const }
        : EFFECTS[key] ?? fieldEffect ?? (referenced.has(key) || /^ITEM_\w+_BERRY$/.test(key) ? { effect: { kind: 'none' as const }, usage: 'none' as const } : undefined);
      if (!known) continue;
      const f = parseFields(body);
      items.push({
        id: ItemId(constToId(key, 'ITEM_')),
        name: stringLiterals(f.get('name') ?? '""'),
        pocket: POCKETS[source.resolve(f.get('pocket') ?? 'POCKET_ITEMS')] ?? 'items',
        price: f.has('price') ? source.number(f.get('price') ?? '0') : 0,
        usage: known.usage,
        effect: known.effect,
        description: stringLiterals(f.get('description') ?? '""').replace(/\n/g, ' '),
        icon: '',
        ...(source.number(f.get('importance') ?? '0') ? { reusable: true } : {}),
        ...(f.get('holdEffect') && !isNoneConstant(f.get('holdEffect') ?? '') ? { holdEffect: constToId(f.get('holdEffect') ?? '', 'HOLD_EFFECT_') } : {}),
      });
    }
    const missing = Object.keys(EFFECTS).filter((k) => !items.some((i) => i.id === constToId(k, 'ITEM_')));
    const out = join(ctx.dataDir, 'items.json');
    writeJson(out, items);
    return { name: 'items', outputs: [out], count: items.length, warnings: missing.map((m) => `Objeto no encontrado: ${m}`) };
  },
};
