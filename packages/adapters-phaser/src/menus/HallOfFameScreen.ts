import { animateFront } from '../battle/MonAnimation';
import Phaser from 'phaser';
import { text as tr, type HallOfFameMon, type HallOfFamePcView, type HallOfFameView } from '@pokejs/core';
import { fontToFit, measureText } from '../gba/GbaFonts';
import { GbaText, TEXT_COLORS, type TextColors } from '../gba/GbaText';
import { gbaWindow } from '../gba/GbaWindow';
import { BLACK, ScreenFade, disposables, everyFrame, wait } from './screenFx';
import { MENU_DEPTH, textureKey, type MenuContext } from './ui';

const DATA_KEY = 'hall_of_fame:data';

interface HallOfFameData {
  readonly bg: string;
  readonly bg3: string;
  readonly bands: readonly (readonly [number, number])[];
  readonly confetti: { readonly sheet: string; readonly frames: number };
  /** [x de salida, y de salida, x de llegada, y de llegada] de cada hueco. */
  readonly fullTeam: readonly (readonly number[])[];
  readonly halfTeam: readonly (readonly number[])[];
  readonly topBar: number;
  /** Dónde van el nivel y el ID de cada Pokémon, y la ventana del jugador (ancho en casillas; sus líneas, desde arriba). */
  readonly info: { readonly level: number; readonly id: number };
  readonly player: { readonly width: number; readonly left: number; readonly right: number; readonly lines: readonly number[] };
  /** Solo gritan: no hacen su animación. */
  readonly still?: boolean;
}

/** RGB(16, 29, 24) de los Pokémon ya vistos (BeginNormalPaletteFade(…, 12, 12, …)). */
const SEEN_TINT = 0x84efc6;
const SEEN_ALPHA = 12 / 16;
/** La ventana de texto 0 (InitStandardTextBoxWindows: 2, 15, 27×4) y la del jugador (sHof_WindowTemplate). */
const TEXT_X = 16;
const TEXT_Y = 120;

/** gSineTable: seno de idx/256 vueltas por 256. */
const sine = (idx: number): number => Math.trunc(Math.sin(((idx & 0xff) / 256) * Math.PI * 2) * 256);

/**
 * Salón de la Fama (hall_of_fame.c, CB2_DoHallOfFameScreen):
 *  - Task_Hof_InitTeamSaveData / TrySaveData: "Guardando…" en el cuadro de diálogo, se guarda y suena SE_SAVE.
 *  - Task_Hof_DisplayMon: cada Pokémon entra desde su posición (15 px en x y 10 en y por fotograma), hace su animación
 *    con el grito, se escriben sus datos y a los 120 fotogramas se tiñe de verde (12/16) y entra el siguiente.
 *  - Task_Hof_PaletteFadeAndPrintWelcomeText / DoConfetti: todos sin teñir, la bienvenida, el aplauso y 400
 *    fotogramas de confeti (uno cada 4 durante los primeros 290).
 *  - Task_Hof_WaitToDisplayPlayer / DisplayPlayer: las bandas se funden, el jugador sale en el centro y a los 120
 *    fotogramas se va a la derecha hasta x = 192; sus datos y "¡CAMPEÓN DE LA LIGA!". Con A, se va a negro.
 * La animación de frente de cada Pokémon (pokemon_animation.c) aún no está: hace el grito y su segundo dibujo.
 */
export const runHallOfFame = async (ctx: MenuContext, view: HallOfFameView, save: () => Promise<void>): Promise<void> => {
  const { scene, catalog } = ctx;
  const depth = MENU_DEPTH + 40;
  await ctx.load(() => {
    if (!scene.cache.json.exists(DATA_KEY)) scene.load.json(DATA_KEY, ctx.asset('../data/hall_of_fame.json'));
  });
  const data = scene.cache.json.get(DATA_KEY) as HallOfFameData | undefined;
  if (!data) {
    await save();
    return;
  }
  const team = view.team.filter((m) => m.speciesId);
  const sprites = team.map((m) => monPic(ctx, m));
  const playerPic = (await ctx.app.queries.gameConfig()).playerPics[view.gender];
  await ctx.load(() => {
    for (const p of [data.bg, data.bg3, playerPic]) if (!scene.textures.exists(textureKey(p))) scene.load.image(textureKey(p), ctx.asset(p));
    if (!scene.textures.exists(textureKey(data.confetti.sheet))) scene.load.spritesheet(textureKey(data.confetti.sheet), ctx.asset(data.confetti.sheet), { frameWidth: 8, frameHeight: 8 });
    for (const s of sprites) if (!scene.textures.exists(textureKey(s))) scene.load.spritesheet(textureKey(s), ctx.asset(s), { frameWidth: 64, frameHeight: 64 });
  });
  const objects = disposables();
  const { add } = objects;
  const at = <T extends Phaser.GameObjects.Components.Depth & Phaser.GameObjects.Components.ScrollFactor>(o: T, d: number): T => o.setScrollFactor(0).setDepth(depth + d);
  const bg = add(at(scene.add.image(0, 0, textureKey(data.bg)).setOrigin(0), 0));
  const fade = new ScreenFade(scene, BLACK, 1);
  // Textos de la ventana 0 (lo que se escribe se borra al escribir lo siguiente).
  let lines: Phaser.GameObjects.GameObject[] = [];
  const clearText = (): void => {
    for (const l of lines) l.destroy();
    lines = [];
  };
  const put = (x: number, y: number, value: string, colors: TextColors = TEXT_COLORS.white, font: Parameters<typeof fontToFit>[1] = 'normal'): GbaText => {
    const t = at(new GbaText(scene, x, y, value, { colors, font }), 30);
    lines.push(t);
    return t;
  };
  const dialog = (value: string): void => {
    clearText();
    lines.push(gbaWindow(scene, { left: 2, top: 15, width: 27, height: 4 }, { frame: 'dialog', depth: depth + 29 }));
    value.split('\n').forEach((line, i) => put(TEXT_X, TEXT_Y + 1 + i * 16, line, TEXT_COLORS.dark));
  };

  try {
    await fade.to(BLACK, 0, 8);
    // Task_Hof_InitTeamSaveData + TrySaveData.
    dialog(tr('gText_SavingDontTurnOffPower'));
    await save();
    ctx.sound('save');
    await wait(scene, 32);

    const positions = team.length > 3 ? data.fullTeam : data.halfTeam;
    const mons: { sprite: Phaser.GameObjects.Sprite; seen: Phaser.GameObjects.Sprite }[] = [];
    for (let i = 0; i < team.length; i++) {
      const mon = team[i]!;
      const [sx = 120, sy = 64, dx = 120, dyBase = 64] = positions[i] ?? [];
      const dy = dyBase + (mon.isEgg ? 10 : 0);
      const key = textureKey(sprites[i]!);
      const sprite = add(at(scene.add.sprite(sx, sy, key, 0), 10 + i));
      const seen = add(at(scene.add.sprite(sx, sy, key, 0).setTintFill(SEEN_TINT).setAlpha(SEEN_ALPHA).setVisible(false), 10 + i));
      mons.push({ sprite, seen });
      clearText();
      // SpriteCB_GetOnScreenAndAnimate: 15 px en x y 10 en y por fotograma hasta llegar.
      await everyFrame(scene, () => {
        const x = sprite.x === dx ? dx : sprite.x < dx ? Math.min(dx, sprite.x + 15) : Math.max(dx, sprite.x - 15);
        const y = sprite.y === dy ? dy : sprite.y < dy ? Math.min(dy, sprite.y + 10) : Math.max(dy, sprite.y - 10);
        sprite.setPosition(x, y);
        seen.setPosition(x, y);
        return x === dx && y === dy;
      }).done;
      // DoMonFrontSpriteAnimation (con el grito, salvo los huevos).
      if (!mon.isEgg) void ctx.audio?.playCry(mon.speciesId);
      if (!data.still) animateFront(scene, sprite, mon.isEgg ? 'egg' : String(mon.speciesId));
      await wait(scene, 30);
      printMonInfo(mon, view.nationalDex, catalog, put, data.info);
      await wait(scene, 120);
      // Task_Hof_TryDisplayAnotherMon: el que ya se ha visto se tiñe y queda detrás.
      if (i < team.length - 1) seen.setVisible(true);
    }

    // Task_Hof_PaletteFadeAndPrintWelcomeText + DoConfetti.
    for (const m of mons) m.seen.setVisible(false);
    clearText();
    const welcome = tr('gText_WelcomeToHOF');
    put(TEXT_X + Math.floor((0xd0 - measureText('normal', welcome)) / 2), TEXT_Y + 1, welcome);
    ctx.audio?.playSound('se_applause');
    const confetti: { sprite: Phaser.GameObjects.Image; x: number; y2: number; extraY: number; sineIdx: number }[] = [];
    await everyFrame(scene, (frame) => {
      const left = 400 - frame - 1;
      if ((left & 3) === 0 && left > 110) {
        const x = Math.floor(Math.random() * 240);
        const y = -Math.floor(Math.random() * 8);
        const sprite = add(at(scene.add.image(x, y, textureKey(data.confetti.sheet), Math.floor(Math.random() * data.confetti.frames)), 50));
        confetti.push({ sprite, x, y2: 0, extraY: Math.floor(Math.random() * 4) === 0 ? 1 : 0, sineIdx: 0 });
      }
      // SpriteCB_HofConfetti.
      for (let i = confetti.length - 1; i >= 0; i--) {
        const c = confetti[i]!;
        if (c.y2 > 120) {
          c.sprite.destroy();
          confetti.splice(i, 1);
          continue;
        }
        c.y2 += 1 + c.extraY;
        const x2 = Math.trunc(((Math.floor(Math.random() * 4) + 8) * sine(c.sineIdx)) / 256);
        c.sineIdx += 4;
        c.sprite.setPosition(c.x + x2, c.sprite.y + 1 + c.extraY);
      }
      return left <= 0;
    }).done;
    for (const c of confetti) c.sprite.destroy();

    // Task_Hof_DoConfetti (final) + WaitToDisplayPlayer: todos teñidos, sin texto, y las bandas de BG1 se funden
    // (BLDALPHA con EVA = 0 y EVB de 7 a 16: lo de debajo de las bandas, cada vez más claro).
    for (const m of mons) m.seen.setVisible(true);
    clearText();
    bg.setTexture(textureKey(data.bg3));
    const shades = data.bands.map(([y, h]) => add(at(scene.add.rectangle(0, y, 240, h, BLACK).setOrigin(0), 1)));
    for (let n = 7; n <= 16; n++) {
      for (const s of shades) s.setAlpha(1 - n / 16);
      await wait(scene, 1);
    }

    // Task_Hof_DisplayPlayer + WaitAndPrintPlayerInfo.
    const player = add(at(scene.add.image(120, 72, textureKey(playerPic)), 20));
    await wait(scene, 120);
    await everyFrame(scene, () => {
      player.setX(player.x + 1);
      return player.x >= 192;
    }).done;
    dialog(tr('gText_LeagueChamp'));
    printPlayerInfo(view, scene, depth, put, lines, data.player);
    await ctx.input.next(['a']);
    ctx.audio?.stopMusic(1000);
    await fade.to(BLACK, 1, 72);
  } finally {
    clearText();
    for (const o of objects.all) o.destroy();
    fade.destroy();
  }
};

/** El dibujo de frente (variocolor si lo es; el huevo, el suyo). */
const monPic = (ctx: MenuContext, mon: HallOfFameMon): string => {
  if (mon.isEgg) return 'pokemon/egg/front.png';
  const species = ctx.catalog.species.get(mon.speciesId as never);
  const sprites = species?.sprites;
  if (!sprites) return 'pokemon/egg/front.png';
  const female = mon.gender === 'female' ? sprites.female : undefined;
  return mon.shiny ? (female?.frontShiny ?? sprites.frontShiny) : (female?.front ?? sprites.front);
};

/** HallOfFame_PrintMonInfo: número, mote/especie y género, nivel e ID. */
const printMonInfo = (
  mon: HallOfFameMon,
  national: boolean,
  catalog: MenuContext['catalog'],
  put: (x: number, y: number, value: string, colors?: TextColors, font?: Parameters<typeof fontToFit>[1]) => GbaText,
  at: HallOfFameData['info'],
): void => {
  const species = catalog.species.get(mon.speciesId as never);
  const name = mon.nickname ?? species?.name ?? mon.speciesId;
  if (mon.isEgg) {
    put(TEXT_X + Math.floor((0xd0 - measureText('normal', name)) / 2), TEXT_Y + 1, name);
    return;
  }
  // SpeciesToPokedexNum: el nacional (4 cifras) o el regional (3); fuera de la regional, "???".
  const dex = national ? species?.nationalDex : species?.regionalDex;
  const number = dex === undefined || dex === 0 ? '???' : String(dex).padStart(national ? 4 : 3, '0');
  put(TEXT_X + 0x10, TEXT_Y + 1, `${tr('gText_Number')}${number}`);
  const font = fontToFit(name, 'normal', 66);
  put(TEXT_X + 0x80 - measureText(font, name), TEXT_Y + 1, name, TEXT_COLORS.white, font);
  const nidoran = mon.speciesId === 'nidoran_m' || mon.speciesId === 'nidoran_f';
  const gender = nidoran ? '' : mon.gender === 'male' ? '♂' : mon.gender === 'female' ? '♀' : '';
  put(TEXT_X + 0x80, TEXT_Y + 1, '/');
  put(TEXT_X + 0x80 + measureText('normal', '/'), TEXT_Y + 1, `${species?.name ?? ''}${gender}`, TEXT_COLORS.white, font);
  put(TEXT_X + at.level, TEXT_Y + 0x11, `${tr('gText_Level')}${mon.level}`);
  put(TEXT_X + at.id, TEXT_Y + 0x11, `${tr('gText_IDNumber')}${String(mon.otId & 0xffff).padStart(5, '0')}`);
};

/** HallOfFame_PrintPlayerInfo: la ventana del jugador (en 2, 2) con el nombre, el ID y el tiempo de juego. */
const printPlayerInfo = (
  view: HallOfFameView,
  scene: Phaser.Scene,
  depth: number,
  put: (x: number, y: number, value: string, colors?: TextColors) => GbaText,
  lines: Phaser.GameObjects.GameObject[],
  at: HallOfFameData['player'],
): void => {
  lines.push(gbaWindow(scene, { left: 2, top: 2, width: at.width, height: 6 }, { frame: 'std', depth: depth + 29 }));
  const x = 16 + at.left;
  const [name = 17, id = 33, time = 49] = at.lines.map((y) => 16 + y);
  const right = (y: number, value: string): void => {
    put(16 + at.right - measureText('normal', value), y, value, TEXT_COLORS.dark);
  };
  put(x, name, tr('gText_Name'), TEXT_COLORS.dark);
  right(name, view.playerName);
  put(x, id, tr('gText_IDNumber'), TEXT_COLORS.dark);
  right(id, String((view.trainerId & 0xffff) % 100000).padStart(5, '0'));
  put(x, time, tr('gText_Time'), TEXT_COLORS.dark);
  const minutes = Math.floor(view.playTimeMs / 60000);
  const hours = Math.min(999, Math.floor(minutes / 60));
  const h = String(hours).padStart(3, '0').replace(/^0/, ' ');
  right(time, `${h}:${String(minutes % 60).padStart(2, '0')}`);
};

/**
 * ComputerScreenOpenEffect / CloseEffect (fldeff_misc.c): una raya blanca que se abre desde el centro 16 px por fotograma
 * y luego la pantalla, 20 px por fotograma en vertical (y al cerrar, al revés). Fuera de la ventana, negro.
 */
const computerScreen = async (scene: Phaser.Scene, content: Phaser.GameObjects.Container, depth: number, open: boolean): Promise<void> => {
  const maskShape = scene.make.graphics({}, false);
  content.setMask(maskShape.createGeometryMask());
  const black = scene.add.rectangle(0, 0, 240, 160, BLACK).setOrigin(0).setScrollFactor(0).setDepth(depth - 1);
  const white = scene.add.rectangle(0, 0, 240, 160, 0xffffff).setOrigin(0).setScrollFactor(0).setDepth(depth + 100);
  let left = open ? 120 : 0;
  let right = open ? 120 : 240;
  let top = open ? 80 : 0;
  let bottom = open ? 81 : 160;
  let phase = open ? 'horizontal' : 'vertical';
  const draw = (): void => {
    maskShape.clear().fillStyle(0xffffff).fillRect(left, top, right - left, bottom - top);
    white.setPosition(left, top).setSize(right - left, bottom - top).setVisible(open ? phase === 'horizontal' : phase === 'horizontal');
  };
  draw();
  await everyFrame(scene, () => {
    if (open) {
      if (phase === 'horizontal') {
        left -= 16;
        right += 16;
        if (left < 1 || right > 239) {
          left = 0;
          right = 240;
          phase = 'vertical';
        }
      } else {
        top -= 20;
        bottom += 20;
        if (top < 1 || bottom > 159) {
          top = 0;
          bottom = 160;
          draw();
          return true;
        }
      }
    } else if (phase === 'vertical') {
      top += 20;
      bottom -= 20;
      if (top >= 80 || bottom <= 81) {
        top = 80;
        bottom = 81;
        phase = 'horizontal';
      }
    } else {
      left += 16;
      right -= 16;
      if (left >= 120 || right <= 120) {
        draw();
        return true;
      }
    }
    draw();
    return false;
  }).done;
  content.clearMask(true);
  white.destroy();
  if (open) black.destroy();
  else content.setVisible(false);
  if (!open) black.destroy();
};

/**
 * El Salón de la Fama del PC (CB2_DoHallOfFamePC): se enciende la pantalla y sale el último equipo, con la barra de
 * arriba ("SALÓN DE LA FAMA Nº", ↕ ELEGIR A SIGUIENTE B SALIR), todos teñidos menos el elegido, que grita y muestra
 * sus datos. Arriba/abajo cambian de Pokémon, A pasa al equipo anterior (o sale tras el más antiguo) y B sale.
 */
export const runHallOfFamePC = async (ctx: MenuContext, view: HallOfFamePcView): Promise<void> => {
  const { scene, catalog } = ctx;
  const depth = MENU_DEPTH + 40;
  await ctx.load(() => {
    if (!scene.cache.json.exists(DATA_KEY)) scene.load.json(DATA_KEY, ctx.asset('../data/hall_of_fame.json'));
  });
  const data = scene.cache.json.get(DATA_KEY) as HallOfFameData | undefined;
  if (!data) return;
  const pics = [...new Set(view.teams.flatMap((t) => t.mons.map((m) => monPic(ctx, m))))];
  await ctx.load(() => {
    if (!scene.textures.exists(textureKey(data.bg))) scene.load.image(textureKey(data.bg), ctx.asset(data.bg));
    for (const p of pics) if (!scene.textures.exists(textureKey(p))) scene.load.spritesheet(textureKey(p), ctx.asset(p), { frameWidth: 64, frameHeight: 64 });
  });
  const content = scene.add.container(0, 0).setScrollFactor(0).setDepth(depth);
  content.add(scene.add.image(0, 0, textureKey(data.bg)).setOrigin(0));
  const bar = scene.add.rectangle(0, 0, 240, 16, data.topBar).setOrigin(0);
  content.add(bar);
  let dynamic: Phaser.GameObjects.GameObject[] = [];
  const put = (x: number, y: number, value: string, colors: TextColors = TEXT_COLORS.white, font: Parameters<typeof fontToFit>[1] = 'normal'): GbaText => {
    const t = new GbaText(scene, x, y, value, { colors, font });
    content.add(t);
    dynamic.push(t);
    return t;
  };
  const clear = (): void => {
    for (const o of dynamic) o.destroy();
    dynamic = [];
  };
  let teamNo = view.teams.length - 1;
  let pageNo = view.entered;
  let monSprites: { sprite: Phaser.GameObjects.Sprite; seen: Phaser.GameObjects.Sprite }[] = [];
  // Task_HofPC_DrawSpritesPrintText.
  const drawTeam = (): void => {
    for (const m of monSprites) {
      m.sprite.destroy();
      m.seen.destroy();
    }
    monSprites = [];
    const team = view.teams[teamNo]?.mons.filter((m) => m.speciesId) ?? [];
    const positions = team.length > 3 ? data.fullTeam : data.halfTeam;
    team.forEach((mon, i) => {
      const [, , x = 120, yBase = 64] = positions[i] ?? [];
      const y = yBase + (mon.isEgg ? 10 : 0);
      const key = textureKey(monPic(ctx, mon));
      const sprite = scene.add.sprite(x, y, key, 0);
      const seen = scene.add.sprite(x, y, key, 0).setTintFill(SEEN_TINT).setAlpha(SEEN_ALPHA);
      content.add([sprite, seen]);
      monSprites.push({ sprite, seen });
    });
  };
  const printBar = (): void => {
    clear();
    // ConvertIntToDecimalStringN(…, STR_CONV_MODE_RIGHT_ALIGN, 3).
    const title = tr('gText_HOFNumber', { STR_VAR_1: String(pageNo).padStart(3, ' ') });
    put(4, 1, title);
    const help = tr(teamNo <= 0 ? 'gText_PickCancel' : 'gText_PickNextCancel');
    put(236 - measureText('small', help), 1, help, TEXT_COLORS.white, 'small');
  };
  // Task_HofPC_PrintMonInfo: el elegido sin teñir y delante, su grito y sus datos.
  const showMon = (index: number): void => {
    const team = view.teams[teamNo]?.mons.filter((m) => m.speciesId) ?? [];
    monSprites.forEach((m, i) => {
      m.seen.setVisible(i !== index);
      content.bringToTop(i === index ? m.sprite : m.seen);
    });
    const mon = team[index];
    if (!mon) return;
    printBar();
    if (!mon.isEgg) void ctx.audio?.playCry(mon.speciesId);
    printMonInfo(mon, view.nationalDex, catalog, put, data.info);
  };
  const team = (): number => view.teams[teamNo]?.mons.filter((m) => m.speciesId).length ?? 0;
  try {
    if (teamNo < 0) {
      // Task_HofPC_PrintDataIsCorrupted.
      put(236 - measureText('small', tr('gText_AButtonExit')), 1, tr('gText_AButtonExit'), TEXT_COLORS.white, 'small');
      await computerScreen(scene, content, depth, true);
      content.add(gbaWindow(scene, { left: 2, top: 15, width: 27, height: 4 }, { frame: 'dialog' }));
      put(TEXT_X, TEXT_Y + 1, tr('gText_HOFCorrupted'), TEXT_COLORS.dark);
      await ctx.input.next(['a']);
    } else {
      drawTeam();
      await computerScreen(scene, content, depth, true);
      let current = 0;
      showMon(current);
      for (;;) {
        const button = await ctx.input.next(['a', 'b', 'up', 'down']);
        if (button === 'a') {
          if (teamNo === 0) break;
          teamNo--;
          if (pageNo !== 0) pageNo--;
          current = 0;
          drawTeam();
          showMon(current);
        } else if (button === 'b') break;
        else if (button === 'up' && current !== 0) showMon(--current);
        else if (button === 'down' && current < team() - 1) showMon(++current);
      }
    }
    await computerScreen(scene, content, depth, false);
  } finally {
    content.destroy(true);
  }
};
