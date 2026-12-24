import Phaser from 'phaser';
import { text as tr, type BattleCatalog, type DexNavSearchView } from '@pokejs/core';
import { DEPTH, TILE_SIZE } from '../constants';
import { GbaText } from '../gba/GbaText';

const FRAME_MS = 1000 / 60;
/** Los colores de su ventana (dexnav_pal.pal): blanco con sombra gris sobre negro. */
const COLORS = { fg: 0xffffff, shadow: 0x2e2e2e } as const;
const ICON_X = 28;
const COL = { name: ICON_X + 4, level: 92, move: 122, arrow: 212 } as const;
const ARROW = { left: 'dexnav.sText_ArrowLeft', right: 'dexnav.sText_ArrowRight', up: 'dexnav.sText_ArrowUp', down: 'dexnav.sText_ArrowDown' } as const;
/** Los dibujos de cada efecto, cuánto dura cada uno y desde cuál se repite. */
const EFFECTS: Readonly<Record<DexNavSearchView['effect'], { readonly frames: readonly number[]; readonly every: number; readonly loop: number }>> = {
  shaking_grass: { frames: [0, 1, 2, 3, 4, 5, 6, 7, 8], every: 4, loop: 7 },
  shaking_long_grass: { frames: [0, 1, 2, 3, 2, 1], every: 4, loop: 0 },
  sand_hole: { frames: [0, 1, 2, 3], every: 4, loop: 0 },
  water_surfacing: { frames: [0, 1, 2, 3, 2, 1], every: 4, loop: 0 },
  cave_dust: { frames: [0, 1, 2, 3, 2, 1], every: 4, loop: 0 },
  sparkle: { frames: [0, 1, 2, 3], every: 8, loop: 0 },
};

/** Lo que se ve al buscar con el DexNav: la ventana (AddSearchWindow…) y lo que se mueve donde se esconde. */
export class DexNavWindow {
  private objects: Phaser.GameObjects.GameObject[] = [];
  private mark: { readonly sprite: Phaser.GameObjects.Sprite; readonly timer: Phaser.Time.TimerEvent; readonly key: string } | null = null;
  /** La última vista pedida: si mientras se carga llega otra (o se quita), esta ya no se dibuja. */
  private wanted: DexNavSearchView | null = null;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly load: (enqueue: () => void) => Promise<void>,
    private readonly catalog: () => BattleCatalog | undefined,
    private readonly playerY: () => number,
  ) {}

  /** Enseña la búsqueda; `null`, la quita. */
  async show(view: DexNavSearchView | null): Promise<void> {
    this.wanted = view;
    if (!view) return this.clear();
    const species = this.catalog()?.species.get(view.species as never);
    const { scene } = this;
    const icon = `dexnav:icon:${view.species}`;
    await this.load(() => {
      const { textures, load } = scene;
      if (species && !textures.exists(icon)) load.spritesheet(icon, species.sprites.icon, { frameWidth: 32, frameHeight: 32 });
      for (const n of ['star', 'hidden_search', 'owned_icon', 'hidden', 'held_item']) if (!textures.exists(`dexnav:${n}`)) load.image(`dexnav:${n}`, `dexnav/${n}.png`);
      const effect = `field_effect:${view.effect}`;
      if (!textures.exists(effect)) load.spritesheet(effect, `field_effects/${view.effect}.png`, { frameWidth: 16, frameHeight: 16 });
    }).catch(() => undefined);
    if (this.wanted !== view) return;
    this.moveMark(view);
    this.clearWindow();
    // Arriba si se esconde por debajo del jugador.
    const top = (view.at.y > this.playerY() ? 1 : 16) * 8;
    const width = view.concealed ? 12 : 28;
    this.add(scene.add.rectangle(0, top - 8, (width + 2) * 8, 40, 0x000000).setOrigin(0));
    const write = (value: string, x: number, y: number): void => void this.add(new GbaText(scene, 8 + x, top + y, value, { font: 'small', colors: COLORS }), 1);
    const image = (name: string, x: number, y: number): Phaser.GameObjects.Image | null => (scene.textures.exists(`dexnav:${name}`) ? this.add(scene.add.image(x, top + y, `dexnav:${name}`), 2) : null);
    if (view.concealed) {
      // DrawHiddenSearchWindow: solo que hay algo, y si ya se tiene.
      write(tr('dexnav.sText_ThreeQmarks'), ICON_X + 4, 0);
      write(tr('dexnav.sText_SearchLevel', { STR_VAR_1: String(view.searchLevel) }), ICON_X + 4, 12);
      image('hidden_search', 18, 12);
      if (view.caught) image('owned_icon', ICON_X + 6, 2);
      if (view.rare) image('hidden', ICON_X + 34, 8);
      return;
    }
    const mon = image(`icon:${view.species}`, ICON_X - 6, 8);
    if (view.hideName) {
      mon?.setTintFill(0xffffff);
      write(tr('dexnav.sText_ThreeQmarks'), COL.name, 0);
    } else {
      write(species?.name ?? '', COL.name, 0);
      if (view.caught) image('owned_icon', ICON_X + 6, 4);
      write(tr('dexnav.sText_MonLevel', { STR_VAR_1: String(view.level) }), COL.level, 0);
      if (view.move) write(tr('dexnav.sText_EggMove', { STR_VAR_1: view.move }), COL.move, 0);
      if (view.item) {
        write(view.item, COL.name, 12);
        image('held_item', ICON_X + 6, 18);
      }
      if (view.ability) write(view.ability, COL.level + 16, 12);
      write(tr(view.chain > 99 ? 'dexnav.sText_DexNavChainLong' : 'dexnav.sText_DexNavChain', { STR_VAR_1: String(view.chain) }), COL.arrow - 16, 12);
    }
    for (let i = 0; i < view.stars; i++) image('star', ICON_X - 20, 4 + i * 8);
    if (view.arrow) this.add(new GbaText(scene, 8 + COL.arrow, top, tr(ARROW[view.arrow]), { colors: COLORS }), 1);
  }

  /** Pone un dibujo fijo en la pantalla. */
  private add<T extends Phaser.GameObjects.GameObject>(object: T, above = 0): T {
    (object as unknown as Phaser.GameObjects.Image).setDepth(DEPTH.ui - 20 + above).setScrollFactor(0);
    this.objects.push(object);
    return object;
  }

  /** Pone la señal en la casilla donde está el Pokémon. */
  private moveMark(view: DexNavSearchView): void {
    const key = `${view.effect}:${view.at.x},${view.at.y}`;
    if (this.mark?.key === key) return;
    this.clearMark();
    const texture = `field_effect:${view.effect}`;
    if (!this.scene.textures.exists(texture)) return;
    const { frames, every, loop } = EFFECTS[view.effect];
    const sprite = this.scene.add.sprite(view.at.x * TILE_SIZE + 8, view.at.y * TILE_SIZE + 8, texture, frames[0]).setDepth(DEPTH.actors + (view.at.y + 1) * TILE_SIZE - 1);
    let i = 0;
    const timer = this.scene.time.addEvent({
      delay: every * FRAME_MS, loop: true,
      callback: () => {
        i = i + 1 >= frames.length ? loop : i + 1;
        sprite.setFrame(frames[i] ?? 0);
      },
    });
    this.mark = { sprite, timer, key };
  }

  /** Quita la señal. */
  private clearMark(): void {
    this.mark?.timer.remove(false);
    this.mark?.sprite.destroy();
    this.mark = null;
  }
  /** Quita la ventana. */
  private clearWindow(): void {
    for (const o of this.objects) o.destroy();
    this.objects = [];
  }
  /** Quita la ventana y la señal. */
  clear(): void {
    this.wanted = null;
    this.clearMark();
    this.clearWindow();
  }
}
