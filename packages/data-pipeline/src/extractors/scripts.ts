import { KANTO_CONSTANTS } from './kanto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BEHAVIOR_SCRIPTS, type MapScriptTableEntry, type MapScripts, type ScriptArg, type ScriptCommand, type ScriptData, type ScriptLabel, type FeatureId } from '@pokejs/core';
import { collectDefines, evalExpr, type Defines } from '../lib/c/preprocessor';
import { objectEventGfxIds } from '../lib/objectEvents';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { writeJson } from '../lib/io';
import { machineNumbers } from '../lib/machines';
import { baseForm, itemAliases } from '../lib/names';
import { KANTO_GIFT_SCRIPTS } from './specialEvents';
import { helpContexts, KANTO_ADDITIONS, kantoOriginalScripts, withAdditions } from '../lib/originalScripts';
import { leafGreenDefines, menuActions, SHARED_PRIZE, withSharedPrize } from '../lib/sharedPrizes';
import { INITIAL_SCOPE, SOURCE_PATHS } from '../config';

/** Etiqueta en bruto tal y como aparece en el .inc. */
interface RawLabel {
  readonly name: string;
  readonly lines: string[];
  /** Etiqueta que viene justo después en el fichero (para el fallthrough). */
  next?: string;
}

/** Las macros de movimiento (asm/macros/movement.inc): si una etiqueta solo contiene estas, es una lista de pasos. */
let movementOps: ReadonlySet<string> = new Set();
/** ¿Es una orden de una lista de movimientos? */
const isMovementOp = (op: string): boolean => movementOps.has(op);

/**
 * Convierte los scripts de eventos (.inc) en scripts.json.
 * Solo exporta las etiquetas alcanzables desde los mapas exportados
 * (scripts de mapa, objetos, disparadores y carteles) y todo lo que ellas usan.
 */
/** Las que el motor entiende enteras (multi_2_vs_2, el combate con pareja): no se abren. */
const WHOLE_MACROS = /^multi_(2_vs_[12]|wild|do|fixed)/;

/** Los textos que cambian con una función opcional. */
const SCRIPT_VARIANTS: readonly { readonly feature: FeatureId; readonly define: string; readonly file: string; /** Con qué valor se lee y qué valores de la función lo piden, si no es un sí o no; entonces cuentan también los scripts. */ readonly choice?: { readonly value: string; readonly values: readonly string[] } }[] = [
  { feature: 'berries.sixStages', define: 'OW_BERRY_SIX_STAGES', file: 'data/scripts/berry_tree.inc' },
  ...['MtChimney', 'Route109_SeashoreHouse'].map((map) => ({
    feature: 'items.showDescription' as const, define: 'OW_SHOW_ITEM_DESCRIPTIONS', file: `data/maps/${map}/scripts.inc`, choice: { value: '2', values: ['first', 'always'] },
  })),
];

/** Las órdenes que en el original llevan el nombre de un sitio, con el de lo que hacen. */
const GENERIC_OPS: Readonly<Record<string, string>> = {
  // Los guiones del Regalo Misterioso: sus saltos son relativos porque se cargan en la RAM; aquí son los de siempre.
  returnram: 'return', setmonmodernfatefulencounter: 'setmodernfatefulencounter',
  warpmossdeepgym: 'warp_in_place', trainerbattle_lavaridge: 'trainerbattle_buried',
};
/** Lo que pasa a cada paso en algunos sitios (setstepcallback), con el nombre de lo que es. */
const STEP_CALLBACKS: Readonly<Record<string, string>> = { STEP_CB_SOOTOPOLIS_ICE: 'thin_ice', STEP_CB_PACIFIDLOG_BRIDGE: 'log_bridge', STEP_CB_FORTREE_BRIDGE: 'swaying_bridge' };

export const scriptsExtractor: Extractor = {
  name: 'scripts',
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const { source } = ctx;
    const warnings: string[] = [];
    // Constantes de scripts (MALE/FEMALE, DIR_*, YES/NO…) además de la configuración.
    const defines = collectDefines(
      ['include/constants/global.h', 'include/constants/event_objects.h', 'include/constants/metatile_labels.h',
        'include/constants/weather.h', 'include/constants/script_menu.h', 'include/constants/berry.h',
        // Tipos de pantalla del sistema de frases y valores de la tele (EASY_CHAT_TYPE_*, PLAYERS_HOUSE_TV_*).
        'include/constants/easy_chat.h', 'include/constants/tv.h',
        // El resto de cabeceras de constantes (MAUVILLE_MAN_*, …): cualquier #define que usen los scripts.
        ...readdirSync(join(source.root, 'include/constants')).filter((f) => f.endsWith('.h')).map((f) => `include/constants/${f}`)].map((f) => source.read(f)),
      new Map(source.defines),
    );
    const kanto = source.version === 'firered';
    // Cuántas tablas tiene la Cueva Cambiante: la constante la escribe al compilar la herramienta que lee wild_encounters.json.
    defines.set('NUM_ALTERING_CAVE_TABLES', String([...source.read('src/data/wild_encounters.json').matchAll(/"map":\s*"MAP_ALTERING_CAVE"/g)].length));
    if (ctx.original) for (const [name, value] of helpContexts(ctx.original)) defines.set(name, value);
    movementOps = new Set([...source.read('asm/macros/movement.inc').matchAll(/^\s*create_movement_action\s+(\w+)/gm)].map((m) => m[1] ?? ''));
    // Los textos .braille se convierten como AsmFile::ReadBraille (tools/preproc).
    setBrailleEncoding(source.read('tools/preproc/asm_file.cpp'), defines);
    // Enumeraciones usadas como valores en comparaciones (PC_LOCATION_*).
    for (const [k, v] of source.enumValues(source.read('include/constants/field_specials.h'), 'PC_LOCATION_OTHER')) defines.set(k, String(v));
    for (const [k, v] of source.enumValues(source.read('include/constants/field_specials.h'), 'SCROLL_MULTI_NONE')) defines.set(k, String(v));
    // Plantas de los grandes almacenes de Lilycove (VAR_DEPT_STORE_FLOOR, enum DeptStoreFloorNumber).
    for (const [k, v] of source.enumValues(source.read('include/constants/field_specials.h'), 'DEPT_STORE_FLOORNUM_B4F')) defines.set(k, String(v));
    // Categorías de concurso (CONTEST_CATEGORY_*, enum de global.h) para los switch de VAR_CONTEST_CATEGORY.
    for (const [k, v] of source.enumValues(source.read('include/constants/global.h'), 'CONTEST_CATEGORY_COOL')) defines.set(k, String(v));
    // Intercambios dentro del juego (INGAME_TRADE_*) y modos de chooseboxmon (SELECT_PC_MON_*).
    for (const [k, v] of source.enumValues(source.read('include/constants/trade.h'), 'INGAME_TRADE_SEEDOT')) defines.set(k, String(v));
    for (const [k, v] of source.enumValues(source.read('include/constants/party_menu.h'), 'SELECT_PC_MON_NORMAL')) defines.set(k, String(v));
    // Y el resto de enum de include/constants (COMPARE_SIZE_* de pokemon_size_record.h…): solo para los valores que
    // usen los scripts en una comparación (goto_if_*, compare, case, setvar). En el resto de argumentos el motor puede
    // esperar el nombre (los menús MULTI_* de multichoice, por ejemplo), así que ahí no se tocan.
    const comparisonEnums = new Map<string, number>();
    for (const file of readdirSync(join(source.root, 'include/constants')).filter((f) => f.endsWith('.h'))) {
      const text = source.read(`include/constants/${file}`).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
      for (const m of text.matchAll(/\benum\b[^{;]*\{([^}]*)\}/g)) {
        const first = /([A-Za-z_]\w*)/.exec(m[1] ?? '')?.[1];
        if (!first) continue;
        try {
          for (const [k, v] of source.enumValues(m[0], first, defines)) if (!defines.has(k)) comparisonEnums.set(k, v);
        } catch {
          // Un enum con valores que no se pueden calcular aquí: se deja.
        }
      }
    }

    // Macros que se expanden aquí (las demás las entiende el motor como comandos).
    // Para las condiciones de las macros: constantes, enum y variables con su número.
    macroResolver = (name) => {
      const e = comparisonEnums.get(name);
      if (e !== undefined) return e;
      if (!defines.has(name)) return undefined;
      try {
        return evalExpr(name, defines);
      } catch {
        return undefined;
      }
    };
    const macros = parseMacros(source.read('asm/macros/event.inc'), EXPANDED_MACROS);
    // Las de la Colina Entrenador (asm/macros/trainer_hill.inc): setvar VAR_0x8004 + special CallTrainerHillFunction.
    // Y las del Frente Batalla y las Carpas (asm/macros/battle_frontier/*.inc, battle_tent.inc): setvar VAR_0x8004 +
    // special Call…Func(tion).
    const facilityMacroFiles = ['asm/macros/trainer_hill.inc', ...(source.version === 'firered' ? ['asm/macros/trainer_tower.inc'] : []), 'asm/macros/battle_tent.inc',
      ...readdirSync(join(source.root, 'asm/macros/battle_frontier')).filter((f) => f.endsWith('.inc')).map((f) => `asm/macros/battle_frontier/${f}`)];
    for (const file of facilityMacroFiles) {
      const text = source.read(file);
      for (const [name, macro] of parseMacros(text, [...text.matchAll(/\.macro\s+(\w+)/g)].map((m) => m[1] ?? '').filter((name) => !WHOLE_MACROS.test(name)))) macros.set(name, macro);
    }

    for (const [name, macro] of safariMacros(source.version === 'firered' ? 'SAFARI_ACTIONS_FRLG' : 'SAFARI_ACTIONS_RSE', source.read('src/data/safaris.h'), source.enumValues(source.read('include/constants/safaris.h'), 'SAFARI_EVENT_NONE'))) macros.set(name, macro);

    // 1) Leer todas las etiquetas de los mapas exportados y de los scripts/textos comunes.
    const files = [
      // Los mapas que comparten scripts (las bases secretas) no tienen scripts.inc propio.
      ...INITIAL_SCOPE.maps.map((m) => `${SOURCE_PATHS.mapsDir}/${m}/scripts.inc`).filter((f) => existsSync(join(source.root, f))),
      // Scripts comunes que no están en data/scripts (Common_EventScript_NameReceivedPartyMon…).
      'data/event_scripts.s',
      ...readdirSync(join(source.root, 'data/scripts')).filter((f) => f.endsWith('.inc')).map((f) => `data/scripts/${f}`),
      ...readdirSync(join(source.root, 'data/text')).filter((f) => f.endsWith('.inc')).map((f) => `data/text/${f}`),
    ];
    // Las macros que un scripts.inc define para sí (setitemandprice del servicio de canje del Frente).
    for (const file of files) {
      const text = source.read(file);
      const names = [...text.matchAll(/^\s*\.macro\s+(\w+)/gm)].map((m) => m[1] ?? '');
      if (names.length > 0) for (const [name, macro] of parseMacros(text, names)) macros.set(name, macro);
    }
    // .set NAME, VALOR de los scripts comunes (ITEMID = VAR_0x8000 en obtain_item.inc).
    for (const file of files) {
      for (const m of source.read(file).matchAll(/^\s*\.(?:set|equ)\s+(\w+)\s*,\s*(\w+)\s*$/gm)) if (!defines.has(m[1] ?? '')) defines.set(m[1] ?? '', m[2] ?? '');
    }
    // Lo que los scripts guardan tras un ajuste y no estorba apagado: entra siempre, y el motor decide si pasa.
    for (const name of ['OW_BERRY_MUTATIONS', 'OW_BERRY_MULCH_USAGE', 'OW_BERRY_WEEDS', 'OW_BERRY_PESTS']) defines.set(name, 'TRUE');
    // Y lo que cambia de texto: sale apagado, con la otra versión en `variants`.
    const scriptVariants = SCRIPT_VARIANTS.filter((v) => files.includes(v.file));
    for (const { define, choice } of scriptVariants) defines.set(define, choice ? '0' : 'FALSE');
    const raw = new Map<string, RawLabel>();
    // Lo que se toma del decompilado original va por delante.
    for (const { text, only } of ctx.original ? [...kantoOriginalScripts(ctx.original), { text: ctx.original.read(KANTO_GIFT_SCRIPTS), only: undefined }] : []) {
      for (const label of parseInc(text, defines)) if (!only || only.includes(label.name)) raw.set(label.name, label);
    }
    for (const file of files) {
      for (const label of parseInc(source.read(file), defines)) {
        if (!raw.has(label.name)) raw.set(label.name, label);
      }
    }
    // Un guion común puede usar un texto que está en un mapa del otro juego (Common_Text_LookCloserAtMap, en LittlerootTown_BrendansHouse_2F).
    for (const map of readdirSync(join(source.root, SOURCE_PATHS.mapsDir))) {
      const file = `${SOURCE_PATHS.mapsDir}/${map}/scripts.inc`;
      if (INITIAL_SCOPE.maps.includes(map) || !existsSync(join(source.root, file))) continue;
      for (const label of parseInc(source.read(file), defines)) if (label.name.includes('_Text_') && !raw.has(label.name)) raw.set(label.name, label);
    }
    for (const name of new Set(ctx.original ? KANTO_ADDITIONS.map((a) => a.label) : [])) {
      const label = raw.get(name);
      if (!label) throw new Error(`Falta el guion ${name}`);
      raw.set(name, { ...label, lines: withAdditions(name, label.lines, KANTO_ADDITIONS) });
    }

    // El premio del Casino que solo da Verde Hoja: su Pokémon y su precio, de la rama de esa versión.
    const prizes = kanto ? raw.get(SHARED_PRIZE.choose) : undefined;
    if (prizes) {
      const file = `${SOURCE_PATHS.mapsDir}/CeladonCity_GameCorner_PrizeRoom_Frlg/scripts.inc`;
      const guest = parseInc(source.read(file), leafGreenDefines(defines)).find((l) => l.name === SHARED_PRIZE.source);
      if (!guest) throw new Error(`Falta el guion ${SHARED_PRIZE.source}`);
      raw.set(SHARED_PRIZE.label, { ...guest, name: SHARED_PRIZE.label });
      raw.set(SHARED_PRIZE.choose, { ...prizes, lines: withSharedPrize(prizes.lines, defines) });
    }

    // 2) Raíces: scripts de mapa y scripts de los eventos de cada mapa exportado.
    // EventScript_HiddenItemScript: el objeto y la flag de los escondidos llegan por número (VAR_0x8005 y VAR_0x8004).
    const roots = new Set<string>(['EventScript_HiddenItemScript']);
    const hidden = new Map<string, string>();
    const mapScripts: Record<string, MapScripts> = {};
    for (const map of INITIAL_SCOPE.maps) {
      // Los mapas que comparten scripts (las bases secretas: shared_scripts_map "SecretBase") usan la tabla de ese.
      const shared = (JSON.parse(source.read(`${SOURCE_PATHS.mapsDir}/${map}/map.json`)) as { shared_scripts_map?: string }).shared_scripts_map;
      const table = raw.get(`${shared ?? map}_MapScripts`);
      const ms = table ? parseMapScripts(table, raw, defines, comparisonEnums) : emptyMapScripts();
      mapScripts[map] = ms;
      for (const s of [ms.onTransition, ms.onLoad, ms.onResume, ms.onReturnToField ?? null, ...ms.onFrame.map((e) => e.script), ...ms.onWarpInto.map((e) => e.script)]) {
        if (s) roots.add(s);
      }
      const json = JSON.parse(source.read(`${SOURCE_PATHS.mapsDir}/${map}/map.json`)) as {
        object_events: { script: string }[];
        coord_events: { script?: string }[];
        bg_events: { type?: string; script?: string; item?: string; flag?: string }[];
      };
      for (const e of [...(json.object_events ?? []), ...(json.coord_events ?? []), ...(json.bg_events ?? [])]) {
        if (e.script && e.script !== '0x0') roots.add(e.script);
      }
      for (const b of json.bg_events ?? []) if (b.type === 'hidden_item' && b.item && b.flag) hidden.set(b.flag, b.item);
    }

    // Scripts que lanza el motor sin estar en un mapa (casillas con script, árboles de bayas…).
    for (const label of ctx.state.requiredLabels) roots.add(label);
    // Scripts del agua que lanza el motor según game_config.json (Surf, Cascada, Buceo…).
    const configFile = join(ctx.dataDir, 'game_config.json');
    if (existsSync(configFile)) {
      const config = JSON.parse(readFileSync(configFile, 'utf8')) as {
        field?: { scripts?: Record<string, string>; behaviorScripts?: Record<string, { script: string }>; whiteout?: { beforeScript?: string; cutscene?: { centerScript: string; homeScript: string } } };
        breeding?: { hatchScript?: string };
        behaviorScripts?: Record<string, { script: string }>;
        secretBases?: { scripts: { checkEntrance: string; enter: string; pcCancel?: string; useSecretPower: Record<string, string> } };
        safari?: { scripts: Record<string, string> };
        cruise?: { reachedScript?: string };
        abnormalWeather?: { endScript?: string };
        trainerHill?: { battleScript?: string };
        specials?: { continueAt?: Record<string, string | Record<string, string>> };
        pokedex?: { ratings?: { steps: { text: string }[]; complete: string } };
        visibleWild?: { script: string };
        dexNav?: { scripts: Record<string, string> };
        itemTargets?: { script: string }[];
        specialEvents?: { script?: string }[];
        followers?: { script: string; messages: Record<string, { script: string; list: { script?: string }[] }>; conditional: { script?: string }[] };
        frontier?: { partnerTexts?: Record<string, string[]>; pyramid?: { hintTexts?: string[][][] }; lounges?: { natureGirl?: Record<string, string> }; apprentice?: { texts?: Record<string, string[] | string[][]> } };
      } & { field?: { lapPuzzles?: { script: string }[] } };
      for (const label of Object.values(config.field?.scripts ?? {})) if (label) roots.add(label);
      for (const entry of Object.values(config.field?.behaviorScripts ?? BEHAVIOR_SCRIPTS)) if (entry) roots.add(entry.script);
      const wo = config.field?.whiteout;
      for (const label of [wo?.beforeScript, wo?.cutscene?.centerScript, wo?.cutscene?.homeScript]) if (label) roots.add(label);
      // Casillas con script del juego y bases secretas (los lanza el motor).
      for (const entry of Object.values(config.behaviorScripts ?? {})) roots.add(entry.script);
      const sb = config.secretBases?.scripts;
      if (sb) for (const label of [sb.checkEntrance, sb.enter, ...(sb.pcCancel ? [sb.pcCancel] : []), ...Object.values(sb.useSecretPower)]) roots.add(label);
      // El Pokémon que sigue al jugador (GetFollowerAction llama desde C a los que enseñan cada mensaje).
      if (config.followers) {
        const { script, messages, conditional } = config.followers;
        for (const label of [script, 'EnterPokeballMovement', ...Object.values(messages).flatMap((m) => [m.script, ...m.list.map((x) => x.script)]), ...conditional.map((x) => x.script)]) if (label) roots.add(label);
      }
      if (config.visibleWild) roots.add(config.visibleWild.script);
      for (const label of Object.values(config.dexNav?.scripts ?? {})) roots.add(label);
      for (const t of config.itemTargets ?? []) roots.add(t.script);
      for (const event of config.specialEvents ?? []) if (event.script) roots.add(event.script);
      if (config.breeding?.hatchScript) roots.add(config.breeding.hatchScript);
      for (const label of Object.values(config.safari?.scripts ?? {})) roots.add(label);
      // Los que lanza el motor desde C: la llegada del S.S. Tidal, la apertura de Regice y la vuelta al menú del PC.
      if (config.cruise?.reachedScript) roots.add(config.cruise.reachedScript);
      if (config.abnormalWeather?.endScript) roots.add(config.abnormalWeather.endScript);
      if (config.trainerHill?.battleScript) roots.add(config.trainerHill.battleScript);
      for (const p of config.field?.lapPuzzles ?? []) roots.add(p.script);
      for (const label of Object.values(config.specials?.continueAt ?? {})) for (const l of typeof label === 'string' ? [label] : Object.values(label)) roots.add(l);
      // Los textos de los candidatos a compañero de la Torre (los muestra ShowPartnerCandidateMessage).
      for (const labels of Object.values(config.frontier?.partnerTexts ?? {})) for (const label of labels) roots.add(label);
      // Las pistas tras vencer a un entrenador de la Pirámide (ShowPostBattleHintText, sPostBattleTexts).
      for (const label of (config.frontier?.pyramid?.hintTexts ?? []).flat(2)) roots.add(label);
      // Los textos del Aprendiz (apprentice.h: los muestra PrintApprenticeMessage).
      for (const list of Object.values(config.frontier?.apprentice?.texts ?? {})) for (const label of list.flat()) if (label) roots.add(label);
      // Los mensajes de la niña de las naturalezas (gNaturesInfo.natureGirlMessage, ShowNatureGirlMessage).
      for (const label of Object.values(config.frontier?.lounges?.natureGirl ?? {})) if (label) roots.add(label);
      const ratings = config.pokedex?.ratings;
      for (const label of ratings ? [...ratings.steps.map((s) => s.text), ratings.complete] : []) roots.add(label);
      if (config.frontier) for (const label of ['BattlePyramid_WarpToNextFloor', 'BattlePyramid_Retire', 'gText_BattlePyramidConfirmRest', 'gText_BattlePyramidConfirmRetire']) roots.add(label);
    }

    // Grupos de textos de los programas de televisión (static const u8 *const sTV*TextGroup[] de tv.c): en Kanto no hay.
    const textGroups: Record<string, string[]> = {};
    if (!kanto) for (const m of source.read('src/tv.c').matchAll(/static const u8 \*const (s\w+TextGroup\w*)\[[^\]]*\]\s*=\s*\{([\s\S]*?)\};/g)) {
      const labelsInGroup = [...(m[2] ?? '').matchAll(/(gTV\w+|gPokeNews\w+|\w+_Text_\w+|NULL)/g)].map((x) => x[1] ?? '');
      textGroups[m[1] ?? ''] = labelsInGroup.map((l) => (l === 'NULL' ? '' : l));
      for (const l of labelsInGroup) if (l !== 'NULL') roots.add(l);
    }

    // Textos que usan los specials del anciano de Mauville (historias, frases de Giddy).
    if (!kanto) for (const m of source.read('src/mauville_old_man.c').matchAll(/\b((?:MauvilleCity_PokemonCenter_1F_Text|GiddyText)_\w+)\b/g)) if (raw.has(m[1] ?? '')) roots.add(m[1] ?? '');

    // Textos que muestran los special del Frente desde C (field_specials.c: el jugador de la sala 3, el maníaco, la
    // niña de las naturalezas, los tutores; battle_frontier_exchange_corner.h: las descripciones del canje).
    for (const file of kanto ? [] : ['src/field_specials.c', 'src/data/battle_frontier/battle_frontier_exchange_corner.h']) {
      for (const m of source.read(file).matchAll(/\b(BattleFrontier_\w+_Text_\w+)\b/g)) if (raw.has(m[1] ?? '')) roots.add(m[1] ?? '');
    }

    // callstd STD_*: la tabla gStdScripts de event_scripts.s (en su orden) da la etiqueta de cada uno.
    const stdBlock = /gStdScripts::([\s\S]*?)gStdScripts_End::/.exec(source.read('data/event_scripts.s'))?.[1] ?? '';
    const stdScripts: Record<string, string> = {};
    for (const m of stdBlock.matchAll(/\.4byte\s+(\w+)\s*@\s*(\w+)/g)) {
      stdScripts[m[2] ?? ''] = m[1] ?? '';
      roots.add(m[1] ?? '');
    }

    // MAP_* -> id de mapa (nombre de carpeta), para que los warps de scripts usen los mismos ids.
    const mapIds = indexMapIds(source.root);
    // Los objetos, con el nombre que tienen en el catálogo: Kanto usa los antiguos y las MT por su número (ITEM_TM39).
    const itemNames = new Map([...itemAliases(source.read('include/constants/items.h')), ...machineNumbers(source.root)]);
    const currentName = (arg: ScriptArg): ScriptArg => (typeof arg !== 'string' ? arg : arg.startsWith('MAP_') ? (mapIds.get(arg) ?? arg)
      // Un argumento con nombre (`map = MAP_X`).
      : / = MAP_\w+$/.test(arg) ? arg.replace(/MAP_\w+$/, (map) => mapIds.get(map) ?? map) : (itemNames.get(arg) ?? arg));

    // 3) Cierre: seguir cualquier argumento que sea el nombre de otra etiqueta.
    const labels: Record<string, ScriptLabel> = {};
    const queue = [...roots];
    while (queue.length > 0) {
      const name = queue.pop() ?? '';
      // NULL no es ningún guion: es no tener.
      if (labels[name] || name === 'NULL') continue;
      // En algún mapa de Kanto, expansion cambió el nombre de la etiqueta pero no donde se usa.
      const label = raw.get(name) ?? (kanto ? raw.get(name.replace(/_(On[A-Z]\w*)$/, '_Frlg_$1')) : undefined);
      if (!label) {
        warnings.push(`Etiqueta no encontrada: ${name}`);
        continue;
      }
      const parsedRaw = toLabel(label, defines, raw, macros);
      const comparisonArg = (op: string): number => (op === 'case' ? 0 : /^(goto|call)_if_(eq|ne|lt|le|gt|ge)$|^compare$|^setvar$/.test(op) ? 1 : -1);
      const parsed: ScriptLabel = parsedRaw.kind === 'script'
        ? {
            kind: 'script',
            commands: parsedRaw.commands.map((c) => {
              const at = comparisonArg(c.op);
              return {
                op: GENERIC_OPS[c.op] ?? c.op,
                args: c.args.map((a, i) => (i === at && typeof a === 'string' && comparisonEnums.has(a) ? (comparisonEnums.get(a) ?? a) : currentName(a))),
              };
            }),
          }
        : parsedRaw;
      labels[name] = parsed;
      if (parsed.kind === 'script') {
        for (const cmd of parsed.commands) for (const a of cmd.args) if (typeof a === 'string' && raw.has(a) && !labels[a]) queue.push(a);
      }
    }

    // Menús multichoice que usan los scripts exportados (script_menu.h + textos de strings.c).
    const usedMenus = new Set<string>();
    for (const label of Object.values(labels)) {
      if (label.kind !== 'script') continue;
      for (const c of label.commands) if (c.op.startsWith('multichoice') && typeof c.args[2] === 'string') usedMenus.add(c.args[2]);
    }
    const multichoices = parseMultichoices(source.readPreprocessed('src/data/script_menu.h'), source.read('src/strings.c'), usedMenus);
    // (DECOR_ también: givedecoration los guarda en VAR_0x8000.)
    // Valores de las constantes de objetos, especies, movimientos y adornos que usan los scripts:
    // se guardan en variables (setvar VAR_0x8004, ITEM_LETTER) y luego se leen por su número.
    const constants: Record<string, number> = {};
    const COMPARING = /^(goto|call)_if_(eq|ne|lt|le|gt|ge)$|^compare$|^case$|^setvar$/;
    // Los objetos, especies y movimientos son enum con valor explícito; los adornos, #define.
    const known = new Map<string, number>();
    for (const file of ['include/constants/items.h', 'include/constants/species.h', 'include/constants/moves.h', 'include/constants/decorations.h']) {
      const text = source.read(file);
      for (const m of text.matchAll(/^\s*(?:#define\s+)?((?:ITEM|SPECIES|MOVE|DECOR|FIRST)_[A-Z0-9_]+)\s*(?:=\s*)?(\d+|0x[0-9A-Fa-f]+|(?:ITEM|SPECIES|MOVE|DECOR|FIRST)_[A-Z0-9_]+)\s*,?\s*(?:\/\/.*)?$/gm)) {
        const value = /^\d|^0x/.test(m[2] ?? '') ? Number(m[2]) : known.get(m[2] ?? '');
        if (value !== undefined && !known.has(m[1] ?? '')) known.set(m[1] ?? '', value);
      }
    }
    // ITEM_TM_<MOVIMIENTO> = ITEM_TMnn (las genera una macro con FOREACH_TM / FOREACH_HM de tms_hms.h).
    const tmsHms = source.read('include/constants/tms_hms.h');
    for (const kind of ['TM', 'HM'] as const) {
      const list = [...(new RegExp(`#define FOREACH_${kind}\\(F\\)([\\s\\S]*?)\\n\\n`).exec(tmsHms)?.[1] ?? '').matchAll(/F\((\w+)\)/g)].map((m) => m[1] ?? '');
      list.forEach((move, i) => {
        const n = known.get(`ITEM_${kind}${String(i + 1).padStart(2, '0')}`);
        if (n !== undefined && !known.has(`ITEM_${kind}_${move}`)) known.set(`ITEM_${kind}_${move}`, n);
      });
    }
    // Gráficos de los objetos (OBJ_EVENT_GFX_*, enum sin valores): para VAR_OBJ_GFX_ID_n (rival…).
    objectEventGfxIds(source.read('include/constants/event_objects.h')).forEach((name, i) => known.set(name, i));
    // Las músicas que se comparan (Std_ReceivedItem), los sonidos y los combates que se dejan en una variable.
    const compared = new Set(Object.values(labels).flatMap((l) => (l.kind === 'script' ? l.commands.flatMap((c) => (COMPARING.test(c.op) ? c.args : [])) : [])));
    for (const file of ['include/constants/songs.h', 'include/constants/battle_frontier.h'])
      for (const m of source.read(file).matchAll(/#define\s+((?:MUS|SE|SPECIAL_BATTLE)_\w+)\s+(\d+)/g)) if (compared.has(m[1] ?? '')) constants[m[1] ?? ''] = Number(m[2]);
    // Lo que dan los servicios de Kanto no lo nombra ningún guion.
    if (source.version === 'firered') for (const name of KANTO_CONSTANTS) if (known.has(name)) constants[name] = known.get(name)!;
    for (const label of Object.values(labels)) {
      if (label.kind !== 'script') continue;
      for (const c of label.commands) {
        for (const a of c.args) {
          if (typeof a !== 'string' || !/^(ITEM|SPECIES|MOVE|DECOR|OBJ_EVENT_GFX)_[A-Z0-9_]+$/.test(a) || a in constants) continue;
          const n = known.get(a);
          if (n !== undefined) constants[a] = n;
        }
      }
    }
    // Los que llegan ya como número por una macro (setitemandprice ITEM_SCOPE_LENS, 64 del servicio de canje): todos los
    // ITEM_/DECOR_/SPECIES_ (el inicial del laboratorio) que aparecen en el texto de los scripts, para que el motor sepa su nombre.
    for (const file of files) {
      for (const m of source.read(file).matchAll(/\b(?:ITEM|DECOR|SPECIES)_[A-Z0-9_]+\b/g)) {
        const n = known.get(m[0]);
        if (n !== undefined && !(m[0] in constants)) constants[m[0]] = n;
      }
    }
    // Los que hay en el suelo de los mapas (GetItemBallIdAndAmountFromTemplate los da por su número).
    for (const dir of readdirSync(join(source.root, 'data/maps'))) {
      const path = join(source.root, 'data/maps', dir, 'map.json');
      if (!existsSync(path)) continue;
      for (const m of source.read(`data/maps/${dir}/map.json`).matchAll(/"trainer_sight_or_berry_tree_id":\s*"(ITEM_\w+)"/g)) {
        const n = known.get(m[1] ?? '');
        if (n !== undefined) constants[m[1] ?? ''] = n;
      }
    }
    // Los objetos de las rocas también los pone el motor en VAR_0x8005 (Scrcmd_rockSmashGenerateItem).
    for (const m of source.read('src/data/rock_smash_items.h').matchAll(/ITEM_[A-Z0-9_]+/g)) {
      const n = known.get(m[0]);
      if (n !== undefined) constants[m[0]] = n;
    }
    // Con el nombre de ahora: el motor busca el objeto por él.
    for (const [old, name] of itemAliases(source.read('include/constants/items.h'))) {
      const n = constants[old];
      if (n === undefined) continue;
      delete constants[old];
      constants[name] = n;
    }
    // (La flag es solo un número de orden: el motor busca su nombre por él.)
    [...hidden].forEach(([flag, item], i) => {
      const n = known.get(item);
      if (n !== undefined) constants[item] = n;
      constants[flag] = i + 1;
    });
    // Los compañeros de combate (PARTNER_*, battle_partner.h): multi_2_vs_* recibe su número y el motor busca por nombre
    // en battle_partners.json.
    for (const m of source.read('include/constants/battle_partner.h').matchAll(/^#define (PARTNER_\w+)\s+(\d+)/gm)) constants[m[1] ?? ''] = Number(m[2]);
    // Los premios de la lotería los pone el motor en VAR_0x8005 (PickLotteryCornerTicket) y el script los da por número.
    for (const m of (/sLotteryPrizes\[\]\s*=\s*\{([^}]*)\}/.exec(source.read('src/lottery_corner.c'))?.[1] ?? '').matchAll(/ITEM_\w+/g)) {
      const n = known.get(m[0]);
      if (n !== undefined) constants[m[0]] = n;
    }
    const variants = scriptVariants.map(({ feature, define, file, choice }) => {
      const on = parseInc(source.read(file), new Map(defines).set(define, choice?.value ?? 'TRUE'));
      const changed = on.filter((l) => (choice ? l.name in labels : labels[l.name]?.kind === 'text') && JSON.stringify(l.lines) !== JSON.stringify(raw.get(l.name)?.lines));
      return { feature, ...(choice ? { values: choice.values } : {}), labels: Object.fromEntries(changed.map((l) => [l.name, toLabel(l, defines, raw, macros)])) };
    });
    const data: ScriptData = { variants, labels, mapScripts, multichoices, constants, stdScripts, textGroups };
    const out = join(ctx.dataDir, 'scripts.json');
    writeJson(out, data);
    const unknownOps = new Set<string>();
    for (const l of Object.values(labels)) if (l.kind === 'script') for (const c of l.commands) unknownOps.add(c.op);
    ctx.log(`  comandos distintos: ${unknownOps.size}`);
    // Constantes que se quedan como texto en una comparación (un enum o #define que no se ha leído): el motor las
    // compararía con un número y nunca coincidirían. Los prefijos que el motor resuelve por su cuenta no cuentan.
    const resolvedByEngine = /^(VAR_|FLAG_|SPECIES_|ITEM_|MOVE_|TRAINER_|MAP_|LOCALID_|OBJ_EVENT_|DIR_|STR_VAR_|B_OUTCOME_|TRUE$|FALSE$|YES$|NO$|MALE$|FEMALE$|DECOR_)/;
    const unresolved = new Set<string>();
    for (const l of Object.values(labels)) {
      if (l.kind !== 'script') continue;
      for (const c of l.commands) {
        if (!COMPARING.test(c.op)) continue;
        const v = c.op === 'case' ? c.args[0] : c.args[1];
        if (typeof v === 'string' && /^[A-Z][A-Z0-9_]+$/.test(v) && !resolvedByEngine.test(v) && !(v in labels) && !(v in constants)) unresolved.add(v);
      }
    }
    if (unresolved.size > 0) warnings.push(`Constantes sin resolver en comparaciones: ${[...unresolved].sort().join(', ')}`);
    return { name: 'scripts', outputs: [out], count: Object.keys(labels).length, warnings };
  },
};

// ----------------------------------------------------------------- lectura .inc

/** Divide el fichero en etiquetas resolviendo .if/.else/.endif (los del ensamblador y los `#if` del preprocesador) y comentarios @. */
const parseInc = (text: string, defines: Defines): RawLabel[] => {
  const labels: RawLabel[] = [];
  let current: RawLabel | null = null;
  const stack: { active: boolean; taken: boolean }[] = [];
  const active = () => stack.every((s) => s.active);
  let inMacro = false;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = stripComment(rawLine).trim();
    if (!line) continue;
    // Lo que hay en una macro no es de la etiqueta de encima: se pone donde se usa (parseMacros).
    if (/^\.macro\b/.test(line)) inMacro = true;
    if (inMacro) {
      if (/^\.endm\b/.test(line)) inMacro = false;
      continue;
    }
    const directive = /^[.#]\s*(if|ifdef|ifndef|else|endif)\b\s*(.*)$/.exec(line);
    if (directive) {
      const [, d = '', arg = ''] = directive;
      if (d === 'if' || d === 'ifdef' || d === 'ifndef') {
        let cond = false;
        try {
          cond = d === 'if' ? evalExpr(arg, defines) !== 0 : d === 'ifdef' ? defines.has(arg.trim()) : !defines.has(arg.trim());
        } catch {
          cond = false;
        }
        stack.push({ active: cond, taken: cond });
      } else if (d === 'else') {
        const top = stack[stack.length - 1];
        if (top) {
          top.active = !top.taken;
          top.taken = true;
        }
      } else stack.pop();
      continue;
    }
    if (!active()) continue;
    const label = /^([A-Za-z_][\w]*)::?(.*)$/.exec(line);
    if (label?.[1] && !line.startsWith('.')) {
      // La etiqueta anterior sigue en esta si no termina (fallthrough del ensamblador).
      if (current) current.next = label[1];
      current = { name: label[1], lines: [] };
      labels.push(current);
      const rest = (label[2] ?? '').trim();
      if (rest) current.lines.push(rest);
      continue;
    }
    // Directivas de ensamblador (.include, .align, .4byte…) no son comandos; los textos sí (.string).
    // Listas de datos (.2byte ITEM_… de las tiendas) se guardan como pseudo-comando `hword`.
    if (line.startsWith('.2byte')) {
      current?.lines.push(`hword ${line.slice('.2byte'.length).trim()}`);
      continue;
    }
    if (line.startsWith('.') && !line.startsWith('.string') && !line.startsWith('.braille')) continue;
    current?.lines.push(line);
  }
  return labels;
};

/** Quita comentarios @ … que no estén dentro de una cadena. */
const stripComment = (line: string): string => {
  let inString = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"' && line[i - 1] !== '\\') inString = !inString;
    if (!inString && ch === '@') return line.slice(0, i);
  }
  return line;
};

/** Los argumentos separados por comas, sin partir paréntesis ni textos. */
const splitArgs = (rest: string): string[] => {
  const out: string[] = [];
  let depth = 0;
  let last = 0;
  for (let i = 0; i < rest.length; i++) {
    const ch = rest[i];
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
    else if (ch === ',' && depth === 0) {
      out.push(rest.slice(last, i).trim());
      last = i + 1;
    }
  }
  const tail = rest.slice(last).trim();
  if (tail) out.push(tail);
  // El ensamblador también separa los argumentos con un espacio (copyvar VAR_0x8006 VAR_0x8004).
  return out.flatMap((a) => (/^[A-Za-z_]\w*(?:\s+[A-Za-z_]\w*)+$/.test(a) ? a.split(/\s+/) : [a]));
};

/** Una variable que es alias de otra (vars.h: VAR_TEMP_CHALLENGE_STATUS = VAR_TEMP_0): la de verdad. */
const varAlias = (name: string, defines: Defines): string => {
  const target = defines.get(name);
  return typeof target === 'string' && /^VAR_\w+$/.test(target) ? target : name;
};

/** Números y constantes sencillas se resuelven; los símbolos (VAR_, FLAG_, etiquetas…) se mantienen. */
const resolveArg = (token: string, defines: Defines, labels: Map<string, RawLabel>): ScriptArg => {
  if (/^-?(0x[0-9a-fA-F]+|\d+)$/.test(token)) return Number(token);
  if (labels.has(token)) return token;
  if (token.startsWith('SPECIES_')) return baseForm(token);
  // #define VAR_TEMP_CHALLENGE_STATUS VAR_TEMP_0: el nombre de la variable de verdad (el motor guarda por nombre).
  if (/^VAR_/.test(token)) return varAlias(token, defines);
  if (/^(VAR_|FLAG_|LOCALID_|SPECIES_|ITEM_|MAP_|MUS_|SE_|MSGBOX_|MOVE_|DECOR_|OBJ_EVENT_GFX_|FANFARE_|STR_VAR_|METLOC_|TRAINER_(?!HILL_|TOWER_(?:FUNC|TEXT))|SPECIAL_|MOVEMENT_TYPE_|FADE_|STEP_CB_|FLDEFF_)/.test(token)) return token;
  // Alias de variable (.set ITEMID, VAR_0x8000): el nombre de la variable.
  const alias = defines.get(token);
  if (alias && /^(?:VAR|FLAG)_\w+$/.test(alias)) return alias;
  if (defines.has(token) || /[()+\-*/]/.test(token)) {
    try {
      return evalExpr(token, defines);
    } catch {
      return token;
    }
  }
  return token;
};

/** Comandos tras los que el script no sigue en la línea siguiente. */
const TERMINATORS = new Set(['end', 'return', 'goto', 'releaseall_end', 'goto_std', 'returnram']);

/** Macros de asm/macros/event.inc que el pipeline expande (intercambios y tutores de movimientos). */
// putitemaway: setorcopyvar VAR_0x8000/VAR_0x8001 + callstd STD_PUT_ITEM_AWAY.
// choosepartyforbattle…: setvar VAR_0x8005 (cuántos) + el special que abre el equipo.
const EXPANDED_MACROS = ['msgreceiveditem', 'giveitem_msg', 'set_gym_trainers_frlg', 'famechecker', 'braillemessage_wait', 'ingame_trade', 'move_tutor', 'putitemaway', 'choosepartyforbattle', 'choosepartyforbattlefrontier', 'reduceplayerpartytoselectedmons'];

interface Macro {
  readonly params: readonly { readonly name: string; readonly fallback: string | null }[];
  readonly body: readonly string[];
}

/** .macro nombre arg1:req, arg2=valor … .endm */
const parseMacros = (text: string, names: readonly string[]): Map<string, Macro> => {
  const macros = new Map<string, Macro>();
  for (const m of text.matchAll(/^\s*\.macro\s+(\w+)[ \t]*([^\n]*)\n([\s\S]*?)^\s*\.endm/gm)) {
    const name = m[1] ?? '';
    if (!names.includes(name)) continue;
    const params = (m[2] ?? '').split(/[\s,]+/).filter(Boolean).map((p) => {
      const [pn, def] = p.split('=');
      return { name: (pn ?? '').replace(/:req$/, ''), fallback: def ?? null };
    });
    macros.set(name, { params, body: (m[3] ?? '').split('\n').map((l) => l.replace(/@.*$/, '').trim()).filter(Boolean) });
  }
  return macros;
};

/**
 * safari_enter, safari_exit y safari_exitnowarp (callnative de safari_zone.c) con lo que ya entiende el motor: la
 * variable del estado, los special de entrar y salir y el warp de salida de esa zona (sSafariZones). Solo hay una
 * zona en Esmeralda, así que la salida es la suya.
 */
const safariMacros = (actions: string, zones: string, events: ReadonlyMap<string, number>): Map<string, Macro> => {
  const zone = [...events.keys()].map((e) => new RegExp(`\\[${e}\\]\\s*=\\s*\\{([\\s\\S]*?)\\n    \\}`).exec(zones)?.[1]).find((b) => b?.includes(actions)) ?? '';
  const map = /MAP_NUM\((MAP_\w+)\)/.exec(zone)?.[1];
  const warp = /\.warpId\s*=\s*(\d+)/.exec(zone)?.[1] ?? '0';
  if (!map) throw new Error('Zona Safari: sin warp de salida en src/data/safaris.h');
  const macro = (body: readonly string[]): Macro => ({ params: [{ name: 'safariId', fallback: '' }], body });
  return new Map([
    ['safari_enter', macro(['setvar VAR_SAFARI_WARP_STATE, SAFARI_WARP_ENTERING', 'special EnterSafariMode'])],
    ['safari_exitnowarp', macro(['special ExitSafariMode', `setwarp ${map}, ${warp}`])],
    ['safari_exit', macro(['special ExitSafariMode', `warp ${map}, ${warp}`, 'waitstate'])],
  ]);
};

/** Expande una línea de macro: sustituye \arg y resuelve .if/.else/.endif según el argumento. */
/**
 * Las condiciones de las macros (`.if \\val >= VARS_START`, `.elseif`): se resuelven los nombres con `resolve`
 * (constantes, enum y variables con su número) y se evalúa la expresión numérica; sin poder resolverla, se mira si
 * el valor no es 0 (lo de antes).
 */
let macroResolver: ((name: string) => number | undefined) | null = null;
/** ¿Se cumple la condición de un `.if` de una macro? */
const macroCondition = (expr: string): boolean => {
  const v = expr.trim();
  // Una sola palabra (`.if \flagId`): basta con que haya algo (las flags y constantes no se evalúan).
  if (macroResolver && /[<>=!&|+\-*/%()]/.test(v)) {
    let unresolved = false;
    const numeric = v.replace(/\b[A-Za-z_]\w*\b/g, (name) => {
      if (/^0x[0-9a-fA-F]+$/.test(name)) return name;
      const n = macroResolver?.(name);
      if (n === undefined) unresolved = true;
      return String(n ?? 0);
    });
    if (!unresolved && /^[\d\sxa-fA-F<>=!&|()+\-*/%]+$/.test(numeric)) {
      try {
        return Boolean(new Function(`return (${numeric});`)());
      } catch {
        // Sigue con lo de antes.
      }
    }
  }
  return v !== '' && v !== '0' && v !== 'FALSE';
};

/** Las líneas de una macro con sus argumentos puestos. */
const expandMacro = (macro: Macro, argsText: string): string[] => {
  const given = splitArgs(argsText);
  const values = new Map<string, string>();
  macro.params.forEach((p, i) => {
    const named = given.find((g) => g.startsWith(`${p.name}=`));
    const positional = given[i] !== undefined && !given[i]?.includes('=') ? given[i] : undefined;
    values.set(p.name, named?.slice(p.name.length + 1) ?? positional ?? p.fallback ?? '');
  });
  const sub = (line: string) => line.replace(/\\(\w+)/g, (_, n: string) => values.get(n) ?? '');
  const out: string[] = [];
  // Por cada .if abierto: si su rama está activa y si ya se tomó una (para .elseif / .else).
  const stack: { active: boolean; taken: boolean }[] = [];
  for (const raw of macro.body) {
    const line = sub(raw);
    const ifm = /^\.if\s+(.*)$/.exec(line);
    if (ifm) {
      const ok = macroCondition(ifm[1] ?? '');
      stack.push({ active: ok, taken: ok });
      continue;
    }
    const elseif = /^\.elseif\s+(.*)$/.exec(line);
    if (elseif) {
      const top = stack[stack.length - 1];
      if (top) {
        const ok = !top.taken && macroCondition(elseif[1] ?? '');
        top.active = ok;
        top.taken = top.taken || ok;
      }
      continue;
    }
    if (line === '.else') {
      const top = stack[stack.length - 1];
      if (top) {
        top.active = !top.taken;
        top.taken = true;
      }
      continue;
    }
    if (line === '.endif') {
      stack.pop();
      continue;
    }
    if (stack.every((f) => f.active)) out.push(line);
  }
  return out;
};

/** Letra -> código braille (AsmFile::ReadBraille de tools/preproc: `{ 'A', BRAILLE_CHAR_A }`), con los valores de characters.h. */
let brailleEncoding: Map<string, number> | null = null;
/** Aprende qué código lleva cada letra en braille. */
export const setBrailleEncoding = (preproc: string, defines: Defines): void => {
  brailleEncoding = new Map();
  for (const m of preproc.matchAll(/\{\s*'(\\?.)',\s*(BRAILLE_CHAR_\w+|EOS)\s*\}/g)) {
    const ch = (m[1] ?? '').replace(/^\\/, '');
    const name = m[2] ?? '';
    if (name === 'EOS') continue;
    // BRAILLE_CHAR_1 = BRAILLE_CHAR_A…: se resuelve hasta llegar a un número.
    let v = defines.get(name);
    for (let i = 0; i < 4 && v !== undefined && !/^(0x[0-9a-fA-F]+|\d+)$/.test(v); i++) v = defines.get(v);
    if (v !== undefined) brailleEncoding.set(ch, Number(v));
  }
};

/** El texto de `.braille "…"` en códigos (−1 = salto de línea); antes de un número va BRAILLE_CHAR_NUMBER (hasta un espacio). */
const brailleCodes = (text: string, defines: Defines): number[] => {
  const enc = brailleEncoding ?? new Map<string, number>();
  const number = Number(defines.get('BRAILLE_CHAR_NUMBER') ?? 0x3a);
  const space = enc.get(' ') ?? 0;
  const out: number[] = [];
  let inNumber = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i] ?? '';
    if (c === '\\' && text[i + 1] === 'n') {
      out.push(-1);
      i++;
      continue;
    }
    if (c === '$') break;
    const code = enc.get(c);
    if (code === undefined) continue;
    if (!inNumber && c >= '0' && c <= '9') {
      inNumber = true;
      out.push(number);
    } else if (inNumber && code === space) inNumber = false;
    out.push(code);
  }
  return out;
};

/** Pasa una etiqueta a script, texto, movimientos o tienda. */
const toLabel = (label: RawLabel, defines: Defines, labels: Map<string, RawLabel>, macros: Map<string, Macro> = new Map()): ScriptLabel => {
  const braille = label.lines.filter((l) => l.startsWith('.braille'));
  if (braille.length > 0) {
    const text = braille.map((l) => /"((?:[^"\\]|\\.)*)"/.exec(l)?.[1] ?? '').join('');
    return { kind: 'text', text: text.replace(/\$$/, ''), braille: brailleCodes(text, defines) };
  }
  const strings = label.lines.filter((l) => l.startsWith('.string'));
  if (strings.length > 0) {
    const text = strings
      .map((l) => /"((?:[^"\\]|\\.)*)"/.exec(l)?.[1] ?? '')
      .join('')
      .replace(/\$$/, '');
    return { kind: 'text', text };
  }
  // Una macro puede usar otra (giveitem_msg acaba en msgreceiveditem).
  const expand = (l: string): string[] => {
    const m = /^(\w+)\s*(.*)$/.exec(l);
    const macro = m ? macros.get(m[1] ?? '') : undefined;
    return macro ? expandMacro(macro, m?.[2] ?? '').flatMap((x) => (x === l ? [x] : expand(x))) : [l];
  };
  const lines = label.lines.flatMap(expand);
  const ops = lines.map((l) => /^([A-Za-z_][\w]*)\s*(.*)$/.exec(l)).filter((m): m is RegExpExecArray => !!m);
  if (ops.length > 0 && ops.every((m) => isMovementOp(m[1] ?? '')) && ops.some((m) => m[1] === 'step_end')) {
    const steps: string[] = [];
    for (const m of ops) {
      if (m[1] === 'step_end') break;
      steps.push(m[1] ?? '');
    }
    return { kind: 'movement', steps };
  }
  // Un movimiento sin step_end sigue en la etiqueta de abajo (el ensamblador no corta): sus pasos y los de la siguiente
  // (BattleFrontier_BattlePalaceBattleRoom_Movement_PlayerEnterRoom sigue en Movement_FaceRight).
  if (ops.length > 0 && ops.every((m) => isMovementOp(m[1] ?? '')) && label.next && labels.has(label.next)) {
    const following = toLabel(labels.get(label.next)!, defines, labels, macros);
    if (following.kind === 'movement') return { kind: 'movement', steps: [...ops.map((m) => m[1] ?? ''), ...following.steps] };
  }
  const commands: ScriptCommand[] = ops
    // setvaddress: desde dónde cuentan los saltos relativos (vgoto, vcall, vmessage…), que aquí van por su etiqueta.
    .filter((m) => !(m[1] ?? '').startsWith('.') && m[1] !== 'setvaddress')
    .map((m) => ({ op: (m[1] ?? '').replace(/^v(?=goto|call|message|buffer)/, ''), args: splitArgs(m[2] ?? '').map((a) => STEP_CALLBACKS[a] ?? resolveArg(a, defines, labels)) }));
  // Sin end/return/goto al final, el ensamblador sigue en la etiqueta siguiente: se hace explícito.
  const last = commands[commands.length - 1]?.op;
  const isData = commands.some((c) => c.op === 'hword' || c.op.startsWith('map_script'));
  if (label.next && !isData && !TERMINATORS.has(last ?? '') && labels.has(label.next)) commands.push({ op: 'goto', args: [label.next] });
  return { kind: 'script', commands };
};

/** Los scripts de un mapa que no tiene ninguno. */
const emptyMapScripts = (): MapScripts => ({ onTransition: null, onLoad: null, onResume: null, onFrame: [], onWarpInto: [] });

/** Tabla <Mapa>_MapScripts: map_script MAP_SCRIPT_X, Etiqueta (las *_TABLE apuntan a listas map_script_2). */
const parseMapScripts = (table: RawLabel, labels: Map<string, RawLabel>, defines: Defines, enums: ReadonlyMap<string, number>): MapScripts => {
  const result = { ...emptyMapScripts(), onFrame: [] as MapScriptTableEntry[], onWarpInto: [] as MapScriptTableEntry[] };
  for (const line of table.lines) {
    const m = /^map_script\s+(MAP_SCRIPT_\w+)\s*,\s*(\w+)/.exec(line);
    if (!m) continue;
    const [, kind = '', target = ''] = m;
    const entries = (): MapScriptTableEntry[] =>
      (labels.get(target)?.lines ?? [])
        .map((l) => /^map_script_2\s+(\w+)\s*,\s*(\w+)\s*,\s*(\w+)/.exec(l))
        .filter((x): x is RegExpExecArray => !!x)
        // El valor puede ser una constante (CHALLENGE_STATUS_SAVING) y la variable un alias (VAR_TEMP_CHALLENGE_STATUS).
        .map((x) => {
          const raw = x[2] ?? '';
          const variable = varAlias(x[1] ?? '', defines);
          const script = x[3] ?? '';
          // TryRunOnFrameMapScript compara con VarGet(valor): si el valor es una variable, su contenido.
          if (/^VAR_/.test(raw)) return { variable, value: 0, valueVar: varAlias(raw, defines), script };
          const value = enums.get(raw) ?? resolveArg(raw, defines, labels);
          return { variable, value: typeof value === 'number' ? value : Number(value), script };
        });
    switch (kind) {
      case 'MAP_SCRIPT_ON_TRANSITION': result.onTransition = target; break;
      case 'MAP_SCRIPT_ON_LOAD': result.onLoad = target; break;
      case 'MAP_SCRIPT_ON_RESUME': result.onResume = target; break;
      case 'MAP_SCRIPT_ON_RETURN_TO_FIELD': result.onReturnToField = target; break;
      case 'MAP_SCRIPT_ON_FRAME_TABLE': result.onFrame = entries(); break;
      case 'MAP_SCRIPT_ON_WARP_INTO_MAP_TABLE': result.onWarpInto = entries(); break;
      default: break;
    }
  }
  return result;
};

/**
 * MAP_ROUTE101 -> "Route101". Se deduce el nombre de carpeta desde map_groups.json y solo
 * se abre ese map.json para confirmarlo (leer los ~500 map.json es lento en discos de red).
 */
export const indexMapIds = (root: string): { get(constant: string): string | undefined } => {
  const dir = join(root, SOURCE_PATHS.mapsDir);
  const groups = JSON.parse(readFileSync(join(dir, 'map_groups.json'), 'utf8')) as Record<string, string[]> & { group_order: string[] };
  const names = groups.group_order.flatMap((g) => groups[g] ?? []);
  const guess = new Map(names.map((n) => [`MAP_${n.replace(/([a-z])([A-Z])/g, '$1_$2').toUpperCase()}`, n]));
  const idOf = (name: string): string | undefined => {
    const file = join(dir, name, 'map.json');
    return existsSync(file) ? /"id"\s*:\s*"(MAP_\w+)"/.exec(readFileSync(file, 'utf8').slice(0, 200))?.[1] : undefined;
  };
  const cache = new Map<string, string | undefined>();
  return {
    get(constant) {
      if (cache.has(constant)) return cache.get(constant);
      const candidate = guess.get(constant);
      const found = candidate && idOf(candidate) === constant ? candidate : names.find((n) => idOf(n) === constant);
      cache.set(constant, found);
      return found;
    },
  };
};

/** [MULTI_X] = MULTICHOICE(MultichoiceList_Y) + MultichoiceList_Y[] = { {gText_Z}, {COMPOUND_STRING("…")} }. */
const parseMultichoices = (menus: string, strings: string, wanted: ReadonlySet<string>): Record<string, string[]> => {
  const lists = menuActions(menus, strings);
  const out: Record<string, string[]> = {};
  for (const m of menus.matchAll(/\[(MULTI_\w+)\]\s*=\s*MULTICHOICE\((\w+)\)/g)) {
    const list = m[2] ? lists.get(m[2]) : undefined;
    if (m[1] && list && wanted.has(m[1])) out[m[1]] = list;
  }
  return out;
};

/** Textos (.string) de los .inc indicados, ya unidos y sin el $ final. */
export const readTexts = (read: (file: string) => string, files: readonly string[]): Map<string, string> => {
  const out = new Map<string, string>();
  for (const file of files) {
    for (const label of parseInc(read(file), new Map())) {
      const strings = label.lines.filter((l) => l.startsWith('.string'));
      if (strings.length === 0 || out.has(label.name)) continue;
      out.set(label.name, strings.map((l) => /"((?:[^"\\]|\\.)*)"/.exec(l)?.[1] ?? '').join('').replace(/\$$/, ''));
    }
  }
  return out;
};
