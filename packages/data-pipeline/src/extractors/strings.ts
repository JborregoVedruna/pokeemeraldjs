import { readdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { writeJson } from '../lib/io';
import { battleInfoStrings } from './battleInfo';
import { cTexts } from '../lib/c/texts';
import { caseStrings } from '../lib/bagCases';
import { dossierStrings } from '../lib/dossier';
import { recapStrings } from '../lib/recap';
import { helpStrings } from '../lib/help';
import { lessonsStrings } from '../lib/lessons';

/**
 * Textos sueltos del original -> strings-en.json, por símbolo. Es el fichero de idioma de los textos del
 * decompilado que no están en los scripts (menús, tienda, PC, crianza, combate…); su gemelo en español será
 * strings-sp.json, con las mismas claves.
 *  - `const u8 gText_X[] = _("…");` de cualquier src/*.c -> clave `gText_X` (símbolo global).
 *  - `static const u8 sText_X[] = _("…");` -> clave `<fichero>.sText_X` (p. ej. `shop.sText_ThankYouIllSendItHome`),
 *    porque los símbolos estáticos se repiten entre ficheros.
 *  - La tabla de mensajes de combate (`[STRINGID_X] = COMPOUND_STRING("…")` de battle_message.c) -> clave `STRINGID_X`.
 * Los textos quedan con sus códigos de control (`{STR_VAR_1}`, `\p`, `{PAUSE_UNTIL_PRESS}`…): el motor los
 * interpreta al mostrarlos (core/shared/Texts).
 */
export const stringsExtractor: Extractor = {
  name: 'strings',
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const strings: Record<string, string> = {};
    const join_ = (literals: string): string =>
      [...literals.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((p) => p[1] ?? '').join('').replace(/\\n/g, '\n').replace(/\\"/g, '"');
    const re = /(static\s+)?const\s+u8\s+(\w+)\s*\[[^\]]*\]\s*=\s*_\(\s*((?:"(?:[^"\\]|\\.)*"\s*)+)\)\s*;/g;
    const files = ['strings.c', ...readdirSync(join(ctx.source.root, 'src')).filter((f) => f.endsWith('.c') && f !== 'strings.c').sort()];
    for (const file of files) {
      let text: string;
      try {
        text = ctx.source.readPreprocessed(`src/${file}`);
      } catch {
        text = ctx.source.read(`src/${file}`);
      }
      const stem = basename(file, '.c');
      for (const m of text.matchAll(re)) {
        const key = m[1] ? `${stem}.${m[2] ?? ''}` : m[2] ?? '';
        if (!(key in strings)) strings[key] = join_(m[3] ?? '');
      }
      if (file === 'battle_message.c') {
        for (const m of text.matchAll(/\[(STRINGID_\w+)\]\s*=\s*COMPOUND_STRING\(\s*((?:"(?:[^"\\]|\\.)*"\s*)+)\)/g)) {
          const key = m[1] ?? '';
          if (!(key in strings)) strings[key] = join_(m[2] ?? '');
        }
        // Entradas que apuntan a un texto global (`[STRINGID_PKMNSHROUDEDINMIST] = gText_PkmnShroudedInMist`).
        for (const m of text.matchAll(/\[(STRINGID_\w+)\]\s*=\s*(g\w+)\s*,/g)) {
          const key = m[1] ?? '';
          const ref = strings[m[2] ?? ''];
          if (!(key in strings) && ref !== undefined) strings[key] = ref;
        }
      }
    }
    // Textos globales de data/text/*.inc (`gText_X::` seguido de líneas `.string "…"`): guardar, PC, enfermera…
    const textDir = join(ctx.source.root, 'data/text');
    for (const file of readdirSync(textDir).filter((f) => f.endsWith('.inc')).sort()) {
      const lines = ctx.source.read(`data/text/${file}`).split('\n');
      for (let i = 0; i < lines.length; i++) {
        // gText_* y los del Recordador de Movimientos (MoveRelearner_Text_*: "level up move"…) y del Buscapelea.
        const label = /^((?:g|MoveRelearner_|VSSeeker_Text_)\w+)::\s*$/.exec(lines[i] ?? '')?.[1];
        if (!label || label in strings) continue;
        const parts: string[] = [];
        for (let k = i + 1; k < lines.length; k++) {
          const m = /^\s*\.string\s+"((?:[^"\\]|\\.)*)"/.exec(lines[k] ?? '');
          if (!m) break;
          parts.push(m[1] ?? '');
        }
        if (parts.length > 0) strings[label] = parts.join('').replace(/\$$/, '').replace(/\\n/g, '\n').replace(/\\"/g, '"');
      }
    }
    // Los nombres de los que hablan (gSpeakerNamesTable), como "speaker.mom".
    for (const m of ctx.source.read('src/data/speaker_names.h').matchAll(/\[SP_NAME_(\w+)\]\s*=\s*COMPOUND_STRING\("([^"]*)"\)/g)) strings[`speaker.${(m[1] ?? '').toLowerCase()}`] = m[2] ?? '';
    // Lo que contesta el Pokémon que sigue al jugador (data/text/follower_messages.h), como "follower.sHappyMsg00".
    for (const m of ctx.source.read('src/data/text/follower_messages.h').matchAll(/static const u8 (s\w+Msg\d+)\[\]\s*=\s*_\(((?:"(?:[^"\\]|\\.)*"\s*)+)\)/g)) strings[`follower.${m[1] ?? ''}`] = join_(m[2] ?? '');
    // Opciones del menú del equipo (sCursorOptions: las del Catálogo Rotom y el Cubo Zygarde), como "party_menu.MENU_X".
    for (const m of ctx.source.read('src/data/party_menu.h').matchAll(/\[(MENU_\w+)\]\s*=\s*\{COMPOUND_STRING\("([^"]*)"\)/g)) strings[`party_menu.${m[1] ?? ''}`] = m[2] ?? '';
    // Textos estáticos dentro de una función (los de la menta y el Caramelo Dinamax): "party_menu.Task_Mint.sText_askText".
    {
      const pm = ctx.source.read('src/party_menu.c').replace(/\r/g, '');
      for (const fn of ['Task_Mint', 'Task_DynamaxCandy']) {
        const body = new RegExp(`\\nvoid ${fn}\\(u8 taskId\\)\\n\\{([\\s\\S]*?)\\n\\}`).exec(pm)?.[1] ?? '';
        for (const m of body.matchAll(/static const u8 (sText_\w+)\[\]\s*=\s*_\(((?:"(?:[^"\\]|\\.)*"\s*)+)\)/g)) strings[`party_menu.${fn}.${m[1] ?? ''}`] = join_(m[2] ?? '');
      }
    }
    // Nombre de cada tipo (gTypesInfo[TYPE_*].name, src/data/types_info.h): "gTypesInfo_FIGHTING" -> "Fighting".
    for (const m of ctx.source.read('src/data/types_info.h').matchAll(/\[(TYPE_\w+)\]\s*=\s*\{\s*\.name\s*=\s*_\("([^"]*)"\)/g)) {
      strings[`gTypesInfo_${(m[1] ?? '').replace(/^TYPE_/, '')}`] = m[2] ?? '';
    }
    // Las frases de los Ases del Frente (gFrontierBrainInfo de frontier_util.c): "frontier.brain_<lost|won>_<instalación>_<0 plata|1 oro>".
    {
      const fu = ctx.source.read('src/frontier_util.c').replace(/\r/g, '');
      const table = /gFrontierBrainInfo\[[^\]]*\]\s*=\s*\{([\s\S]*?)\n\};/.exec(fu)?.[1] ?? '';
      const joined = (expr: string): string => [...expr.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1] ?? '').join('').replace(/\\n/g, '\n');
      [...table.matchAll(/\[FRONTIER_FACILITY_\w+\]\s*=\s*\{([\s\S]*?)\n    \}/g)].forEach((m, f) => {
        for (const kind of ['lost', 'won'] as const) {
          const body = new RegExp(String.raw`\.${kind}Texts\s*=\s*\{([\s\S]*?)\}\s*,`).exec(m[1] ?? '')?.[1] ?? '';
          [...body.matchAll(/COMPOUND_STRING\(([\s\S]*?)\)\s*,?\s*(?:\/\/[^\n]*)?\n/g)].forEach((t, i) => {
            strings[`frontier.brain_${kind}_${f}_${i}`] = joined(t[1] ?? '');
          });
        }
      });
    }
    // gRefereeStringsTable (battle_message.c): el árbitro de la Arena Batalla, como "STRINGID_REF_<mensaje>".
    {
      const table = /gRefereeStringsTable\[\]\s*=\s*\{([\s\S]*?)\};/.exec(ctx.source.read('src/battle_message.c'))?.[1] ?? '';
      for (const m of table.matchAll(/\[B_MSG_REF_(\w+)\]\s*=\s*COMPOUND_STRING\("((?:[^"\\]|\\.)*)"\)/g)) strings[`STRINGID_REF_${m[1] ?? ''}`] = m[2] ?? '';
    }
    // Domo Batalla (battle_dome.c): las tablas de textos de las fichas del torneo (potencial, estilo, estadísticas, número
    // de combate y cómo ganó), como "dome.<tabla>.<n>".
    {
      const dc = ctx.source.read('src/battle_dome.c');
      for (const [table, name] of [['sBattleDomePotentialTexts', 'potential'], ['sBattleDomeOpponentStyleTexts', 'style'], ['sBattleDomeOpponentStatsTexts', 'stats'], ['sBattleDomeMatchNumberTexts', 'match'], ['sBattleDomeWinTexts', 'win']] as const) {
        const body = new RegExp(String.raw`${table}\[[^\]]*\]\s*=\s*\{([\s\S]*?)\n\};`).exec(dc)?.[1] ?? '';
        [...body.matchAll(/COMPOUND_STRING\(((?:"(?:[^"\\]|\\.)*"\s*)+)\)/g)].forEach((m, i) => {
          strings[`dome.${name}.${i}`] = [...(m[1] ?? '').matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((x) => x[1] ?? '').join('');
        });
      }
    }
    // sBattlePyramid_MapHeaderStrings (map_name_popup.c): el cartel de cada piso de la Pirámide ("map_popup.pyramid.<n>").
    {
      const mp = ctx.source.read('src/map_name_popup.c');
      const texts = new Map([...mp.matchAll(/static const u8 (sText_Pyramid\w*)\[\]\s*=\s*_\("([^"]*)"\)/g)].map((m) => [m[1] ?? '', m[2] ?? '']));
      const body = /sBattlePyramid_MapHeaderStrings\[[^\]]*\]\s*=\s*\{([\s\S]*?)\};/.exec(mp)?.[1] ?? '';
      [...body.matchAll(/(sText_\w+)/g)].forEach((m, i) => { strings[`map_popup.pyramid.${i}`] = texts.get(m[1] ?? '') ?? ''; });
    }
    // Las opciones de la búsqueda de la Pokédex (pokedex.c), como "pokedex.<tabla>.<n>" y "pokedex.<tabla>.<n>.info".
    {
      const dex = ctx.source.read('src/pokedex.c').replace(/\r/g, '');
      for (const [table, name] of [['sDexModeOptions', 'mode'], ['sDexOrderOptions', 'order'], ['sDexSearchNameOptions', 'letters'], ['sDexSearchColorOptions', 'color']] as const) {
        const body = new RegExp(String.raw`${table}\[\]\s*=\s*\{([\s\S]*?)\n\};`).exec(dex)?.[1] ?? '';
        const rows = [...body.matchAll(/^\s*(?:\[[^\]]*\]\s*=\s*)?\{(\S.*)\},?\s*$/gm)].map((m) => [...(m[1] ?? '').matchAll(/COMPOUND_STRING\("((?:[^"\\]|\\.)*)"\)|(sText_\w+)/g)].map((x) => (x[1] ?? strings[`pokedex.${x[2] ?? ''}`] ?? '').replace(/\\n/g, '\n')));
        rows.forEach(([info = '', title = ''], i) => {
          strings[`pokedex.${name}.${i}`] = title;
          if (info) strings[`pokedex.${name}.${i}.info`] = info;
        });
      }
    }
    // La Pokédex HGSS: cómo evoluciona cada uno (PrintEvolutionTargetSpeciesAndMethod), trozo a trozo, como
    // "pokedex_plus_hgss.evo.<caso>[.<caso de dentro>].<n>".
    {
      const body = /\nstatic void PrintEvolutionTargetSpeciesAndMethod\([^;{]*\)\n\{([\s\S]*?)\n\}/.exec(ctx.source.read('src/pokedex_plus_hgss.c').replace(/\r/g, ''))?.[1] ?? '';
      let outer: string[] = [];
      let inner = '';
      let labels = false;
      const count = new Map<string, number>();
      for (const line of body.split('\n')) {
        const label = /^\s*case (\w+):/.exec(line)?.[1];
        if (label && /^(EVO|IF)_/.test(label)) {
          outer = labels ? [...outer, label] : [label];
          inner = '';
        } else if (label) inner = `.${label}`;
        labels = !!label && /^(EVO|IF)_/.test(label);
        for (const m of line.matchAll(/COMPOUND_STRING\("([^"]*)"\)/g)) for (const o of outer) {
          const key = `pokedex_plus_hgss.evo.${o}${inner}`.toLowerCase();
          const n = count.get(key) ?? 0;
          count.set(key, n + 1);
          strings[`${key}.${n}`] = m[1] ?? '';
        }
      }
      // {0x5B} es el signo de tanto por ciento.
      const rate = 'pokedex_plus_hgss.sText_Stats_CatchRate';
      if (strings[rate]) strings[rate] = strings[rate].replace('{0x5B}', '%');
    }
    // POKéNAV: la barra de ayuda ("pokenav.help.<pantalla>"), la descripción de cada opción ("pokenav.page.<opción>") y los
    // monumentos del mapa ("landmark.<nombre>").
    for (const [file, table, prefix, key] of [['src/pokenav_main_menu.c', 'sHelpBarTexts', 'HELPBAR_', 'help'], ['src/pokenav_menu_handler_gfx.c', 'sPageDescriptions', 'POKENAV_MENUITEM_', 'page']] as const) {
      const body = new RegExp(String.raw`${table}\[[^\]]*\]\s*=\s*\{([\s\S]*?)\n\};`).exec(ctx.source.read(file).replace(/\r/g, ''))?.[1] ?? '';
      for (const m of body.matchAll(new RegExp(String.raw`\[${prefix}(\w+)\]\s*=\s*COMPOUND_STRING\("([^"]*)"\)`, 'g'))) strings[`pokenav.${key}.${(m[1] ?? '').toLowerCase()}`] = m[2] ?? '';
    }
    strings['pokenav.ribbon_count'] = /gText_RibbonsF700\[\]\s*=\s*_\("([^"]*)"\)/.exec(ctx.source.read('src/pokenav_ribbons_summary.c'))?.[1]?.replace('{DYNAMIC 0}', '{count}') ?? '';
    strings['pokenav.page.no_ribbon_winners'] = /gText_NoRibbonWinners\[\]\s*=\s*_\("([^"]*)"\)/.exec(ctx.source.read('src/pokenav_menu_handler_gfx.c'))?.[1] ?? '';
    // Los destinos del barco de las Islas Sete que no tienen texto propio (sSeagallopDestStrings), como `seagallop.four_island`.
    if (ctx.source.version === 'firered') for (const m of ctx.source.read('src/data/script_menu.h').matchAll(/\[SEAGALLOP_(\w+)\]\s*=\s*COMPOUND_STRING\("([^"]*)"\)/g)) strings[`seagallop.${(m[1] ?? '').toLowerCase()}`] = m[2] ?? '';
    for (const m of ctx.source.read('src/landmark.c').matchAll(/struct Landmark Landmark_(\w+) = \{COMPOUND_STRING\("([^"]*)"\)/g)) strings[`landmark.${m[1] ?? ''}`] = m[2] ?? '';
    // MATCH CALL: la página de datos de cada contacto ("match_call.<nombre>_Strategy"…) y los textos de sus ventanas.
    {
      const data = ctx.source.read('src/pokenav_match_call_data.c').replace(/\r/g, '');
      for (const m of `${ctx.source.read('src/data/text/match_call_messages.h')}\n${data}`.matchAll(/gText_MatchCall(\w+_(?:Strategy|Pokemon|Intro1|Intro2))\[\]\s*=\s*_\("([^"]*)"\)/g)) strings[`match_call.${m[1] ?? ''}`] = m[2] ?? '';
      const count = new Map<string, number>();
      for (const block of (/sCheckPageOverrides\[\]\s*=\s*\{([\s\S]*?)\n\};/.exec(data)?.[1] ?? '').split(/\n {4}\{\n/).slice(1)) {
        const facility = /FACILITY_CLASS_(\w+)/.exec(block)?.[1]?.toLowerCase() ?? '';
        const n = count.get(facility) ?? 0;
        count.set(facility, n + 1);
        for (const m of block.matchAll(/\[CHECK_PAGE_(\w+)\]\s*=\s*(?:COMPOUND_STRING\("([^"]*)"\)|gText_MatchCall(\w+))/g)) {
          const field = { STRATEGY: 'Strategy', POKEMON: 'Pokemon', INTRO_1: 'Intro1', INTRO_2: 'Intro2' }[m[1] ?? ''] ?? '';
          strings[`match_call.${facility}_${n}_${field}`] = m[2] ?? strings[`match_call.${m[3] ?? ''}`] ?? '';
        }
      }
      const gfx = ctx.source.read('src/pokenav_match_call_gfx.c');
      const literal = (source: string, name: string): string => new RegExp(String.raw`${name}\[\]\s*=\s*_\("((?:[^"\\]|\\.)*)"\)`).exec(source)?.[1]?.replace(/\\n/g, '\n') ?? '';
      const list = ctx.source.read('src/pokenav_list.c');
      Object.assign(strings, {
        'pokenav.number_registered': literal(gfx, 'gText_NumberRegistered'),
        'pokenav.number_of_battles': literal(gfx, 'gText_NumberOfBattles'),
        'pokenav.close_by': literal(gfx, 'gText_TrainerCloseBy'),
        'pokenav.unknown': literal(gfx, 'gText_Unknown'),
        'pokenav.cant_be_made': literal(ctx.source.read('src/pokenav_match_call_list.c'), 'gText_CallCantBeMadeHere'),
        'pokenav.strategy': literal(list, 'gText_PokenavMatchCall_Strategy'),
        'pokenav.trainer_pokemon': literal(list, 'gText_PokenavMatchCall_TrainerPokemon'),
        'pokenav.self_introduction': literal(list, 'gText_PokenavMatchCall_SelfIntroduction'),
        // sText_CallingDots, sin sus pausas.
        'pokenav.calling_dots': (/sText_CallingDots\[\]\s*=\s*_\("([^"]*)"\)/.exec(gfx)?.[1] ?? '').replace(/\{[^}]*\}|\\p/g, ''),
      });
      for (const m of gfx.matchAll(/\[MATCH_CALL_OPTION_(\w+)\]\s*=\s*COMPOUND_STRING\("([^"]*)"\)/g)) strings[`pokenav.call_option.${(m[1] ?? '').toLowerCase()}`] = m[2] ?? '';
    }
    // gRoundsStringTable (battle_message.c): las rondas del Domo, como "dome.round.<n>".
    {
      const body = /gRoundsStringTable\[[^\]]*\]\s*=\s*\{([\s\S]*?)\};/.exec(ctx.source.read('src/battle_message.c'))?.[1] ?? '';
      [...body.matchAll(/COMPOUND_STRING\("((?:[^"\\]|\\.)*)"\)/g)].forEach((m, i) => { strings[`dome.round.${i}`] = m[1] ?? ''; });
    }
    // PrintHyphens (frontier_util.c): la línea de 36 guiones de las ventanas de resultados del Frente.
    {
      const fu = ctx.source.read('src/frontier_util.c');
      const n = Number(/static void PrintHyphens[\s\S]*?u8 text\[(\d+)\]/.exec(fu)?.[1] ?? 37) - 1;
      strings['frontier.results_hyphens'] = '-'.repeat(n);
    }
    // sItemMenuActions (item_menu.c): las acciones de la mochila como "bag.action.<acción>" (SHOW del Aprendiz…).
    for (const m of ctx.source.read('src/item_menu.c').matchAll(/\[ACTION_(\w+)\]\s*=\s*\{\s*COMPOUND_STRING\("((?:[^"\\]|\\.)*)"\)/g)) {
      strings[`bag.action.${(m[1] ?? '').toLowerCase()}`] = m[2] ?? '';
    }
    // gText_123Dot (strings.c): los puestos del Salón de Clasificación; el nombre del que tiene el récord.
    {
      const dots = /gText_123Dot\[\]\[\d+\]\s*=\s*\{([^}]*)\}/.exec(ctx.source.read('src/strings.c'))?.[1] ?? '';
      [...dots.matchAll(/_\("([^"]*)"\)/g)].forEach((m, i) => { strings[`frontier.ranking_hall_${i + 1}`] = m[1] ?? ''; });
      strings['frontier.ranking_hall_name'] = '{NAME}';
    }
    // Los créditos (src/data/credits.h): cada sCreditsText_* como "credits.sCreditsText_*".
    for (const m of ctx.source.read('src/data/credits.h').matchAll(/static const u8 (sCreditsText_\w+)\[\]\s*=\s*_\("((?:[^"\\]|\\.)*)"\);/g)) {
      strings[`credits.${m[1] ?? ''}`] = (m[2] ?? '').replace(/\\n/g, '\n');
    }
    // Nombres fijos de field_specials.c (los entrenadores de los que hablan en el club de fans de Lilycove).
    for (const m of ctx.source.read('src/field_specials.c').matchAll(/static const u8 (sText_\w+)\[\]\s*=\s*_\("([^"]*)"\);/g)) {
      strings[`field_specials.${m[1] ?? ''}`] = m[2] ?? '';
    }
    // Lo que pide la dama de Lilycove en cada favor (sFavorLady[].request).
    [...(/sFavorLady\[\]\s*=\s*\{([\s\S]*?)\n\};/.exec(ctx.source.read('src/data/lilycove_lady.h').replace(/\r/g, ''))?.[1] ?? '').matchAll(/\.request\s*=\s*COMPOUND_STRING\("([^"]*)"\)/g)].forEach((m, i) => {
      strings[`lady.favor_${i}`] = m[1] ?? '';
    });
    // La dama de concursos (sContestLadyValues): el mote de su Pokémon y el nombre de la categoría.
    [...(/sContestLadyValues\[\]\s*=\s*\{([\s\S]*?)\n\};/.exec(ctx.source.read('src/data/lilycove_lady.h').replace(/\r/g, ''))?.[1] ?? '').matchAll(/\.monName\s*=\s*COMPOUND_STRING\("([^"]*)"\),\s*\.categoryName\s*=\s*COMPOUND_STRING\("([^"]*)"\)/g)].forEach((m, i) => {
      strings[`lady.contest_mon_${i}`] = m[1] ?? '';
      strings[`lady.contest_category_${i}`] = m[2] ?? '';
    });
    // Nombre de cada color de Pokécubo (gPokeblockNames de pokeblock.c): "gPokeblockNames_1" -> "RED {POKEBLOCK}".
    {
      const block = /gPokeblockNames\[\]\s*=\s*\{([\s\S]*?)\n\};/.exec(ctx.source.read('src/pokeblock.c').replace(/\r/g, ''))?.[1] ?? '';
      const colorEnum = /enum\s*\{\s*(PBLOCK_CLR_NONE[\s\S]*?)\}/.exec(ctx.source.read('include/pokeblock.h'))?.[1] ?? '';
      const colors = new Map([...colorEnum.matchAll(/(PBLOCK_CLR_\w+)\s*(?:=\s*(\d+))?,/g)].map((m, i) => [m[1] ?? '', m[2] !== undefined ? Number(m[2]) : i]));
      for (const m of block.matchAll(/\[(PBLOCK_CLR_\w+)\]\s*=\s*COMPOUND_STRING\("([^"]*)"\)/g)) strings[`gPokeblockNames_${colors.get(m[1] ?? '') ?? 0}`] = m[2] ?? '';
    }
    // Concursos: las tablas de textos (`[CLAVE] = COMPOUND_STRING("…")` de contest_text_tables.h y contest.c) como
    // "<fichero>.<CLAVE>" y la descripción de cada efecto de concurso (gContestEffects) como "contest_effect.<id>".
    for (const file of ['src/data/contest_text_tables.h', 'src/contest.c', 'src/contest_util.c', 'src/berry_blender.c']) {
      let source: string;
      try {
        source = ctx.source.readPreprocessed(file);
      } catch {
        source = ctx.source.read(file);
      }
      const stem = basename(file).replace(/\.[ch]$/, '');
      for (const m of source.matchAll(/\[(\w+)\]\s*=\s*COMPOUND_STRING\(\s*((?:"(?:[^"\\]|\\.)*"\s*)+)\)/g)) {
        const key = `${stem}.${m[1] ?? ''}`;
        if (!(key in strings)) strings[key] = join_(m[2] ?? '');
      }
    }
    {
      // gContestCategoryInfo (contest.c): "contest.category.cool.name" -> "COOL", .condition, .generic, .negativeTrait.
      const contestC = ctx.source.read('src/contest.c').replace(/\r/g, '');
      for (const m of contestC.matchAll(/\[CONTEST_CATEGORY_(\w+)\]\s*=\s*\{([\s\S]*?)\n\s*\},/g)) {
        for (const f of (m[2] ?? '').matchAll(/\.(name|condition|generic|negativeTrait)\s*=\s*COMPOUND_STRING\("([^"]*)"\)/g)) {
          strings[`contest.category.${(m[1] ?? '').toLowerCase()}.${f[1] ?? ''}`] = (f[2] ?? '').replace(/\\n/g, '\n');
        }
      }
      // Tablas sin índice (sRoundResultTexts…): "contest.sRoundResultTexts_0".
      for (const m of contestC.matchAll(/static const u8 \*const (s\w+Texts)\[\]\s*=\s*\{([\s\S]*?)\n\};/g)) {
        [...(m[2] ?? '').matchAll(/^\s*COMPOUND_STRING\(\s*((?:"(?:[^"\\]|\\.)*"\s*)+)\)/gm)].forEach((t, i) => {
          strings[`contest.${m[1] ?? ''}_${i}`] = join_(t[1] ?? '');
        });
      }
    }
    {
      // Cuadros (contest_painting.c): "contest_painting.caption_<categoría*3+n>" (sMuseumCaptions, en su orden) y
      // "contest_painting.rank_<CONTEST_RANK_*>" (sContestRankNames).
      const painting = ctx.source.read('src/contest_painting.c').replace(/\r/g, '');
      const table = (name: string): string => {
        const start = painting.indexOf(`${name}[`);
        return start < 0 ? '' : painting.slice(start, painting.indexOf('\n};', start));
      };
      [...table('sMuseumCaptions').matchAll(/COMPOUND_STRING\(\s*((?:"(?:[^"\\]|\\.)*"\s*)+)\)/g)].forEach((m, i) => {
        strings[`contest_painting.caption_${i}`] = join_(m[1] ?? '');
      });
      [...table('sContestRankNames').matchAll(/COMPOUND_STRING\(\s*((?:"(?:[^"\\]|\\.)*"\s*)+)\)/g)].forEach((m, i) => {
        strings[`contest_painting.rank_${i}`] = join_(m[1] ?? '');
      });
    }
    {
      let effects: string;
      try {
        effects = ctx.source.readPreprocessed('src/data/contest_moves.h');
      } catch {
        effects = ctx.source.read('src/data/contest_moves.h');
      }
      for (const m of effects.matchAll(/\[CONTEST_EFFECT_(\w+)\]\s*=\s*\{[^}]*?\.description\s*=\s*COMPOUND_STRING\(\s*((?:"(?:[^"\\]|\\.)*"\s*)+)\)/g)) {
        strings[`contest_effect.${(m[1] ?? '').toLowerCase()}`] = join_(m[2] ?? '');
      }
    }
    // Cintas (gRibbonDescriptionPointers): "ribbon.cool_normal" -> "COOL CONTEST\nNORMAL RANK WINNER" (las dos líneas).
    {
      const ribbons = ctx.source.read('src/data/text/ribbon_descriptions.h').replace(/\r/g, '');
      const parts = new Map([...ribbons.matchAll(/const u8 (gRibbonDescriptionPart\w+)\[\]\s*=\s*_\("([^"]*)"\);/g)].map((m) => [m[1] ?? '', m[2] ?? '']));
      for (const m of ribbons.matchAll(/\[(\w+)_RIBBON(?:_(\w+))?\]\s*=\s*\{(\w+),\s*(\w+)\}/g)) {
        const id = [m[1], m[2]].filter(Boolean).join('_').toLowerCase();
        strings[`ribbon.${id}`] = `${parts.get(m[3] ?? '') ?? ''}\n${parts.get(m[4] ?? '') ?? ''}`;
      }
    }
    // Los sabores que se escriben en el estuche (DrawPokeblockMenuTitleText): "pokeblock.WIN_SPICY" -> "SPICY".
    for (const m of ctx.source.read('src/pokeblock.c').matchAll(/PrintOnPokeblockWindow\((WIN_\w+),\s*COMPOUND_STRING\("([^"]*)"\)/g)) {
      strings[`pokeblock.${m[1] ?? ''}`] = m[2] ?? '';
    }
    // gStdStrings (src/data/script_menu.h) por su número (bufferstdstring): "gStdStrings_14" -> "ITEMS".
    const stdNums = new Map([...ctx.source.read('include/constants/script_menu.h').matchAll(/#define\s+(STDSTRING_\w+)\s+(\d+)/g)].map((m) => [m[1] ?? '', Number(m[2])]));
    const stdTable = /gStdStrings\[\]\s*=\s*\{([\s\S]*?)\};/.exec(ctx.source.read('src/data/script_menu.h'))?.[1] ?? '';
    for (const m of stdTable.matchAll(/\[(STDSTRING_\w+)\]\s*=\s*(?:COMPOUND_STRING\("([^"]*)"\)|(gText_\w+))/g)) {
      const n = stdNums.get(m[1] ?? '');
      const value = m[2] ?? (m[3] ? strings[m[3]] : undefined);
      if (n !== undefined && value !== undefined) strings[`gStdStrings_${n}`] = value;
    }
    // En Kanto las MT y las bayas van en su estuche y su saco, y el nombre de cada bolsillo ya dice que lo es (sStringVar de field_specials.c).
    if (ctx.original) {
      const own = cTexts(ctx.original.read('src/strings.c'));
      const pockets = { STDSTRING_ITEMS: 'gText_ItemsPocket', STDSTRING_KEYITEMS: 'gText_KeyItemsPocket', STDSTRING_POKEBALLS: 'gText_PokeBallsPocket', STDSTRING_TMHMS: 'gText_TmCase', STDSTRING_BERRIES: 'gText_BerryPouch' };
      for (const [id, name] of Object.entries(pockets)) strings[`gStdStrings_${stdNums.get(id) ?? ''}`] = own.get(name) ?? '';
      // Los que expansion no tiene (o puso sin nombre), con el suyo.
      for (const [name, text] of own) strings[name] ??= text;
      Object.assign(strings, dossierStrings(ctx.original), caseStrings(ctx.original), lessonsStrings(ctx.original), helpStrings(ctx.original), recapStrings(ctx.original));
      // La cruceta entera se llama {DPAD_NONE} en expansion.
      for (const [name, text] of Object.entries(strings)) if (text.includes('{DPAD_ANY}')) strings[name] = text.replaceAll('{DPAD_ANY}', '{DPAD_NONE}');
    }
    Object.assign(strings, battleInfoStrings(ctx.source));
    const out = join(ctx.dataDir, 'strings-en.json');
    writeJson(out, Object.fromEntries(Object.entries(strings).sort(([a], [b]) => a.localeCompare(b))));
    return { name: 'strings', outputs: [out], count: Object.keys(strings).length, warnings: [] };
  },
};
