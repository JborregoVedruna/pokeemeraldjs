import Phaser from 'phaser';
import { text as tr, type PokemonData } from '@pokejs/core';
import { measureText } from '../gba/GbaFonts';
import { GbaText, type TextColors } from '../gba/GbaText';
import { BLACK, ScreenFade } from './screenFx';
import { runSummary } from './SummaryScreen';
import { MENU_DEPTH, textureKey, type MenuContext } from './ui';

/**
 * Las pantallas de alquiler y de cambio de la Fábrica Batalla (battle_factory_screen.c), con los gráficos que exporta
 * `factoryScreen`: el fondo (BG1), las Poké Balls (gris o elegida, que se mece), la flecha, el marco del Pokémon y el
 * menú de la derecha con sus resaltes. Los textos usan text.pal: blanco con sombra negra; el menú, blanco sin sombra; la
 * especie, en rojo sin sombra.
 */

const F = (name: string) => `factory/${name}.png`;
const IMAGES = ['menu', 'mon_pic_bg', 'arrow', 'menu_highlight_left', 'menu_highlight_right', 'action_box_left', 'action_box_right', 'action_highlight_left', 'action_highlight_middle', 'action_highlight_right'] as const;
const BALLS = ['ball_gray', 'ball_selected'] as const;

/** text.pal: DARK_GRAY = blanco, LIGHT_GRAY = negro (la sombra), RED = rojo. */
const TEXT: TextColors = { fg: 0xffffff, shadow: 0x000000 };
const MENU_TEXT: TextColors = { fg: 0xffffff, shadow: -1 };
const SPECIES_TEXT: TextColors = { fg: 0xff0000, shadow: -1 };

interface Screen {
  readonly root: Phaser.GameObjects.Container;
  readonly dyn: Phaser.GameObjects.Container;
  readonly fade: ScreenFade;
  /** Lo último que se dibujó: se repite cuando cambia el fotograma de alguna bola. */
  last: (() => void) | null;
  readonly timer: Phaser.Time.TimerEvent;
  /** SpriteCB_Pokeball de cada bola (por posición). */
  readonly rock: BallRock[];
  /** Qué bolas tienen la paleta de elegida. */
  selected: boolean[];
}

/** sAnim_Select_Pokeball_Moving: [fotograma (0 quieta, 1 y 2 inclinada), duración]. */
const MOVING: readonly (readonly [number, number])[] = [
  [1, 4], [0, 4], [2, 4], [0, 4], [1, 4], [0, 4], [2, 4], [0, 4], [0, 32],
  [1, 8], [0, 8], [2, 8], [0, 8], [1, 8], [0, 8], [2, 8], [0, 8],
];

/**
 * SpriteCB_Pokeball: con la paleta de elegida, al acabar la animación, o espera (data[0]) o 1 de cada 5 veces pasa a la
 * quieta (que al fotograma siguiente vuelve a la de mecerse, StartSpriteAnimIfDifferent) y si no se vuelve a mecer; sin
 * ella, quieta.
 */
class BallRock {
  private anim: 'still' | 'moving' = 'still';
  private step = 0;
  private left = 30;
  private wait = 0;
  private ended = false;

  /** El fotograma que toca. */
  frame(): number {
    return this.anim === 'moving' ? MOVING[this.step]?.[0] ?? 0 : 0;
  }

  /** Un fotograma; devuelve si cambió el dibujo. */
  tick(selected: boolean): boolean {
    const before = this.frame();
    if (!selected) {
      if (this.anim !== 'still') this.start('still');
    } else if (this.ended) {
      if (this.wait > 0) this.wait--;
      else if (Math.random() * 5 < 1) { this.start('still'); this.wait = 32; }
      else this.start('moving');
    } else if (this.anim !== 'moving') this.start('moving'); // StartSpriteAnimIfDifferent(sprite, 1)
    if (!this.ended && --this.left <= 0) {
      if (this.anim === 'moving' && this.step + 1 < MOVING.length) {
        this.step++;
        this.left = MOVING[this.step]?.[1] ?? 1;
      } else this.ended = true;
    }
    return this.frame() !== before;
  }

  /** Empieza la animación quieta o la de balancearse. */
  private start(anim: 'still' | 'moving'): void {
    this.anim = anim;
    this.step = 0;
    this.left = anim === 'moving' ? MOVING[0]?.[1] ?? 4 : 30;
    this.ended = false;
  }
}

/** Abre la pantalla con esos Pokémon de alquiler. */
const open = async (ctx: MenuContext, mons: readonly PokemonData[]): Promise<Screen> => {
  const { scene } = ctx;
  const fronts = mons.map((m) => ctx.catalog.species.get(m.speciesId)?.sprites.front ?? null);
  await ctx.load(() => {
    for (const n of IMAGES) if (!scene.textures.exists(textureKey(F(n)))) scene.load.image(textureKey(F(n)), ctx.asset(F(n)));
    for (const n of BALLS) if (!scene.textures.exists(textureKey(F(n)))) scene.load.spritesheet(textureKey(F(n)), ctx.asset(F(n)), { frameWidth: 32, frameHeight: 32 });
    for (const f of fronts) if (f && !scene.textures.exists(textureKey(f))) scene.load.spritesheet(textureKey(f), ctx.asset(f), { frameWidth: 64, frameHeight: 64 });
  });
  const depth = MENU_DEPTH + 40;
  const root = scene.add.container(0, 0).setScrollFactor(0).setDepth(depth);
  root.add(scene.add.image(0, 0, textureKey(F('menu'))).setOrigin(0));
  const dyn = scene.add.container(0, 0);
  root.add(dyn);
  const fade = new ScreenFade(scene, BLACK, 1);
  const screen: Screen = {
    root, dyn, fade, last: null, rock: Array.from({ length: 6 }, () => new BallRock()), selected: [],
    timer: scene.time.addEvent({
      delay: 1000 / 60, loop: true,
      callback: () => {
        let changed = false;
        screen.rock.forEach((r, i) => { if (r.tick(screen.selected[i] === true)) changed = true; });
        if (changed && screen.last && root.visible) { dyn.removeAll(true); screen.last(); }
      },
    }),
  };
  await fade.to(BLACK, 0, 16);
  return screen;
};

/** Funde a negro y cierra la pantalla. */
const close = async (s: Screen): Promise<void> => {
  s.timer.remove();
  await s.fade.to(BLACK, 1, 16);
  s.root.destroy(true);
  s.fade.destroy();
};

/** Escribe un texto en ese sitio. */
const textAt = (ctx: MenuContext, c: Phaser.GameObjects.Container, x: number, y: number, s: string, colors: TextColors): GbaText => {
  const t = new GbaText(ctx.scene, x, y, s, { colors });
  c.add(t);
  return t;
};

/** El Pokémon en su marco (CreateMonPicSprite en 88,32 o en las casillas 2, 11 y 20 al enseñar los tres elegidos). */
const monPic = (ctx: MenuContext, c: Phaser.GameObjects.Container, mon: PokemonData | undefined, x: number): void => {
  if (!mon) return;
  c.add(ctx.scene.add.image(x, 32, textureKey(F('mon_pic_bg'))).setOrigin(0));
  const front = ctx.catalog.species.get(mon.speciesId)?.sprites.front;
  if (front && ctx.scene.textures.exists(textureKey(front))) c.add(ctx.scene.add.image(x, 32, textureKey(front), 0).setOrigin(0));
};

/** Select_PrintMonSpecies (alineada a la derecha en 86 píxeles, ventana 19,2) y Select_PrintMonCategory (15,0; 118). */
const speciesAndCategory = (ctx: MenuContext, c: Phaser.GameObjects.Container, mon: PokemonData | undefined, withCategory: boolean): void => {
  if (!mon) return;
  const species = ctx.catalog.species.get(mon.speciesId);
  const name = species?.name ?? mon.speciesId;
  textAt(ctx, c, 152 + 86 - measureText('normal', name), 17, name, SPECIES_TEXT);
  if (withCategory && species?.category) {
    const cat = tr('pokedex.category', { category: species.category });
    textAt(ctx, c, 120 + 118 - measureText('normal', cat), 1, cat, TEXT);
  }
};

/** El menú de la derecha (ventana 22,14 o 21,14) con su resalte en la opción `cursor`. */
const menu = (ctx: MenuContext, c: Phaser.GameObjects.Container, labels: readonly string[], cursor: number, left: number, textX: number): void => {
  const y = 112 + cursor * 16;
  c.add(ctx.scene.add.image(176, y, textureKey(F('menu_highlight_left'))).setOrigin(0));
  c.add(ctx.scene.add.image(208, y, textureKey(F('menu_highlight_right'))).setOrigin(0));
  labels.forEach((l, i) => textAt(ctx, c, left + textX, 112 + 1 + i * 16, l, MENU_TEXT));
};

/** Un menú vertical: devuelve la opción o -1 con B. */
const runMenu = async (ctx: MenuContext, draw: (cursor: number) => void, count: number): Promise<number> => {
  let cursor = 0;
  for (;;) {
    draw(cursor);
    const b = await ctx.input.next(['a', 'b', 'up', 'down']);
    if (b === 'up' || b === 'down') {
      cursor = (cursor + (b === 'up' ? count - 1 : 1)) % count;
      ctx.sound('select');
      continue;
    }
    ctx.sound('select');
    return b === 'a' ? cursor : -1;
  }
};

/** Las bolas en fila (Select: 35*i+32; Swap: 48*i+72; y 64), elegidas en su paleta, y la flecha (y 88). */
const balls = (ctx: MenuContext, s: Screen, count: number, x0: number, step: number, chosen: (i: number) => boolean, cursor: number | null): void => {
  const c = s.dyn;
  s.selected = Array.from({ length: count }, (_, i) => chosen(i));
  for (let i = 0; i < count; i++) {
    const sel = chosen(i);
    const f = s.rock[i]?.frame() ?? 0;
    c.add(ctx.scene.add.image(x0 + step * i - 16, 48, textureKey(F(sel ? 'ball_selected' : 'ball_gray')), f).setOrigin(0));
  }
  if (cursor !== null && cursor < count) c.add(ctx.scene.add.image(x0 + step * cursor - 8, 80, textureKey(F('arrow'))).setOrigin(0));
};

/** La ficha (Select_OptionSummary / Swap_OptionSummary): la pantalla se oculta mientras está abierta. */
const summary = async (s: Screen, open: () => Promise<number>): Promise<number> => {
  s.root.setVisible(false);
  try {
    return await open();
  } finally {
    s.root.setVisible(true);
  }
};

/** Vuelve a dibujar lo que cambia y recuerda cómo se hace. */
const redraw = (s: Screen, draw: () => void): void => {
  s.last = draw;
  s.dyn.removeAll(true);
  draw();
};

/** DoBattleFactorySelectScreen: elegir tres de los seis en orden; devuelve sus índices. */
export const runFactorySelect = async (ctx: MenuContext, mons: readonly PokemonData[]): Promise<number[]> => {
  const s = await open(ctx, mons);
  const order: number[] = [];
  let cursor = 0;
  let info: string | null = null;
  const prompt = () => tr(order.length === 0 ? 'gText_SelectFirstPkmn' : order.length === 1 ? 'gText_SelectSecondPkmn' : order.length === 2 ? 'gText_SelectThirdPkmn' : 'gText_TheseThreePkmnOkay');
  const base = (withPic: boolean) => {
    textAt(ctx, s.dyn, 2, 17, tr('gText_RentalPkmn2'), TEXT);
    balls(ctx, s, mons.length, 32, 35, (i) => order.includes(i), cursor);
    speciesAndCategory(ctx, s.dyn, mons[cursor], true);
    textAt(ctx, s.dyn, 2, 120 + 5, info ?? prompt(), TEXT);
    if (withPic) monPic(ctx, s.dyn, mons[cursor], 88);
  };
  try {
    for (;;) {
      if (order.length === 3) {
        // Select_ShowChosenMons: los tres en sus marcos y "¿Estos tres?" SÍ / NO.
        let yes = -1;
        yes = await runMenu(ctx, (c) => redraw(s, () => {
          textAt(ctx, s.dyn, 2, 17, tr('gText_RentalPkmn2'), TEXT);
          order.forEach((i, k) => monPic(ctx, s.dyn, mons[i], [16, 88, 160][k] ?? 88));
          textAt(ctx, s.dyn, 2, 125, prompt(), TEXT);
          menu(ctx, s.dyn, [tr('gText_Yes2'), tr('gText_No2')], c, 176, 7);
        }), 2);
        if (yes === 0) return [...order];
        // NO: se deshace la última elección (Select_DeclineChosenMons).
        order.pop();
        continue;
      }
      redraw(s, () => base(false));
      const b = await ctx.input.next(['a', 'left', 'right']);
      info = null;
      if (b === 'left' || b === 'right') {
        cursor = (cursor + (b === 'left' ? mons.length - 1 : 1)) % mons.length;
        ctx.sound('select');
        continue;
      }
      ctx.sound('select');
      const picked = order.indexOf(cursor);
      const labels = [tr('gText_Summary'), tr(picked >= 0 ? 'gText_Deselect' : 'gText_Rent'), tr('gText_Others2')];
      const option = await runMenu(ctx, (c) => redraw(s, () => { base(true); menu(ctx, s.dyn, labels, c, 176, 7); }), 3);
      if (option === 0) {
        cursor = await summary(s, () => runSummary(ctx, mons, cursor));
        continue;
      }
      if (option === 1) {
        if (picked >= 0) order.splice(picked, 1);
        else if (order.some((i) => mons[i]?.speciesId === mons[cursor]?.speciesId)) {
          // Select_AreSpeciesValid: no dos de la misma especie.
          info = tr('gText_CantSelectSamePkmn');
          ctx.sound('error');
        } else order.push(cursor);
      }
    }
  } finally {
    await close(s);
  }
};

/**
 * DoBattleFactorySwapScreen: con los tres del jugador, elegir uno (RESUMEN / CAMBIAR / VOLVER), después uno de los del
 * rival (POKéMON PARA CAMBIAR vuelve a los propios, CANCELAR pregunta si dejarlo) y "¿Aceptar este Pokémon?". Devuelve
 * cuál se da y cuál se toma, o null si no se cambia.
 */
export const runFactorySwap = async (ctx: MenuContext, party: readonly PokemonData[], enemies: readonly PokemonData[]): Promise<{ player: number; enemy: number } | null> => {
  const s = await open(ctx, [...party, ...enemies]);
  let inEnemy = false;
  let cursor = 0;
  let playerMon = 0;
  let info: string | null = null;
  // Las bolas del jugador empiezan con la paleta de elegidas; al volver de las del rival, grises (Swap_Task_SlideCycleBalls).
  let returned = false;
  const list = () => (inEnemy ? enemies : party);
  // Las acciones de abajo (Swap_PrintActionStrings): en la pantalla del rival, "PKMN FOR SWAP" y "CANCEL"; si no, "CANCEL".
  const actions = () => (inEnemy ? [tr('gText_PkmnForSwap'), tr('gText_Cancel3')] : [tr('gText_Cancel3')]);
  // Con un menú abierto (opciones o SÍ / NO), las acciones de abajo se borran (Swap_EraseActionFadeWindow).
  const base = (withPic: boolean, withActions = true) => {
    textAt(ctx, s.dyn, 2, 17, tr('gText_PkmnSwap'), TEXT);
    const n = list().length;
    balls(ctx, s, n, 72, 48, () => inEnemy || !returned, cursor < n ? cursor : null);
    if (cursor < n) speciesAndCategory(ctx, s.dyn, list()[cursor], true);
    textAt(ctx, s.dyn, 2, 125, info ?? tr(inEnemy ? 'gText_SelectPkmnToAccept' : 'gText_SelectPkmnToSwap'), TEXT);
    if (withActions) {
      // Los botones (Swap_InitAllSprites): POKéMON PARA CAMBIAR (caja de 16 + 32 + 32 en 160,120, solo con los del
      // rival) y CANCELAR (16 + 32 en 192,144); el resalte del elegido encima y el texto (fuente pequeña) alineado a la
      // derecha en 70 píxeles desde 168 (Swap_PrintActionStrings2).
      const n = list().length;
      const img = (x: number, y: number, name: string) => s.dyn.add(ctx.scene.add.image(x, y, textureKey(F(name))).setOrigin(0));
      if (inEnemy) {
        img(160, 120, 'action_box_left'); img(176, 120, 'action_box_right'); img(208, 120, 'action_box_right');
        if (cursor === n) { img(160, 120, 'action_highlight_left'); img(176, 120, 'action_highlight_middle'); img(208, 120, 'action_highlight_right'); }
      }
      img(192, 144, 'action_box_left'); img(208, 144, 'action_box_right');
      if (cursor === n + actions().length - 1) { img(192, 144, 'action_highlight_left'); img(208, 144, 'action_highlight_right'); }
      actions().forEach((a, i) => {
        const y = inEnemy ? 120 + i * 24 : 144;
        const t = new GbaText(ctx.scene, 168 + 70 - measureText('small', a), y, a, { colors: MENU_TEXT, font: 'small' });
        s.dyn.add(t);
      });
    }
    if (withPic && cursor < n) monPic(ctx, s.dyn, list()[cursor], 88);
  };
  const yesNo = async (question: string): Promise<boolean> => {
    info = question;
    const r = await runMenu(ctx, (c) => redraw(s, () => { base(false, false); menu(ctx, s.dyn, [tr('gText_Yes3'), tr('gText_No3')], c, 176, 7); }), 2);
    info = null;
    return r === 0;
  };
  try {
    for (;;) {
      redraw(s, () => base(false));
      const n = list().length;
      const total = n + actions().length;
      const b = await ctx.input.next(['a', 'b', 'left', 'right', 'up', 'down']);
      info = null;
      if (b === 'left' || b === 'right' || b === 'up' || b === 'down') {
        cursor = (cursor + (b === 'left' || b === 'up' ? total - 1 : 1)) % total;
        ctx.sound('select');
        continue;
      }
      ctx.sound('select');
      const action = b === 'b' ? actions().length - 1 : cursor - n;
      if (b === 'b' || cursor >= n) {
        if (inEnemy && action === 0) {
          // Swap_ActionPkmnForSwap: vuelta a los propios.
          inEnemy = false;
          returned = true;
          cursor = playerMon;
          continue;
        }
        if (await yesNo(tr('gText_QuitSwapping'))) return null;
        continue;
      }
      const option = await runMenu(ctx, (c) => redraw(s, () => {
        base(true, false);
        menu(ctx, s.dyn, [tr('gText_Summary2'), tr('gText_Swap'), tr('gText_Rechoose')], c, 168, 15);
      }), 3);
      if (option === 0) {
        cursor = await summary(s, () => runSummary(ctx, list(), cursor));
        continue;
      }
      if (option !== 1) continue;
      if (!inEnemy) {
        playerMon = cursor;
        inEnemy = true;
        cursor = 0;
        continue;
      }
      // Swap_AlreadyHasSameSpecies: no puede quedar repetida una especie con los otros dos.
      const taken = enemies[cursor];
      if (party.some((m, i) => i !== playerMon && m.speciesId === taken?.speciesId)) {
        info = tr('gText_SamePkmnInPartyAlready');
        ctx.sound('error');
        continue;
      }
      if (await yesNo(tr('gText_AcceptThisPkmn'))) return { player: playerMon, enemy: cursor };
    }
  } finally {
    await close(s);
  }
};
