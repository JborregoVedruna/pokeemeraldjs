import Phaser from 'phaser';
import { expForLevel, feature, featureOn, fieldMoveType, pokerusShown, rawText, teraTypeOf, text as tr, type PokemonData, shownSpecies, statsShown, type TeamSheet, trainedIvs } from '@pokejs/core';
import { GLYPH_BASE, measureText } from '../gba/GbaFonts';
import { animateFront, speciesAnimation } from '../battle/MonAnimation';
import { GbaText, type TextColors } from '../gba/GbaText';
import { loadMarkings, markingsTexture } from './markings';
import { MENU_DEPTH, destroyAll, lookSpecies, monName, textureKey, type MenuContext } from './ui';

/** data/summary_screen.json (colores de sTextColors con las paletas de la pantalla). */
interface SummaryData {
  readonly text: readonly TextColors[];
  readonly dexNumber: { readonly normal: TextColors; readonly shiny: TextColors };
  readonly pp: readonly TextColors[];
}

const DATA_KEY = 'summary:data';
/** METLOC_FATEFUL_ENCOUNTER: se consiguió en un evento. */
const FATEFUL = 'METLOC_FATEFUL_ENCOUNTER';
/** data/contest.json (los efectos de concurso: atractivo e interferencia). */
const CONTEST_DATA_KEY = 'contest:data';
const PAGE_IMAGES = ['page_info', 'page_info_egg', 'page_skills', 'page_battle_moves', 'page_contest_moves'] as const;
const PAGE_TITLES = ['gText_PkmnInfo', 'gText_PkmnSkills', 'gText_BattleMoves', 'gText_ContestMoves'] as const;
const STAT_ORDER = ['hp', 'attack', 'defense', 'spAttack', 'spDefense', 'speed'] as const;
/** Estadística que sube y que baja con cada naturaleza (gNaturesInfo: statUp / statDown). */
const NATURE_STATS: Readonly<Record<string, readonly [string, string]>> = {
  lonely: ['attack', 'defense'], brave: ['attack', 'speed'], adamant: ['attack', 'spAttack'], naughty: ['attack', 'spDefense'],
  bold: ['defense', 'attack'], relaxed: ['defense', 'speed'], impish: ['defense', 'spAttack'], lax: ['defense', 'spDefense'],
  timid: ['speed', 'attack'], hasty: ['speed', 'defense'], jolly: ['speed', 'spAttack'], naive: ['speed', 'spDefense'],
  modest: ['spAttack', 'attack'], mild: ['spAttack', 'defense'], quiet: ['spAttack', 'speed'], rash: ['spAttack', 'spDefense'],
  calm: ['spDefense', 'attack'], gentle: ['spDefense', 'defense'], sassy: ['spDefense', 'speed'], careful: ['spDefense', 'spAttack'],
};
const STATUS_FRAME: Readonly<Record<string, number>> = { poison: 0, toxic: 0, paralysis: 1, sleep: 2, freeze: 3, burn: 4, pokerus: 5, fainted: 6, frostbite: 7 };
/** El dibujo de su bola; sin saber cuál, la Poké Ball. */
const BALL_FILE = (ball: string | null): string => (ball ?? 'poke_ball').replace(/_ball$/, '');

/** Número con el hueco del original a la izquierda (STR_CONV_MODE_RIGHT_ALIGN). */
const padded = (n: number, digits: number): string => String(n).padStart(digits, String.fromCodePoint(GLYPH_BASE + 0x77));

/** Modo olvidar movimiento (SUMMARY_MODE_SELECT_MOVE): el movimiento nuevo y los que no se pueden olvidar. */
export interface SummaryForget {
  readonly moveId: string;
  readonly unforgettable: readonly string[];
}

/** Categoría de cada movimiento en category_icons.png (DAMAGE_CATEGORY_*). */
const CATEGORY_FRAME: Readonly<Record<string, number>> = { physical: 0, special: 1, status: 2 };
/** GetLetterGrade: la nota de un IV. */
export const ivGrade = (iv: number): string => (iv <= 0 ? 'F' : iv <= 15 ? 'D' : iv <= 25 ? 'C' : iv <= 29 ? 'B' : iv <= 30 ? 'A' : 'S');
/** Lo que se ve en HABILIDADES (SUMMARY_SKILLS_MODE_*). */
export type SkillsMode = 'stats' | 'ivs' | 'evs';
/** IncrementSkillsStatsMode: lo que enseña A después. */
export const nextSkillsMode = (mode: SkillsMode, only: { readonly ivs: boolean; readonly evs: boolean }): SkillsMode =>
  mode === 'stats' ? (only.evs ? 'evs' : 'ivs') : mode === 'ivs' ? (only.ivs ? 'stats' : 'evs') : 'stats';

/** Hueco del movimiento nuevo en la lista (MAX_MON_MOVES). */
const NEW_MOVE_SLOT = 4;

/**
 * Datos de un Pokémon (pokemon_summary_screen.c): el fondo de cada página, la columna izquierda (número, sprite,
 * mote, especie, nivel, género, Poké Ball), las pestañas de arriba y el texto de cada página en las ventanas del
 * original. Izquierda/derecha cambian de página, arriba/abajo de Pokémon; en MOVIMIENTOS, A elige uno para ver
 * su descripción (la ventana EFFECT con POTENCIA, PRECISIÓN y categoría tapa la especie y el nivel).
 * Devuelve el índice del último que se ha visto.
 *
 * Con `forget` es la ficha para olvidar un movimiento: empieza en MOVIMIENTOS (solo esa página y la de
 * concursos, sin cambiar de Pokémon), la lista tiene un quinto hueco con el nuevo y siempre se ve el elegido;
 * A olvida el elegido (si es una MO, "¡No se pueden olvidar las MO!") y B sale. Devuelve el hueco (0..3) o 4.
 */
/**
 * Lo que la ficha deja hacer con el Pokémon que se mira (P_SUMMARY_SCREEN_RENAME / _MOVE_RELEARNER): el que llama
 * sabe dónde está (equipo o caja); `rename` y `relearn` devuelven el Pokémon actualizado.
 */
export interface SummaryExtras {
  /** La hoja de equipo de un rival (SUMMARY_MODE_BXPY): lo que no deja ver sale como «???», sin concurso ni entrenador original. */
  readonly sheet?: TeamSheet;
  options?(index: number): Promise<{ readonly rename: boolean; readonly relearn: boolean }>;
  rename?(index: number): Promise<PokemonData | null>;
  /** `contest`: desde la página de concurso. */
  relearn?(index: number, contest: boolean): Promise<PokemonData | null>;
  /** Cambia de sitio dos movimientos. */
  swapMoves?(index: number, a: number, b: number): Promise<PokemonData | null>;
  /** Se mira desde las cajas del PC (SUMMARY_MODE_BOX). */
  readonly inBox?: boolean;
}

/** Las opciones de la ficha para un Pokémon del equipo o de una caja (con la aplicación del menú). */
export const summaryExtrasFor = (ctx: MenuContext, locate: (index: number) => Parameters<MenuContext['app']['summary']['rename']>[0] | null, inBox = false): SummaryExtras => {
  const current = (index: number): PokemonData | null => {
    const loc = locate(index);
    const player = ctx.app.session.player;
    if (!loc || !player) return null;
    return loc.area === 'party' ? player.data.party[loc.index] ?? null : player.data.boxes[loc.box]?.[loc.index] ?? null;
  };
  const act = async (index: number, fn: (loc: Parameters<MenuContext['app']['summary']['rename']>[0]) => Promise<void>): Promise<PokemonData | null> => {
    const loc = locate(index);
    if (!loc) return null;
    await ctx.inWorld(() => fn(loc));
    return current(index);
  };
  return {
    options: async (index) => {
      const loc = locate(index);
      return loc ? ctx.app.summary.options(loc) : { rename: false, relearn: false };
    },
    rename: (index) => act(index, (loc) => ctx.app.summary.rename(loc)),
    relearn: (index, contest) => act(index, (loc) => ctx.app.summary.relearn(loc, contest)),
    swapMoves: async (index, a, b) => {
      const loc = locate(index);
      if (loc) ctx.app.summary.swapMoves(loc, a, b);
      return current(index);
    },
    inBox,
  };
};

/**
 * La ficha de un Pokémon. `forget`: para elegir qué movimiento olvidar; `extras`: lo que añaden las funciones opcionales.
 * Devuelve en quién se ha quedado o el movimiento elegido.
 */
export const runSummary = async (ctx: MenuContext, initialParty: readonly PokemonData[], start: number, forget?: SummaryForget, extras?: SummaryExtras): Promise<number> => {
  const { scene, catalog } = ctx;
  const party = [...initialParty];
  let options = { rename: false, relearn: false };
  let index = start;
  let page = forget ? 2 : 0;
  const minPage = forget ? 2 : 0;
  // C_HIDE_CONTEST_DATA: sin la página de concurso.
  const sheet = extras?.sheet ?? null;
  const unknown = tr('summary.unknown');
  const maxPage = sheet || feature(catalog, 'contest.hideData') ? 2 : 3;
  const newMove = forget ? catalog.moves.get(forget.moveId as never) ?? null : null;
  /** ShouldShowIvEvPrompt: A en HABILIDADES enseña los IV y los EV. */
  const player = ctx.app.session.player;
  const ivEv = !forget && (feature(catalog, 'summary.ivEv') || (!!player && featureOn(catalog, 'summary.ivEvFlag', player))) && (!feature(catalog, 'summary.ivEvBoxOnly') || extras?.inBox === true);
  const only = { ivs: feature(catalog, 'summary.ivOnly'), evs: feature(catalog, 'summary.evOnly') };
  let skills: SkillsMode = 'stats';
  let objects: { destroy(): void }[] = [];
  let timers: Phaser.Time.TimerEvent[] = [];
  const leaveHelp = ctx.help(() => (page === 0 ? 'summary.info' : page === 1 ? 'summary.skills' : 'summary.moves'));
  let cried = -1;
  const abilities = new Map<string, { name: string; description: string } | null>();
  const regionMap = await ctx.app.queries.regionMap();
  await ctx.load(() => {
    if (!scene.cache.json.exists(DATA_KEY)) scene.load.json(DATA_KEY, ctx.asset('../data/summary_screen.json'));
    loadMarkings(ctx, 'summary');
    for (const p of PAGE_IMAGES) if (!scene.textures.exists(`summary:${p}`)) scene.load.image(`summary:${p}`, ctx.asset(`summary/${p}.png`));
    for (const p of PAGE_IMAGES) if (!scene.textures.exists(`summary:tabs_${p}`)) scene.load.image(`summary:tabs_${p}`, ctx.asset(`summary/tabs_${p}.png`));
    if (ivEv && feature(catalog, 'summary.ivEvLabels')) for (const m of ['stats', 'ivs', 'evs']) if (!scene.textures.exists(`summary:page_skills_${m}`)) scene.load.image(`summary:page_skills_${m}`, ctx.asset(`summary/page_skills_${m}.png`));
    for (const p of ['status_window', 'pokerus_cured', 'exp_bar', 'a_button', 'effect_battle', 'effect_contest', 'five_moves']) if (!scene.textures.exists(`summary:${p}`)) scene.load.image(`summary:${p}`, ctx.asset(`summary/${p}.png`));
    if (!scene.textures.exists('summary:contest_hearts')) scene.load.spritesheet('summary:contest_hearts', ctx.asset('summary/contest_hearts.png'), { frameWidth: 8, frameHeight: 8 });
    if (!scene.cache.json.exists(CONTEST_DATA_KEY)) scene.load.json(CONTEST_DATA_KEY, ctx.asset('../data/contest.json'));
    if (!scene.textures.exists('summary:move_select')) scene.load.spritesheet('summary:move_select', ctx.asset('summary/move_select.png'), { frameWidth: 16, frameHeight: 16 });
    if (!scene.textures.exists('summary:category_icons')) scene.load.spritesheet('summary:category_icons', ctx.asset('summary/category_icons.png'), { frameWidth: 16, frameHeight: 16 });
    if (!scene.textures.exists('party_menu:status_icons')) scene.load.image('party_menu:status_icons', ctx.asset('party_menu/status_icons.png'));
  });
  for (const p of PAGE_IMAGES) {
    const tabs = scene.textures.get(`summary:tabs_${p}`);
    if (!tabs.has('t0')) for (let i = 0; i < 24; i++) tabs.add(`t${i}`, 0, (i % 12) * 8, Math.floor(i / 12) * 8, 8, 8);
  }
  const exp = scene.textures.get('summary:exp_bar');
  if (!exp.has('t0')) for (let i = 0; i < 9; i++) exp.add(`t${i}`, 0, i * 8, 0, 8, 8);
  const status = scene.textures.get('party_menu:status_icons');
  for (let i = 0; i < 8; i++) if (!status.has(`f${i}`)) status.add(`f${i}`, 0, 0, i * 8, 32, 8);
  const data = (): SummaryData | null => (scene.cache.json.get(DATA_KEY) as SummaryData | undefined) ?? null;
  const color = (id: number): TextColors => data()?.text[id] ?? { fg: 0, shadow: 0xd5d5cd };
  const put = (x: number, y: number, value: string, colorId: number | TextColors, depth = MENU_DEPTH + 3): GbaText => {
    const t = new GbaText(scene, x, y, value, { colors: typeof colorId === 'number' ? color(colorId) : colorId }).setDepth(depth).setScrollFactor(0);
    objects.push(t);
    return t;
  };
  const putRight = (right: number, y: number, value: string, colorId: number | TextColors): GbaText => {
    const t = put(0, y, value, colorId);
    t.setX(right - t.width);
    return t;
  };
  const image = async (key: string, path: string, frame?: { w: number; h: number }): Promise<boolean> => {
    if (!scene.textures.exists(key))
      await ctx.load(() => (frame ? scene.load.spritesheet(key, ctx.asset(path), { frameWidth: frame.w, frameHeight: frame.h }) : scene.load.image(key, ctx.asset(path))));
    return scene.textures.exists(key);
  };

  /** DrawPagination: las pestañas de arriba (casillas 0x40.. en 11,0). */
  const drawTabs = (bg: string): void => {
    const pick = (i: number): [number, number] => {
      if (i < page) return [5, 6];
      if (i === page) return i === maxPage ? [10, 11] : [1, 2];
      return i === maxPage ? [7, 8] : [3, 4];
    };
    for (let i = 0; i <= maxPage; i++) {
      const [a, b] = pick(i);
      for (const [k, t] of [a, b].entries()) {
        objects.push(scene.add.image((11 + i * 2 + k) * 8, 0, `summary:tabs_${bg}`, `t${t}`).setOrigin(0).setDepth(MENU_DEPTH + 2).setScrollFactor(0));
        objects.push(scene.add.image((11 + i * 2 + k) * 8, 8, `summary:tabs_${bg}`, `t${t + 12}`).setOrigin(0).setDepth(MENU_DEPTH + 2).setScrollFactor(0));
      }
    }
  };

  /** Texto con varios colores (los {DYNAMIC 0}/{DYNAMIC 1} de la nota del entrenador). */
  const rich = (x: number, y: number, raw: string, dynamic: Readonly<Record<number, string>>, base: TextColors, highlight: TextColors): void => {
    const expanded = raw.replace(/\{DYNAMIC (\d)\}/g, (_m, n: string) => (n === '0' ? '\u0001' : n === '1' ? '\u0002' : dynamic[Number(n)] ?? '')).replace(/\\n/g, '\n');
    expanded.split('\n').forEach((line, row) => {
      let cx = x;
      let current = base;
      for (const part of line.split(/([\u0001\u0002])/)) {
        if (part === '\u0001') current = highlight;
        else if (part === '\u0002') current = base;
        else if (part) {
          put(cx, y + row * 16, part, current);
          cx += measureText('normal', part);
        }
      }
    });
  };

  /** Movimiento elegido en MOVIMIENTOS (null = sin elegir) y aviso de las MO en la descripción. */
  let selected: number | null = forget ? 0 : null;
  /** El segundo cursor, al cambiar de sitio un movimiento. */
  let swapping: number | null = null;
  let hmWarning = false;

  const draw = async (): Promise<void> => {
    destroyAll(objects);
    for (const t of timers) t.remove();
    objects = [];
    timers = [];
    const mon = party[index];
    if (!mon) return;
    const shown = sheet ? shownSpecies(sheet, String(mon.speciesId), catalog.species) : String(mon.speciesId);
    const species = shown === null ? undefined : catalog.species.get(shown);
    const egg = !!mon.isEgg;
    const bg = egg && page === 0 ? 'page_info_egg' : (['page_info', 'page_skills', 'page_battle_moves', 'page_contest_moves'] as const)[page] ?? 'page_info';
    // Las páginas 2-4 dejan ver la columna izquierda de la página INFO (el retrato).
    if (bg !== 'page_info' && bg !== 'page_info_egg') objects.push(scene.add.image(0, 0, 'summary:page_info').setOrigin(0).setDepth(MENU_DEPTH).setScrollFactor(0));
    const labelled = `summary:page_skills_${skills}`;
    objects.push(scene.add.image(0, 0, page === 1 && ivEv && scene.textures.exists(labelled) ? labelled : `summary:${bg}`).setOrigin(0).setDepth(MENU_DEPTH + 1).setScrollFactor(0));
    drawTabs(bg);
    // Título de la página (0,0 de 11×2; x=2) y la indicación de arriba a la derecha (22,0).
    put(2, 1, tr(PAGE_TITLES[page] ?? ''), 1);
    // ShowUtilityPrompt: RENAME en la página INFO si se puede cambiar el mote.
    if (page === 0 || page >= 2 || (ivEv && !egg)) {
      const prompt = tr(page === 0 ? (options.rename ? 'summary.rename' : 'gText_Cancel') : page === 1 ? `summary.${nextSkillsMode(skills, only)}` : forget || (selected !== null && extras?.swapMoves) ? 'gText_Switch' : 'gText_Info');
      const t = put(0, 1, prompt, 0);
      t.setX(22 * 8 + 62 - t.width);
      if (scene.textures.exists('summary:a_button')) objects.push(scene.add.image(t.x - 16, 0, 'summary:a_button').setOrigin(0).setDepth(MENU_DEPTH + 3).setScrollFactor(0));
    }
    // UpdateRelearnPrompt: "{START_BUTTON} RELEARN" con la fuente pequeña, alineado a la derecha de la ventana
    // PSS_LABEL_WINDOW_PROMPT_RELEARN (18, 2; 11 casillas de ancho), en y = 4.
    if (page >= 2 && !forget && options.relearn && selected === null) {
      const t = new GbaText(scene, 0, 2 * 8 + 4, tr('summary.relearn'), { colors: color(0), font: 'small' }).setDepth(MENU_DEPTH + 3).setScrollFactor(0);
      t.setX(18 * 8 + 11 * 8 - t.width);
      objects.push(t);
    }
    // Columna izquierda.
    const look = sheet && sheet.species !== 'full' ? species : lookSpecies(catalog, mon) ?? species;
    const front = look ? (mon.shiny && !egg ? look.sprites.frontShiny : look.sprites.front) : null;
    if (front && (await image(textureKey(front), front, { w: 64, h: 64 }))) {
      // CreateMonSprite: en espejo (mira hacia los datos), salvo las especies con noFlip; se anima al enseñarlo.
      const id = String(look?.id ?? mon.speciesId);
      const flipped = !egg && !speciesAnimation(scene, id)?.noFlip;
      const sprite = scene.add.sprite(40, 64, textureKey(front), 0).setFlipX(flipped).setDepth(MENU_DEPTH + 2).setScrollFactor(0);
      objects.push(sprite);
      if (cried !== index && !egg) animateFront(scene, sprite, id, flipped);
    }
    // CreateMonMarkingsSprite: en (60, 26).
    objects.push(scene.add.image(60, 26, markingsTexture('summary'), mon.markings ?? 0).setDepth(MENU_DEPTH + 1.5).setScrollFactor(0));
    // Las hojas brillantes, al pie del retrato, o la corona si ya la tiene (PokemonSummary_UpdateShinyLeafSprites).
    if (!egg && mon.tokens?.length && (await image('summary:tokens', 'summary/tokens.png', { w: 32, h: 32 }))) {
      const leaves = mon.crown ? [[40, 1] as const] : mon.tokens.map((n) => [20 + (n - 1) * 10, 0] as const);
      for (const [x, frame] of leaves) objects.push(scene.add.image(x, 90, 'summary:tokens', frame).setDepth(MENU_DEPTH + 2.5).setScrollFactor(0));
    }
    if (shown === null && scene.textures.exists('bring_pick:unknown_icon')) objects.push(scene.add.image(40, 64, 'bring_pick:unknown_icon', 0).setDepth(MENU_DEPTH + 2).setScrollFactor(0));
    put(8, 12 * 8 + 1, shown === null ? unknown : monName(catalog, mon), 1);
    // Mirando un movimiento, la ventana EFFECT tapa la especie, el nivel y la Poké Ball (PSS_LABEL_WINDOW_PORTRAIT_SPECIES).
    const detail = page >= 2 && selected !== null && (selected !== NEW_MOVE_SLOT || !!forget);
    if (!egg && !detail) {
      const dex = species?.nationalDex;
      if (dex) put(8, 2 * 8 + 1, `{NO}${String(dex).padStart(3, '0')}`, mon.shiny ? (data()?.dexNumber.shiny ?? color(7)) : (data()?.dexNumber.normal ?? color(1)));
      put(8, 14 * 8 + 1, '/', 1);
      put(8 + 6, 14 * 8 + 1, shown === null ? unknown : species?.name ?? '', 1);
      put(8 + 24, 14 * 8 + 17, `{LV_2}${sheet?.level === false ? unknown : mon.level}`, 1);
      if (sheet?.gender === false) put(8 + 57, 14 * 8 + 17, tr('summary.unknown_short'), 1);
      else if ((mon.gender === 'male' || mon.gender === 'female') && !/^nidoran/.test(String(mon.speciesId))) put(8 + 57, 14 * 8 + 17, mon.gender === 'male' ? '♂' : '♀', mon.gender === 'male' ? 3 : 4);
      const ball = `balls/${BALL_FILE(mon.caughtBall)}.png`;
      if (await image(`asset:${ball}`, ball, { w: 16, h: 16 })) objects.push(scene.add.image(16, 136, `asset:${ball}`, 0).setDepth(MENU_DEPTH + 2).setScrollFactor(0));
      // La ventana STATUS (sStatusSlidingWindow1), en todas las páginas; el Pokérus activo cuenta si no tiene otra cosa.
      const pokerus = pokerusShown(mon, catalog);
      const ailment = mon.currentHp <= 0 ? 'fainted' : mon.status.kind !== 'none' ? mon.status.kind : pokerus === 'active' ? 'pokerus' : null;
      if (ailment) {
        objects.push(scene.add.image(0, 18 * 8, 'summary:status_window').setOrigin(0).setDepth(MENU_DEPTH + 2).setScrollFactor(0));
        put(2, 18 * 8 + 1, tr('gText_Status'), 1);
      }
      if (pokerus === 'cured') objects.push(scene.add.image(3 * 8, 17 * 8, 'summary:pokerus_cured').setOrigin(0).setDepth(MENU_DEPTH + 1.5).setScrollFactor(0));
      if (ailment && STATUS_FRAME[ailment] !== undefined) objects.push(scene.add.image(64, 152, 'party_menu:status_icons', `f${STATUS_FRAME[ailment]}`).setDepth(MENU_DEPTH + 3).setScrollFactor(0));
    }
    if (page === 0) await drawInfo(mon);
    else if (page === 1) drawSkills(mon);
    else await drawMoves(mon, page === 3, page >= 2 ? selected : null);
    if (cried !== index && !egg) {
      cried = index;
      if (shown !== null) void ctx.audio?.playCry(shown);
    }
  };

  const drawInfo = async (mon: PokemonData): Promise<void> => {
    const visible = sheet ? shownSpecies(sheet, String(mon.speciesId), catalog.species) : String(mon.speciesId);
    const player = ctx.app.queries.player();
    if (mon.isEgg) {
      // PrintEggState / PrintEggMemo.
      const state = mon.friendship <= 5 ? 'gText_EggAboutToHatch' : mon.friendship <= 10 ? 'gText_EggWillHatchSoon' : mon.friendship <= 40 ? 'gText_EggWillTakeSomeTime' : 'gText_EggWillTakeALongTime';
      const memo = mon.met?.mapSection === FATEFUL ? 'gText_PeculiarEggNicePlace' : mon.originalTrainer && mon.originalTrainer.id !== player?.trainerId ? 'gText_PeculiarEggTrade' : 'gText_OddEggFoundByCouple';
      put(11 * 8, 9 * 8 + 1, tr(state), 0);
      put(11 * 8, 14 * 8 + 1, tr(memo), 0);
      if (await image('asset:ui/types/mystery.png', 'ui/types/mystery.png')) objects.push(scene.add.image(120, 48, 'asset:ui/types/mystery.png').setOrigin(0).setDepth(MENU_DEPTH + 3).setScrollFactor(0));
      return;
    }
    // OT/nombre (colores 5 u 6 según el sexo del entrenador original) e IDNo.
    const ot = mon.originalTrainer;
    if (!sheet) {
      put(11 * 8, 4 * 8 + 1, tr('gText_OTSlash'), 1);
      put(11 * 8 + measureText('normal', tr('gText_OTSlash')), 4 * 8 + 1, ot?.name ?? player?.name ?? '', player?.gender === 'female' && !ot ? 6 : 5);
      putRight(22 * 8 + 56, 4 * 8 + 1, `{ID}{NO}${String((ot?.id ?? player?.trainerId ?? 0) % 65536).padStart(5, '0')}`, 1);
    }
    put(11 * 8, 6 * 8 + 1, tr('gText_TypeSlash'), 0);
    const types: readonly string[] = visible === null ? ['mystery'] : catalog.species.get(visible)?.types ?? [];
    for (const [i, type] of types.entries()) {
      const path = `ui/types/${type}.png`;
      if (await image(`asset:${path}`, path)) objects.push(scene.add.image(120 + i * 40, 48, `asset:${path}`).setOrigin(0).setDepth(MENU_DEPTH + 3).setScrollFactor(0));
    }
    if (feature(catalog, 'summary.teraType')) {
      const path = `ui/types/${sheet?.tera === false ? 'mystery' : `tera_${teraTypeOf(mon, catalog)}`}.png`;
      if (await image(`asset:${path}`, path)) objects.push(scene.add.image(200, 48, `asset:${path}`).setOrigin(0).setDepth(MENU_DEPTH + 3).setScrollFactor(0));
    }
    if (!abilities.has(mon.abilityId)) abilities.set(mon.abilityId, await ctx.app.queries.ability(mon.abilityId));
    const ability = abilities.get(mon.abilityId);
    put(11 * 8, 9 * 8 + 1, sheet?.ability === false ? unknown : ability?.name ?? String(mon.abilityId), 1);
    put(11 * 8, 9 * 8 + 17, sheet?.ability === false ? unknown : ability?.description ?? '', 0).setWordWrapWidth(18 * 8);
    // Nota del entrenador (BufferMonTrainerMemo): la naturaleza y dónde se conoció, en rojo lo variable.
    const section = mon.met?.mapSection ? regionMap?.sections[regionMap.aliases[mon.met.mapSection] ?? mon.met.mapSection]?.name ?? null : null;
    const traded = !!ot && ot.id !== player?.trainerId;
    const key = sheet ? 'gText_XNature' : traded ? (mon.met?.mapSection === FATEFUL ? 'gText_XNatureFatefulEncounter' : 'gText_XNatureObtainedInTrade') : mon.met ? (section ? 'gText_XNatureMetAtYZ' : 'gText_XNatureMetSomewhereAt') : 'gText_XNatureProbablyMetAt';
    rich(11 * 8, 14 * 8 + 1, rawText(key) ?? '', { 2: sheet?.nature === false ? unknown : tr(`nature.${mon.nature}`), 3: String(mon.met?.level ?? mon.level), 4: section ?? '', 5: '' }, color(0), color(2));
  };

  const drawSkills = (mon: PokemonData): void => {
    if (mon.isEgg) return;
    const species = catalog.species.get(mon.speciesId);
    const carried = mon.heldItemId ? catalog.items.get(mon.heldItemId)?.name ?? String(mon.heldItemId) : tr('gText_None');
    // BXPY_ReturnItemText: sin enseñar nada, "Unknown"; enseñando solo si lleva algo, "???".
    const held = sheet?.item === 'hidden' ? tr('summary.unknown_item') : sheet?.item === 'held' && mon.heldItemId ? unknown : carried;
    const itemText = put(0, 4 * 8 + 1, held, 0);
    itemText.setX(10 * 8 + 6 + Math.floor((72 - itemText.width) / 2));
    const count = mon.ribbons?.length ?? 0;
    const ribbons = put(0, 4 * 8 + 1, count > 0 ? tr('gText_RibbonsVar1', { STR_VAR_1: padded(count, 2) }) : tr('gText_None'), 0);
    ribbons.setX(20 * 8 + 6 + Math.floor((70 - ribbons.width) / 2));
    // Etiquetas centradas (en 42 px + 6 a la izquierda, en 36 px + 2 a la derecha).
    const labels: [string, number, number, number][] = [
      ['gText_HP4', 10, 1, 42], ['gText_Attack3', 10, 17, 42], ['gText_Defense3', 10, 33, 42],
      ['gText_SpAtk4', 22, 1, 36], ['gText_SpDef4', 22, 17, 36], ['gText_Speed2', 22, 33, 36],
    ];
    for (const [k, left, y, w] of labels) {
      const t = put(0, 7 * 8 + y, tr(k), 1);
      t.setX(left * 8 + (w === 42 ? 6 : 2) + Math.floor((w - t.width) / 2));
    }
    // Valores, con el color de la naturaleza (sube en rojo, baja en azul).
    const [up, down] = NATURE_STATS[mon.nature] ?? ['', ''];
    const colored = feature(catalog, 'summary.natureColors') && sheet?.nature !== false;
    const statColor = (stat: string): TextColors => (colored && stat === up ? { fg: color(2).fg, shadow: color(0).shadow } : colored && stat === down ? { fg: color(3).shadow, shadow: color(0).shadow } : color(0));
    const value = (stat: (typeof STAT_ORDER)[number]): string => {
      if (sheet && (skills === 'evs' ? !sheet.evs : skills === 'ivs' && !sheet.ivs)) return tr('summary.unknown_short');
      if (sheet && skills === 'stats' && !statsShown(sheet)) return unknown;
      if (skills === 'evs') return String(mon.evs[stat]);
      if (skills === 'ivs') {
        // GetAdjustedIvData: lo entrenado al extremo, con el máximo.
        const iv = (feature(catalog, 'summary.hyperTrained') ? trainedIvs(mon) : mon.ivs)[stat];
        return feature(catalog, 'summary.ivValues') ? String(iv) : ivGrade(iv);
      }
      return stat === 'hp' ? `${mon.currentHp}/${mon.stats.hp}` : String(mon.stats[stat]);
    };
    STAT_ORDER.forEach((stat, i) => putRight(i < 3 ? 16 * 8 + 46 : 27 * 8 + 20, 7 * 8 + 1 + (i % 3) * 16, value(stat), i === 0 ? 0 : statColor(stat)));
    put(10 * 8 + 6, 14 * 8 + 1, tr('gText_ExpPoints'), 1);
    put(10 * 8 + 6, 14 * 8 + 17, tr('gText_NextLv'), 1);
    const rate = species?.growthRate;
    const next = rate && mon.level < 100 ? Math.max(0, expForLevel(rate, mon.level + 1) - mon.experience) : 0;
    putRight(24 * 8 + 44, 14 * 8 + 1, sheet?.level === false ? unknown : String(mon.experience), 0);
    putRight(24 * 8 + 44, 14 * 8 + 17, sheet?.level === false ? unknown : String(next), 0);
    // Barra de EXP (8 casillas de 8 marcas en 21,18).
    let ticks = 0;
    if (rate && mon.level < 100 && sheet?.level !== false) {
      const base = expForLevel(rate, mon.level);
      const span = expForLevel(rate, mon.level + 1) - base;
      ticks = Math.floor(((mon.experience - base) * 64) / Math.max(1, span));
      if (ticks === 0 && mon.experience > base) ticks = 1;
    }
    for (let i = 0; i < 8; i++) {
      const tile = ticks > 7 ? 8 : ticks % 8;
      objects.push(scene.add.image((21 + i) * 8, 18 * 8, 'summary:exp_bar', `t${tile}`).setOrigin(0).setDepth(MENU_DEPTH + 2).setScrollFactor(0));
      ticks = Math.max(0, ticks - 8);
    }
  };

  /** SummaryScreen_GetDynamicMoveType: el tipo que tiene ahora (con `moves.dynamicTypes`). */
  const shownType = (mon: PokemonData, move: Parameters<typeof fieldMoveType>[1]): string =>
    feature(catalog, 'moves.dynamicTypes') ? fieldMoveType(mon, move, catalog, ctx.app.session.weather) : move.type;

  /** Movimientos (PrintMoveNameAndPP): nombre, icono de tipo (85, 32+16i) y PP con su color. */
  const drawMoves = async (mon: PokemonData, contest: boolean, selected: number | null): Promise<void> => {
    if (mon.isEgg) return;
    // TilemapFiveMovesDisplay y PrintNewMoveDetailsOrCancelText: el quinto hueco con el movimiento nuevo.
    if (forget && newMove) {
      if (scene.textures.exists('summary:five_moves')) objects.push(scene.add.image(10 * 8, 11 * 8, 'summary:five_moves').setOrigin(0).setDepth(MENU_DEPTH + 1).setScrollFactor(0));
      const y = 4 * 8 + 1 + NEW_MOVE_SLOT * 16;
      put(15 * 8, y, newMove.name, contest ? 5 : 6);
      putRight(24 * 8 + 44, y, `{PP}${padded(newMove.pp, 2)}/${padded(newMove.pp, 2)}`, data()?.pp[3] ?? color(0));
      const path = contest ? (newMove.contest ? `ui/types/contest_${newMove.contest.category}.png` : null) : `ui/types/${newMove.type}.png`;
      if (path && (await image(`asset:${path}`, path))) objects.push(scene.add.image(85, 96, `asset:${path}`).setOrigin(0).setDepth(MENU_DEPTH + 3).setScrollFactor(0));
    }
    // Al mirar los movimientos, la quinta línea es CANCELAR (TilemapFiveMovesDisplay).
    if (!forget && selected !== null) {
      if (scene.textures.exists('summary:five_moves')) objects.push(scene.add.image(10 * 8, 11 * 8, 'summary:five_moves').setOrigin(0).setDepth(MENU_DEPTH + 1).setScrollFactor(0));
      put(15 * 8, 4 * 8 + 1 + NEW_MOVE_SLOT * 16, tr('gText_Cancel'), 1);
    }
    for (let i = 0; i < 4; i++) {
      const slot = mon.moves[i];
      const y = 4 * 8 + 1 + i * 16;
      if (!slot) {
        put(15 * 8, y, tr('gText_OneDash'), 1);
        const t = put(0, y, tr('gText_TwoDashes'), data()?.pp[3] ?? color(0));
        t.setX(24 * 8 + Math.floor((44 - t.width) / 2));
        continue;
      }
      if (sheet?.moves === false) {
        put(15 * 8, y, unknown, 1);
        const q = tr('summary.unknown_short');
        putRight(24 * 8 + 44, y, `{PP}${q}/${q}`, data()?.pp[3] ?? color(0));
        if (await image('asset:ui/types/mystery.png', 'ui/types/mystery.png')) objects.push(scene.add.image(85, 32 + i * 16, 'asset:ui/types/mystery.png').setOrigin(0).setDepth(MENU_DEPTH + 3).setScrollFactor(0));
        continue;
      }
      const move = catalog.moves.get(slot.moveId);
      put(15 * 8, y, move?.name ?? String(slot.moveId), 1);
      const max = move ? Math.floor((move.pp * (5 + slot.ppUps)) / 5) : slot.pp;
      const state = slot.pp === max ? 3 : max <= 2 ? (slot.pp > 1 ? 3 : 2 - slot.pp) : max <= 7 ? (slot.pp > 2 ? 3 : 2 - slot.pp) : slot.pp === 0 ? 2 : slot.pp <= Math.floor(max / 4) ? 1 : slot.pp > Math.floor(max / 2) ? 3 : 0;
      putRight(24 * 8 + 44, y, `{PP}${padded(slot.pp, 2)}/${padded(max, 2)}`, data()?.pp[state] ?? color(0));
      // En CONTEST MOVES, el icono de la categoría del concurso (sSpriteAnimTable_MoveTypes tras los tipos).
      const icon = contest ? (move?.contest ? `contest_${move.contest.category}` : null) : move ? shownType(mon, move) : undefined;
      if (icon) {
        const path = `ui/types/${icon}.png`;
        if (await image(`asset:${path}`, path)) objects.push(scene.add.image(85, 32 + i * 16, `asset:${path}`).setOrigin(0).setDepth(MENU_DEPTH + 3).setScrollFactor(0));
      }
    }
    if (selected === null) return;
    // Selector (CreateMoveSelectorSprites: 10 piezas de 16 px desde x=81, y=32+16·i) que parpadea.
    const pieces: Phaser.GameObjects.Image[] = [];
    // SetMainMoveSelectorColor: al cambiarlo de sitio, el primero en otro color y el segundo por encima.
    const select = (row: number, first: number, depth: number): void => {
      for (let k = 0; k < 10; k++) {
        const piece = scene.add.image(81 + k * 16, 32 + row * 16, 'summary:move_select', k === 0 || k === 9 ? first : first + 1).setOrigin(0).setFlipX(k === 9).setDepth(MENU_DEPTH + depth).setScrollFactor(0);
        if (first === 4) pieces.push(piece);
        objects.push(piece);
      }
    };
    select(selected, swapping === null ? 4 : 6, 4);
    if (swapping !== null) select(swapping, 4, 4.5);
    let counter = 0;
    timers.push(scene.time.addEvent({ delay: 1000 / 60, loop: true, callback: () => {
      counter = (counter + 1) & 0x1f;
      for (const p of pieces) p.setVisible(counter <= 24);
    } }));
    // La ventana EFFECT (sPowerAccSlidingWindow en 0,13): POTENCIA / PRECISIÓN (1,15), la categoría (48,128) y la
    // descripción (10,15). Con el aviso de las MO se retira y la descripción dice que no se pueden olvidar.
    const looked = swapping ?? selected;
    const slot = looked === NEW_MOVE_SLOT ? null : mon.moves[looked];
    const move = looked === NEW_MOVE_SLOT ? newMove : slot ? catalog.moves.get(slot.moveId) ?? null : null;
    if (hmWarning) {
      put(10 * 8 + 6, 15 * 8 + 1, tr('gText_HMMovesCantBeForgotten2'), 0);
      return;
    }
    if (!move) return;
    const effect = contest ? 'summary:effect_contest' : 'summary:effect_battle';
    if (scene.textures.exists(effect)) objects.push(scene.add.image(0, 13 * 8, effect).setOrigin(0).setDepth(MENU_DEPTH + 2).setScrollFactor(0));
    if (contest) {
      // APPEAL / JAM con sus corazones (DrawContestMoveHearts: 8 de cada, en dos filas de 4 desde la casilla 6 de las
      // filas 15 y 17; uno lleno cada 10 puntos) y la descripción del efecto (PrintContestMoveDescription).
      put(8, 15 * 8 + 1, tr('gText_Appeal'), 1);
      put(8, 15 * 8 + 17, tr('gText_Jam'), 1);
      const effects = (scene.cache.json.get(CONTEST_DATA_KEY) as { effects?: Record<string, { appeal: number; jam: number }> } | undefined)?.effects;
      const fx = move.contest ? effects?.[move.contest.effect] : undefined;
      if (fx && scene.textures.exists('summary:contest_hearts')) {
        const row = (value: number, y: number, empty: number, filled: number): void => {
          const n = value === 0xff ? 0 : Math.trunc(value / 10);
          for (let i = 0; i < 8; i++) {
            objects.push(scene.add.image((6 + (i & 3)) * 8, y + Math.trunc(i / 4) * 8, 'summary:contest_hearts', i < n ? filled : empty).setOrigin(0).setDepth(MENU_DEPTH + 3).setScrollFactor(0));
          }
        };
        row(fx.appeal, 15 * 8, 0, 1);
        row(fx.jam, 17 * 8, 2, 3);
      }
      if (move.contest) put(10 * 8 + 6, 15 * 8 + 1, tr(`contest_effect.${move.contest.effect}`), 0);
      return;
    }
    put(8, 15 * 8 + 1, tr('gText_Power'), 1);
    put(8, 15 * 8 + 17, tr('gText_Accuracy2'), 1);
    if (sheet?.moves === false) {
      put(8 + 53, 15 * 8 + 1, tr('summary.unknown_short'), 0);
      put(8 + 57, 15 * 8 + 17, tr('summary.unknown_short'), 0);
      put(10 * 8 + 6, 15 * 8 + 1, unknown, 0);
      return;
    }
    put(8 + 53, 15 * 8 + 1, move.power < 2 ? tr('gText_ThreeDashes') : padded(move.power, 3), 0);
    put(8 + 53, 15 * 8 + 17, move.accuracy ? padded(move.accuracy, 3) : tr('gText_ThreeDashes'), 0);
    const category = CATEGORY_FRAME[move.category];
    if (category !== undefined && scene.textures.exists('summary:category_icons')) objects.push(scene.add.image(48, 128, 'summary:category_icons', category).setDepth(MENU_DEPTH + 3).setScrollFactor(0));
    put(10 * 8 + 6, 15 * 8 + 1, move.description ?? '', 0).setWordWrapWidth(20 * 8 - 6);
  };

  /** Modo olvidar: A elige (salvo una MO), B sale; arriba/abajo recorren los cinco huecos dando la vuelta. */
  const runForget = async (): Promise<number> => {
    const mon = party[index];
    for (;;) {
      const button = await ctx.input.next();
      if (hmWarning) {
        // Task_HandleInputCantForgetHMsMoves: cualquier tecla vuelve a la ventana EFFECT.
        if (!['up', 'down', 'left', 'right', 'a', 'b'].includes(button)) continue;
        hmWarning = false;
        if (button === 'a' || button === 'b') {
          await draw();
          continue;
        }
      }
      if (button === 'a') {
        const known = selected !== null && selected < NEW_MOVE_SLOT ? mon?.moves[selected] : undefined;
        if (known && forget?.unforgettable.includes(String(known.moveId))) {
          ctx.sound('error');
          hmWarning = true;
          await draw();
          continue;
        }
        ctx.sound('select');
        return selected ?? NEW_MOVE_SLOT;
      }
      if (button === 'b') {
        ctx.sound('select');
        return NEW_MOVE_SLOT;
      }
      if (button === 'up' || button === 'down') {
        const step = button === 'up' ? -1 : 1;
        let next = selected ?? 0;
        // ChangeSelectedMove: salta los huecos vacíos y da la vuelta (0..4).
        for (let i = 0; i <= NEW_MOVE_SLOT; i++) {
          next = (next + step + NEW_MOVE_SLOT + 1) % (NEW_MOVE_SLOT + 1);
          if (next === NEW_MOVE_SLOT || mon?.moves[next]) break;
        }
        selected = next;
      } else if (button === 'left' && page > minPage) page--;
      else if (button === 'right' && page < maxPage) page++;
      else continue;
      ctx.sound('select');
      await draw();
    }
  };

  const refreshOptions = async (): Promise<void> => {
    options = extras?.options && !forget ? await extras.options(index) : { rename: false, relearn: false };
  };
  await refreshOptions();
  await draw();
  try {
    if (forget) return await runForget();
    for (;;) {
      const button = await ctx.input.next();
      const mon = party[index];
      if (button === 'b') {
        ctx.sound('cancel');
        return index;
      }
      if (button === 'a') {
        if (page === 0) {
          // CB2_PssChangePokemonNickname: se cierra la ficha, se escribe el mote y se vuelve a ella.
          if (extras?.rename && options.rename) {
            ctx.sound('select');
            destroyAll(objects);
            objects = [];
            const updated = await extras.rename(index);
            if (updated) party[index] = updated;
            await refreshOptions();
            await draw();
            continue;
          }
          ctx.sound('cancel');
          return index;
        }
        if (page >= 2 && mon && !mon.isEgg && mon.moves.length > 0) {
          ctx.sound('select');
          selected = 0;
          // Task_HandleInput_MoveSelect y _MovePositionSwitch: A coge el movimiento y otra vez A lo deja donde el segundo cursor.
          const step = (from: number, by: number, last: number): number => {
            let to = from;
            do to = (to + by + last + 1) % (last + 1);
            while (to !== NEW_MOVE_SLOT && !party[index]?.moves[to]);
            return to;
          };
          for (;;) {
            await draw();
            const b = await ctx.input.next(['up', 'down', 'a', 'b']);
            if (b === 'up' || b === 'down') {
              const by = b === 'up' ? -1 : 1;
              if (swapping === null) selected = step(selected, by, NEW_MOVE_SLOT);
              else swapping = step(swapping, by, NEW_MOVE_SLOT - 1);
            } else if (swapping !== null) {
              if (b === 'a' && swapping !== selected) {
                const updated = await extras?.swapMoves?.(index, selected, swapping);
                if (updated) party[index] = updated;
                selected = swapping;
              }
              swapping = null;
            } else if (b === 'b' || !extras?.swapMoves || selected === NEW_MOVE_SLOT) break;
            else if (mon.moves.length > 1) swapping = selected;
            else {
              ctx.sound('error');
              continue;
            }
            ctx.sound('select');
          }
          selected = null;
          ctx.sound('select');
          await draw();
        } else if (page === 1 && ivEv && mon && !mon.isEgg) {
          ctx.sound('select');
          skills = nextSkillsMode(skills, only);
          await draw();
        }
        continue;
      }
      // HandleMoveRelearnerInput: START en las páginas de movimientos abre el Recordador y vuelve a la ficha.
      if (button === 'start' && page >= 2 && extras?.relearn && options.relearn) {
        ctx.sound('select');
        destroyAll(objects);
        objects = [];
        const updated = await extras.relearn(index, page === 3);
        if (updated) party[index] = updated;
        await refreshOptions();
        await draw();
        continue;
      }
      if (button === 'left' && page > 0 && !mon?.isEgg) page--;
      else if (button === 'right' && page < maxPage && !mon?.isEgg) page++;
      else if (button === 'up' && index > 0) index--;
      else if (button === 'down' && index < party.length - 1) index++;
      else continue;
      skills = 'stats';
      if (party[index]?.isEgg) page = 0;
      ctx.sound('select');
      if (button === 'up' || button === 'down') await refreshOptions();
      await draw();
    }
  } finally {
    leaveHelp();
    destroyAll(objects);
    for (const t of timers) t.remove();
  }
};
