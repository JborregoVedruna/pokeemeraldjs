import { everyFrame } from './screenFx';
import Phaser from 'phaser';
import { errorText, fieldMovesOf, isMailItem, text as tr, type PokemonData, pokerusShown } from '@pokejs/core';
import { GLYPH_BASE } from '../gba/GbaFonts';
import { GbaText, TEXT_COLORS, type TextColors } from '../gba/GbaText';
import { GbaWindow, type WindowRect } from '../gba/GbaWindow';
import { chooseItemToGive } from './BagScreen';
import { giveTo } from './itemFlows';
import { runGbaMenu } from './GbaMenu';
import { runSummary, summaryExtrasFor } from './SummaryScreen';
import { mailMenu } from './mailFlows';
import { MENU_DEPTH, cryIfTransformed, destroyAll, lookSpecies, monName, textureKey, type MenuContext } from './ui';

/** Lo que exporta el pipeline en data/party_menu.json (colores de las cajas). */
interface PartyMenuData {
  readonly text: { readonly fg: number; readonly shadow: number };
  readonly hpEmpty: readonly [number, number];
  readonly hpBar: Readonly<Record<'green' | 'yellow' | 'red', readonly [number, number]>>;
  readonly gender: Readonly<Record<'male' | 'female', readonly [number, number]>>;
}

const DATA_KEY = 'party_menu:data';
/** La clave de un dibujo del menú del equipo. */
const IMG = (name: string): string => `party_menu:${name}`;
const IMAGES = [
  'bg', 'cancel_selected', 'slot_wide_empty', 'hold_icons', 'status_icons', 'confirm', 'confirm_selected', 'cancel_multi', 'cancel_multi_selected',
  ...['slot_main', 'slot_main_no_hp', 'slot_wide', 'slot_wide_no_hp'].flatMap((s) =>
    ['normal', 'selected', 'fainted', 'fainted_selected', 'switching', 'switching_selected', 'partner'].map((st) => `${s}_${st}`),
  ),
];

/** La ventana de los avisos (WIN_MSG). */
const MESSAGE_WINDOW: WindowRect = { left: 1, top: 15, width: 28, height: 4 };

/** sSinglePartyMenuWindowTemplate: la caja grande (1,3) y las cinco anchas (12, 1+3k). */
const SLOT_WINDOWS: readonly WindowRect[] = [
  { left: 1, top: 3, width: 10, height: 7 },
  ...[1, 4, 7, 10, 13].map((top) => ({ left: 12, top, width: 18, height: 3 })),
];

/** sDoublePartyMenuWindowTemplate: las dos cajas grandes (1,1 y 1,8) y las cuatro anchas (12, 1+4k). */
const SLOT_WINDOWS_DOUBLE: readonly WindowRect[] = [
  { left: 1, top: 1, width: 10, height: 7 },
  { left: 1, top: 8, width: 10, height: 7 },
  ...[1, 5, 9, 13].map((top) => ({ left: 12, top, width: 18, height: 3 })),
];

/** sShowcaseMultiPartyMenuWindowTemplate: los tres del jugador arriba y los tres del compañero abajo. */
const SLOT_WINDOWS_SHOWCASE: readonly WindowRect[] = [2, 11].flatMap((top) => [
  { left: 1, top, width: 10, height: 7 }, { left: 12, top: top + 1, width: 18, height: 3 }, { left: 12, top: top + 4, width: 18, height: 3 },
]);

/** sPartyBoxInfoRects: posiciones (dentro de la caja) del nombre, nivel, género, PS, PS máx. y barra. */
const INFO = {
  left: { name: [24, 11], level: [32, 20], gender: [64, 20], hp: [38, 37], maxHp: [53, 37], bar: [24, 35, 48], desc: [12, 34] },
  right: { name: [22, 3], level: [30, 12], gender: [62, 12], hp: [102, 12], maxHp: [117, 12], bar: [88, 10, 48], desc: [77, 4] },
} as const;

/** sPartyMenuSpriteCoords (PARTY_LAYOUT_SINGLE): icono, objeto, estado y Poké Ball de cada caja (centros). */
const SPRITES: readonly (readonly number[])[] = [
  [16, 40, 20, 50, 50, 52, 16, 34],
  [104, 18, 108, 28, 136, 27, 102, 25],
  [104, 42, 108, 52, 136, 51, 102, 49],
  [104, 66, 108, 76, 136, 75, 102, 73],
  [104, 90, 108, 100, 136, 99, 102, 97],
  [104, 114, 108, 124, 136, 123, 102, 121],
];

/** sPartyMenuSpriteCoords[PARTY_LAYOUT_DOUBLE]. */
const SPRITES_DOUBLE: readonly (readonly number[])[] = [
  [16, 24, 20, 34, 50, 36, 16, 18],
  [16, 80, 20, 90, 50, 92, 16, 74],
  [104, 18, 108, 28, 136, 27, 102, 25],
  [104, 50, 108, 60, 136, 59, 102, 57],
  [104, 82, 108, 92, 136, 91, 102, 89],
  [104, 114, 108, 124, 136, 123, 102, 121],
];

/** sPartyMenuSpriteCoords[PARTY_LAYOUT_MULTI_SHOWCASE]. */
const SPRITES_SHOWCASE: readonly (readonly number[])[] = [
  [16, 32, 20, 42, 50, 44, 16, 26],
  [104, 34, 106, 44, 136, 43, 102, 41],
  [104, 58, 106, 68, 136, 67, 102, 65],
  [16, 104, 20, 114, 50, 116, 16, 98],
  [104, 106, 106, 116, 136, 115, 102, 113],
  [104, 130, 106, 140, 136, 139, 102, 137],
];

/** sMonIconAnims según la barra de PS (UpdateHPBar -> SetPartyHPBarSprite): fotogramas por imagen del icono. */
const iconFrameDuration = (p: PokemonData): number => {
  if (p.isEgg) return 6;
  if (p.currentHp <= 0) return 0;
  const ratio = p.currentHp / Math.max(1, p.stats.hp);
  if (p.currentHp >= p.stats.hp) return 6;
  if (ratio > 0.5) return 8;
  if (ratio > 0.2) return 14;
  return 22;
};

const STATUS_FRAME: Readonly<Record<string, number>> = { poison: 0, toxic: 0, paralysis: 1, sleep: 2, freeze: 3, burn: 4, pokerus: 5, fainted: 6, frostbite: 7 };

/** Carga los gráficos del equipo y los iconos (2 fotogramas de 32×32) de los Pokémon. */
export const loadIcons = async (ctx: MenuContext, party: readonly PokemonData[]): Promise<void> => {
  const { scene } = ctx;
  await ctx.load(() => {
    if (!scene.cache.json.exists(DATA_KEY)) scene.load.json(DATA_KEY, ctx.asset('../data/party_menu.json'));
    for (const name of IMAGES) if (!scene.textures.exists(IMG(name))) scene.load.image(IMG(name), ctx.asset(`party_menu/${name}.png`));
    if (!scene.textures.exists(IMG('pokeball'))) scene.load.spritesheet(IMG('pokeball'), ctx.asset('party_menu/pokeball.png'), { frameWidth: 32, frameHeight: 32 });
    if (!scene.textures.exists(IMG('pokeball_small'))) scene.load.spritesheet(IMG('pokeball_small'), ctx.asset('party_menu/pokeball_small.png'), { frameWidth: 16, frameHeight: 16 });
    for (const p of party) {
      const path = lookSpecies(ctx.catalog, p)?.sprites.icon;
      if (path && !scene.textures.exists(textureKey(path))) scene.load.spritesheet(textureKey(path), ctx.asset(path), { frameWidth: 32, frameHeight: 32 });
    }
  });
  for (const [key, h, frames] of [['hold_icons', 8, 2], ['status_icons', 8, 8]] as const) {
    const texture = scene.textures.get(IMG(key));
    for (let i = 0; i < frames; i++) if (!texture.has(`f${i}`)) texture.add(`f${i}`, 0, 0, i * h, key === 'hold_icons' ? 8 : 32, h);
  }
};

/** Número alineado a la derecha como ConvertIntToDecimalStringN(STR_CONV_MODE_RIGHT_ALIGN): rellena con el hueco 0x77. */
const rightAlign = (n: number, digits: number): string => String(n).padStart(digits, String.fromCodePoint(GLYPH_BASE + 0x77));

type BoxState = 'partner' | 'normal' | 'selected' | 'fainted' | 'fainted_selected' | 'switching' | 'switching_selected';

/**
 * Pantalla del equipo (party_menu.c, PARTY_LAYOUT_SINGLE): el fondo, la caja grande del primero y las cinco
 * anchas, cada una con el icono, la Poké Ball, el nombre, el nivel o el estado, el género, la barra y los PS;
 * el botón SALIR y la ventana de mensajes.
 */
export class PartyView {
  private objects: { destroy(): void }[] = [];
  private icons: { sprite: Phaser.GameObjects.Sprite; slot: number; duration: number }[] = [];
  private balls: Phaser.GameObjects.Sprite[] = [];
  private boxes: (Phaser.GameObjects.Image | null)[] = [];
  private cancel: Phaser.GameObjects.Image | null = null;
  private cancelBall: Phaser.GameObjects.Sprite | null = null;
  private message: { destroy(): void }[] = [];
  private timer: Phaser.Time.TimerEvent | null = null;
  private frameCounter = 0;
  private selected = 0;
  private swapping: number | null = null;
  private party: readonly (PokemonData | null)[] = [];
  /** Ranuras con descripción (CAPAZ, PRIMERO…): sin el marco de PS (blitFunc con hideHP). */
  private hideHp: readonly boolean[] = [];
  private leaveHelp: (() => void) | null = null;

  /** PARTY_LAYOUT_SINGLE (una caja grande) o PARTY_LAYOUT_DOUBLE (dos, en los combates dobles). */
  /** Botones CONFIRMAR (6) y CANCELAR (7) de PARTY_MENU_TYPE_CHOOSE_HALF, en vez de SALIR. */
  private confirmButtons: { confirm: Phaser.GameObjects.Image; cancel: Phaser.GameObjects.Image; balls: Phaser.GameObjects.Sprite[] } | null = null;

  constructor(private readonly ctx: MenuContext, private readonly layout: 'single' | 'double' | 'showcase' = 'single', private readonly chooseHalf = false) {}

  /** ¿La caja de ese hueco es de las grandes de la izquierda? */
  private isMain(slot: number): boolean {
    return slot === 0 || (this.layout === 'double' && slot === 1) || (this.layout === 'showcase' && slot === 3);
  }

  /** Dónde va el recuadro de cada uno, según la disposición. */
  private get windows(): readonly WindowRect[] {
    return this.layout === 'double' ? SLOT_WINDOWS_DOUBLE : this.layout === 'showcase' ? SLOT_WINDOWS_SHOWCASE : SLOT_WINDOWS;
  }

  /** Dónde va el icono de cada uno, según la disposición. */
  private get coords(): readonly (readonly number[])[] {
    return this.layout === 'double' ? SPRITES_DOUBLE : this.layout === 'showcase' ? SPRITES_SHOWCASE : SPRITES;
  }

  /** Los colores del menú; `null` si no se han cargado. */
  private get data(): PartyMenuData | null {
    return (this.ctx.scene.cache.json.get(DATA_KEY) as PartyMenuData | undefined) ?? null;
  }

  /** Los huecos pueden estar vacíos (`null`). */
  draw(party: readonly (PokemonData | null)[], tags: readonly ({ label: string; ok: boolean } | null)[] = []): void {
    const { scene, catalog } = this.ctx;
    this.clear();
    this.leaveHelp = this.ctx.help('party');
    // DisplayPartyMenuMessage: los avisos salen en una ventana como las demás.
    this.ctx.dialog.setSkin({ window: MESSAGE_WINDOW });
    this.party = party;
    this.hideHp = party.map((_, i) => !!tags[i]);
    const o = this.objects;
    const depth = MENU_DEPTH;
    o.push(scene.add.image(0, 0, IMG('bg')).setOrigin(0).setDepth(depth).setScrollFactor(0));
    const colors: TextColors = this.data ? { fg: this.data.text.fg, shadow: this.data.text.shadow } : TEXT_COLORS.white;
    const put = (x: number, y: number, value: string, c: TextColors = colors, font: 'small' | 'normal' = 'small'): GbaText => {
      const t = new GbaText(scene, x, y, value, { font, colors: c }).setDepth(depth + 3).setScrollFactor(0);
      o.push(t);
      return t;
    };
    this.sliding = [];
    this.slid = this.layout === 'showcase' ? 248 : 0;
    const enters = <T extends { x: number }>(slot: number, image: T): T => {
      if (this.slid > 0 && slot > 2) {
        this.sliding.push({ x: image.x, image });
        image.x += this.slid;
      }
      return image;
    };
    for (let i = 0; i < 6; i++) {
      const win = this.windows[i];
      const coords = this.coords[i];
      if (!win || !coords) continue;
      const x0 = win.left * 8;
      const y0 = win.top * 8;
      const p = party[i];
      if (!p) {
        const empty = this.isMain(i) ? null : scene.add.image(x0, y0, IMG('slot_wide_empty')).setOrigin(0).setDepth(depth + 1).setScrollFactor(0);
        if (empty) o.push(empty);
        this.boxes.push(empty);
        continue;
      }
      const egg = !!p.isEgg;
      const tag = tags[i] ?? null;
      const box = scene.add.image(x0, y0, IMG(this.boxKey(i, this.layout === 'showcase' && i > 2 ? 'partner' : 'normal'))).setOrigin(0).setDepth(depth + 1).setScrollFactor(0);
      this.boxes.push(box);
      o.push(box);
      const info = this.isMain(i) ? INFO.left : INFO.right;
      put(x0 + info.name[0], y0 + info.name[1], monName(catalog, p));
      if (tag) put(x0 + info.desc[0], y0 + info.desc[1], tag.label, colors, 'normal');
      if (!egg) {
        const ailment = p.currentHp <= 0 ? 'fainted' : p.status.kind !== 'none' ? p.status.kind : pokerusShown(p, catalog) === 'active' ? 'pokerus' : null;
        if (ailment && STATUS_FRAME[ailment] !== undefined) {
          o.push(enters(i, scene.add.image(coords[4] ?? 0, coords[5] ?? 0, IMG('status_icons'), `f${STATUS_FRAME[ailment]}`).setDepth(depth + 4).setScrollFactor(0)));
        } else put(x0 + info.level[0], y0 + info.level[1], `{LV}${p.level}`);
        if (p.gender === 'male' || p.gender === 'female') {
          // Nidoran♂/♀ con su nombre de especie ya lo llevan en el nombre.
          const species = catalog.species.get(p.speciesId);
          const nidoran = /^nidoran/.test(String(p.speciesId)) && !p.nickname;
          const g = this.data?.gender[p.gender];
          if (!nidoran && species) put(x0 + info.gender[0], y0 + info.gender[1], p.gender === 'male' ? '♂' : '♀', g ? { fg: g[0], shadow: g[1] } : colors);
        }
        if (!tag) {
          const four = p.stats.hp >= 1000;
          put(x0 + info.hp[0], y0 + info.hp[1], `${rightAlign(p.currentHp, four ? 4 : 3)}/`);
          put(x0 + info.maxHp[0], y0 + info.maxHp[1], `/${rightAlign(p.stats.hp, four ? 4 : 3)}`);
          o.push(this.hpBar(x0 + info.bar[0], y0 + info.bar[1], info.bar[2], p.currentHp, p.stats.hp, depth + 3));
        }
      }
      const iconPath = lookSpecies(catalog, p)?.sprites.icon;
      if (iconPath && scene.textures.exists(textureKey(iconPath))) {
        const sprite = scene.add.sprite(coords[0] ?? 0, coords[1] ?? 0, textureKey(iconPath), 0).setDepth(depth + 5).setScrollFactor(0);
        this.icons.push({ sprite, slot: i, duration: iconFrameDuration(p) });
        o.push(sprite);
      }
      if (p.heldItemId && !egg) o.push(enters(i, scene.add.image(coords[2] ?? 0, coords[3] ?? 0, IMG('hold_icons'), /mail/.test(p.heldItemId) ? 'f1' : 'f0').setDepth(depth + 6).setScrollFactor(0)));
      const ball = scene.add.sprite(coords[6] ?? 0, coords[7] ?? 0, IMG('pokeball'), 0).setDepth(depth + 2).setScrollFactor(0);
      this.balls.push(ball);
      o.push(enters(i, ball));
    }
    if (this.layout === 'showcase') {
      this.selected = -1;
      // Sin el botón SALIR del fondo: en su sitio, el fondo liso de encima.
      const plain = scene.add.image(0, 32, IMG('bg')).setOrigin(0).setCrop(23 * 8, 13 * 8, 7 * 8, 16).setDepth(depth).setScrollFactor(0);
      o.push(plain);
      this.timer = scene.time.addEvent({ delay: 1000 / 60, loop: true, callback: () => this.tick() });
      return;
    }
    if (this.chooseHalf) {
      // DrawCancelConfirmButtons: CONFIRMAR (24,16) y CANCELAR (24,18) con sus Poké Balls pequeñas (191,136 / 191,152).
      const confirm = scene.add.image(23 * 8, 16 * 8, IMG('confirm')).setOrigin(0).setDepth(depth + 1).setScrollFactor(0);
      const cancel = scene.add.image(23 * 8, 18 * 8, IMG('cancel_multi')).setOrigin(0).setDepth(depth + 1).setScrollFactor(0);
      o.push(confirm, cancel);
      for (const [key, y] of [['gText_Confirm2', 16], ['gText_Cancel2', 18]] as const) {
        const label = new GbaText(scene, 0, y * 8 + 1, tr(key), { font: 'small', colors }).setDepth(depth + 3).setScrollFactor(0);
        label.setX(24 * 8 + Math.floor((48 - label.width) / 2) + 3);
        o.push(label);
      }
      const balls = [136, 152].map((y) => scene.add.sprite(191, y, IMG('pokeball_small'), 0).setDepth(depth + 2).setScrollFactor(0));
      o.push(...balls);
      this.confirmButtons = { confirm, cancel, balls };
      this.timer = scene.time.addEvent({ delay: 1000 / 60, loop: true, callback: () => this.tick() });
      this.select(this.selected);
      return;
    }
    // Botón SALIR (sCancelButtonWindowTemplate 24,17 y la Poké Ball grande en 198,148).
    this.cancel = scene.add.image(23 * 8, 17 * 8, IMG('cancel_selected')).setOrigin(0).setDepth(depth + 1).setScrollFactor(0).setVisible(false);
    o.push(this.cancel);
    const cancelText = new GbaText(scene, 0, 17 * 8 + 1, tr('gText_Cancel'), { font: 'small', colors }).setDepth(depth + 3).setScrollFactor(0);
    cancelText.setX(24 * 8 + Math.floor((48 - cancelText.width) / 2) + 3);
    o.push(cancelText);
    this.cancelBall = scene.add.sprite(198, 148, IMG('pokeball'), 0).setDepth(depth + 2).setScrollFactor(0);
    o.push(this.cancelBall);
    // Los iconos se animan (dos imágenes) y el elegido salta.
    this.timer = scene.time.addEvent({ delay: 1000 / 60, loop: true, callback: () => this.tick() });
    this.select(this.selected);
  }

  /** El dibujo del recuadro: grande o ancho, y según esté elegido, debilitado… */
  private boxKey(slot: number, state: BoxState): string {
    const p = this.party[slot];
    const wide = this.isMain(slot) ? 'slot_main' : 'slot_wide';
    return `${wide}${p?.isEgg || this.hideHp[slot] ? '_no_hp' : ''}_${state}`;
  }

  /** Paleta de cada caja según si está elegida, debilitada o en un cambio (LoadPartyBoxPalette). */
  select(index: number, swapping: number | null = this.swapping): void {
    this.selected = index;
    this.swapping = swapping;
    this.party.forEach((p, i) => {
      const box = this.boxes[i];
      if (!box || !p) return;
      const on = i === index;
      const fainted = !p.isEgg && p.currentHp <= 0;
      let state: BoxState = on ? 'selected' : 'normal';
      if (swapping !== null && (i === swapping || on)) state = on && i !== swapping ? 'switching_selected' : 'switching';
      else if (fainted) state = on ? 'fainted_selected' : 'fainted';
      box.setTexture(IMG(this.boxKey(i, state)));
      this.balls[i]?.setFrame(on ? 1 : 0);
    });
    this.cancel?.setVisible(index === 6);
    this.cancelBall?.setFrame(index === 6 ? 1 : 0);
    if (this.confirmButtons) {
      this.confirmButtons.confirm.setTexture(IMG(index === 6 ? 'confirm_selected' : 'confirm'));
      this.confirmButtons.cancel.setTexture(IMG(index === 7 ? 'cancel_multi_selected' : 'cancel_multi'));
      this.confirmButtons.balls.forEach((b, i) => b.setFrame(index === 6 + i ? 1 : 0));
    }
    this.frameCounter = 0;
  }

  /** Lo que les falta por entrar a los del compañero (MoveMultiPartyMenuBoxSprite). */
  private slid = 0;
  private sliding: { readonly x: number; readonly image: { x: number } }[] = [];

  /** Task_MultiPartnerPartySlideIn: los iconos del compañero entran por la derecha, 8 píxeles por fotograma. */
  async slidePartnerIn(): Promise<void> {
    await everyFrame(this.ctx.scene, (n) => {
      this.slid = Math.max(0, 248 - 8 * n);
      for (const s of this.sliding) s.image.x = s.x + this.slid;
      return this.slid === 0;
    }).done;
  }

  /** Un fotograma: los iconos que se mueven, el elegido más deprisa. */
  private tick(): void {
    this.frameCounter++;
    for (const icon of this.icons) {
      const on = icon.slot === this.selected;
      const step = icon.duration > 0 ? Math.floor(this.frameCounter / icon.duration) : 0;
      icon.sprite.setFrame(icon.duration > 0 ? step % 2 : 0);
      const coords = this.coords[icon.slot] ?? [];
      // AnimateSelectedPartyIcon: sin elegir, desplazado 4 px; elegido, salta (y2 = -3 / +1) con cada imagen.
      const bx = (coords[0] ?? 0) + (icon.slot > 2 ? this.slid : 0);
      const by = coords[1] ?? 0;
      if (on) icon.sprite.setPosition(bx, by + (icon.duration > 0 ? (step % 2 === 1 ? -3 : 1) : 0));
      else icon.sprite.setPosition(bx + (this.isMain(icon.slot) ? 0 : -4), by + (this.isMain(icon.slot) ? -4 : 0));
    }
  }

  /** DisplayPartyPokemonHPBar: línea de arriba con el color 10 y dos líneas con el 9; lo vacío, 13 y 2. */
  private hpBar(x: number, y: number, width: number, hp: number, max: number, depth: number): Phaser.GameObjects.Graphics {
    const g = this.ctx.scene.add.graphics().setDepth(depth).setScrollFactor(0);
    const d = this.data;
    const ratio = max > 0 ? hp / max : 0;
    const level = ratio > 0.5 ? 'green' : ratio > 0.2 ? 'yellow' : 'red';
    const pair = d?.hpBar[level] ?? [0x70f8a8, 0x58d080];
    const fill = hp > 0 ? Math.max(1, Math.floor((hp * width) / max)) : 0;
    g.fillStyle(pair[1]).fillRect(x, y, fill, 1);
    g.fillStyle(pair[0]).fillRect(x, y + 1, fill, 2);
    if (fill < width) {
      g.fillStyle(d?.hpEmpty[0] ?? 0x505050).fillRect(x + fill, y, width - fill, 1);
      g.fillStyle(d?.hpEmpty[1] ?? 0x737373).fillRect(x + fill, y + 1, width - fill, 2);
    }
    return g;
  }

  /**
   * SpriteCB_FormChangeIconMosaic: durante 60 fotogramas, el icono sale en bloques que van de 11 a 1 píxeles, una y otra
   * vez. En el GBA los bloques se cuentan desde la esquina de la pantalla.
   */
  async mosaic(slots: readonly number[]): Promise<void> {
    const { scene } = this.ctx;
    const layers = this.icons.filter((i) => slots.includes(i.slot)).map((icon, n) => {
      const key = `party_mosaic_${n}`;
      if (scene.textures.exists(key)) scene.textures.remove(key);
      const texture = scene.textures.createCanvas(key, 32, 32)!;
      const source = scene.textures.createCanvas(`${key}_src`, 32, 32) ?? (scene.textures.get(`${key}_src`) as Phaser.Textures.CanvasTexture);
      const image = scene.add.image(0, 0, key).setDepth(icon.sprite.depth).setScrollFactor(0);
      icon.sprite.setAlpha(0);
      return { icon, texture, source, image };
    });
    const paint = (size: number): void => {
      for (const { icon, texture, source, image } of layers) {
        source.clear();
        source.drawFrame(icon.sprite.texture.key, icon.sprite.frame.name, 0, 0);
        const from = source.getContext().getImageData(0, 0, 32, 32);
        const to = source.getContext().createImageData(32, 32);
        const left = Math.round(icon.sprite.x) - 16;
        const top = Math.round(icon.sprite.y) - 16;
        for (let y = 0; y < 32; y++)
          for (let x = 0; x < 32; x++) {
            const sx = Math.max(0, Math.floor((x + left) / size) * size - left);
            const sy = Math.max(0, Math.floor((y + top) / size) * size - top);
            for (let c = 0; c < 4; c++) to.data[(y * 32 + x) * 4 + c] = from.data[(sy * 32 + sx) * 4 + c] ?? 0;
          }
        texture.getContext().putImageData(to, 0, 0);
        texture.refresh();
        image.setPosition(icon.sprite.x, icon.sprite.y);
      }
    };
    await new Promise<void>((resolve) => {
      let frame = 0;
      let value = 10;
      const timer = scene.time.addEvent({
        delay: 1000 / 60, loop: true,
        callback: () => {
          value = value <= 0 ? 10 : value - 1;
          paint(value + 1);
          if (++frame < 60) return;
          timer.remove();
          resolve();
        },
      });
    });
    for (const { icon, image } of layers) {
      image.destroy();
      if (icon.sprite.active) icon.sprite.setAlpha(1);
    }
  }

  /** Ventana de mensajes del equipo (sDefaultPartyMsgWindowTemplate y las demás: 1,17 de ancho variable). */
  showMessage(text: string, width = 21, height = 2): void {
    destroyAll(this.message);
    this.message = [];
    if (!text) return;
    const { scene } = this.ctx;
    const top = 19 - height;
    this.message.push(
      new GbaWindow(scene, { left: 1, top, width, height }, { depth: MENU_DEPTH + 20 }),
      new GbaText(scene, 8, top * 8 + 1, text, { colors: TEXT_COLORS.dark }).setDepth(MENU_DEPTH + 21).setScrollFactor(0),
    );
  }

  /** Quita todo lo dibujado. */
  clear(): void {
    this.leaveHelp?.();
    this.leaveHelp = null;
    this.ctx.dialog.setSkin(null);
    this.timer?.remove();
    this.timer = null;
    destroyAll(this.message);
    this.message = [];
    destroyAll(this.objects);
    this.objects = [];
    this.icons = [];
    this.balls = [];
    this.boxes = [];
    this.cancel = null;
    this.confirmButtons = null;
    this.cancelBall = null;
  }
}

/** Último hueco de la derecha antes de ir a la izquierda (sPartyMenuInternal->lastSelectedSlot, dobles). */
let lastRightSlot = 2;

/** Cursor del equipo (PartyMenuButtonHandler / UpdateCurrentPartySelection): 6 es SALIR. */
const step = (index: number, button: string, count: number, layout: 'single' | 'double' = 'single', buttons: readonly number[] = [6]): number => {
  if (layout === 'double') {
    // UpdatePartySelectionDoubleLayout: 0 y 1 a la izquierda; 2-3 y 4-5 a su derecha.
    if (button === 'left') {
      if (index >= 2 && index <= 5) {
        lastRightSlot = index;
        return index <= 3 ? 0 : 1;
      }
      return index;
    }
    if (button === 'right') {
      const to = index === 0 ? (lastRightSlot === 3 ? 3 : 2) : index === 1 ? (lastRightSlot === 5 ? 5 : 4) : -1;
      return to >= 0 && to < count ? to : index;
    }
  }
  if (button === 'left') return index >= 1 && index <= 5 ? 0 : index;
  if (button === 'right') return index === 0 ? (count > 1 ? 1 : index) : index;
  const order = [...Array(count).keys(), ...buttons];
  const at = order.indexOf(index);
  if (button === 'up') return order[(at - 1 + order.length) % order.length] ?? 0;
  if (button === 'down') return order[(at + 1) % order.length] ?? 0;
  return index;
};

export interface PartyChoice {
  readonly prompt: string;
  /** Etiqueta en la caja (APTO / NO APTO para las MT) y si se puede elegir. */
  readonly tag?: (p: PokemonData) => PartyTag | null;
}

export interface PartyTag {
  readonly label: string;
  readonly ok: boolean;
}

/** La pantalla del equipo mientras se usa algo en el elegido: esconderla (para abrir otra encima) y volver a dibujarla. */
export interface PartyStage {
  hide(): void;
  show(): Promise<void>;
}

/**
 * Elegir un Pokémon del equipo (para un objeto, una MT…): índice o -1. Con `use`, el objeto se usa sin salir de la pantalla
 * (los mensajes salen encima); si devuelve 'again', se vuelve a elegir (Task_ReturnToChooseMonAfterText).
 */
export const choosePartyMon = async (ctx: MenuContext, choice: PartyChoice, initial = 0, use?: (index: number, stage: PartyStage) => Promise<'again' | 'done'>): Promise<number> => {
  const view = new PartyView(ctx);
  let party: readonly PokemonData[] = [];
  let tags: (PartyTag | null)[] = [];
  let index = initial;
  const show = async (): Promise<void> => {
    party = ctx.app.queries.player()?.party ?? [];
    await loadIcons(ctx, party);
    index = Math.min(index, Math.max(0, party.length - 1));
    tags = party.map((p) => choice.tag?.(p) ?? null);
    view.draw(party, tags);
    view.select(index);
    view.showMessage(choice.prompt);
  };
  await show();
  try {
    for (;;) {
      const picked = await pickSlot(ctx, view, party, index, tags);
      if (picked < 0 || !use) return picked;
      index = picked;
      if ((await use(picked, { hide: () => view.clear(), show })) === 'done') return picked;
      await show();
    }
  } finally {
    view.clear();
  }
};

/** Mover el cursor por el equipo hasta elegir uno (A) o salir (-1). */
export const pickSlot = async (ctx: MenuContext, view: PartyView, party: readonly PokemonData[], initial: number, tags: readonly (PartyTag | null)[] = []): Promise<number> => {
  let index = initial;
  for (;;) {
    const button = await ctx.input.nextRepeating();
    if (button === 'b') {
      ctx.sound('cancel');
      return -1;
    }
    if (button === 'a') {
      if (index === 6) return -1;
      if (tags[index] && !tags[index]?.ok) {
        ctx.sound('error');
        continue;
      }
      ctx.sound('select');
      return index;
    }
    const next = step(index, button, party.length);
    if (next !== index) {
      ctx.sound('select');
      index = next;
      view.select(index);
    }
  }
};

/**
 * Equipo desde el menú START: DATOS, movimientos de campo, CAMBIAR, OBJETO y SALIR (SetPartyMonFieldSelectionActions).
 * Devuelve true si hay que cerrar el menú (se ha usado un movimiento de campo).
 */
export const runParty = async (ctx: MenuContext, _options: { readonly mode: 'field' }): Promise<boolean> => {
  const view = new PartyView(ctx);
  const config = await ctx.app.queries.gameConfig();
  let index = 0;
  let swapping: number | null = null;
  /** Vuelve a salir el menú del mismo Pokémon sin tener que elegirlo (Task_TryCreateSelectionWindow). */
  let reopen = false;
  const redraw = async (): Promise<readonly PokemonData[]> => {
    const party = ctx.app.queries.player()?.party ?? [];
    await loadIcons(ctx, party);
    index = index === 6 ? 6 : Math.min(index, Math.max(0, party.length - 1));
    view.draw(party);
    view.select(index, swapping);
    view.showMessage(tr(swapping !== null ? 'gText_MoveToWhere' : 'gText_ChoosePokemon'));
    return party;
  };
  try {
    let party = await redraw();
    for (;;) {
      if (party.length === 0) return false;
      const button = reopen ? 'a' : await ctx.input.nextRepeating();
      if (button === 'b') {
        ctx.sound('cancel');
        if (swapping !== null) {
          swapping = null;
          party = await redraw();
          continue;
        }
        return false;
      }
      if (button !== 'a') {
        const next = step(index, button, party.length);
        if (next !== index) {
          ctx.sound('select');
          index = next;
          view.select(index, swapping);
        }
        continue;
      }
      if (!reopen) ctx.sound('select');
      reopen = false;
      if (index === 6) {
        if (swapping !== null) {
          swapping = null;
          party = await redraw();
          continue;
        }
        return false;
      }
      const mon = party[index];
      if (!mon) continue;
      if (swapping !== null) {
        const [a, b] = [Math.min(swapping, index), Math.max(swapping, index)];
        swapping = null;
        if (a !== b) {
          // Intercambio = dos movimientos (party.reorder mueve una posición).
          await ctx.app.commands.dispatch({ type: 'party.reorder', from: b, to: a });
          await ctx.app.commands.dispatch({ type: 'party.reorder', from: a + 1, to: b });
        }
        party = await redraw();
        continue;
      }
      const fieldMoves = ctx.app.session.mode === 'overworld' && !mon.isEgg ? fieldMovesOf(mon, config) : [];
      type Action = { kind: 'summary' } | { kind: 'field'; move: string } | { kind: 'switch' } | { kind: 'item' } | { kind: 'cancel' };
      const actions: Action[] = [
        { kind: 'summary' },
        ...fieldMoves.map((move) => ({ kind: 'field' as const, move })),
        ...(party.length > 1 ? [{ kind: 'switch' as const }] : []),
        ...(mon.isEgg ? [] : [{ kind: 'item' as const }]),
        { kind: 'cancel' },
      ];
      const labels = actions.map((a) =>
        a.kind === 'field'
          ? ctx.catalog.moves.get(config.fieldMoves[a.move]?.move as never)?.name ?? a.move.toUpperCase()
          : a.kind === 'item' && isMailItem(config.mail, mon.heldItemId)
            ? tr('party.mail')
            : tr({ summary: 'party.summary', switch: 'party.switch', item: 'party.item', cancel: 'gText_Cancel2' }[a.kind]),
      );
      // sDoWhatWithMonMsgWindowTemplate y la ventana de acciones (19, 19 - 2n, 10 × 2n); los movimientos en azul.
      view.showMessage(tr('gText_DoWhatWithPokemon'), 16);
      const picked = await runGbaMenu(ctx, labels, { left: 19, top: 19 - labels.length * 2, width: 10, height: labels.length * 2, depth: MENU_DEPTH + 30 });
      const action = actions[picked];
      if (!action || action.kind === 'cancel') {
        view.showMessage(tr('gText_ChoosePokemon'));
        continue;
      }
      if (action.kind === 'summary') {
        view.clear();
        index = await runSummary(ctx, party, index, undefined, summaryExtrasFor(ctx, (i) => ({ area: 'party', index: i })));
        party = await redraw();
        reopen = true;
        continue;
      }
      if (action.kind === 'switch') {
        swapping = index;
        view.select(index, swapping);
        view.showMessage(tr('gText_MoveToWhere'));
        continue;
      }
      if (action.kind === 'item') {
        // Con una carta, el menú es CARTA (LEER / QUITAR) en vez de OBJETO.
        const stage: PartyStage = { hide: () => view.clear(), show: async () => void (await redraw()) };
        reopen = isMailItem(config.mail, mon.heldItemId)
          ? await mailMenu(ctx, index, mon, (text) => view.showMessage(text, 20), stage)
          : await heldItemMenu(ctx, view, index, mon, stage);
        party = await redraw();
        continue;
      }
      view.clear();
      const result = await ctx.inWorld(() => ctx.app.commands.dispatch({ type: 'party.field_move', partyIndex: index, fieldMove: action.move }));
      if (result.ok) return true;
      party = await redraw();
      await ctx.say(errorText(result.error));
    }
  } finally {
    view.clear();
  }
};

/** Lo que pide el combate al abrir el equipo. */
export interface BattlePartyRequest {
  /** El equipo tal y como está en el combate (PS y estados al día). */
  readonly party: readonly PokemonData[];
  /** Uid del que está luchando ("ya está en combate"). */
  readonly activeUid: string | null;
  /** En dobles, los dos que están luchando. */
  readonly activeUids?: readonly string[];
  /** Uids que el compañero ya ha elegido para salir ("ya está elegido"). */
  readonly selected?: readonly string[];
  /** Combate doble: el equipo se ve con PARTY_LAYOUT_DOUBLE (los dos primeros a la izquierda). */
  readonly double?: boolean;
  /** Debilitado: hay que sacar a otro (ENVIAR y sin poder salir). */
  readonly mustChoose: boolean;
  /** Para usar un objeto: solo elegir (sin el menú CAMBIAR / DATOS). */
  readonly forItem?: boolean;
  /** Plegaria Vital (PARTY_ACTION_CHOOSE_FAINTED_MON): solo se elige un debilitado propio. */
  readonly fainted?: boolean;
  /** Mandar uno al PC a cambio del capturado (PARTY_ACTION_SEND_MON_TO_BOX); los de `locked` saben una MO. */
  readonly forBox?: { readonly locked: readonly number[] };
  /** Combate con pareja: los Pokémon del compañero (no se pueden sacar) y su nombre. */
  readonly partner?: { readonly uids: readonly string[]; readonly name: string };
}

/**
 * Equipo en combate (PARTY_MENU_TYPE_IN_BATTLE): al elegir, CAMBIAR (o ENVIAR) / DATOS / SALIR
 * (sPartyMenuAction_ShiftSummaryCancel); los que no pueden luchar o ya luchan dan su mensaje.
 */
export const choosePartyInBattle = async (ctx: MenuContext, request: BattlePartyRequest): Promise<number> => {
  const layout = request.double ? 'double' : 'single';
  const view = new PartyView(ctx, layout);
  const { party } = request;
  await loadIcons(ctx, party);
  let index = Math.max(0, party.findIndex((p) => p.uid === request.activeUid));
  const prompt = (): string => tr(request.forBox ? 'gText_SendWhichMonToPC' : request.forItem ? 'gText_UseOnWhichPokemon' : 'gText_ChoosePokemon');
  const redraw = (): void => {
    view.draw(party);
    view.select(index);
    view.showMessage(prompt());
  };
  redraw();
  try {
    for (;;) {
      const button = await ctx.input.nextRepeating();
      if (button === 'b') {
        if (request.mustChoose) continue;
        ctx.sound('cancel');
        return -1;
      }
      if (button !== 'a') {
        const next = step(index, button, party.length, layout);
        if (next !== index) {
          ctx.sound('select');
          index = next;
          view.select(index);
        }
        continue;
      }
      ctx.sound('select');
      if (index === 6) {
        if (request.mustChoose) continue;
        return -1;
      }
      const mon = party[index];
      if (!mon) continue;
      if (request.forItem) return index;
      if (request.forBox) {
        if (!request.forBox.locked.includes(index)) return index;
        ctx.sound('error');
        view.showMessage(tr('party_menu.sText_CannotSendMonToBoxHM'), 28, 4);
        await ctx.input.next();
        view.showMessage(prompt());
        continue;
      }
      // Vivo, huevo o del compañero: no se puede (SE_FAILURE).
      if (request.fainted) {
        if (mon.currentHp > 0 || mon.isEgg || request.partner?.uids.includes(String(mon.uid))) {
          ctx.sound('error');
          continue;
        }
        return index;
      }
      const labels = [tr(request.mustChoose ? 'party.send_out' : 'party.shift'), tr('party.summary'), tr('gText_Cancel2')];
      view.showMessage(tr('gText_DoWhatWithPokemon'), 16);
      const picked = await runGbaMenu(ctx, labels, { left: 19, top: 19 - labels.length * 2, width: 10, height: labels.length * 2, depth: MENU_DEPTH + 30 });
      if (picked === 1) {
        view.clear();
        index = await runSummary(ctx, party, index);
        redraw();
        continue;
      }
      if (picked !== 0) {
        view.showMessage(prompt());
        continue;
      }
      // TrySwitchInPokemon: sin fuerzas, huevo o ya en combate.
      const name = monName(ctx.catalog, mon);
      // IsMultiBattle: los del compañero no son tuyos (gText_CantSwitchWithAlly).
      const problem = request.partner?.uids.includes(String(mon.uid))
        ? tr('gText_CantSwitchWithAlly', { STR_VAR_1: request.partner.name })
        : mon.isEgg
        ? tr('gText_EggCantBattle')
        : mon.currentHp <= 0
          ? tr('gText_PkmnHasNoEnergy', { STR_VAR_1: name })
          : mon.uid === request.activeUid || request.activeUids?.includes(mon.uid)
            ? tr('gText_PkmnAlreadyInBattle', { STR_VAR_1: name })
            : request.selected?.includes(mon.uid)
              ? tr('gText_PkmnAlreadySelected', { STR_VAR_1: name })
              : null;
      if (problem) {
        view.showMessage(problem, 28, 4);
        await ctx.input.next();
        view.showMessage(prompt());
        continue;
      }
      return index;
    }
  } finally {
    view.clear();
  }
};

/** OBJETO: DAR / QUITAR / SALIR (sItemGiveTakeWindowTemplate 23,11 de 6×8). Devuelve true si vuelve a salir el menú del Pokémon. */
const heldItemMenu = async (ctx: MenuContext, view: PartyView, index: number, mon: PokemonData, stage: PartyStage): Promise<boolean> => {
  view.showMessage(tr('gText_DoWhatWithItem'), 20);
  const picked = await runGbaMenu(ctx, [tr('gMenuText_Give'), tr('party.take'), tr('gText_Cancel2')], { left: 23, top: 13, width: 6, height: 6, depth: MENU_DEPTH + 30 });
  const name = monName(ctx.catalog, mon);
  if (picked === 0) {
    stage.hide();
    const item = ctx.catalog.items.get((await chooseItemToGive(ctx)) as never);
    await stage.show();
    return !item || !(await giveTo(ctx, index, item, stage));
  }
  if (picked !== 1) return true;
  if (!mon.heldItemId) {
    await ctx.say(tr('gText_PkmnNotHolding', { STR_VAR_1: name }));
    return false;
  }
  const held = ctx.catalog.items.get(mon.heldItemId)?.name ?? mon.heldItemId;
  const result = await ctx.app.commands.dispatch({ type: 'party.take_item', partyIndex: index });
  cryIfTransformed(ctx, mon);
  await ctx.say(result.ok ? tr('gText_ReceivedItemFromPkmn', { STR_VAR_1: name, STR_VAR_2: held }) : errorText(result.error));
  return false;
};

/** Reglas de elegir del Frente Batalla: quién puede entrar y que no se repitan especies ni objetos. */
export interface HalfPartyRules {
  readonly eligible?: readonly number[];
  readonly distinct?: boolean;
}

/** ShowPartyMenuToShowcaseMultiBattleParty: los tres de cada uno, un rato, antes de luchar juntos. */
export const showMultiParties = async (ctx: MenuContext, own: readonly PokemonData[], partner: readonly PokemonData[], frames: number): Promise<void> => {
  const view = new PartyView(ctx, 'showcase');
  await loadIcons(ctx, [...own, ...partner]);
  view.draw([0, 1, 2].map((i) => own[i] ?? null).concat([0, 1, 2].map((i) => partner[i] ?? null)));
  await view.slidePartnerIn();
  ctx.audio?.playSound('se_m_harden');
  await new Promise<void>((resolve) => ctx.scene.time.delayedCall((frames * 1000) / 60, resolve));
  view.clear();
};

/**
 * Elegir la mitad del equipo para un combate con pareja (ChooseHalfPartyForBattle, PARTY_MENU_TYPE_CHOOSE_HALF con
 * FACILITY_MULTI_OR_EREADER): cada Pokémon dice APTO / NO APTO o PRIMERO / SEGUNDO / TERCERO; con A, ENTRAR o
 * NO ENTRAR, DATOS o CANCELAR; CONFIRMAR exige al menos uno. Devuelve los índices en orden, o null si se cancela.
 */
export const chooseHalfParty = async (ctx: MenuContext, max = 3, min = 1, rules: HalfPartyRules = {}): Promise<number[] | null> => {
  const view = new PartyView(ctx, 'single', true);
  const party = ctx.app.queries.player()?.party ?? [];
  await loadIcons(ctx, party);
  const order: number[] = [];
  const places = ['gText_First_PM', 'gText_Second_PM', 'gText_Third_PM', 'gText_Fourth'];
  // GetBattleEntryEligibility: en el Frente, los que dice su instalación; si no (FACILITY_MULTI_OR_EREADER), sin
  // huevos y con PS.
  const eligible = (p: PokemonData): boolean => (rules.eligible ? rules.eligible.includes(party.indexOf(p)) : !p.isEgg && p.currentHp > 0);
  const tags = () => party.map((p, i) => {
    const at = order.indexOf(i);
    return at >= 0 ? { label: tr(places[at] ?? ''), ok: true } : { label: tr(eligible(p) ? 'gText_Able' : 'gText_NotAble'), ok: eligible(p) };
  });
  let index = 0;
  const redraw = (message = tr('gText_ChoosePokemon')): void => {
    view.draw(party, tags());
    view.select(index);
    view.showMessage(message);
  };
  redraw();
  try {
    for (;;) {
      const button = await ctx.input.nextRepeating();
      if (button === 'b' || (button === 'a' && index === 7)) {
        ctx.sound('cancel');
        return null;
      }
      if (button === 'a' && index === 6) {
        // CheckBattleEntriesAndGetMessage: hacen falta los mínimos; en el Frente, sin especies ni objetos repetidos.
        const chosen = order.map((i) => party[i]).filter((p): p is PokemonData => !!p);
        const problem = order.length < min ? (min === 1 ? tr('gText_NoPokemonForBattle') : tr('gText_PokemonAreNeeded', { STR_VAR_1: String(min) }))
          : rules.distinct && new Set(chosen.map((p) => String(p.speciesId))).size < chosen.length ? tr('gText_PokemonCantBeSame')
            : rules.distinct && chosen.some((p, i) => p.heldItemId && chosen.findIndex((q) => q.heldItemId === p.heldItemId) !== i) ? tr('gText_NoIdenticalHoldItems')
              : null;
        if (problem) {
          ctx.sound('error');
          view.showMessage(problem);
          await ctx.input.next();
          view.showMessage(tr('gText_ChoosePokemon'));
          continue;
        }
        ctx.sound('select');
        return [...order];
      }
      if (button === 'a') {
        const mon = party[index];
        if (!mon) continue;
        ctx.sound('select');
        const chosen = order.includes(index);
        const labels = [tr(chosen ? 'party.no_entry' : 'party.enter'), tr('party.summary'), tr('gText_Cancel2')];
        view.showMessage(tr('gText_DoWhatWithPokemon'), 16);
        const picked = await runGbaMenu(ctx, labels, { left: 19, top: 19 - labels.length * 2, width: 10, height: labels.length * 2, depth: MENU_DEPTH + 30 });
        if (picked === 0) {
          if (chosen) order.splice(order.indexOf(index), 1);
          else if (eligible(mon) && order.length < max) order.push(index);
          else ctx.sound('error');
          // Con los que hacen falta elegidos, el cursor va a CONFIRMAR.
          if (!chosen && order.length === max) index = 6;
        } else if (picked === 1) {
          view.clear();
          await runSummary(ctx, party, index);
        }
        redraw();
        continue;
      }
      const next = step(index, button, party.length, 'single', [6, 7]);
      if (next !== index) {
        ctx.sound('select');
        index = next;
        view.select(index);
      }
    }
  } finally {
    view.clear();
  }
};
