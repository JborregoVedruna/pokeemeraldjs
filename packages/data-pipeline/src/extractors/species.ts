import { tutorMoves } from '../lib/tutors';
import { regionalDexOrder, nationalDexCount } from '../lib/pokedex';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { AbilityId, MoveId, SpeciesId, type Evolution, type EvolutionCondition, type EvolutionMethod, type FormChange, type GrowthRate, type PokemonType, type Species, type SpeciesFormKind, type StatBlock } from '@pokejs/core';
import type { Defines } from '../lib/c/preprocessor';
import { collectFunctionMacros, expandFunctionMacros, expandObjectEntries } from '../lib/c/macros';
import { braceList, designatedEntries, macroArgs, parseFields, stringLiterals } from '../lib/c/structs';
import { exportedMachines } from '../lib/machines';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { writeBinary, writeJson } from '../lib/io';
import { constToId, isNoneConstant } from '../lib/names';
import { parseJascPal } from '../lib/pal';
import { encodeRgba, readChunks, readHeader, repalette } from '../lib/png';
import { crop, spriteRgba } from '../lib/gbaGraphics';
import { tracksOf } from '../lib/objectEvents';
import { SOURCE_PATHS } from '../config';
import { breedingSpecialMoves } from '../lib/breeding';

const SPECIES_DIR = SOURCE_PATHS.speciesInfoDir;
const SPRITE_START = Date.now();
/** Las formas que no salen al azar (IsRandomSpeciesFormAllowed). */
const NEVER_RANDOM = ['isMegaEvolution', 'isGigantamax', 'isTotem', 'isUltraBurst', 'cannotBeTraded', 'isTeraForm', 'isPrimalReversion'] as const;
const FRAME = 64;

interface RawSpecies {
  readonly constant: string;
  readonly fields: Map<string, string>;
  /** #define locales del fichero de familia (p. ej. MEOWTH_ABILITIES). */
  readonly defines: Defines;
  /** Cuerpo de la entrada, con las macros sueltas (OVERWORLD(...), FOOTPRINT(...)). */
  readonly body: string;
}

/** gSpeciesInfo -> species.json (+ sprites indexados por especie). */
/** MON_COORDS_SIZE(ancho, alto). */
const picSize = (expr: string): readonly [number, number] => {
  const size = /MON_COORDS_SIZE\(\s*(\d+)\s*,\s*(\d+)\s*\)/.exec(expr);
  return [Number(size?.[1] ?? 64), Number(size?.[2] ?? 64)];
};

/** SHADOW(x, y, tamaño) o NO_SHADOW. */
const shadowOf = (body: string): readonly [number, number, number] | null => {
  if (/\bNO_SHADOW\b/.test(body)) return null;
  const m = /\bSHADOW\(\s*(-?\d+)\s*,\s*(-?\d+)\s*,\s*SHADOW_SIZE_(\w+)\s*\)/.exec(body);
  const size = ['S', 'M', 'L', 'XL_BATTLE_ONLY'].indexOf(m?.[3] ?? 'S');
  return [Number(m?.[1] ?? 0), Number(m?.[2] ?? 0), Math.max(0, size)];
};

/** Los `#define` que eligen los dibujos de Game Boy Advance. */
const GBA_STYLES = ['P_GBA_STYLE_SPECIES_GFX', 'P_GBA_STYLE_SPECIES_ICONS', 'P_GBA_STYLE_SPECIES_FOOTPRINTS'] as const;

export const speciesExtractor: Extractor = {
  name: 'species',
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const { source, state } = ctx;
    const warnings: string[] = [];

    const nationalDex = source.enumValues(source.read('include/constants/pokedex.h'), 'NATIONAL_DEX_NONE');
    const learnsets = parseLearnsets(ctx);
    // Lo que se puede enseñar a cada especie sale entero (all_learnables.json). El build se queda con las máquinas y los tutores del
    // juego (teachable_learnsets.h); aquí eso lo hace cada juego al cargar (taughtHere), así que el motor vale para cualquiera.
    const machineMoves = new Set(exportedMachines(source.root).values());
    // Los de los tutores también se pueden enseñar.
    for (const move of tutorMoves(source)) machineMoves.add(move);
    // make_teachables.py: casi todos aprenden los universales; ALL_TEACHABLES (Mew) los aprende todos menos los exclusivos y
    // TM_ILLITERATE, solo los de su lista.
    const special = JSON.parse(source.read('src/data/pokemon/special_movesets.json')) as { universalMoves: readonly string[]; signatureTeachables: readonly string[] };
    const learnables = JSON.parse(source.read('src/data/pokemon/all_learnables.json')) as Record<string, readonly string[]>;
    // Los dibujos de siempre y, aparte, los de Game Boy Advance (P_GBA_STYLE_SPECIES_*): el motor elige (`graphics.*`).
    const styles = (on: boolean): Map<string, string> => {
      const saved = [...GBA_STYLES].map((name) => [name, source.defines.get(name)] as const);
      for (const name of GBA_STYLES) source.defines.set(name, on ? 'TRUE' : 'FALSE');
      try {
        return parseGraphicsTable(ctx);
      } finally {
        for (const [name, value] of saved) if (value === undefined) source.defines.delete(name);
          else source.defines.set(name, value);
      }
    };
    const graphics = styles(false);
    const gbaGraphics = styles(true);

    // Todas las familias: los encuentros de Hoenn piden especies de la 3.ª generación.
    const raw: RawSpecies[] = [];
    for (const file of readdirSync(join(source.root, SPECIES_DIR)).filter((f) => /_families\.h$/.test(f)).sort()) {
      const { text: plain, defines } = source.readWithDefines(`${SPECIES_DIR}/${file}`);
      if (GBA_STYLES.some((name) => source.number(name) !== 0)) warnings.push(`${file}: con P_GBA_STYLE_* encendido no se leen los dibujos de las hembras; enciéndelo en el motor (graphics.gbaSprites)`);
      // Entradas escritas con macros del propio fichero ([SPECIES_UNOWN_B] = UNOWN_MISC_INFO(B, …)).
      const text = expandObjectEntries(expandFunctionMacros(plain, collectFunctionMacros(source.read(`${SPECIES_DIR}/${file}`))), defines);
      for (const entry of designatedEntries(text, 'SPECIES_[A-Z0-9_]+')) {
        raw.push({ constant: entry.key, fields: parseFields(entry.body), defines, body: entry.body });
      }
    }

    // Pokédex: orden regional (Hoenn), tamaño de la nacional y especies singulares.
    const hoennOrder = regionalDexOrder(source);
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
    const baseSet = new Set(bases);
    // Formas alternativas: el resto de entradas con número nacional (regionales, Megas, Gigamax…).
    const forms = raw.filter((r) => !baseSet.has(r) && (r.fields.get('natDexNum') ?? '').startsWith('NATIONAL_DEX_') && r.fields.get('natDexNum') !== 'NATIONAL_DEX_NONE');
    for (const b of bases) state.speciesNames.set((b.fields.get('natDexNum') ?? '').replace(/^NATIONAL_DEX_/, 'SPECIES_'), stringLiterals(b.fields.get('speciesName') ?? '""'));
    const mythicalInRegional = bases.filter(({ fields }) => regionalOf.has(fields.get('natDexNum') ?? '') && isTrue(fields, 'isMythical') && !isTrue(fields, 'dexForceRequired')).length;
    state.pokedex = { regionalSize: hoennOrder.length, nationalSize: nationalDexCount(source, nationalDex), ratingMax: hoennOrder.length - mythicalInRegional };

    // La base se exporta con el nombre de su número (SPECIES_DEOXYS), que es como la citan los datos;
    // cada forma, con el suyo (SPECIES_RATTATA_ALOLA -> rattata_alola).
    const speciesConst = (fields: Map<string, string>): string => (fields.get('natDexNum') ?? '').replace(/^NATIONAL_DEX_/, 'SPECIES_');
    const idOfConstant = new Map<string, string>();
    for (const b of bases) idOfConstant.set(b.constant, constToId(speciesConst(b.fields), 'SPECIES_'));
    for (const b of bases) idOfConstant.set(speciesConst(b.fields), constToId(speciesConst(b.fields), 'SPECIES_'));
    for (const f of forms) if (!idOfConstant.has(f.constant)) idOfConstant.set(f.constant, constToId(f.constant, 'SPECIES_'));
    const idOf = (constant: string): string => idOfConstant.get(constant) ?? constToId(constant, 'SPECIES_');
    const baseIdOfDex = new Map(bases.map((b) => [b.fields.get('natDexNum') ?? '', idOf(b.constant)] as const));

    // Todas las especies (las 1025 de la nacional) y todas sus formas.
    const selected = [
      ...bases.map((b) => ({ ...b, base: true })),
      ...forms.map((f) => ({ ...f, base: false })),
    ];
    const exportedIds = new Set(selected.map((s) => idOf(s.constant)));
    for (const req of state.requiredSpecies) {
      if (!exportedIds.has(idOf(req))) warnings.push(`Especie requerida no encontrada: ${req}`);
    }
    const formTables = parseU16Tables(ctx, SOURCE_PATHS.formSpeciesTables);
    const formChangeTables = parseFormChangeTables(ctx, SOURCE_PATHS.formChangeTables, idOf);
    const eggMoveTables = parseU16Tables(ctx, SOURCE_PATHS.eggMoves, 'MOVE', ['MOVE_UNAVAILABLE', 'MOVE_NONE']);
    // Movimientos que da la crianza con un objeto (Placaje Eléctrico de Pichu): también hay que exportarlos.
    for (const special of breedingSpecialMoves(source)) state.requiredMoves.add(special.moveConstant);

    const species: Species[] = [];
    const regional: Record<string, number> = {};
    // Las animaciones en combate (pokemon_animation.c), en su propio fichero: solo las usa la presentación.
    const monAnimations: Record<string, { front?: string; delay?: number; frames?: number[][]; back?: string; noFlip?: boolean; gba?: { front?: string; delay?: number; back?: string; noFlip?: boolean } }> = {};
    for (const { constant, fields, defines, base, body } of selected) {
      const id = idOf(constant);
      for (const name of GBA_STYLES) defines.set(name, 'FALSE');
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
      // all_learnables.json usa el nombre real de la entrada (DEOXYS_NORMAL, RATTATA_ALOLA).
      const own = learnables[constant.replace(/^SPECIES_/, '')] ?? learnables[speciesConst(fields).replace(/^SPECIES_/, '')] ?? [];
      const teaching = resolve(get('teachingType', 'DEFAULT_LEARNING'));
      // Los que aprenden de todo (Mew) suman las máquinas y los tutores conocidos, menos los exclusivos de otros.
      const everything = teaching === 'ALL_TEACHABLES' ? [...machineMoves].filter((m) => !special.signatureTeachables.includes(m)) : [];
      const teachable = [...new Set([...own, ...everything, ...(teaching === 'TM_ILLITERATE' ? [] : special.universalMoves)])].sort();
      for (const m of teachable) state.requiredMoves.add(m);

      // Crianza: grupos huevo (MON_EGG_GROUPS) y movimientos huevo (eggMoveLearnset).
      const eggGroups = (macroArgs(resolve(get('eggGroups', '')), 'MON_EGG_GROUPS') ?? braceList(resolve(get('eggGroups', '{}'))))
        .map((g) => constToId(resolve(g.trim()), 'EGG_GROUP_'))
        .filter((g, i, all) => g !== 'none' && all.indexOf(g) === i);
      const eggMoves = eggMoveTables.get(resolve(get('eggMoveLearnset', ''))) ?? [];
      for (const m of eggMoves) state.requiredMoves.add(m);
      const evolutions = parseEvolutions(resolve(get('evolutions', '')), resolve, evaluate, id, idOf)
        .filter((e) => {
          if (exportedIds.has(e.into)) return true;
          warnings.push(`${id}: evolución a ${e.into} omitida (fuera del alcance)`);
          return false;
        });

      const overworld = exportOverworld(ctx, id, body, graphics, warnings);
      const overworldFemale = overworld ? exportOverworld(ctx, id, body, graphics, warnings, true) : null;
      const sprites = exportSprites(ctx, id, {
        front: graphics.get(resolve(get('frontPic', ''))),
        back: graphics.get(resolve(get('backPic', ''))),
        palette: graphics.get(resolve(get('palette', ''))),
        shinyPalette: graphics.get(resolve(get('shinyPalette', ''))),
        icon: graphics.get(resolve(get('iconSprite', ''))),
      }, warnings);
      // P_GENDER_DIFFERENCES: los sprites de hembra (con su paleta si la tiene, si no la de la especie).
      const paletteOnly = get('paletteFemale', '') !== '';
      const femaleSources = {
        front: graphics.get(resolve(get('frontPicFemale', ''))) ?? (paletteOnly ? graphics.get(resolve(get('frontPic', ''))) : undefined),
        back: graphics.get(resolve(get('backPicFemale', ''))) ?? (paletteOnly ? graphics.get(resolve(get('backPic', ''))) : undefined),
        palette: graphics.get(resolve(get('paletteFemale', ''))) ?? graphics.get(resolve(get('palette', ''))),
        shinyPalette: graphics.get(resolve(get('shinyPaletteFemale', ''))) ?? graphics.get(resolve(get('shinyPalette', ''))),
        icon: graphics.get(resolve(get('iconSpriteFemale', ''))),
      };
      const female = get('frontPicFemale', '') || get('backPicFemale', '') || get('iconSpriteFemale', '') || paletteOnly ? exportFemaleSprites(ctx, id, femaleSources) : null;
      const withOverworld = overworldFemale ? { ...female, overworld: overworldFemale.overworld!, overworldShiny: overworldFemale.overworldShiny! } : female;
      if (withOverworld) (sprites as { female?: Species['sprites']['female'] }).female = withOverworld;

      const gba = ((): NonNullable<Species['gba']> | undefined => {
        const symbol = (name: string): string => resolve(get(name, ''));
        const [front, back, palette, shinyPalette, icon] = ['frontPic', 'backPic', 'palette', 'shinyPalette', 'iconSprite'].map((n) => gbaGraphics.get(symbol(n)));
        const styled = /_gba\.png$/.test(front ?? '') || /_gba\.png$/.test(back ?? '');
        const drawn = styled ? exportSprites(ctx, id, { front, back, palette, shinyPalette, icon: undefined }, warnings, '_gba') : null;
        const small = /_gba\.png$/.test(icon ?? '') ? exportIcon(ctx, id, icon!, 'icon_gba.png') : null;
        if (!drawn && !small) return undefined;
        const styledDefines = new Map(defines).set('P_GBA_STYLE_SPECIES_GFX', 'TRUE');
        const field = (name: string): string => source.resolve(get(name, ''), styledDefines);
        const n = (name: string): number => (fields.has(name) ? source.number(get(name), styledDefines) : 0);
        return {
          ...(drawn ? {
            sprites: { front: drawn.front, frontShiny: drawn.frontShiny, back: drawn.back, backShiny: drawn.backShiny, frontFrames: drawn.frontFrames ?? 1 },
            battlePic: { frontY: n('frontPicYOffset'), backY: n('backPicYOffset'), elevation: n('enemyMonElevation'), frontSize: picSize(field('frontPicSize')), backSize: picSize(field('backPicSize')), shadow: shadowOf(body) },
          } : {}),
          ...(small ? { icon: small } : {}),
        };
      })();
      const formInfo = (): Partial<Pick<Species, 'baseSpecies' | 'formKind' | 'forms' | 'formChanges'>> => {
        const changes = formChangeTables.get(resolve(get('formChangeTable', ''))) ?? [];
        const out: { baseSpecies?: SpeciesId; formKind?: SpeciesFormKind; forms?: SpeciesId[]; formChanges?: FormChange[] } = {};
        if (!base) {
          out.baseSpecies = SpeciesId(baseIdOfDex.get(get('natDexNum')) ?? id);
          out.formKind = formKindOf(fields, isTrue);
        } else {
          const table = formTables.get(resolve(get('formSpeciesIdTable', ''))) ?? [];
          const own = table.map(idOf).filter((f) => f !== id && exportedIds.has(f));
          if (own.length > 0) out.forms = own.map(SpeciesId);
        }
        const valid = changes.filter((c) => exportedIds.has(c.into));
        if (valid.length > 0) out.formChanges = valid;
        return out;
      };
      const spritesWithOverworld = overworld ? { ...sprites, ...overworld } : sprites;
      const regionalNumber = base ? regionalOf.get(get('natDexNum')) : undefined;
      if (regionalNumber !== undefined) regional[id] = regionalNumber;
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
        ...wildItems(resolve(get('itemCommon', 'ITEM_NONE')), resolve(get('itemRare', 'ITEM_NONE'))),
        growthRate: constToId(resolve(get('growthRate', 'GROWTH_MEDIUM_FAST')), 'GROWTH_') as GrowthRate,
        heightDm: num('height'),
        weightHg: num('weight'),
        category: stringLiterals(get('categoryName', '""')),
        description: stringLiterals(get('description', '""')),
        ...(isTrue(fields, 'isMythical') ? { mythical: true } : {}),
        ...(isTrue(fields, 'isUltraBeast') ? { ultraBeast: true } : {}),
        // Lo que se puede vetar al sacar una especie al azar (random_mon_generation.c).
        ...(isTrue(fields, 'isRestrictedLegendary') ? { restrictedLegendary: true as const } : {}),
        ...(isTrue(fields, 'isSubLegendary') ? { subLegendary: true as const } : {}),
        ...(isTrue(fields, 'isParadox') ? { paradox: true as const } : {}),
        ...(NEVER_RANDOM.some((name) => isTrue(fields, name)) ? { neverRandom: true as const } : {}),
        // LEGENDARY_PERFECT_IV_COUNT (3 desde la 6.ª generación; el motor los quita en las de antes) o todos (NUM_STATS).
        ...(fields.has('perfectIVCount') ? { perfectIvs: get('perfectIVCount').trim() === 'NUM_STATS' ? 6 : 3 } : {}),
        // isFrontierBanned: no puede entrar en el Frente Batalla (AppendIfValid de frontier_util.c).
        ...(fields.has('isSkyBattleBanned') ? { skyBattleBanned: true } : {}),
        ...(isTrue(fields, 'isFrontierBanned') ? { frontierBanned: true } : {}),
        levelUpMoves: levelUpMoves.map((m) => ({ level: m.level, moveId: MoveId(constToId(m.moveId, 'MOVE_')) })),
        ...(teachable.length > 0 ? { teachableMoves: teachable.map((m) => MoveId(constToId(m, 'MOVE_'))) } : {}),
        evolutions,
        sprites: spritesWithOverworld,
        // Posición en combate: desplazamientos de las imágenes y altura del rival (si flota).
        // El tamaño de cada dibujo (de 8 en 8, para las animaciones) y la sombra del rival (B_ENEMY_MON_SHADOW_STYLE).
        battlePic: {
          frontY: num('frontPicYOffset'), backY: num('backPicYOffset'), elevation: num('enemyMonElevation'),
          frontSize: picSize(resolve(get('frontPicSize', ''))), backSize: picSize(resolve(get('backPicSize', ''))), shadow: shadowOf(body),
        },
        ...(gba ? { gba } : {}),
        ...(eggGroups.length > 0 ? { eggGroups } : {}),
        ...(eggMoves.length > 0 ? { eggMoves: eggMoves.map((m) => MoveId(constToId(m, 'MOVE_'))) } : {}),
        ...formInfo(),
        ...(fields.has('forceTeraType') ? { forceTeraType: constToId(fields.get('forceTeraType') ?? '', 'TYPE_') } : {}),
      });
      state.exportedSpecies.add(id);
      const gbaDefines = new Map(defines).set('P_GBA_STYLE_SPECIES_GFX', 'TRUE');
      const gbaAnim = (name: string, prefix: string): string | undefined => new RegExp(`^${prefix}(\\w+)`).exec(source.resolve(get(name, ''), gbaDefines))?.[1];
      const frames = [...resolve(get('frontAnimFrames', '')).matchAll(/ANIMCMD_FRAME\(\s*(\d+)\s*,\s*(\d+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
      const frontAnim = /^ANIM_(\w+)/.exec(resolve(get('frontAnimId', '')))?.[1];
      const backAnim = /^BACK_ANIM_(\w+)/.exec(resolve(get('backAnimId', '')))?.[1];
      const delay = num('frontAnimDelay');
      monAnimations[id] = {
        front: frontAnim ?? 'V_SQUISH_AND_BOUNCE',
        ...(delay ? { delay } : {}),
        ...(frames.length > 0 ? { frames } : {}),
        ...(backAnim && backAnim !== 'NONE' ? { back: backAnim } : {}),
        ...(source.resolve(get('noFlip', 'FALSE'), defines) === 'TRUE' ? { noFlip: true } : {}),
      };
      // Con los dibujos de Game Boy Advance, algunos se mueven de otra forma.
      if (gba?.sprites) {
        const other = { front: gbaAnim('frontAnimId', 'ANIM_'), back: gbaAnim('backAnimId', 'BACK_ANIM_'), delay: source.number(get('frontAnimDelay'), gbaDefines), noFlip: /TRUE|P_GBA_STYLE/.test(get('noFlip', 'FALSE')) };
        const changed = { ...(other.front && other.front !== frontAnim ? { front: other.front } : {}), ...(other.back && other.back !== backAnim ? { back: other.back } : {}), ...(other.delay !== delay ? { delay: other.delay } : {}), ...(other.noFlip !== !!monAnimations[id]!.noFlip ? { noFlip: other.noFlip } : {}) };
        if (Object.keys(changed).length > 0) monAnimations[id] = { ...monAnimations[id]!, gba: changed };
      }
      const cry = resolve(get('cryId', ''));
      if (cry.startsWith('CRY_')) state.speciesCries.set(id, constToId(cry, 'CRY_'));
    }

    // Por número; dentro del mismo número, la base primero y luego sus formas en el orden del original.
    species.sort((a, b) => a.nationalDex - b.nationalDex || Number(!!a.baseSpecies) - Number(!!b.baseSpecies));
    exportEggGraphics(ctx, warnings);
    const out = join(ctx.dataDir, 'species.json');
    writeJson(out, species);
    // El número en la Pokédex regional no es del catálogo: cada juego tiene la suya.
    const regionalOut = join(ctx.dataDir, 'regional_dex.json');
    writeJson(regionalOut, regional);
    const animSource = source.read('src/pokemon_animation.c');
    const backSets = Object.fromEntries([...animSource.matchAll(/\[\(BACK_ANIM_(\w+) - 1\) \* 3\]\s*=\s*([^\n]+)/g)].map((m) => [m[1] ?? '', [...(m[2] ?? '').matchAll(/ANIM_(\w+)/g)].map((a) => a[1] ?? '')]));
    const natures = Object.fromEntries([...source.read('src/pokemon.c').matchAll(/\[NATURE_(\w+)\]\s*=\s*\{([\s\S]*?)\n\s{4}\}/g)].flatMap((m) => {
      const back = /\.backAnim\s*=\s*(\d+)/.exec(m[2] ?? '')?.[1];
      return back === undefined ? [] : [[(m[1] ?? '').toLowerCase(), Number(back)]];
    }));
    const animOut = join(ctx.dataDir, 'mon_animations.json');
    writeJson(animOut, { species: monAnimations, backSets, natures });
    return { name: 'species', outputs: [out, regionalOut, animOut], count: species.length, warnings };
  },
};

/** itemCommon e itemRare: lo que llevan los salvajes. */
const wildItems = (common: string, rare: string): Pick<Species, 'wildItems'> => {
  const id = (c: string): string | undefined => (/^ITEM_/.test(c) && !isNoneConstant(c) ? constToId(c, 'ITEM_') : undefined);
  const [c, r] = [id(common), id(rare)];
  return c || r ? { wildItems: { ...(c ? { common: c } : {}), ...(r ? { rare: r } : {}) } } : {};
};

/** Los tipos de una especie, sin repetir. */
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

/** Las evoluciones de una especie con sus condiciones. */
const parseEvolutions = (
  expr: string,
  resolve: (e: string) => string,
  evaluate: (e: string) => number,
  self: string,
  idOf: (constant: string) => string,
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
      into: SpeciesId(idOf(into)),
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
      case 'LEVEL_BATTLE_ONLY':
        return [withConditions(targetRaw, { kind: 'battle_level', level: evaluate(paramRaw) })];
      case 'BATTLE_END':
        return [withConditions(targetRaw, { kind: 'battle_end' })];
      case 'SPLIT_FROM_EVO':
        // {EVO_SPLIT_FROM_EVO, SPECIES_NINJASK, SPECIES_SHEDINJA}: al evolucionar en Ninjask aparece Shedinja.
        return [withConditions(targetRaw, { kind: 'split', from: SpeciesId(idOf(paramRaw)) })];
      case 'SPIN':
        return [withConditions(targetRaw, { kind: 'spin', spin: constToId(paramRaw, 'SPIN_') })];
      case 'SCRIPT_TRIGGER':
        return [withConditions(targetRaw, { kind: 'script', trigger: constToId(paramRaw, 'EVO_TRIGGER_') })];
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
    const [kind = '', a = '', b = '', c = ''] = braceList(group).map((x) => resolve(x.trim()));
    const time = (t: string) => constToId(t, 'TIME_') as 'morning' | 'day' | 'evening' | 'night';
    switch (kind) {
      // FRIENDSHIP_EVO_THRESHOLD (pokemon.c): 160 desde la 8.ª generación; el motor pone 220 en las de antes.
      case 'IF_MIN_FRIENDSHIP': return { kind: 'min_friendship', value: a === 'FRIENDSHIP_EVO_THRESHOLD' ? 160 : evaluate(a) };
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
      case 'IF_TYPE_IN_PARTY': return { kind: 'type_in_party', type: constToId(a, 'TYPE_') };
      case 'IF_WEATHER': return { kind: 'map_weather', weather: constToId(a, 'WEATHER_') };
      case 'IF_AMPED_NATURE': return { kind: 'nature', mood: 'amped' };
      case 'IF_LOW_KEY_NATURE': return { kind: 'nature', mood: 'low_key' };
      case 'IF_CURRENT_DAMAGE_GE': return { kind: 'missing_hp', value: evaluate(a) };
      case 'IF_MIN_OVERWORLD_STEPS': return { kind: 'overworld_steps', count: evaluate(a) };
      case 'IF_CRITICAL_HITS_GE': return { kind: 'critical_hits', count: evaluate(a) };
      case 'IF_RECOIL_DAMAGE_GE': return { kind: 'recoil_damage', value: evaluate(a) };
      case 'IF_USED_MOVE_X_TIMES': return { kind: 'used_move', moveId: constToId(a, 'MOVE_'), count: evaluate(b) };
      case 'IF_DEFEAT_X_WITH_ITEMS': return { kind: 'defeat_with_item', speciesId: constToId(a, 'SPECIES_'), itemId: constToId(b, 'ITEM_'), count: evaluate(c) };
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
  const re = /(g\w+)\s*\[\]\s*=\s*INC(?:GFX|BIN)_(?:U(?:8|16|32)|COMP)\s*\(\s*"([^"]+)"/g;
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

/**
 * Sprites de hembra: los dibujos propios (front/back/icon con sufijo `_f`) o, si solo cambia la paleta, los de la
 * especie con la paleta de hembra.
 */
const exportFemaleSprites = (ctx: ExtractContext, id: string, src: SpriteSources): NonNullable<Species['sprites']['female']> | null => {
  const root = ctx.source.root;
  const rel = (name: string): string => `pokemon/${id}/${name}`;
  const target = (name: string): string => join(ctx.assetsDir, rel(name));
  const load = (path: string | undefined): Buffer | null => (path && existsSync(join(root, path)) ? readFileSync(join(root, path)) : null);
  const palette = (path: string | undefined) => (path && existsSync(join(root, path)) ? parseJascPal(readFileSync(join(root, path), 'utf8')) : null);
  const normal = palette(src.palette);
  const shiny = palette(src.shinyPalette);
  if (!normal || !shiny) return null;
  const out: { -readonly [K in keyof NonNullable<Species['sprites']['female']>]?: NonNullable<Species['sprites']['female']>[K] } = {};
  const front = load(src.front);
  if (front) {
    out.frontFrames = Math.max(1, Math.round(readHeader(readChunks(front)).height / FRAME));
    writeBinary(target('front_f.png'), repalette(front, normal));
    writeBinary(target('front_shiny_f.png'), repalette(front, shiny));
    out.front = rel('front_f.png');
    out.frontShiny = rel('front_shiny_f.png');
  }
  const back = load(src.back);
  if (back) {
    writeBinary(target('back_f.png'), repalette(back, normal));
    writeBinary(target('back_shiny_f.png'), repalette(back, shiny));
    out.back = rel('back_f.png');
    out.backShiny = rel('back_shiny_f.png');
  }
  const icon = load(src.icon);
  const plte = icon ? readChunks(icon).find((c) => c.type === 'PLTE') : undefined;
  if (icon && plte) {
    const colors = Array.from({ length: plte.data.length / 3 }, (_, i) => [plte.data[i * 3] ?? 0, plte.data[i * 3 + 1] ?? 0, plte.data[i * 3 + 2] ?? 0] as const);
    writeBinary(target('icon_f.png'), repalette(icon, colors));
    out.icon = rel('icon_f.png');
  }
  return Object.keys(out).length > 0 ? out : null;
};

/** Copia los PNG indexados aplicando la paleta normal/shiny e índice 0 transparente. */
const exportSprites = (ctx: ExtractContext, id: string, src: SpriteSources, warnings: string[], suffix = ''): Species['sprites'] => {
  const root = ctx.source.root;
  const rel = (name: string): string => `pokemon/${id}/${name}`;
  const target = (name: string): string => join(ctx.assetsDir, rel(name));
  const load = (path: string | undefined): Buffer | null => {
    if (!path) return null;
    const pngPath = join(root, path);
    return existsSync(pngPath) ? readFileSync(pngPath) : null;
  };
  const palette = (path: string | undefined) => (path && existsSync(join(root, path)) ? parseJascPal(readFileSync(join(root, path), 'utf8')) : null);

  // Regeneración por tandas (PIPELINE_RESUME=1): los sprites ya escritos se dejan como están y,
  // pasado PIPELINE_BUDGET_MS, el resto se deja para la siguiente pasada.
  const rels = { front: rel(`front${suffix}.png`), frontShiny: rel(`front_shiny${suffix}.png`), back: rel(`back${suffix}.png`), backShiny: rel(`back_shiny${suffix}.png`), icon: rel('icon.png') };
  if (process.env['PIPELINE_RESUME'] === '1') {
    const done = (suffix !== '' || existsSync(target('icon.png'))) && existsSync(target(`back_shiny${suffix}.png`)) && existsSync(target(`front_shiny${suffix}.png`));
    const outOfTime = Date.now() - SPRITE_START > Number(process.env['PIPELINE_BUDGET_MS'] ?? Infinity);
    if (done || outOfTime) {
      if (!done) warnings.push(`${id}: sprites pendientes (siguiente pasada)`);
      const frontPng = done ? readFileSync(target(`front${suffix}.png`)) : null;
      return { ...rels, frontFrames: frontPng ? Math.max(1, Math.round(readHeader(readChunks(frontPng)).height / FRAME)) : 1 };
    }
  }
  const normal = palette(src.palette);
  const shiny = palette(src.shinyPalette);
  const front = load(src.front);
  const back = load(src.back);
  const icon = load(src.icon);
  let frontFrames = 1;

  if (front && normal && shiny) {
    frontFrames = Math.max(1, Math.round(readHeader(readChunks(front)).height / FRAME));
    writeBinary(target(`front${suffix}.png`), repalette(front, normal));
    writeBinary(target(`front_shiny${suffix}.png`), repalette(front, shiny));
  } else warnings.push(`${id}: sprite frontal o paletas no encontrados`);
  if (back && normal && shiny) {
    writeBinary(target(`back${suffix}.png`), repalette(back, normal));
    writeBinary(target(`back_shiny${suffix}.png`), repalette(back, shiny));
  } else warnings.push(`${id}: sprite trasero no encontrado`);
  if (icon) {
    // Los iconos ya traen su paleta compartida embebida: solo marcamos la transparencia.
    const chunks = readChunks(icon);
    const plte = chunks.find((c) => c.type === 'PLTE');
    if (plte) {
      const colors = Array.from({ length: plte.data.length / 3 }, (_, i) => [plte.data[i * 3] ?? 0, plte.data[i * 3 + 1] ?? 0, plte.data[i * 3 + 2] ?? 0] as const);
      writeBinary(target('icon.png'), repalette(icon, colors));
    }
  } else if (!suffix) warnings.push(`${id}: icono no encontrado`);

  return {
    front: rel(`front${suffix}.png`),
    frontShiny: rel(`front_shiny${suffix}.png`),
    frontFrames,
    back: rel(`back${suffix}.png`),
    backShiny: rel(`back_shiny${suffix}.png`),
    icon: rel('icon.png'),
  };
};

/** Tipo de forma según los flags de gSpeciesInfo. */
const formKindOf = (fields: Map<string, string>, isTrue: (f: Map<string, string>, n: string) => boolean): SpeciesFormKind => {
  if (isTrue(fields, 'isMegaEvolution')) return 'mega';
  if (isTrue(fields, 'isPrimalReversion')) return 'primal';
  if (isTrue(fields, 'isGigantamax')) return 'gigantamax';
  if (isTrue(fields, 'isUltraBurst')) return 'ultra_burst';
  if (isTrue(fields, 'isTeraForm')) return 'tera';
  if (isTrue(fields, 'isTotem')) return 'totem';
  if (isTrue(fields, 'isAlolanForm')) return 'alola';
  if (isTrue(fields, 'isGalarianForm')) return 'galar';
  if (isTrue(fields, 'isHisuianForm')) return 'hisui';
  if (isTrue(fields, 'isPaldeanForm')) return 'paldea';
  return 'other';
};

/** static const u16 sXFormSpeciesIdTable[] = { SPECIES_A, SPECIES_B, FORM_SPECIES_END }; (o MOVE_X, …, MOVE_UNAVAILABLE). */
const parseU16Tables = (ctx: ExtractContext, path: string, token = 'SPECIES', skip: readonly string[] = []): Map<string, string[]> => {
  const text = ctx.source.readPreprocessed(path);
  const tables = new Map<string, string[]>();
  const re = new RegExp(`${token}_[A-Z0-9_]+`, 'g');
  for (const m of text.matchAll(/(s\w+)\s*\[\]\s*=\s*\{([\s\S]*?)\};/g)) {
    tables.set(m[1] ?? '', [...(m[2] ?? '').matchAll(re)].map((x) => x[0]).filter((x) => !skip.includes(x)));
  }
  return tables;
};

/** static const struct FormChange sXFormChangeTable[] = { {FORM_CHANGE_X, SPECIES_Y, arg…}, … }; */
const parseFormChangeTables = (ctx: ExtractContext, path: string, idOf: (c: string) => string): Map<string, FormChange[]> => {
  const text = ctx.source.readPreprocessed(path);
  const tables = new Map<string, FormChange[]>();
  for (const m of text.matchAll(/(s\w+)\s*\[\]\s*=\s*\{([\s\S]*?)\n\};/g)) {
    const changes: FormChange[] = [];
    for (const e of (m[2] ?? '').matchAll(/\{\s*(FORM_CHANGE_\w+)\s*(?:,([^{}]*))?\}/g)) {
      const method = (e[1] ?? '').replace(/^FORM_CHANGE_/, '').toLowerCase();
      if (method === 'terminator') continue;
      const [into = '', ...args] = (e[2] ?? '').split(',').map((x) => x.trim()).filter(Boolean);
      if (!into.startsWith('SPECIES_')) continue;
      changes.push({ method, into: SpeciesId(idOf(into)), ...(args.length > 0 ? { args } : {}) });
    }
    tables.set(m[1] ?? '', changes);
  }
  return tables;
};

/**
 * Gráficos del huevo (graphics/pokemon/egg, paleta gMonPalette_Egg): el sprite (2 fotogramas), las grietas de
 * la eclosión (4 fotogramas de 32×32, sEggHatchTiles), los trozos de cáscara (sEggShardTiles) y el icono.
 */
/** Un icono suelto, con su propia paleta. */
const exportIcon = (ctx: ExtractContext, id: string, path: string, name: string): string | null => {
  const file = join(ctx.source.root, path);
  if (!existsSync(file)) return null;
  const png = readFileSync(file);
  const plte = readChunks(png).find((c) => c.type === 'PLTE');
  if (!plte) return null;
  const colors = Array.from({ length: plte.data.length / 3 }, (_, i) => [plte.data[i * 3] ?? 0, plte.data[i * 3 + 1] ?? 0, plte.data[i * 3 + 2] ?? 0] as const);
  writeBinary(join(ctx.assetsDir, 'pokemon', id, name), repalette(png, colors));
  return `pokemon/${id}/${name}`;
};

/** Guarda los dibujos del huevo. */
const exportEggGraphics = (ctx: ExtractContext, warnings: string[]): void => {
  const dir = join(ctx.source.root, 'graphics/pokemon/egg');
  const palPath = join(dir, 'normal.pal');
  if (!existsSync(palPath)) {
    warnings.push('Sin gráficos del huevo');
    return;
  }
  const pal = parseJascPal(readFileSync(palPath, 'utf8'));
  for (const name of ['anim_front', 'hatch', 'shard']) {
    const png = join(dir, `${name}.png`);
    if (existsSync(png)) writeBinary(join(ctx.assetsDir, 'pokemon/egg', `${name === 'anim_front' ? 'front' : name}.png`), repalette(readFileSync(png), pal));
  }
  const icon = join(dir, 'icon.png');
  if (existsSync(icon)) {
    const data = readFileSync(icon);
    const plte = readChunks(data).find((c) => c.type === 'PLTE');
    if (plte) {
      const colors = Array.from({ length: plte.data.length / 3 }, (_, i) => [plte.data[i * 3] ?? 0, plte.data[i * 3 + 1] ?? 0, plte.data[i * 3 + 2] ?? 0] as const);
      writeBinary(join(ctx.assetsDir, 'pokemon/egg/icon.png'), repalette(data, colors));
    }
  }
};

/**
 * Sprite del Pokémon en el mapa (OVERWORLD(sPicTable_X, …, gOverworldPalette_X, gShinyOverworldPalette_X)): 6
 * fotogramas (abajo, arriba, izquierda; quieto y andando). Se exporta como las hojas de personajes del motor
 * (3 columnas × 4 filas, la derecha en espejo), normal y variocolor. Lo usan los Pokémon de la guardería.
 */
const exportOverworld = (
  ctx: ExtractContext,
  id: string,
  body: string,
  graphics: Map<string, string>,
  warnings: string[],
  female = false,
): Pick<Species['sprites'], 'overworld' | 'overworldShiny' | 'overworldSize' | 'overworldShadow' | 'overworldTracks'> | null => {
  const m = /OVERWORLD\s*\(\s*sPicTable_(\w+)\s*,\s*SIZE_(\d+)x\d+[\s\S]*?(gOverworldPalette_\w+)\s*,\s*(gShinyOverworldPalette_\w+)/.exec(body);
  if (!m) return null;
  // OVERWORLD_FEMALE(sPicTable_XF, …): la hembra, con su propia paleta si la tiene.
  const f = female ? /OVERWORLD_FEMALE\s*\(\s*sPicTable_(\w+)([^)]*)\)/.exec(body) : null;
  if (female && !f) return null;
  const palettes = [...(f?.[2] ?? '').matchAll(/g(?:Shiny)?OverworldPalette\w+/g)].map((x) => x[0]);
  const pic = graphics.get(`gObjectEventPic_${f?.[1] ?? m[1]}`);
  const normalPal = graphics.get(palettes[0] ?? m[3] ?? '');
  const shinyPal = graphics.get(palettes[1] ?? m[4] ?? '');
  const root = ctx.source.root;
  if (!pic || !normalPal || !existsSync(join(root, pic)) || !existsSync(join(root, normalPal))) return null;
  const size = Number(m[2]) || 32;
  const names = female ? ['overworld_f.png', 'overworld_shiny_f.png'] as const : ['overworld.png', 'overworld_shiny.png'] as const;
  const tracks = tracksOf(/OVERWORLD\s*\([^)]*\)/.exec(body)?.[0] ?? '');
  const shadow = /SHADOW_SIZE_(\w+)/.exec(m[0])?.[1]?.toLowerCase();
  const rel = (name: string): string => `pokemon/${id}/${name}`;
  const target = (name: string): string => join(ctx.assetsDir, rel(name));
  const done = process.env['PIPELINE_RESUME'] === '1' && existsSync(target(names[0])) && existsSync(target(names[1]));
  const outOfTime = process.env['PIPELINE_RESUME'] === '1' && Date.now() - SPRITE_START > Number(process.env['PIPELINE_BUDGET_MS'] ?? Infinity);
  if (!done && outOfTime) {
    warnings.push(`${id}: sprites pendientes (siguiente pasada)`);
    return { overworld: rel(names[0]), overworldShiny: rel(names[1]), overworldSize: size, ...(shadow === 's' || shadow === 'm' || shadow === 'l' ? { overworldShadow: shadow } : {}), ...(tracks ? { overworldTracks: tracks } : {}) };
  }
  if (!done) {
    for (const [name, palPath] of [[names[0], normalPal], [names[1], shinyPal ?? normalPal]] as const) {
      if (!existsSync(join(root, palPath))) continue;
      const image = spriteRgba(join(root, pic), parseJascPal(readFileSync(join(root, palPath), 'utf8')));
      const frames = Array.from({ length: Math.max(1, Math.floor(image.width / size)) }, (_, i) => crop(image, i * size, 0, size, size));
      const at = (i: number) => frames[i] ?? frames[0];
      const rows = [[0, 1, 1], [2, 3, 3], [4, 5, 5]].map((row) => row.map((i) => at(i)));
      const sheet = new Uint8Array(size * 3 * size * 4 * 4);
      const put = (img: { rgba: Uint8Array } | undefined, col: number, row: number, flip: boolean): void => {
        if (!img) return;
        for (let y = 0; y < size; y++) {
          for (let x = 0; x < size; x++) {
            const from = (y * size + (flip ? size - 1 - x : x)) * 4;
            sheet.set(img.rgba.subarray(from, from + 4), ((row * size + y) * size * 3 + col * size + x) * 4);
          }
        }
      };
      rows.forEach((row, r) => row.forEach((img, c) => put(img, c, r, false)));
      (rows[2] ?? []).forEach((img, c) => put(img, c, 3, true));
      writeBinary(target(name), encodeRgba(size * 3, size * 4, sheet));
    }
  }
  if (!existsSync(target(names[0]))) {
    warnings.push(`${id}: sin sprite de mapa`);
    return null;
  }
  return { overworld: rel(names[0]), overworldShiny: rel(names[1]), overworldSize: size, ...(shadow === 's' || shadow === 'm' || shadow === 'l' ? { overworldShadow: shadow } : {}), ...(tracks ? { overworldTracks: tracks } : {}) };
};
