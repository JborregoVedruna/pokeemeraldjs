import type Phaser from 'phaser';
import { text as tr, type ConditionStat } from '@pokejs/core';
import { GbaText } from '../../gba/GbaText';
import { Layer, runFrames, sine } from '../frameScreen';
import { everyFrame } from '../screenFx';
import { DEPTH, slide, type HelpBar, type PokenavShell } from './shell';

const OPTIONS = ['region_map', 'condition', 'match_call', 'ribbons', 'switch_off', 'party', 'search', 'cool', 'beauty', 'cute', 'smart', 'tough', 'cancel'] as const;
type OptionImage = (typeof OPTIONS)[number];
export const MENU_IMAGES = ['message', 'device', 'dots_blue', 'dots_purple', 'blue_light', ...OPTIONS.map((o) => `option_${o}`)];

type MenuKind = 'main' | 'condition' | 'search';

/** A qué pantalla se va desde el menú (POKENAV_MENU_FUNC_OPEN_FEATURE). */
export type Feature =
  | { readonly to: 'map' | 'match_call' | 'ribbons' | 'party' }
  | { readonly to: 'search'; readonly stat: ConditionStat }
  | { readonly to: 'exit' };

export interface MenuStart {
  readonly menu: MenuKind;
  readonly cursor: number;
}

export interface MenuState {
  /** Con las flags del MATCH CALL y de las cintas aparecen sus opciones. */
  readonly matchCall: boolean;
  readonly ribbons: boolean;
  readonly anyRibbon: boolean;
  /** Alguien de esta zona quiere revancha: la luz azul parpadea. */
  readonly rematchNearby: boolean;
  readonly mapZoomed: boolean;
  /** El tutorial del Sr. Peñas: `call`, solo deja entrar en MATCH CALL; `exit`, ahí o salir. */
  readonly tutorial: 'call' | 'exit' | null;
}

interface Item {
  readonly image: OptionImage;
  /** Clave de su descripción. */
  readonly page: string;
}
const STATS: readonly ConditionStat[] = ['cool', 'beauty', 'cute', 'smart', 'tough'];

/** sMenuItems y sPokenavMenuOptionLabelGfx: las opciones de cada menú, dónde empiezan y cuánto hay entre ellas. */
const menuOf = (menu: MenuKind, state: MenuState): { readonly items: readonly Item[]; readonly top: number; readonly gap: number } => {
  if (menu === 'condition') return { items: [{ image: 'party', page: 'condition_party' }, { image: 'search', page: 'condition_search' }, { image: 'cancel', page: 'condition_cancel' }], top: 56, gap: 20 };
  if (menu === 'search') return { items: [...STATS.map((s) => ({ image: s, page: `condition_search_${s}` })), { image: 'cancel', page: 'condition_search_cancel' }], top: 40, gap: 16 };
  return {
    items: [
      { image: 'region_map', page: 'map' },
      { image: 'condition', page: 'condition' },
      ...(state.matchCall ? [{ image: 'match_call', page: 'match_call' } as const] : []),
      ...(state.matchCall && state.ribbons ? [{ image: 'ribbons', page: 'ribbons' } as const] : []),
      { image: 'switch_off', page: 'switch_off' },
    ],
    top: 42, gap: 20,
  };
};

const X = { normal: 140, chosen: 130, out: 256 } as const;

/** Una opción: cuatro trozos de 32×16 y encima los mismos en blanco, que brillan en la elegida. */
class Option {
  private readonly pieces: Phaser.GameObjects.Image[];
  private readonly glow: Phaser.GameObjects.Image[];
  constructor(layer: Layer, name: OptionImage, private readonly y: number) {
    const key = `pokenav:option_${name}`;
    const texture = layer.scene.textures.get(key);
    for (let i = 0; i < 4; i++) if (!texture.has(`p${i}`)) texture.add(`p${i}`, 0, i * 32, 0, 32, 16);
    const make = (): Phaser.GameObjects.Image[] => Array.from({ length: 4 }, (_, i) => layer.keep(layer.scene.add.image(0, y, key, `p${i}`).setDepth(DEPTH.sprites).setScrollFactor(0).setVisible(false)));
    this.pieces = make();
    this.glow = make().map((g) => g.setTintFill(0xffffff).setAlpha(0));
  }
  /** La coloca a esa distancia del borde. */
  place(x: number): void {
    [this.pieces, this.glow].forEach((set) => set.forEach((p, i) => p.setPosition(x + i * 32, this.y).setVisible(true)));
  }
  /** Lo que brilla, de 0 a 1. */
  shine(level: number): void {
    this.glow.forEach((g) => g.setAlpha(level));
  }
  /** La mueve de un sitio a otro. */
  move(scene: Phaser.Scene, from: number, to: number, frames: number): Promise<void> {
    return slide(scene, from, to, frames, (x) => this.place(x));
  }
  /** StartOptionZoom: espera 8 fotogramas y crece hasta el doble mientras se desvanece. */
  zoom(scene: Phaser.Scene): Promise<void> {
    this.shine(0);
    const xs = this.pieces.map((p) => p.x);
    return everyFrame(scene, (f) => {
      const k = f - 8;
      if (k < 1) return false;
      this.pieces.forEach((p, i) => p.setX((xs[i] ?? 0) + (i * 2 - 3) * k).setScale((256 + 16 * k) / 256).setAlpha(Math.max(0, 16 - 3 * Math.ceil(k / 2)) / 16));
      if (k < 18) return false;
      this.pieces.forEach((p) => p.setVisible(false));
      return true;
    }).done;
  }
}

/** El menú del POKéNAV y los de CONDICIÓN (pokenav_menu_handler.c): devuelve lo elegido con la pantalla ya apagada. */
export const runMenu = async (shell: PokenavShell, state: MenuState, start: MenuStart, first: boolean): Promise<Feature> => {
  const { ctx } = shell;
  const { scene } = ctx;
  const layer = new Layer(scene, 'pokenav', DEPTH.text);
  const se = (id: string): void => ctx.audio?.playSound(id);
  let { menu, cursor } = start;

  const blue = layer.keep(scene.add.tileSprite(0, 0, 240, 160, 'pokenav:dots_blue').setOrigin(0).setScrollFactor(0).setDepth(DEPTH.back));
  const purple = layer.keep(scene.add.tileSprite(0, 0, 240, 160, 'pokenav:dots_purple').setOrigin(0).setScrollFactor(0).setDepth(DEPTH.back)).setAlpha(menu === 'main' ? 0 : 1);
  layer.image('device', 0, 0, DEPTH.device, 0);
  layer.image('message', 0, 0, DEPTH.window, 0);
  const light = layer.image('blue_light', 16, 96, DEPTH.sprites).setVisible(false);
  const page = layer.keep(new GbaText(scene, 0, 137, '', { colors: shell.data.message }).setDepth(DEPTH.text).setScrollFactor(0));
  const describe = (key: string): void => {
    page.setText(tr(`pokenav.page.${key}`));
    page.setX(24 + Math.floor((192 - page.width) / 2));
  };

  let items = menuOf(menu, state).items;
  let options: Option[] = [];
  let optionLayer = new Layer(scene, 'pokenav', DEPTH.text);
  const build = (): void => {
    optionLayer.destroy();
    optionLayer = new Layer(scene, 'pokenav', DEPTH.text);
    const m = menuOf(menu, state);
    items = m.items;
    options = items.map((item, i) => new Option(optionLayer, item.image, m.top + m.gap * i));
    describe(items[cursor]?.page ?? '');
  };
  const enter = (): Promise<unknown> => Promise.all(options.map((o, i) => o.move(scene, X.out, i === cursor ? X.chosen : X.normal, 12)));
  const leave = (): Promise<unknown> => Promise.all(options.map((o, i) => (i === cursor ? o.zoom(scene) : o.move(scene, X.normal, X.out, 8))));

  // Lo que se mueve siempre: los puntos, el brillo de la elegida y la luz azul.
  let busy = true;
  let shine = 0;
  const alive = everyFrame(scene, (f) => {
    blue.tilePositionX = purple.tilePositionX = Math.floor(f / 2) % 256;
    shine = (shine + 3) & 0x7f;
    options.forEach((o, i) => o.shine(!busy && i === cursor ? (sine(shine) >> 5) / 16 : 0));
    if (state.rematchNearby) light.setVisible(Math.floor(f / 9) % 2 === 0);
  });

  const recolor = (to: number): Promise<void> => {
    const from = purple.alpha;
    return everyFrame(scene, (f) => {
      purple.setAlpha(from + ((to - from) * (f + 1)) / 12);
      return f >= 11;
    }).done;
  };
  const showHeaders = async (): Promise<void> => {
    await Promise.all([shell.showMain(menu === 'main' ? 'main_menu' : 'condition'), ...(menu === 'search' ? [shell.showSub('search')] : [])]);
  };
  const hideHeaders = async (): Promise<void> => {
    await Promise.all([shell.hideMain(menu === 'main' ? 'main_menu' : 'condition'), ...(menu === 'search' ? [shell.hideSub()] : [])]);
  };
  /** De un menú a otro: el elegido crece, los demás se van y entran los nuevos. */
  const change = async (to: MenuKind, at: number): Promise<void> => {
    busy = true;
    const from = menu;
    await Promise.all([leave(), ...(from === 'search' ? [shell.hideSub()] : to === 'search' ? [] : [shell.hideMain(from === 'main' ? 'main_menu' : 'condition')])]);
    menu = to;
    cursor = at;
    build();
    await Promise.all([
      enter(),
      ...(to === 'search' ? [shell.showSub('search')] : from === 'search' ? [] : [shell.showMain(to === 'main' ? 'main_menu' : 'condition'), recolor(to === 'main' ? 0 : 1)]),
    ]);
    busy = false;
  };

  build();
  if (first) se('se_pokenav_on');
  await shell.fade('in', { all: first });
  await Promise.all([enter(), showHeaders()]);
  busy = false;

  /** Mueve el cursor: la nueva sale un poco y la de antes vuelve. */
  const moveTo = (to: number): void => {
    if (to === cursor) return;
    void options[cursor]?.move(scene, X.chosen, X.normal, 4);
    void options[to]?.move(scene, X.normal, X.chosen, 4);
    cursor = to;
    describe(items[to]?.page ?? '');
    se('se_select');
  };

  let feature: Feature | null = null;
  let noRibbons = false;
  while (!feature) {
    const button = await runFrames(ctx, (b) => (['a', 'b', 'up', 'down'] as const).find((k) => b.new(k)));
    if (button === 'up' || button === 'down') {
      noRibbons = false;
      moveTo((cursor + (button === 'up' ? items.length - 1 : 1)) % items.length);
      continue;
    }
    const item = items[cursor]?.image;
    const last = items.length - 1;
    if (menu === 'main') {
      if (noRibbons) {
        // HandleCantOpenRibbonsInput: vuelve la descripción.
        noRibbons = false;
        se('se_select');
        describe(items[cursor]?.page ?? '');
        continue;
      }
      if (state.tutorial === 'call' && !(button === 'a' && item === 'match_call')) {
        se('se_failure');
        continue;
      }
      if (button === 'b' || item === 'switch_off') feature = { to: 'exit' };
      else if (state.tutorial === 'exit' && item !== 'match_call') se('se_failure');
      else if (item === 'region_map') feature = { to: 'map' };
      else if (item === 'match_call') feature = { to: 'match_call' };
      else if (item === 'condition') {
        se('se_select');
        await change('condition', 0);
      } else if (state.anyRibbon) feature = { to: 'ribbons' };
      else {
        se('se_failure');
        describe('no_ribbon_winners');
        noRibbons = true;
      }
      continue;
    }
    const parent = menu === 'search' ? 'condition' : 'main';
    if (button === 'b') {
      // El cursor va antes a CANCELAR.
      if (cursor !== last) {
        moveTo(last);
        await everyFrame(scene, (f) => f >= 5).done;
      } else se('se_select');
      await change(parent, 1);
    } else if (item === 'cancel') {
      se('se_select');
      await change(parent, 1);
    } else if (item === 'party') feature = { to: 'party' };
    else if (item === 'search') {
      se('se_select');
      await change('search', 0);
    } else feature = { to: 'search', stat: STATS[cursor] ?? 'cool' };
  }

  busy = true;
  if (feature.to === 'exit') {
    se('se_pokenav_off');
    await shell.fade('out', { all: true, frames: 16 });
  } else {
    const help: Record<Exclude<Feature['to'], 'exit'>, HelpBar> = { map: state.mapZoomed ? 'map_zoomed_in' : 'map_zoomed_out', match_call: 'mc_trainer_list', ribbons: 'ribbons_mon_list', party: 'none', search: 'condition_mon_list' };
    shell.setHelp(help[feature.to]);
    se('se_select');
    const sliding = shell.slideHeader('up');
    await Promise.all([leave(), hideHeaders()]);
    await shell.fade('out');
    await sliding;
  }
  alive.stop();
  optionLayer.destroy();
  layer.destroy();
  return feature;
};
