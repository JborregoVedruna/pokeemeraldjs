import { hoennDexOrder, nationalDexCount } from '../lib/pokedex';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { AbilityId, MoveId, SpeciesId, type Evolution, type EvolutionCondition, type EvolutionMethod, type GrowthRate, type PokemonType, type Species, type StatBlock } from '@pokejs/core';
import type { Defines } from '../lib/c/preprocessor';
import { braceList, designatedEntries, macroArgs, parseFields, stringLiterals } from '../lib/c/structs';
import { exportedMachines } from '../lib/machines';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { writeBinary, writeJson } from '../lib/io';
import { constToId, isNoneConstant } from '../lib/names';
import { parseJascPal } from '../lib/pal';
import { readChunks, readHeader, repalette } from '../lib/png';
import { INITIAL_SCOPE, SOURCE_PATHS } from '../config';

const SPECIES_DIR = SOURCE_PATHS.speciesInfoDir;
const FRAME = 64;

interface RawSpecies {
  readonly constant: string;
  readonly fields: Map<string, string>;
  /** #define locales del fichero de familia (p. ej. MEOWTH_ABILITIES). */
  readonly defines: Defines;
}

/** gSpeciesInfo -> species.json (+ sprites indexados por especie). */
export const speciesExtractor: Extractor = {
  name: 'species',
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const { source, state } = ctx;
    const warnings: string[] = [];

    const nationalDex = source.enumValues(source.read('include/constants/pokedex.h'), 'NATIONAL_DEX_NONE');
    const learnsets = parseLearnsets(ctx);
    // Compatibilidad con MT/MO: all_learnables.json ∩ movimientos de las máquinas exportadas
    // (lo mismo que genera el build en teachable_learnsets.h).
    const machineMoves = new Set(exportedMachines(source.root).values());
    // Movimientos de los tutores (data/scripts/move_tutors.inc): también se pueden enseñar.
    for (const m of source.read('data/scripts/move_tutors.inc').matchAll(/\b(?:move_tutor|setvar VAR_0x8005,)\s+(MOVE_\w+)/g)) machineMoves.add(m[1] ?? '');
    const learnables = JSON.parse(source.read('src/data/pokemon/all_learnables.json')) as Record<string, readonly string[]>;
    const graphics = parseGraphicsTable(ctx);

    // Todas las familias: los encuentros de Hoenn piden especies de la 3.ª generación.
    const raw: RawSpecies[] = [];
    for (const file of readdirSync(join(source.root, SPECIES_DIR)).filter((f) => /_families\.h$/.test(f)).sort()) {
      const { text, defines } = source.readWithDefines(`${SPECIES_DIR}/${file}`);
      for (const entry of designatedEntries(text, 'SPECIES_[A-Z0-9_]+')) {
        raw.push({ constant: entry.key, fields: parseFields(entry.body), defines });
      }
    }

    // Pokédex: orden regional (Hoenn), tamaño de la nacional y especies singulares.
    const hoennOrder = hoennDexOrder(source);
    // Por número nacional: así cuentan también las especies cuya forma base tiene otro nombre (SPECIES_DEOXYS_NORMAL).
    const regionalOf = new Map(hoennOrder.map((name, i) => [`NATIONAL_DEX_${name}`, i + 1]));
    const isTrue = (fields: Map<string, string>, name: string): boolean => /^TRUE$/.test((fields.get(name) ?? '').trim());
    // Formas base: SPECIES_X cuyo natDexNum es NATIONAL_DEX_X, o la primera de su número si ninguna se llama así.
    const exactBase = new Set(raw.filter(({ constant, fields }) => fields.get('natDexNum') === constant.replace(/^SPECIES_/, 'NATIONAL_DEX_')).map(({ fields }) => fields.get('natDexNum')));
    const firstOfDex = new Set<string>();
    const isBase = ({ constant, fields }: RawSpecies): boolean => {
      const dexConst = fields.get('natDexNum') ?? '';
      if (dexConst === constant.replace(/^SPECIES_/, 'NATIONAL_DEX_')) return true;
      if (exactBase.has(dexConst) || firstOfDex.has(dexConst) || !dexConst.startsWith('NATIONAL_DEX_')) return false;
      firstOfDex.add(dexConst);
      return true;
    };
    const bases = raw.filter(isBase);
    for (const b of bases) state.speciesNames.set((b.fields.get('natDexNum') ?? '').replace(/^NATIONAL_DEX_/, 'SPECIES_'), stringLiterals(b.fields.get('speciesName') ?? '""'));
    const mythicalInRegional = bases.filter(({ fields }) => regionalOf.has(fields.get('natDexNum') ?? '') && isTrue(fields, 'isMythical') && !isTrue(fields, 'dexForceRequired')).length;
    state.pokedex = { regionalSize: hoennOrder.length, nationalSize: nationalDexCount(source, nationalDex), ratingMax: hoennOrder.length - mythicalInRegional };

    // Se exporta con el nombre de su número (SPECIES_DEOXYS), que es como lo citan los datos.
    const speciesConst = (fields: Map<string, string>): string => (fields.get('natDexNum') ?? '').replace(/^NATIONAL_DEX_/, 'SPECIES_');
    const selected = bases.map((b) => ({ ...b, constant: speciesConst(b.fields) })).filter(({ constant, fields }) => {
      const dex = nationalDex.get(fields.get('natDexNum') ?? '') ?? 0;
      return (dex >= 1 && dex <= INITIAL_SCOPE.nationalDexMax) || state.requiredSpecies.has(constant) || (INITIAL_SCOPE.extraSpecies as readonly string[]).includes(constant);
    });
    // Familias completas: también las especies en las que evolucionan las exportadas (si no, no podrían evolucionar).
    const byConstant = new Map(bases.map((b) => [speciesConst(b.fields), b] as const));
    for (let i = 0; i < selected.length; i++) {
      const evolutionsText = source.resolve(selected[i]?.fields.get('evolutions') ?? '', selected[i]?.defines);
      for (const m of evolutionsText.matchAll(/SPECIES_[A-Z0-9_]+/g)) {
        const target = byConstant.get(m[0]);
        if (target && !selected.some((s) => s.constant === m[0])) selected.push({ ...target, constant: m[0] });
      }
    }
    const exportedIds = new Set(selected.map((s) => constToId(s.constant, 'SPECIES_')));
    for (const req of state.requiredSpecies) {
      if (!exportedIds.has(constToId(req, 'SPECIES_'))) warnings.push(`Especie requerida no encontrada: ${req}`);
    }

    const species: Species[] = [];
    for (const { constant, fields, defines } of selected) {
      const id = constToId(constant, 'SPECIES_');
      const resolve = (e: string): string => source.resolve(e, defines);
      const evaluate = (e: string): number => source.number(e, defines);
      const get = (name: string, fallback = '0'): string => fields.get(name) ?? fallback;
      const num = (name: string, fallback = 0): number => (fields.has(name) ? evaluate(get(name)) : fallback);

      const types = typesOf(resolve(get('types')));
      const abilities = braceList(resolve(get('abilities', '{}'))).map((a) => resolve(a));
      const normalAbilities = abilities.slice(0, 2).filter((a) => !isNoneConstant(a));
      const hidden = abilities[2] && !isNoneConstant(abilities[2]) ? abilities[2] : null;
      for (const a of [...normalAbilities, ...(hidden ? [hidden] : [])]) state.requiredAbilities.add(a);

      const learnsetSymbol = resolve(get('levelUpLearnset', ''));
      const levelUpMoves = learnsets.get(learnsetSymbol) ?? [];
      if (levelUpMoves.length === 0) warnings.push(`${id}: sin learnset (${learnsetSymbol})`);
      for (const m of levelUpMoves) state.requiredMoves.add(m.moveId);
      const teachable = (learnables[constant.replace(/^SPECIES_/, '')] ?? []).filter((m) => machineMoves.has(m));
      for (const m of teachable) state.requiredMoves.add(m);

      const evolutions = parseEvolutions(resolve(get('evolutions', '')), resolve, evaluate, id)
        .filter((e) => {
          if (exportedIds.has(e.into)) return true;
          warnings.push(`${id}: evolución a ${e.into} omitida (fuera del alcance)`);
          return false;
        });

      const sprites = exportSprites(ctx, id, {
        front: graphics.get(resolve(get('frontPic', ''))),
        back: graphics.get(resolve(get('backPic', ''))),
        palette: graphics.get(resolve(get('palette', ''))),
        shinyPalette: graphics.get(resolve(get('shinyPalette', ''))),
        icon: graphics.get(resolve(get('iconSprite', ''))),
      }, warnings);

      species.push({
        id: SpeciesId(id),
        nationalDex: nationalDex.get(get('natDexNum')) ?? 0,
        name: stringLiterals(get('speciesName', '""')),
        types: (types.length === 1 ? [types[0]] : [types[0], types[1]]) as Species['types'],
        baseStats: {
          hp: num('baseHP'), attack: num('baseAttack'), defense: num('baseDefense'),
          speed: num('baseSpeed'), spAttack: num('baseSpAttack'), spDefense: num('baseSpDefense'),
        },
        abilities: normalAbilities.map((a) => AbilityId(constToId(a, 'ABILITY_'))),
        hiddenAbility: hidden ? AbilityId(constToId(hidden, 'ABILITY_')) : null,
        catchRate: num('catchRate'),
        baseExpYield: num('expYield'),
        evYield: {
          hp: num('evYield_HP'), attack: num('evYield_Attack'), defense: num('evYield_Defense'),
          speed: num('evYield_Speed'), spAttack: num('evYield_SpAttack'), spDefense: num('evYield_SpDefense'),
        } satisfies StatBlock,
        genderRatio: genderRatio(resolve(get('genderRatio', 'MON_GENDERLESS')), evaluate),
        eggCycles: num('eggCycles'),
        baseFriendship: num('friendship'),
        growthRate: constToId(resolve(get('growthRate', 'GROWTH_MEDIUM_FAST')), 'GROWTH_') as GrowthRate,
        heightDm: num('height'),
        weightHg: num('weight'),
        ...(regionalOf.has(get('natDexNum')) ? { regionalDex: regionalOf.get(get('natDexNum')) ?? 0 } : {}),
        category: stringLiterals(get('categoryName', '""')),
        description: stringLiterals(get('description', '""')),
        ...(isTrue(fields, 'isMythical') ? { mythical: true } : {}),
        ...(state.speciesAreas.has(constant) ? { areas: [...(state.speciesAreas.get(constant) ?? [])].sort() } : {}),
        levelUpMoves: levelUpMoves.map((m) => ({ level: m.level, moveId: MoveId(constToId(m.moveId, 'MOVE_')) })),
        ...(teachable.length > 0 ? { teachableMoves: teachable.map((m) => MoveId(constToId(m, 'MOVE_'))) } : {}),
        evolutions,
        sprites,
      });
      state.exportedSpecies.add(id);
    }

    species.sort((a, b) => a.nationalDex - b.nationalDex);
    const out = join(ctx.dataDir, 'species.json');
    writeJson(out, species);
    return { name: 'species', outputs: [out], count: species.length, warnings };
  },
};

const typesOf = (expr: string): PokemonType[] => {
  const args = macroArgs(expr, 'MON_TYPES') ?? braceList(expr);
  const types = args.map((t) => constToId(t, 'TYPE_') as PokemonType);
  return [...new Set(types)];
};

/** PERCENT_FEMALE(x) = min(254, x*255/100) truncado a u8; MON_MALE/FEMALE/GENDERLESS como constantes. */
const genderRatio = (expr: string, evaluate: (e: string) => number): number => {
  const pct = macroArgs(expr, 'PERCENT_FEMALE');
  if (pct?.[0]) return Math.floor(Math.min(254, (Number(pct[0]) * 255) / 100));
  return evaluate(expr);
};

const parseEvolutions = (
  expr: string,
  resolve: (e: string) => string,
  evaluate: (e: string) => number,
  self: string,
): Evolution[] => {
  const groups = macroArgs(expr, 'EVOLUTION');
  if (!groups) return [];
  return groups.flatMap((group): Evolution[] => {
    const parts = braceList(group).map(resolve);
    const [methodRaw = '', paramRaw = '0', targetRaw = ''] = parts;
    const conditionsRaw = parts.slice(3).join(',');
    const conditions = parseConditions(conditionsRaw, resolve, evaluate);
    const method = methodRaw.replace(/^EVO_/, '');
    const withConditions = (into: string, m: EvolutionMethod): Evolution => ({
      into: SpeciesId(constToId(into, 'SPECIES_')),
      method: m,
      ...(conditions.length > 0 ? { conditions } : {}),
    });
    switch (method) {
      case 'LEVEL':
        return [withConditions(targetRaw, { kind: 'level', level: evaluate(paramRaw) })];
      case 'ITEM':
        return [withConditions(targetRaw, { kind: 'item', itemId: constToId(paramRaw, 'ITEM_') })];
      case 'TRADE':
        return [withConditions(targetRaw, { kind: 'trade' })];
      case 'BATTLE_END':
        return [withConditions(targetRaw, { kind: 'battle_end' })];
      case 'SPLIT_FROM_EVO':
        // {EVO_SPLIT_FROM_EVO, SPECIES_NINJASK, SPECIES_SHEDINJA}: al evolucionar en Ninjask aparece Shedinja.
        return [withConditions(targetRaw, { kind: 'split', from: SpeciesId(constToId(paramRaw, 'SPECIES_')) })];
      case 'NONE':
        return [];
      default:
        return [withConditions(targetRaw, { kind: 'other', raw: `${methodRaw}(${paramRaw}) en ${self}` })];
    }
  });
};

/** CONDITIONS({IF_X, a, b}, …) -> condiciones de evolución. */
const parseConditions = (raw: string, resolve: (e: string) => string, evaluate: (e: string) => number): EvolutionCondition[] => {
  const inner = macroArgs(raw, 'CONDITIONS');
  if (!inner) return [];
  return inner.map((group): EvolutionCondition => {
    const [kind = '', a = '', b = ''] = braceList(group).map((x) => resolve(x.trim()));
    const time = (t: string) => constToId(t, 'TIME_') as 'morning' | 'day' | 'evening' | 'night';
    switch (kind) {
      case 'IF_MIN_FRIENDSHIP': return { kind: 'min_friendship', value: evaluate(a) };
      case 'IF_HOLD_ITEM': return { kind: 'hold_item', itemId: constToId(a, 'ITEM_') };
      case 'IF_KNOWS_MOVE': return { kind: 'knows_move', moveId: constToId(a, 'MOVE_') };
      case 'IF_KNOWS_MOVE_TYPE': return { kind: 'knows_move_type', type: constToId(a, 'TYPE_') };
      case 'IF_TIME': return { kind: 'time', time: time(a) };
      case 'IF_NOT_TIME': return { kind: 'time', time: time(a), not: true };
      case 'IF_REGION': return { kind: 'region', region: a };
      case 'IF_NOT_REGION': return { kind: 'region', region: a, not: true };
      case 'IF_GENDER': return { kind: 'gender', gender: a === 'MON_MALE' ? 'male' : 'female' };
      case 'IF_PID_UPPER_MODULO_10_GT': return { kind: 'personality', part: 'upper_mod10', op: 'gt', value: evaluate(a) };
      case 'IF_PID_UPPER_MODULO_10_EQ': return { kind: 'personality', part: 'upper_mod10', op: 'eq', value: evaluate(a) };
      case 'IF_PID_UPPER_MODULO_10_LT': return { kind: 'personality', part: 'upper_mod10', op: 'lt', value: evaluate(a) };
      case 'IF_PID_MODULO_100_GT': return { kind: 'personality', part: 'mod100', op: 'gt', value: evaluate(a) };
      case 'IF_PID_MODULO_100_EQ': return { kind: 'personality', part: 'mod100', op: 'eq', value: evaluate(a) };
      case 'IF_PID_MODULO_100_LT': return { kind: 'personality', part: 'mod100', op: 'lt', value: evaluate(a) };
      case 'IF_ATK_GT_DEF': return { kind: 'attack_vs_defense', op: 'gt' };
      case 'IF_ATK_EQ_DEF': return { kind: 'attack_vs_defense', op: 'eq' };
      case 'IF_ATK_LT_DEF': return { kind: 'attack_vs_defense', op: 'lt' };
      case 'IF_MIN_BEAUTY': return { kind: 'min_beauty', value: evaluate(a) };
      case 'IF_IN_MAPSEC': return { kind: 'in_map_section', mapSection: a };
      case 'IF_IN_MAP': return { kind: 'in_map', mapId: a };
      case 'IF_SPECIES_IN_PARTY': return { kind: 'species_in_party', speciesId: constToId(a, 'SPECIES_') };
      case 'IF_BAG_ITEM_COUNT': return { kind: 'bag_item_count', itemId: constToId(a, 'ITEM_'), count: evaluate(b) };
      default: return { kind: 'other', raw: group.trim() };
    }
  });
};

/** static const struct LevelUpMove sXLevelUpLearnset[] = { LEVEL_UP_MOVE(n, MOVE_X), ... } */
const parseLearnsets = (ctx: ExtractContext): Map<string, { level: number; moveId: string }[]> => {
  const { source } = ctx;
  // P_LVL_UP_LEARNSETS (GEN_1 = 0 … GEN_9 = 8) elige gen_N.h, como en src/pokemon.c.
  const gen = Math.min(9, Math.max(1, source.number('P_LVL_UP_LEARNSETS') + 1));
  const text = source.readPreprocessed(`${SOURCE_PATHS.levelUpLearnsets}/gen_${gen}.h`);
  const result = new Map<string, { level: number; moveId: string }[]>();
  const re = /(s\w+LevelUpLearnset)\s*\[\]\s*=\s*\{([\s\S]*?)\};/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const moves: { level: number; moveId: string }[] = [];
    const moveRe = /LEVEL_UP_MOVE\s*\(\s*(\d+)\s*,\s*(MOVE_\w+)\s*\)/g;
    let mv: RegExpExecArray | null;
    while ((mv = moveRe.exec(m[2] ?? ''))) moves.push({ level: Number(mv[1]), moveId: mv[2] ?? '' });
    result.set(m[1] ?? '', moves);
  }
  return result;
};

/** Símbolo gMon* -> ruta del PNG/PAL de origen (src/data/graphics/pokemon.h). */
const parseGraphicsTable = (ctx: ExtractContext): Map<string, string> => {
  const text = ctx.source.readPreprocessed('src/data/graphics/pokemon.h');
  const table = new Map<string, string>();
  const re = /(g\w+)\s*\[\]\s*=\s*INC(?:GFX|BIN)_U(?:8|16|32)\s*\(\s*"([^"]+)"/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) table.set(m[1] ?? '', m[2] ?? '');
  return table;
};

interface SpriteSources {
  readonly front: string | undefined;
  readonly back: string | undefined;
  readonly palette: string | undefined;
  readonly shinyPalette: string | undefined;
  readonly icon: string | undefined;
}

/** Copia los PNG indexados aplicando la paleta normal/shiny e índice 0 transparente. */
const exportSprites = (ctx: ExtractContext, id: string, src: SpriteSources, warnings: string[]): Species['sprites'] => {
  const root = ctx.source.root;
  const rel = (name: string): string => `pokemon/${id}/${name}`;
  const target = (name: string): string => join(ctx.assetsDir, rel(name));
  const load = (path: string | undefined): Buffer | null => {
    if (!path) return null;
    const pngPath = join(root, path);
    return existsSync(pngPath) ? readFileSync(pngPath) : null;
  };
  const palette = (path: string | undefined) => (path && existsSync(join(root, path)) ? parseJascPal(readFileSync(join(root, path), 'utf8')) : null);

  const normal = palette(src.palette);
  const shiny = palette(src.shinyPalette);
  const front = load(src.front);
  const back = load(src.back);
  const icon = load(src.icon);
  let frontFrames = 1;

  if (front && normal && shiny) {
    frontFrames = Math.max(1, Math.round(readHeader(readChunks(front)).height / FRAME));
    writeBinary(target('front.png'), repalette(front, normal));
    writeBinary(target('front_shiny.png'), repalette(front, shiny));
  } else warnings.push(`${id}: sprite frontal o paletas no encontrados`);
  if (back && normal && shiny) {
    writeBinary(target('back.png'), repalette(back, normal));
    writeBinary(target('back_shiny.png'), repalette(back, shiny));
  } else warnings.push(`${id}: sprite trasero no encontrado`);
  if (icon) {
    // Los iconos ya traen su paleta compartida embebida: solo marcamos la transparencia.
    const chunks = readChunks(icon);
    const plte = chunks.find((c) => c.type === 'PLTE');
    if (plte) {
      const colors = Array.from({ length: plte.data.length / 3 }, (_, i) => [plte.data[i * 3] ?? 0, plte.data[i * 3 + 1] ?? 0, plte.data[i * 3 + 2] ?? 0] as const);
      writeBinary(target('icon.png'), repalette(icon, colors));
    }
  } else warnings.push(`${id}: icono no encontrado`);

  return {
    front: rel('front.png'),
    frontShiny: rel('front_shiny.png'),
    frontFrames,
    back: rel('back.png'),
    backShiny: rel('back_shiny.png'),
    icon: rel('icon.png'),
  };
};
