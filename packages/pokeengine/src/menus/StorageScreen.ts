import Phaser from 'phaser';
import { Storage, rawText, text as tr, type PokemonData, type StorageController, type StorageSpot } from '@pokejs/core';
import { GbaText, TEXT_COLORS, type TextColors } from '../gba/GbaText';
import { GbaWindow } from '../gba/GbaWindow';
import { ScrollArrow } from '../gba/ScrollArrow';
import { chooseItemToGive } from './BagScreen';
import { runFrames } from './frameScreen';
import { runGbaMenu, runYesNo } from './GbaMenu';
import { loadIcons } from './PartyScreen';
import { loadMarkings, markingsTexture, runMarkingsMenu } from './markings';
import { runSummary, summaryExtrasFor } from './SummaryScreen';
import { MENU_DEPTH, destroyAll, lookSpecies, monName, textureKey, type MenuContext } from './ui';

const DATA_KEY = 'storage:data';
const IMAGES = ['scrolling_bg', 'scrolling_bg_items', 'display_menu', 'party_menu', 'close_box_button', 'arrow', 'hand_cursor_shadow'] as const;
/** La clave de un dibujo del almacén. */
const IMG = (name: string): string => `storage:${name}`;
/** IN_BOX_COLUMNS e IN_BOX_ROWS. */
const COLUMNS = 6;
const ROWS = 5;

interface StorageColors {
  readonly message: TextColors;
  readonly display: TextColors;
  readonly title: TextColors;
}

/** Dónde está la mano (CURSOR_AREA_* de pokemon_storage_system.c). */
type Cursor =
  | { readonly area: 'box'; readonly index: number }
  | { readonly area: 'party'; readonly index: number }
  | { readonly area: 'title' }
  | { readonly area: 'buttons'; readonly index: number };

/** GetCursorCoordsByPos: el punto de la mano en cada zona. */
const cursorXY = (c: Cursor): { x: number; y: number } => {
  switch (c.area) {
    case 'box':
      return { x: (c.index % COLUMNS) * 24 + 100, y: Math.floor(c.index / COLUMNS) * 24 + 32 };
    case 'party':
      return c.index === 0 ? { x: 104, y: 52 } : c.index === 6 ? { x: 152, y: 132 } : { x: 152, y: (c.index - 1) * 24 + 4 };
    case 'title':
      return { x: 162, y: 12 };
    case 'buttons':
      return { x: c.index * 88 + 120, y: 14 };
  }
};

/** El fondo de Walda, que no tiene dibujo propio: detrás van los de regalo. */
const WALDA = 16;

/**
 * Pantalla del PC de Pokémon del original (pokemon_storage_system.c):
 * - el fondo que se desplaza en diagonal (BG3), el panel de DATOS PKMN a la izquierda con el Pokémon marcado
 *   (sprite en 40,48 y su nombre, especie, sexo y nivel, y objeto en la ventana 0,11 de 9×7);
 * - la caja (fondo de 20×18 casillas en 80,16) con su nombre centrado en 176 y sus flechas, y los iconos en
 *   100 + 24·col, 44 + 24·fila;
 * - arriba, los botones EQUIPO POKéMON y CERRAR CAJA; el panel del equipo baja desde arriba (12×22 casillas
 *   en x = 80) con el primero en 104,64 y los demás en 152, 16 + 24·n;
 * - la mano (que rebota) y sus menús a la derecha (29 - ancho, 15 - alto), y la ventana de mensajes (11,17 de 18×2).
 */
export const runStorage = async (ctx: MenuContext, c: StorageController): Promise<void> => {
  const { scene } = ctx;
  // Task_ShowPokeStorage y Task_OnBPressed.
  ctx.audio?.playSound('se_pc_login');
  await ctx.load(() => {
    if (!scene.cache.json.exists(DATA_KEY)) scene.load.json(DATA_KEY, ctx.asset('../data/storage.json'));
    for (const name of IMAGES) if (!scene.textures.exists(IMG(name))) scene.load.image(IMG(name), ctx.asset(`storage/${name}.png`));
    loadMarkings(ctx, 'storage');
    for (const name of ['hand_cursor', 'hand_cursor_auto']) if (!scene.textures.exists(IMG(name))) scene.load.spritesheet(IMG(name), ctx.asset(`storage/${name}.png`), { frameWidth: 32, frameHeight: 32 });
    // Los fondos de siempre y los de regalo que se tengan (el de Walda no tiene dibujo).
    const extra = c.wallpaperThemes().flatMap(({ wallpapers }) => wallpapers.flatMap(({ id }) => (id > WALDA ? [id] : [])));
    for (const w of [...Array(WALDA).keys(), ...extra]) if (!scene.textures.exists(IMG(`wallpaper_${w}`))) scene.load.image(IMG(`wallpaper_${w}`), ctx.asset(`storage/wallpaper_${w}.png`));
  });
  const arrowTex = scene.textures.get(IMG('arrow'));
  if (!arrowTex.has('left')) {
    arrowTex.add('left', 0, 0, 0, 8, 16);
    arrowTex.add('right', 0, 0, 16, 8, 16);
  }
  const closeTex = scene.textures.get(IMG('close_box_button'));
  if (!closeTex.has('normal')) {
    closeTex.add('normal', 0, 0, 0, 72, 16);
    closeTex.add('flash', 0, 0, 16, 72, 16);
  }
  const data = scene.cache.json.get(DATA_KEY) as StorageColors | undefined;
  const colors: StorageColors = data ?? { message: TEXT_COLORS.dark, display: TEXT_COLORS.dark, title: TEXT_COLORS.white };
  const D = MENU_DEPTH;
  const fixed: { destroy(): void }[] = [];

  // Fondo que se desplaza (ScrollBackground: +0.5 px en x y -0.5 en y por fotograma).
  const bg = scene.add.tileSprite(0, 0, 240, 160, IMG(c.mode === 'items' ? 'scrolling_bg_items' : 'scrolling_bg')).setOrigin(0).setDepth(D).setScrollFactor(0);
  const scroll = scene.time.addEvent({ delay: 1000 / 60, loop: true, callback: () => bg.setTilePosition(bg.tilePositionX + 0.5, bg.tilePositionY - 0.5) });
  fixed.push(bg, { destroy: () => scroll.remove(false) });
  fixed.push(scene.add.image(0, 0, IMG('display_menu')).setOrigin(0).setDepth(D + 1).setScrollFactor(0));

  // ------------------------------------------------------------------ caja
  let boxObjects: { destroy(): void }[] = [];
  const monsOf = (box: number): PokemonData[] => c.boxMons(box).filter((m): m is PokemonData => !!m);
  const allMons = (): PokemonData[] => [...c.party(), ...Array.from({ length: c.boxCount }, (_, b) => monsOf(b)).flat()];
  await loadIcons(ctx, allMons());
  const iconOf = (mon: PokemonData, x: number, y: number, depth: number): Phaser.GameObjects.Sprite | null => {
    const path = lookSpecies(ctx.catalog, mon)?.sprites.icon;
    if (!path || !scene.textures.exists(textureKey(path))) return null;
    const s = scene.add.sprite(x, y, textureKey(path), 0).setDepth(depth).setScrollFactor(0);
    return s;
  };
  const drawBox = (): void => {
    destroyAll(boxObjects);
    boxObjects = [];
    const box = c.current();
    const wanted = c.wallpaper(box);
    const wallpaper = wanted === WALDA ? WALDA - 1 : wanted;
    boxObjects.push(scene.add.image(80, 16, IMG(`wallpaper_${wallpaper}`)).setOrigin(0).setDepth(D + 2).setScrollFactor(0));
    // Título (GetBoxTitleBaseX: 240 - 64 - ancho/2) en y = 28 (centro del sprite de 16 px).
    const title = new GbaText(scene, 0, 28 - 7, c.boxName(box), { colors: colors.title }).setDepth(D + 4).setScrollFactor(0);
    title.setX(240 - 64 - Math.floor(title.width / 2));
    boxObjects.push(title);
    boxObjects.push(scene.add.image(92, 28, IMG('arrow'), 'left').setDepth(D + 4).setScrollFactor(0));
    boxObjects.push(scene.add.image(92 + 136, 28, IMG('arrow'), 'right').setDepth(D + 4).setScrollFactor(0));
    c.boxMons(box).forEach((mon, i) => {
      if (!mon) return;
      const icon = iconOf(mon, (i % COLUMNS) * 24 + 100, Math.floor(i / COLUMNS) * 24 + 44, D + 5);
      if (!icon) return;
      // En MOVER OBJETOS, los que no llevan nada se ven medio transparentes; al ELEGIR, los que no valen.
      if ((c.mode === 'items' && !mon.heldItemId) || (c.mode === 'select' && c.excluded?.(mon))) icon.setAlpha(0.5);
      boxObjects.push(icon);
    });
  };

  // ---------------------------------------------------------------- equipo
  const party = scene.add.container(80, -160).setDepth(D + 6).setScrollFactor(0);
  party.add(scene.add.image(0, 0, IMG('party_menu'), '__BASE').setOrigin(0));
  let partyIcons: Phaser.GameObjects.GameObject[] = [];
  const drawParty = (): void => {
    for (const o of partyIcons) o.destroy();
    partyIcons = [];
    c.party().forEach((mon, i) => {
      const x = (i === 0 ? 104 : 152) - 80;
      const y = i === 0 ? 64 : 16 + 24 * (i - 1);
      const icon = iconOf(mon, x, y, 0);
      if (!icon) return;
      if ((c.mode === 'items' && !mon.heldItemId) || (c.mode === 'select' && c.excluded?.(mon))) icon.setAlpha(0.5);
      party.add(icon);
      partyIcons.push(icon);
    });
  };
  const close = scene.add.image(168, 0, IMG('close_box_button'), 'normal').setOrigin(0).setDepth(D + 7).setScrollFactor(0);
  fixed.push(party, close);
  let partyShown = false;
  /** ShowPartyMenu / HidePartyMenu: el panel baja o sube 8 px por fotograma durante 20 fotogramas. */
  const showParty = (show: boolean): Promise<void> => {
    partyShown = show;
    drawParty();
    return new Promise((resolve) => scene.tweens.add({ targets: party, y: show ? 0 : -160, duration: (20 * 1000) / 60, onComplete: () => resolve() }));
  };

  // ---------------------------------------------------------------- datos
  let displayObjects: { destroy(): void }[] = [];
  const display = async (mon: PokemonData | null): Promise<void> => {
    destroyAll(displayObjects);
    displayObjects = [];
    if (!mon) return;
    const species = lookSpecies(ctx.catalog, mon);
    const path = mon.isEgg ? undefined : mon.shiny ? species?.sprites.frontShiny : species?.sprites.front;
    if (path) {
      await ctx.load(() => {
        if (!scene.textures.exists(textureKey(path))) scene.load.spritesheet(textureKey(path), ctx.asset(path), { frameWidth: 64, frameHeight: 64 });
      });
      if (scene.textures.exists(textureKey(path))) displayObjects.push(scene.add.image(40, 48, textureKey(path), 0).setDepth(D + 3).setScrollFactor(0));
    }
    const put = (x: number, y: number, value: string, font: 'normal' | 'short' | 'small'): void => {
      displayObjects.push(new GbaText(scene, x, 88 + y, value, { font, colors: colors.display }).setDepth(D + 3).setScrollFactor(0));
    };
    if (!mon.isEgg) displayObjects.push(scene.add.image(40, 150, markingsTexture('storage'), mon.markings ?? 0).setDepth(D + 3).setScrollFactor(0));
    put(6, 0, monName(ctx.catalog, mon), 'normal');
    if (!mon.isEgg) {
      put(6, 15, `/${species?.name ?? ''}`, 'short');
      const gender = mon.gender === 'male' ? '♂' : mon.gender === 'female' ? '♀' : ' ';
      put(10, 29, `${gender}{LV_2}${mon.level}`, 'short');
    }
    const item = mon.heldItemId ? ctx.catalog.items.get(mon.heldItemId as never)?.name ?? mon.heldItemId : '';
    if (item) put(6, 43, item, 'small');
  };

  // ------------------------------------------------------------- mensajes
  let messageObjects: { destroy(): void }[] = [];
  const message = (text: string): void => {
    destroyAll(messageObjects);
    messageObjects = [];
    if (!text) return;
    messageObjects.push(new GbaWindow(scene, { left: 11, top: 17, width: 18, height: 2 }, { depth: D + 32 }));
    messageObjects.push(new GbaText(scene, 11 * 8, 17 * 8 + 1, text, { colors: colors.message }).setDepth(D + 33).setScrollFactor(0));
  };
  /** Mensaje que espera A o B. */
  const tell = async (text: string): Promise<void> => {
    message(text);
    for (;;) {
      const b = await ctx.input.next();
      if (b === 'a' || b === 'b') break;
    }
    message('');
  };
  const ask = async (text: string): Promise<boolean> => {
    message(text);
    // sYesNoWindowTemplate: 24,11 de 5×4.
    const yes = await runYesNo(ctx, 24, 11, D + 40);
    message('');
    return yes;
  };
  const menu = async (labels: readonly string[], text: string): Promise<number> => {
    message(text);
    const width = Math.max(...labels.map((l) => Math.ceil((8 + l.length * 6) / 8))) + 2;
    const height = labels.length * 2;
    const picked = await runGbaMenu(ctx, labels, { left: 29 - width, top: 15 - height, width, height, depth: D + 40 });
    message('');
    return picked;
  };

  // ------------------------------------------------------------------ mano
  const hand = scene.add.sprite(0, 0, IMG('hand_cursor'), 0).setDepth(D + 30).setScrollFactor(0);
  const shadow = scene.add.image(0, 0, IMG('hand_cursor_shadow')).setDepth(D + 4.5).setScrollFactor(0);
  let heldIcon: Phaser.GameObjects.Sprite | null = null;
  fixed.push(hand, shadow, { destroy: () => [heldIcon, ...areaIcons].forEach((o) => o?.destroy()) });
  let bounce = 0;
  const bouncer = scene.time.addEvent({ delay: 500, loop: true, callback: () => hand.setFrame(selecting ? 2 : c.holding() || c.heldArea() ? 3 : (bounce = 1 - bounce)) });
  /** SELECT: con la mano amarilla, A hace directamente lo primero del menú y, en la caja, se cogen varios (ToggleCursorAutoAction). */
  let auto = false;
  /** Se están eligiendo varios, con A pulsado. */
  let selecting = false;
  /** Los que se llevan entre todos y sus iconos, que van con la mano. */
  let area: Storage.BoxArea | null = null;
  let areaIcons: Phaser.GameObjects.GameObject[] = [];
  fixed.push({ destroy: () => bouncer.remove(false) });
  let cursor: Cursor = c.mode === 'deposit' || c.mode === 'select' ? { area: 'party', index: 0 } : { area: 'box', index: 0 };
  // Sobre la caja, L y R la cambian.
  const leaveHelp = ctx.help(undefined, () => cursor.area === 'box' || cursor.area === 'title');
  const monAtCursor = (): PokemonData | null => {
    if (cursor.area === 'box') return c.boxMons(c.current())[cursor.index] ?? null;
    if (cursor.area === 'party' && cursor.index < 6) return c.party()[cursor.index] ?? null;
    return null;
  };
  const spotOf = (): StorageSpot | null =>
    cursor.area === 'box' ? { area: 'box', box: c.current(), index: cursor.index } : cursor.area === 'party' && cursor.index < 6 ? { area: 'party', index: cursor.index } : null;
  const placeHand = (): void => {
    const { x, y } = cursorXY(cursor);
    hand.setPosition(x, y);
    shadow.setPosition(x, y + 20).setVisible(cursor.area === 'box');
    heldIcon?.destroy();
    heldIcon = null;
    const held = c.holding();
    if (held) heldIcon = iconOf(held, x, y + 4, D + 31);
    areaIcons.forEach((o) => o.destroy());
    const group = c.heldArea();
    areaIcons = area && group ? Storage.areaSlots(area).flatMap((slot, i) => {
      const mon = group[i];
      const at = cursorXY({ area: 'box', index: slot });
      return (mon && iconOf(mon, at.x, at.y + 4, D + 28)) || [];
    }) : [];
    void display(held ?? monAtCursor());
  };

  const redraw = (): void => {
    drawBox();
    if (partyShown) drawParty();
    placeHand();
  };

  // ------------------------------------------------------------- acciones
  /** gText_PkmnIsSelected: "{DYNAMIC 0} is selected." con el nombre. */
  const selectedText = (name: string): string => (rawText('pokemon_storage_system.gText_PkmnIsSelected') ?? '{DYNAMIC 0} is selected.').replace('{DYNAMIC 0}', name);
  /** Otra pantalla encima (la ficha, la mochila): lo de aquí se esconde mientras está. */
  const covered = async <T>(run: () => Promise<T>): Promise<T> => {
    const shown = [...fixed, ...boxObjects, ...displayObjects, ...messageObjects, hand, shadow, heldIcon].filter((o): o is Phaser.GameObjects.Image => !!o && 'visible' in o && !!o.visible);
    shown.forEach((o) => o.setVisible(false));
    try {
      return await run();
    } finally {
      shown.forEach((o) => o.active && o.setVisible(true));
    }
  };
  const summary = async (): Promise<void> => {
    // En la caja, la ficha pasa por los Pokémon que hay (se salta los huecos).
    if (cursor.area === 'box') {
      const mon = monAtCursor();
      const box = c.current();
      const list = monsOf(box);
      // SUMMARY_MODE_BOX: la ficha sabe en qué hueco de la caja está cada uno (para el mote y el Recordador).
      const slots = c.boxMons(box).flatMap((m, slot) => (m ? [slot] : []));
      await covered(() => runSummary(ctx, list, Math.max(0, list.findIndex((m) => m === mon)), undefined, summaryExtrasFor(ctx, (i) => (slots[i] === undefined ? null : { area: 'box', box, index: slots[i] }), true)));
      redraw();
      return;
    }
    // Con un Pokémon en la mano (SUMMARY_MODE_BOX_CURSOR) la ficha no deja cambiar el mote ni recordar.
    await covered(() => runSummary(ctx, c.party(), cursor.area === 'party' ? cursor.index : 0, undefined, c.holding() ? undefined : summaryExtrasFor(ctx, (i) => ({ area: 'party', index: i }))));
  };
  const show = async (messages: readonly string[]): Promise<void> => {
    for (const m of messages) if (m) await tell(m);
  };
  /** ChooseBoxMenu: elegir caja con izquierda/derecha (nombre y cuántos tiene). */
  const chooseBox = async (prompt: string): Promise<number> => {
    let box = c.current();
    message(prompt);
    const objects: { destroy(): void }[] = [];
    const left = new ScrollArrow(scene, 15 * 8 - 6, 8 * 8, 'left', D + 42);
    const right = new ScrollArrow(scene, 25 * 8 + 6, 8 * 8, 'right', D + 42);
    objects.push(new GbaWindow(scene, { left: 15, top: 6, width: 10, height: 4 }, { depth: D + 40 }), left, right);
    let texts: GbaText[] = [];
    const draw = (): void => {
      for (const t of texts) t.destroy();
      const name = new GbaText(scene, 0, 6 * 8 + 1, c.boxName(box), { colors: TEXT_COLORS.dark }).setDepth(D + 41).setScrollFactor(0);
      name.setX(15 * 8 + Math.floor((80 - name.width) / 2));
      const count = new GbaText(scene, 0, 8 * 8 + 1, `${monsOf(box).length}${tr('pokemon_storage_system.sText_OutOf30')}`, { colors: TEXT_COLORS.dark }).setDepth(D + 41).setScrollFactor(0);
      count.setX(15 * 8 + Math.floor((80 - count.width) / 2));
      texts = [name, count];
    };
    draw();
    try {
      for (;;) {
        const b = await ctx.input.nextRepeating();
        if (b === 'left' || b === 'right') {
          box = (box + (b === 'left' ? c.boxCount - 1 : 1)) % c.boxCount;
          ctx.sound('select');
          draw();
        } else if (b === 'a') {
          ctx.sound('select');
          return box;
        } else if (b === 'b') {
          ctx.sound('select');
          return -1;
        }
      }
    } finally {
      for (const t of texts) t.destroy();
      destroyAll(objects);
      message('');
    }
  };
  const changeBox = (delta: number): void => {
    c.setCurrent((c.current() + delta + c.boxCount) % c.boxCount);
    ctx.sound('select');
    redraw();
  };

  /** Menú del título de la caja: SALTAR, FONDO, NOMBRE, SALIR. */
  const titleMenu = async (): Promise<void> => {
    const pick = await menu([tr('storage.jump'), tr('storage.wallpaper'), tr('storage.name'), tr('gText_Cancel2')], tr('storage.what_you_do'));
    if (pick === 0) {
      const box = await chooseBox(tr('pc.jump_to_which_box'));
      if (box >= 0) {
        c.setCurrent(box);
        redraw();
      }
    } else if (pick === 1) {
      const themes = c.wallpaperThemes();
      const theme = await menu(themes.map((t) => t.name), tr('pc.pick_a_theme'));
      const set = themes[theme];
      if (!set) return;
      const w = await menu(set.wallpapers.map((x) => x.name), tr('storage.pick_wallpaper'));
      const chosen = set.wallpapers[w];
      if (!chosen) return;
      c.setWallpaper(c.current(), chosen.id);
      redraw();
    } else if (pick === 2) {
      const name = await ctx.dialog.askText('', c.boxName(c.current()), 8, { kind: 'box' });
      ctx.dialog.close();
      if (name) c.rename(c.current(), name);
      redraw();
    }
  };

  /** MARCAR (Task_ShowMarkMenu). */
  const mark = async (spot: StorageSpot | 'held', mon: PokemonData): Promise<void> => {
    message(tr('storage.mark_poke'));
    c.mark(spot, await runMarkingsMenu(ctx, 0xb0, 0x10, D + 40, mon.markings ?? 0));
    message('');
  };

  /** Menú del Pokémon marcado según lo que se está haciendo (SetMenuTexts_Mon); `direct`, lo primero sin preguntar. */
  const monMenu = async (mon: PokemonData, direct = false): Promise<boolean> => {
    const spot = spotOf();
    if (!spot) return false;
    const name = monName(ctx.catalog, mon);
    if (c.mode === 'select') {
      // OPTION_SELECT_MON: ELEGIR (si vale para el script), DATOS, MARCAR y CANCELAR; no se puede liberar.
      const canSelect = c.selectable?.(mon) ?? true;
      const labels = [...(canSelect ? [tr('storage.select')] : []), tr('gText_Summary'), tr('storage.mark'), tr('gText_Cancel2')];
      const pick = direct ? 0 : await menu(labels, selectedText(name));
      if (canSelect && pick === 0) {
        c.select?.(spot);
        return true;
      }
      if (pick === (canSelect ? 1 : 0)) await summary();
      else if (pick === (canSelect ? 2 : 1)) await mark(spot, mon);
      redraw();
      return false;
    }
    if (c.mode === 'items') {
      const held = mon.heldItemId ? ctx.catalog.items.get(mon.heldItemId as never)?.name ?? mon.heldItemId : null;
      const labels = held ? [tr('storage.bag'), tr('storage.info'), tr('gText_Cancel2')] : [tr('pokemon_storage_system.gPCText_Give'), tr('gText_Cancel2')];
      const pick = direct ? 0 : await menu(labels, selectedText(held ?? name));
      if (held && pick === 0) {
        if (!(await ask(tr('storage.put_in_bag')))) return false;
        await show((await c.takeItem(spot)).messages);
      } else if (held && pick === 1) {
        const item = mon.heldItemId ? ctx.catalog.items.get(mon.heldItemId as never) : undefined;
        if (item) await tell(item.description);
      } else if (!held && pick === 0) {
        const itemId = await covered(() => chooseItemToGive(ctx));
        if (itemId) await show((await c.giveItem(spot, itemId)).messages);
      }
      redraw();
      return false;
    }
    const first = c.mode === 'withdraw' ? tr('storage.withdraw') : c.mode === 'deposit' ? tr('storage.store') : tr('storage.move');
    // Al mover, además, SACAR (de una caja) o DEJAR (del equipo).
    const quick = c.mode === 'move' ? (spot.area === 'box' ? 'withdraw' : 'store') : null;
    const actions = [c.mode === 'withdraw' ? 'withdraw' : c.mode === 'deposit' ? 'store' : 'move', 'summary', ...(quick ? [quick] : []), 'mark', 'release'] as const;
    const labels = [first, tr('gText_Summary'), ...(quick ? [tr(`storage.${quick}`)] : []), tr('storage.mark'), tr('storage.release'), tr('gText_Cancel2')];
    const action = actions[direct ? 0 : await menu(labels, selectedText(name))];
    if (action === 'withdraw' || action === 'store' || action === 'move') {
      if (action === 'withdraw' && spot.area === 'box') {
        const r = await c.withdraw(spot.box, spot.index);
        if (!r.ok) await show(r.messages);
        else {
          // El Pokémon va al equipo: se ve bajar el panel del equipo con él.
          redraw();
          await showParty(true);
          await new Promise((resolve) => scene.time.delayedCall(400, resolve));
          await showParty(false);
        }
      } else if (action === 'store' && spot.area === 'party') {
        const box = await chooseBox(tr('storage.deposit_in_which_box'));
        if (box >= 0) {
          const r = await c.store(spot.index, box);
          redraw();
          await show(r.messages);
        }
      } else {
        const r = await c.pickUp(spot);
        if (!r.ok) await show(r.messages);
      }
    } else if (action === 'summary') {
      await summary();
    } else if (action === 'mark') {
      await mark(spot, mon);
    } else if (action === 'release') {
      if (!(await ask(tr('pc.release_poke')))) return false;
      const r = await c.release(spot);
      redraw();
      await show(r.messages);
    }
    redraw();
    return false;
  };

  /** El menú con un Pokémon en la mano: DEJAR o CAMBIAR, DATOS, SACAR o DEJAR en otra caja, MARCAR y LIBERAR. */
  const heldMenu = async (held: PokemonData): Promise<void> => {
    if (!spotOf()) return;
    const quick = cursor.area === 'box' ? 'withdraw' : 'store';
    const actions = ['put', 'summary', quick, 'mark', 'release'] as const;
    const labels = [tr(monAtCursor() ? 'storage.shift' : 'storage.place'), tr('gText_Summary'), tr(`storage.${quick}`), tr('storage.mark'), tr('storage.release'), tr('gText_Cancel2')];
    const action = actions[await menu(labels, selectedText(monName(ctx.catalog, held)))];
    if (action === 'put') await dropHeld();
    else if (action === 'summary') await covered(() => runSummary(ctx, [held], 0));
    else if (action === 'mark') await mark('held', held);
    else if (action === 'withdraw') {
      const r = await c.place({ area: 'party', index: c.party().length });
      if (!r.ok) await show(r.messages);
      else {
        redraw();
        await showParty(true);
        await new Promise((resolve) => scene.time.delayedCall(400, resolve));
        await showParty(false);
      }
    } else if (action === 'store') {
      const box = await chooseBox(tr('storage.deposit_in_which_box'));
      if (box < 0) return;
      const free = c.boxMons(box).findIndex((m) => !m);
      const r = free < 0 ? { ok: false, messages: [tr('pc.box_full')] } : await c.place({ area: 'box', box, index: free });
      if (!r.ok) await show(r.messages);
    } else if (action === 'release') {
      if (!(await ask(tr('pc.release_poke')))) return;
      const r = await c.release('held');
      redraw();
      await show(r.messages);
    }
    redraw();
  };

  /**
   * Con la mano amarilla en la caja: mientras se tiene A se estira el rectángulo y, al soltar, se cogen todos
   * (InBoxInput_SelectingMultiple). Con uno solo, se coge como siempre.
   */
  const selectArea = async (): Promise<void> => {
    if (cursor.area !== 'box') return;
    const from = cursor.index;
    let to = from;
    let glow: Phaser.GameObjects.Sprite[] = [];
    const paint = (): void => {
      glow.forEach((g) => g.destroy());
      const mons = c.boxMons(c.current());
      glow = Storage.areaSlots(Storage.areaBetween(from, to)).flatMap((slot) => {
        const mon = mons[slot];
        const at = cursorXY({ area: 'box', index: slot });
        return (mon && iconOf(mon, at.x, at.y + 12, D + 6)?.setTintFill(0xffffff).setAlpha(0.5)) || [];
      });
    };
    selecting = true;
    hand.setFrame(2);
    paint();
    await runFrames(ctx, (b) => {
      if (!b.held('a')) return true;
      const step = (['up', 'down', 'left', 'right'] as const).find((d) => b.repeat(d));
      if (!step) return undefined;
      const next = Storage.moveArea({ column: to % COLUMNS, row: Math.floor(to / COLUMNS), columns: 1, rows: 1 }, step);
      if (!next) {
        ctx.audio?.playSound('se_failure');
        return undefined;
      }
      to = next.row * COLUMNS + next.column;
      ctx.sound('select');
      cursor = { area: 'box', index: to };
      placeHand();
      paint();
      return undefined;
    });
    selecting = false;
    glow.forEach((g) => g.destroy());
    if (to === from) {
      const spot = spotOf();
      if (spot) await c.pickUp(spot);
    } else {
      area = Storage.areaBetween(from, to);
      c.grabArea(area);
      hand.setFrame(3);
    }
    redraw();
  };
  /** Llevando varios (InBoxInput_MovingMultiple): en los lados se pasa de caja, y A los deja si caben. */
  const moveGroup = (b: string): void => {
    if (!area || cursor.area !== 'box') return;
    if (b === 'l' || b === 'r') return changeBox(b === 'l' ? -1 : 1);
    if (b === 'up' || b === 'down' || b === 'left' || b === 'right') {
      const next = Storage.moveArea(area, b);
      if (next) {
        cursor = { area: 'box', index: cursor.index + (next.row - area.row) * COLUMNS + next.column - area.column };
        area = next;
        ctx.sound('select');
        placeHand();
        return;
      }
      if (b === 'left' || b === 'right') return changeBox(b === 'left' ? -1 : 1);
    }
    if (b === 'a' && c.placeArea(area)) {
      area = null;
      ctx.sound('select');
      redraw();
      return;
    }
    if (b !== 'start' && b !== 'select') ctx.audio?.playSound('se_failure');
  };

  /** A con un Pokémon en la mano: dejarlo o cambiarlo (PLACE / SHIFT). */
  const dropHeld = async (): Promise<void> => {
    const spot = spotOf();
    if (!spot) return;
    const r = await c.place(spot);
    if (!r.ok) await show(r.messages);
    redraw();
  };

  const exit = async (): Promise<boolean> => {
    if (c.holding()) {
      await tell(tr('storage.holding_poke'));
      return false;
    }
    return ask(tr('storage.exit_box'));
  };

  // ------------------------------------------------------------- arranque
  drawBox();
  // SetDefaultPartyCursorPos… al guardar y al elegir uno (chooseboxmon) se empieza en el equipo.
  if (c.mode === 'deposit' || c.mode === 'select') await showParty(true);
  placeHand();
  message('');
  try {
    for (;;) {
      const b = await ctx.input.nextRepeating();
      if (area) {
        moveGroup(b);
        continue;
      }
      if (b === 'select') {
        auto = !auto;
        hand.setTexture(IMG(auto ? 'hand_cursor_auto' : 'hand_cursor'), hand.frame.name);
        continue;
      }
      if (b === 'start' && cursor.area === 'box') {
        cursor = { area: 'title' };
        ctx.sound('select');
        placeHand();
        continue;
      }
      if (b === 'l' || b === 'r') {
        if (cursor.area === 'box' || cursor.area === 'title') changeBox(b === 'l' ? -1 : 1);
        continue;
      }
      if (b === 'b') {
        // OW_PC_PRESS_B: desde la 4.ª generación, con un Pokémon en la mano, B lo deja donde está la mano.
        if (c.holding() && !c.keepsHeldOnB && spotOf()) {
          await dropHeld();
          continue;
        }
        if (partyShown && c.mode !== 'deposit') {
          ctx.sound('select');
          await showParty(false);
          cursor = { area: 'buttons', index: 0 };
          placeHand();
          continue;
        }
        if (await exit()) return;
        continue;
      }
      if (cursor.area === 'title' && (b === 'left' || b === 'right')) {
        changeBox(b === 'left' ? -1 : 1);
        continue;
      }
      if (b === 'up' || b === 'down' || b === 'left' || b === 'right') {
        cursor = move(cursor, b, partyShown);
        ctx.sound('select');
        placeHand();
        continue;
      }
      if (b !== 'a') continue;
      ctx.sound('select');
      if (cursor.area === 'title') {
        await titleMenu();
        continue;
      }
      if (cursor.area === 'buttons') {
        if (cursor.index === 0) {
          await showParty(!partyShown);
          cursor = partyShown ? { area: 'party', index: 0 } : { area: 'buttons', index: 0 };
          placeHand();
        } else if (await exit()) return;
        continue;
      }
      if (cursor.area === 'party' && cursor.index === 6) {
        if (c.mode === 'deposit') {
          if (await exit()) return;
          continue;
        }
        await showParty(false);
        cursor = { area: 'buttons', index: 0 };
        placeHand();
        continue;
      }
      const held = c.holding();
      if (held) {
        if (auto) await dropHeld();
        else await heldMenu(held);
        continue;
      }
      const mon = monAtCursor();
      if (!mon) continue;
      if (auto && c.mode === 'move' && cursor.area === 'box') {
        await selectArea();
        continue;
      }
      if (await monMenu(mon, auto)) return;
      placeHand();
    }
  } finally {
    leaveHelp();
    ctx.audio?.playSound('se_pc_off');
    destroyAll(boxObjects);
    destroyAll(displayObjects);
    destroyAll(messageObjects);
    for (const o of partyIcons) o.destroy();
    destroyAll(fixed);
  }
};

/** Movimientos de la mano entre las zonas (HandleInput_InBox, InParty, OnBox y OnButtons). */
const move = (c: Cursor, b: 'up' | 'down' | 'left' | 'right', partyShown: boolean): Cursor => {
  if (c.area === 'box') {
    const col = c.index % COLUMNS;
    const row = Math.floor(c.index / COLUMNS);
    if (b === 'left') return { area: 'box', index: row * COLUMNS + ((col + COLUMNS - 1) % COLUMNS) };
    if (b === 'right') return { area: 'box', index: row * COLUMNS + ((col + 1) % COLUMNS) };
    if (b === 'up') return row === 0 ? { area: 'title' } : { area: 'box', index: c.index - COLUMNS };
    return row === ROWS - 1 ? { area: 'buttons', index: col < 3 ? 0 : 1 } : { area: 'box', index: c.index + COLUMNS };
  }
  if (c.area === 'title') {
    if (b === 'down') return { area: 'box', index: 2 };
    if (b === 'up') return { area: 'buttons', index: 0 };
    return c;
  }
  if (c.area === 'buttons') {
    if (b === 'left' || b === 'right') return { area: 'buttons', index: 1 - c.index };
    if (b === 'down') return { area: 'title' };
    return { area: 'box', index: (ROWS - 1) * COLUMNS + (c.index === 0 ? 1 : 4) };
  }
  // Equipo: el primero a la izquierda, los otros cinco y SALIR en la columna derecha.
  if (!partyShown) return { area: 'buttons', index: 0 };
  if (c.index === 0) return b === 'right' ? { area: 'party', index: 1 } : c;
  if (b === 'left') return c.index === 6 ? c : { area: 'party', index: 0 };
  if (b === 'up') return { area: 'party', index: c.index === 1 ? 6 : c.index - 1 };
  if (b === 'down') return { area: 'party', index: c.index === 6 ? 1 : c.index + 1 };
  return c;
};
