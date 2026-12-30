import Phaser from 'phaser';
import { PlayerState, pokedexSummary, text as tr, trainerStars } from '@pokejs/core';
import { measureText } from '../gba/GbaFonts';
import { GbaText, TEXT_COLORS, type TextColors } from '../gba/GbaText';
import { ScreenFade, WHITE, BLACK } from './screenFx';
import { runTrainerCard } from './TrainerCardScreen';
import { MENU_DEPTH, textureKey, type MenuContext } from './ui';

/**
 * El Pase del Frente (frontier_pass.c) con los gráficos que exporta `frontierPass`: el cursor que se mueve libre de dos
 * en dos píxeles (Task_HandleFrontierPassInput), las zonas con su descripción abajo (sPassAreaDescriptions) y su
 * resaltado (UpdateAreaHighlight), los símbolos de plata y oro, los Puntos de Batalla, el zoom con fundido a blanco
 * (Task_PassAreaZoom) hacia el mapa del Frente o la ficha de entrenador, y el mapa (Task_HandleFrontierMap: las siete
 * instalaciones con su descripción, el marco que parpadea sobre cada una y la cabeza del jugador si está en el Frente).
 */
const P = (name: string) => `frontier_pass/${name}.png`;
const FRAME_MS = 1000 / 60;
/** sTextColors: gris oscuro, blanco con sombra azul clara y rojo. */
const DARK: TextColors = TEXT_COLORS.dark;
const WHITE_BLUE: TextColors = { fg: 0xffffff, shadow: 0xa4c5f6 };
const RED: TextColors = TEXT_COLORS.red;

enum Area { Nothing, Map, Card, Record, Cancel, Points, EarnedSymbols, SymbolTower }

/** sPassAreasLayout: yStart, yEnd, xStart, xEnd de cada zona (desde CURSOR_AREA_MAP). */
const AREAS: readonly (readonly [number, number, number, number])[] = [
  [28, 76, 132, 220], [84, 132, 132, 220], [80, 102, 20, 108], [0, 16, 152, 240], [108, 134, 20, 108], [24, 48, 20, 108],
  [50, 66, 20, 36], [66, 82, 32, 48], [50, 66, 44, 60], [66, 82, 56, 72], [50, 66, 68, 84], [66, 82, 80, 96], [50, 66, 92, 108],
];
/** sPassAreaDescriptions por zona (CURSOR_AREA_NOTHING es el texto de "no hay combate grabado"). */
const DESCRIPTIONS = [
  'gText_ThereIsNoBattleRecord', 'gText_CheckFrontierMap', 'gText_CheckTrainerCard', 'gText_ViewRecordedBattle', 'gText_PutAwayFrontierPass',
  'gText_CurrentBattlePoints', 'gText_CollectedSymbols', 'gText_BattleTowerAbilitySymbol', 'gText_BattleDomeTacticsSymbol',
  'gText_BattlePalaceSpiritsSymbol', 'gText_BattleArenaGutsSymbol', 'gText_BattleFactoryKnowledgeSymbol', 'gText_BattlePikeLuckSymbol',
  'gText_BattlePyramidBraveSymbol',
];
/** sMapLandmarks: nombre, descripción, posición del marco y si es rectángulo (0) o cuadrado (1). */
const LANDMARKS = [
  ['gText_BattleTower3', 'gText_BattleTowerDesc', 89, 40, 1], ['gText_BattleDome2', 'gText_BattleDomeDesc', 33, 42, 1],
  ['gText_BattlePalace2', 'gText_BattlePalaceDesc', 120, 86, 0], ['gText_BattleArena2', 'gText_BattleArenaDesc', 114, 59, 0],
  ['gText_BattleFactory2', 'gText_BattleFactoryDesc', 25, 67, 0], ['gText_BattlePike2', 'gText_BattlePikeDesc', 57, 57, 1],
  ['gText_BattlePyramid2', 'gText_BattlePyramidDesc', 134, 41, 1],
] as const;

export interface FrontierPassOptions {
  /** Los símbolos de cada instalación (0 ninguno, 1 plata, 2 oro). */
  readonly symbols: readonly number[];
  readonly battlePoints: number;
  /** Hay un combate guardado que ver. */
  readonly recorded?: boolean;
}

/** Espera ese tiempo. */
const wait = (scene: Phaser.Scene, ms: number) => new Promise<void>((resolve) => scene.time.delayedCall(ms, resolve));

/** El Pase del Frente: mapa, ficha, símbolos y Puntos de Batalla. */
export const runFrontierPass = async (ctx: MenuContext, opts: FrontierPassOptions): Promise<void> => {
  const { scene } = ctx;
  const config = await ctx.app.queries.gameConfig();
  const data = ctx.app.queries.player();
  if (!data) return;
  const state = PlayerState.fromJSON(data);
  const stars = Math.min(4, trainerStars(state, config, pokedexSummary(state, ctx.catalog.species.values(), config.regionalDexSize)));
  await ctx.load(() => {
    for (const n of [`bg_${stars}`, `map_${stars}`, `map_hl_${stars}`, `card_${stars}`, `card_hl_${stars}`, 'cancel', 'cancel_hl', 'zoom_map', 'zoom_card', 'map_screen']) {
      if (!scene.textures.exists(textureKey(P(n)))) scene.load.image(textureKey(P(n)), ctx.asset(P(n)));
    }
    const sheets: [string, number, number][] = [['cursor', 16, 16], ['map_cursor', 32, 16], ['medals_silver', 16, 16], ['medals_gold', 16, 16], ['heads_male', 16, 16], ['heads_female', 16, 16]];
    for (const [n, w, h] of sheets) if (!scene.textures.exists(textureKey(P(n)))) scene.load.spritesheet(textureKey(P(n)), ctx.asset(P(n)), { frameWidth: w, frameHeight: h });
  });
  const depth = MENU_DEPTH + 40;
  // AllocateFrontierPassData: el cursor empieza en el mapa si se está en el Frente (o la Cueva Artesana); si no, en la ficha.
  const map = ctx.app.session?.currentMap;
  const section = String((map?.data as { regionMapSection?: string } | undefined)?.regionMapSection ?? '');
  const inFrontier = !!config.frontier?.places?.passSections.includes(section);
  let cursor = { x: 176, y: inFrontier ? 48 : 104 };

  for (;;) {
    const choice = await passScreen(ctx, depth, stars, { ...opts, recorded: !!data.battleRecord }, cursor);
    cursor = choice.cursor;
    if (choice.area === Area.Map) await frontierMap(ctx, depth, inFrontier);
    else if (choice.area === Area.Card) await runTrainerCard(ctx, WHITE);
    else if (choice.area === Area.Record) {
      // PlayRecordedBattle: el combate tapa el pase y, al acabar, se vuelve a él.
      await ctx.inWorld(async () => ctx.app.scripts.recordedBattle?.());
      cursor = { x: cursor.x, y: cursor.y };
      continue;
    } else return;
    // CB2_ReshowFrontierPass: vuelve con el zoom hacia fuera.
    cursor = { ...cursor, zoomOut: choice.area } as typeof cursor;
  }
};

/** La pantalla del pase; devuelve la zona elegida (mapa, ficha) o nada al salir, y dónde quedó el cursor. */
const passScreen = async (
  ctx: MenuContext, depth: number, stars: number, opts: FrontierPassOptions,
  start: { x: number; y: number; zoomOut?: Area },
): Promise<{ area: Area | null; cursor: { x: number; y: number } }> => {
  const { scene } = ctx;
  const root = scene.add.container(0, 0).setScrollFactor(0).setDepth(depth);
  const fade = new ScreenFade(scene, start.zoomOut ? WHITE : BLACK, 1);
  root.add(scene.add.image(0, 0, textureKey(P(`bg_${stars}`))).setOrigin(0));
  // Los recuadros del mapa y de la ficha y el botón CANCELAR, sin o con resaltar.
  const mapBox = scene.add.image(128, 24, textureKey(P(`map_${stars}`))).setOrigin(0);
  const cardBox = scene.add.image(128, 80, textureKey(P(`card_${stars}`))).setOrigin(0);
  const cancel = scene.add.image(168, 0, textureKey(P('cancel'))).setOrigin(0);
  root.add([mapBox, cardBox, cancel]);
  const text = (x: number, y: number, s: string, colors: TextColors, font: 'normal' | 'small_narrow' = 'normal'): GbaText => {
    const t = new GbaText(scene, x, y, s, { colors, font });
    root.add(t);
    return t;
  };
  // ShowAndPrintWindows: los títulos centrados en 96, los Puntos de Batalla y su número a la derecha en 91.
  const symbolsTitle = tr('gText_SymbolsEarned');
  text(16 + Math.floor((96 - measureText('normal', symbolsTitle)) / 2), 24 + 5, symbolsTitle, DARK);
  const recordTitle = tr('gText_BattleRecord');
  text(16 + Math.floor((96 - measureText('normal', recordTitle)) / 2), 80 + 5, recordTitle, DARK);
  text(16 + 5, 104 + 4, tr('gText_BattlePoints'), DARK, 'small_narrow');
  const bp = String(opts.battlePoints);
  text(16 + 91 - measureText('small_narrow', bp), 104 + 16, bp, DARK, 'small_narrow');
  const description = text(2, 144, '', WHITE_BLUE);
  // Los símbolos (LoadCursorAndSymbolSprites): en xStart + 8, yStart + 6 de su zona, de plata o de oro.
  opts.symbols.forEach((sym, i) => {
    if (!sym) return;
    const [y0 = 0, , x0 = 0] = AREAS[Area.SymbolTower - 1 + i] ?? [];
    root.add(scene.add.image(x0 + 8, y0 + 6, textureKey(P(sym >= 2 ? 'medals_gold' : 'medals_silver')), i));
  });
  const cursor = scene.add.image(start.x, start.y, textureKey(P('cursor')), 0);
  root.add(cursor);
  const areaAt = (x: number, y: number): Area => {
    for (let i = 0; i < AREAS.length; i++) {
      const [ys = 0, ye = 0, xs = 0, xe = 0] = AREAS[i] ?? [];
      if (ys <= y && ye >= y && xs <= x && xe >= x) {
        if (i >= Area.SymbolTower - 1 && !opts.symbols[i - (Area.SymbolTower - 1)]) return Area.Nothing;
        return (i + 1) as Area;
      }
    }
    return Area.Nothing;
  };
  let area = areaAt(start.x - 5, start.y + 5);
  const show = (a: Area): void => {
    // PrintAreaDescription: sin combate grabado, el texto de "no hay"; UpdateAreaHighlight: el recuadro resaltado.
    description.setText(a === Area.Record && !opts.recorded ? tr(DESCRIPTIONS[0] ?? '') : a === Area.Nothing ? '' : tr(DESCRIPTIONS[a] ?? ''));
    mapBox.setTexture(textureKey(P(a === Area.Map ? `map_hl_${stars}` : `map_${stars}`)));
    cardBox.setTexture(textureKey(P(a === Area.Card ? `card_hl_${stars}` : `card_${stars}`)));
    cancel.setTexture(textureKey(P(a === Area.Cancel ? 'cancel_hl' : 'cancel')));
  };
  show(area);
  // Task_PassAreaZoom: el recuadro afín se agranda desde su esquina (sBgAffineCoords) mientras se funde a blanco.
  const zoom = async (which: Area, out: boolean): Promise<void> => {
    const pivot = which === Area.Map ? { x: 216, y: 32 } : { x: 216, y: 128 };
    const top = which === Area.Map ? 24 : 80;
    const img = scene.add.image(pivot.x, pivot.y, textureKey(P(which === Area.Map ? 'zoom_map' : 'zoom_card')));
    img.setOrigin((pivot.x - 128) / 96, (pivot.y - top) / 56);
    root.add(img);
    // tScale de 1 a 1 + 63/64 de 0x15 en 0x15 (doce pasos), con el fundido de 16.
    const steps = 12;
    const fadeDone = fade.to(WHITE, out ? 0 : 1, 16);
    for (let i = 0; i <= steps; i++) {
      const k = out ? steps - i : i;
      img.setScale(1 + (k / steps) * (63 / 64));
      await wait(scene, FRAME_MS);
    }
    await fadeDone;
    img.destroy();
  };
  if (start.zoomOut) await zoom(start.zoomOut, true);
  else await fade.to(BLACK, 0, 16);
  // Task_HandleFrontierPassInput: mantener la cruceta mueve el cursor de dos en dos; A sobre una zona; B sale.
  let result: Area | null = null;
  const buttons: string[] = [];
  const stopTimer = scene.time.addEvent({
    delay: FRAME_MS, loop: true,
    callback: () => {
      const held = ctx.held ?? (() => false);
      let moved = false;
      if (held('up') && cursor.y >= 9) { cursor.y = cursor.y - 2 <= 7 ? 2 : cursor.y - 2; moved = true; }
      if (held('down') && cursor.y <= 135) { cursor.y = cursor.y + 2 >= 137 ? 136 : cursor.y + 2; moved = true; }
      if (held('left') && cursor.x >= 6) { cursor.x = cursor.x - 2 <= 4 ? 5 : cursor.x - 2; moved = true; }
      if (held('right') && cursor.x <= 231) { cursor.x = cursor.x + 2 >= 233 ? 232 : cursor.x + 2; moved = true; }
      if (moved) {
        const next = areaAt(cursor.x - 5, cursor.y + 5);
        if (next !== area) {
          area = next;
          show(area);
        }
      }
    },
  });
  try {
    for (;;) {
      const b = await ctx.input.next(['a', 'b']);
      buttons.push(b);
      if (b === 'b') break;
      if (area === Area.Map || area === Area.Card) {
        ctx.sound('select');
        result = area;
        break;
      }
      if (area === Area.Record) ctx.sound('select');
      if (area === Area.Record && opts.recorded) {
        result = area;
        break;
      }
      if (area === Area.Cancel) break;
    }
  } finally {
    stopTimer.remove();
  }
  if (result && result !== Area.Record) await zoom(result, false);
  else {
    // El combate grabado empieza con la pantalla en negro; al salir, además, suena.
    if (!result) ctx.audio?.playSound('se_pc_off');
    await fade.to(BLACK, 1, 16);
  }
  const end = { x: cursor.x, y: cursor.y };
  root.destroy();
  fade.destroy();
  return { area: result, cursor: end };
};

/** Task_HandleFrontierMap: el mapa del Frente con la lista de instalaciones. */
const frontierMap = async (ctx: MenuContext, depth: number, inFrontier: boolean): Promise<void> => {
  const { scene } = ctx;
  const root = scene.add.container(0, 0).setScrollFactor(0).setDepth(depth);
  const fade = new ScreenFade(scene, WHITE, 1);
  root.add(scene.add.image(0, 0, textureKey(P('map_screen'))).setOrigin(0));
  let pos = 0;
  const names = LANDMARKS.map(([name], i) => {
    const t = new GbaText(scene, 160 + 4, 8 + i * 16 + 1, tr(name), { colors: i === pos ? RED : WHITE_BLUE, font: 'narrow' });
    root.add(t);
    return t;
  });
  const description = new GbaText(scene, 16 + 4, 128, tr(LANDMARKS[0]?.[1] ?? ''), { colors: DARK });
  root.add(description);
  const cursor = scene.add.image(155, pos * 16 + 8, textureKey(P('cursor')), 1).setFlipX(true);
  const indicator = scene.add.image(LANDMARKS[0]?.[2] ?? 0, LANDMARKS[0]?.[3] ?? 0, textureKey(P('map_cursor')), 0);
  root.add([indicator, cursor]);
  // sAnim_MapIndicatorCursor: dos fotogramas de 45 cada uno (el rectángulo, 0 y 1; el cuadrado, 2 y 3).
  let blink = 0;
  const blinkTimer = scene.time.addEvent({
    delay: 45 * FRAME_MS, loop: true,
    callback: () => {
      blink ^= 1;
      indicator.setFrame((LANDMARKS[pos]?.[4] ?? 0) * 2 + blink);
    },
  });
  indicator.setFrame((LANDMARKS[0]?.[4] ?? 0) * 2);
  // La cabeza del jugador si está en el Frente: fuera, por su casilla (/8, +20, +36; la parte este 55 casillas más allá);
  // dentro de una instalación, sobre ella.
  if (inFrontier) {
    const map = String(ctx.app.session?.currentMap?.id ?? '');
    const p = ctx.app.queries.player();
    const female = p?.gender === 'female';
    let at: { x: number; y: number } | null = null;
    const places = (await ctx.app.queries.gameConfig()).frontier?.places;
    const right = places?.outside[map];
    if (right !== undefined && p) {
      const x = Math.floor((right + p.location.position.x) / 8);
      const y = Math.floor(p.location.position.y / 8);
      at = { x: x * 8 + 20, y: y * 8 + 36 };
    } else {
      // MapNumToFrontierFacilityId: la instalación, por cómo empieza el nombre del mapa.
      const id = places?.facilities.findIndex((pre) => map.startsWith(pre)) ?? -1;
      if (id >= 0) at = { x: LANDMARKS[id]?.[2] ?? 0, y: LANDMARKS[id]?.[3] ?? 0 };
    }
    if (at) root.add(scene.add.image(at.x, at.y, textureKey(P(female ? 'heads_female' : 'heads_male')), female ? 1 : 0));
  }
  const select = (next: number): void => {
    names[pos]?.setColors(WHITE_BLUE);
    pos = next;
    names[pos]?.setColors(RED);
    cursor.y = pos * 16 + 8;
    indicator.setPosition(LANDMARKS[pos]?.[2] ?? 0, LANDMARKS[pos]?.[3] ?? 0).setFrame((LANDMARKS[pos]?.[4] ?? 0) * 2 + blink);
    description.setText(tr(LANDMARKS[pos]?.[1] ?? ''));
    ctx.audio?.playSound('se_dex_scroll');
  };
  await fade.to(WHITE, 0, 16);
  for (;;) {
    const b = await ctx.input.next(['b', 'up', 'down']);
    if (b === 'b') break;
    const n = LANDMARKS.length;
    // Abajo desde la última y arriba desde la primera saltan sin deslizar; si no, el cursor baja/sube 4 px cuatro veces.
    const wraps = (b === 'down' && pos >= n - 1) || (b === 'up' && pos === 0);
    if (!wraps) {
      for (let i = 0; i < 4; i++) {
        cursor.y += b === 'down' ? 4 : -4;
        await wait(scene, FRAME_MS);
      }
    }
    select(b === 'down' ? (pos + 1) % n : (pos + n - 1) % n);
  }
  ctx.audio?.playSound('se_pc_off');
  await fade.to(WHITE, 1, 16);
  blinkTimer.remove();
  root.destroy();
  fade.destroy();
};
