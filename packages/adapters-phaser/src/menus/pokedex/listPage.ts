import type Phaser from 'phaser';
import { text as tr, type PokedexEntry, type PokedexListing, type Species } from '@pokejs/core';
import { GbaText } from '../../gba/GbaText';
import { everyFrame } from '../screenFx';
import type { DexFade } from './shared';
import { Layer, runFrames, sine } from '../frameScreen';
import { DEPTH, ROTATION_BOTTOM, ROTATION_TOP, entryAt, frontKey, loadFronts, look, type DexView } from './shared';

export const LIST_IMAGES = [
  ...['hoenn', 'national', 'results'].flatMap((l) => [`list_back_${l}`, `list_front_${l}`, `start_menu_${l}`]),
  'caught_ball', 'scroll_bar', 'scroll_arrow', 'rotating_ball', 'menu_cursor', 'start_button', 'search_text', 'select_button', 'menu_text',
  'seen_text', 'own_text', 'hoenn_text', 'national_text', 'unknown_mon',
  ...Array.from({ length: 10 }, (_, d) => [`hoenn_digit_${d}`, `national_digit_${d}`]).flat(),
];

/** Cómo se sale de la lista: a la ficha (con el sprite ya en su sitio), a la búsqueda, atrás (B) o cerrando la Pokédex. */
export type ListExit = { readonly to: 'info'; readonly sprite: Phaser.GameObjects.Image | null } | { readonly to: 'search' | 'back' | 'close' };

/** sScrollMonIncrements y sScrollTimers: cuanto más se mantiene, más deprisa. */
const INCREMENTS = [4, 8, 16, 32, 32] as const;
const TIMERS = [8, 4, 2, 1, 1] as const;
const ROW = 16;

/** Un sprite de la rueda: su ángulo (0 en el centro, ±32 los vecinos) y su imagen cuando ya está cargada. */
interface WheelMon {
  readonly entry: PokedexEntry;
  angle: number;
  image: Phaser.GameObjects.Image | null;
  shown: boolean;
}

/** La lista (o los resultados de una búsqueda): la rueda de sprites, los nombres, las cuentas y el menú START. */
export const runListPage = async (dex: DexView, listing: PokedexListing, fade: DexFade): Promise<ListExit> => {
  const { ctx, data } = dex;
  const { scene } = ctx;
  const layer = new Layer(scene, 'pokedex', DEPTH.text);
  const se = (id: string): void => ctx.audio?.playSound(id);
  const last = Math.max(0, listing.count - 1);
  dex.selected = Math.min(dex.selected, last);

  layer.image(`list_back_${look(dex)}`, 0, 0, DEPTH.back, 0);
  layer.image(`list_front_${look(dex)}`, 0, 0, DEPTH.front, 0);
  const startMenu = layer.image(`start_menu_${look(dex)}`, 0, 160, DEPTH.menu, 0);
  const cursor = layer.image('menu_cursor', 136, dex.results ? 80 : 96, DEPTH.icons + 1).setVisible(false);
  const arrows = [layer.image('scroll_arrow', 184, 4, DEPTH.icons), layer.image('scroll_arrow', 184, 156, DEPTH.icons).setFlipY(true)] as const;
  const bar = layer.image('scroll_bar', 230, 20, DEPTH.over);
  const balls = [layer.image('rotating_ball', 0, 80, DEPTH.over), layer.image('rotating_ball', 0, 80, DEPTH.over)];
  layer.image('start_button', 16, 120, DEPTH.icons);
  layer.image('menu_text', 48, 120, DEPTH.icons);
  layer.image('select_button', 16, 144, DEPTH.icons);
  layer.image('search_text', 48, 144, DEPTH.icons);
  if (!dex.results) drawCounts(dex, layer);

  // ---- los nombres: cada línea en su sitio de una tira que se desplaza
  const strip = layer.keep(scene.add.container(0, 0).setDepth(DEPTH.text).setScrollFactor(0));
  const rows = new Map<number, Phaser.GameObjects.GameObject[]>();
  const digits = dex.mode === 'national' && Math.max(0, ...listing.entries.map((e) => e.number)) > 999 ? 4 : 3;
  const drawRows = (): void => {
    for (const [i, objects] of rows) {
      if (Math.abs(i - dex.selected) <= 6) continue;
      for (const o of objects) o.destroy();
      rows.delete(i);
    }
    for (let i = dex.selected - 5; i <= dex.selected + 5; i++) {
      const e = entryAt(listing, i);
      if (!e || rows.has(i)) continue;
      const y = i * ROW;
      const style = { font: 'narrow', colors: data.listText } as const;
      const line: Phaser.GameObjects.GameObject[] = [
        new GbaText(scene, 18 * 8, y + 1, `{NO}${String(e.number).padStart(digits, '0')}`, style),
        new GbaText(scene, 22 * 8, y + 1, e.seen && e.species ? e.species.name : tr('pokedex.sText_TenDashes'), style),
      ];
      if (e.owned) line.push(scene.add.image(17 * 8, y, 'pokedex:caught_ball').setOrigin(0));
      strip.add(line);
      rows.set(i, line);
    }
  };
  /** La fila elegida es la sexta y la tira empieza 8 píxeles por encima (initialVOffset). */
  const placeStrip = (offset = 0): void => void strip.setY(5 * ROW - 8 - dex.selected * ROW + offset);

  // ---- la rueda de sprites
  let wheel: WheelMon[] = [];
  let pending: Promise<void> | null = null;
  const fetchFronts = (): void => {
    if (pending) return;
    const missing = [...new Set(wheel.filter((m) => !m.image && m.entry.seen).map((m) => m.entry.species))].filter((s): s is Species => !!s && !scene.textures.exists(frontKey(s)));
    if (missing.length === 0) return;
    pending = loadFronts(ctx, missing).then(() => {
      pending = null;
      fetchFronts();
    });
  };
  const addMon = (index: number, angle: number): void => {
    const entry = entryAt(listing, index);
    if (entry) wheel.push({ entry, angle, image: null, shown: false });
  };
  const resetWheel = (): void => {
    for (const m of wheel) m.image?.destroy();
    wheel = [];
    for (const d of [-1, 0, 1]) addMon(dex.selected + d, d * 32);
    fetchFronts();
    drawRows();
    placeStrip();
  };
  /** SpriteCB_PokedexListMonSprite: gira como si estuvieran pegados a un cilindro. */
  const placeWheel = (): void => {
    wheel = wheel.filter((m) => {
      const visible = m.angle > -64 && m.angle < 64;
      if (!visible && m.shown) {
        m.image?.destroy();
        return false;
      }
      m.shown ||= visible;
      const key = m.entry.seen && m.entry.species ? frontKey(m.entry.species) : 'pokedex:unknown_mon';
      if (!m.image && scene.textures.exists(key)) m.image = layer.keep(scene.add.image(0x60, 0x50, key, m.entry.seen ? 0 : undefined).setDepth(DEPTH.mons).setScrollFactor(0));
      m.image?.setVisible(visible).setY(0x50 + Math.trunc((sine(m.angle) * 76) / 256)).setScale(1, Math.max(0.01, sine(m.angle + 64) / 256));
      return true;
    });
  };
  const decorate = (frame: number, menuOpen: boolean): void => {
    placeWheel();
    bar.setY(20 + (last > 0 ? Math.floor((dex.selected * 120) / last) : 0));
    const wave = Math.trunc(sine(frame * 8) / 64);
    arrows[0].setVisible(!menuOpen && dex.selected > 0).setY(4 - wave);
    arrows[1].setVisible(!menuOpen && dex.selected < last).setY(156 + wave);
    balls.forEach((ball, i) => {
      const angle = dex.rotation + i * 128;
      ball.setRotation((angle * Math.PI) / 128).setPosition(Math.trunc((sine(angle + 128) * 40) / 256), 80 + Math.trunc((sine(angle + 64) * 40) / 256));
    });
  };

  resetWheel();
  await pending;
  decorate(0, false);

  let speed = 0;
  let scroll: { direction: 1 | -1; timer: number; readonly total: number; readonly increment: number } | null = null;
  let menu: { y: number; state: 'opening' | 'open' | 'closing'; option: number; frames: number } | null = null;
  const menuHeight = dex.results ? 96 : 80;
  const jump = (to: number, rotation: number): void => {
    dex.selected = to;
    dex.rotation = rotation;
    resetWheel();
  };
  /** UpdateDexListScroll */
  const advance = (): void => {
    if (!scroll) return;
    if (scroll.timer === 0) {
      scroll = null;
      placeStrip();
      return;
    }
    scroll.timer--;
    for (const m of wheel) m.angle -= scroll.direction * scroll.increment;
    const step = Math.floor((ROW * (scroll.total - scroll.timer)) / scroll.total);
    placeStrip(scroll.direction * (ROW - step));
    dex.rotation += (scroll.direction * scroll.increment) / 2;
  };
  const move = (direction: 1 | -1): void => {
    dex.selected += direction;
    addMon(dex.selected + direction, direction * 64);
    fetchFronts();
    drawRows();
    se('se_dex_scroll');
    const total = TIMERS[Math.floor(speed / 4)] ?? 1;
    scroll = { direction, timer: total, total, increment: INCREMENTS[Math.floor(speed / 4)] ?? 32 };
    advance();
    if (speed < 12) speed++;
  };

  const entering = fade.in();
  let ready = false;
  void entering.then(() => (ready = true));
  const exit = await runFrames<ListExit['to']>(ctx, (b, frame) => {
    const result = ((): ListExit['to'] | undefined => {
      if (!ready) return b.flush(), undefined;
      if (menu) {
        if (menu.state !== 'open') {
          menu.y += menu.state === 'opening' ? 8 : -8;
          startMenu.setY(160 - menu.y);
          if (menu.y === menuHeight) menu.state = 'open';
          else if (menu.y === 0) menu = null;
          return undefined;
        }
        let close = b.new('start', 'b');
        if (b.new('a')) {
          close = true;
          if (menu.option === 1) jump(0, ROTATION_TOP);
          else if (menu.option === 2) jump(last, listing.count * 16 + ROTATION_BOTTOM);
          else if (menu.option >= 3) {
            se('se_pc_off');
            return dex.results && menu.option === 3 ? 'back' : 'close';
          }
        }
        if (close) {
          se('se_select');
          menu.state = 'closing';
          cursor.setVisible(false);
          return undefined;
        }
        const step = b.repeat('up') ? -1 : b.repeat('down') ? 1 : 0;
        const to = menu.option + step;
        if (step && to >= 0 && to <= (dex.results ? 4 : 3)) {
          menu.option = to;
          se('se_select');
        }
        cursor.setVisible(true).setPosition(136 + Math.trunc(sine(menu.frames++ * 8) / 64), (dex.results ? 80 : 96) + menu.option * 16);
        return undefined;
      }
      if (scroll) return advance(), undefined;
      if (b.new('a') && entryAt(listing, dex.selected)?.seen) return se('se_pin'), 'info';
      if (b.new('start')) {
        menu = { y: 0, state: 'opening', option: 0, frames: 0 };
        return se('se_select'), undefined;
      }
      if (b.new('select')) return se('se_pc_login'), 'search';
      if (b.new('b')) return se('se_pc_off'), dex.results ? 'back' : 'close';
      if (b.held('up') && dex.selected > 0) move(-1);
      else if (b.held('down') && dex.selected < last) move(1);
      else {
        const to = b.new('left') ? Math.max(0, dex.selected - 7) : b.new('right') ? Math.min(last, dex.selected + 7) : dex.selected;
        if (to !== dex.selected) {
          jump(to, dex.rotation + 16 * (to - dex.selected));
          se('se_dex_page');
        }
        speed = 0;
      }
      return undefined;
    })();
    decorate(frame, menu !== null);
    return result;
  });

  if (exit !== 'info') {
    await fade.out();
    layer.destroy();
    return { to: exit };
  }
  // SpriteCB_MoveMonForInfoScreen: el elegido va a su sitio en la ficha de píxel en píxel, sin apagarse.
  await pending;
  placeWheel();
  const chosen = wheel.find((m) => m.angle === 0)?.image ?? null;
  const species = entryAt(listing, dex.selected)?.species;
  const sprite = chosen && species ? scene.add.image(chosen.x, chosen.y, frontKey(species), 0).setDepth(DEPTH.kept).setScrollFactor(0) : null;
  chosen?.setVisible(false);
  const dark = fade.out();
  if (sprite) {
    await everyFrame(scene, () => {
      sprite.x += Math.sign(48 - sprite.x);
      sprite.y += Math.sign(56 - sprite.y);
      return sprite.x === 48 && sprite.y === 56;
    }).done;
  }
  await dark;
  layer.destroy();
  return { to: 'info', sprite };
};

/** CreateInterfaceSprites: vistos y capturados; con la nacional, los de la región y los de todas, sin ceros a la izquierda. */
const drawCounts = (dex: DexView, layer: Layer): void => {
  const { regional, national } = dex.summary;
  const number = (kind: 'hoenn' | 'national', value: number, right: number, step: number, y: number): void => {
    [...String(value)].reverse().forEach((d, i) => layer.image(`${kind}_digit_${d}`, right - i * step, y, DEPTH.icons));
  };
  layer.image('seen_text', 32, 40, DEPTH.icons);
  if (!dex.national) {
    layer.image('own_text', 32, 72, DEPTH.icons);
    number('hoenn', regional.seen, 40, 8, 48);
    number('hoenn', regional.caught, 40, 8, 80);
    return;
  }
  layer.image('own_text', 32, 76, DEPTH.icons);
  const right = national.seen > 999 ? 57 : 56;
  ([['seen', 45], ['caught', 81]] as const).forEach(([key, y]) => {
    layer.image('hoenn_text', 17, y, DEPTH.icons);
    layer.image('national_text', 17, y + 10, DEPTH.icons);
    number('national', regional[key], right, 7, y);
    number('national', national[key], right, 7, y + 10);
  });
};
