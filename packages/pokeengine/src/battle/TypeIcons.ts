import type Phaser from 'phaser';
import type { BattlerRef, PokemonType } from '@pokejs/core';
import { everyFrame } from '../menus/screenFx';

/** El orden de las casillas de type_icons.png (sSpriteAnimTable_TypeIcons). */
const FRAMES: readonly string[] = ['normal', 'fighting', 'flying', 'poison', 'ground', 'rock', 'bug', 'ghost', 'steel', 'mystery', 'fire', 'water', 'grass', 'electric', 'psychic', 'ice', 'dragon', 'dark', 'fairy'];
const KEY = 'battle:type_icons';
/** Lo que salen de detrás del recuadro, a un píxel por fotograma (NUM_FRAMES_HIDE_TYPE_ICON). */
const SLIDE = 10;

/** sTypeIconPositions: solo, o con un compañero en su lado. */
const spotOf = (ref: BattlerRef, double: boolean): readonly [number, number] =>
  ref.side === 'player' ? (double ? (ref.slot === 0 ? [144, 71] : [156, 96]) : [221, 86]) : double ? (ref.slot === 0 ? [97, 14] : [85, 39]) : [20, 26];

export interface TypedBattler {
  readonly ref: BattlerRef;
  readonly types: readonly PokemonType[];
  /** Hay dos en ese lado: su recuadro es el pequeño. */
  readonly double: boolean;
  /** Lo que se mueve ahora su recuadro (gHealthboxSpriteIds[].y2). */
  readonly bounce: () => number;
}

/** LoadTypeIcons: los tipos de cada uno asoman junto a su recuadro mientras se elige el movimiento y el objetivo. */
export class TypeIcons {
  private readonly icons: { readonly image: Phaser.GameObjects.Image; readonly x: number; readonly y: number; readonly step: number; readonly bounce: () => number }[] = [];
  private closing = false;

  constructor(private readonly scene: Phaser.Scene, battlers: readonly TypedBattler[], depth: number) {
    const texture = scene.textures.get(KEY);
    if (texture.key !== KEY) return;
    FRAMES.forEach((_, i) => {
      if (!texture.has(`t${i}`)) texture.add(`t${i}`, 0, i * 8, 0, 8, 16);
    });
    for (const { ref, types, double, bounce } of battlers) {
      const [x, y] = spotOf(ref, double);
      const step = (ref.side === 'player') === double ? -1 : 1;
      [...new Set(types)].slice(0, 2).forEach((type, i) => {
        const frame = Math.max(0, FRAMES.indexOf(type === 'stellar' ? 'mystery' : type));
        const image = scene.add.image(x, y + 11 * i, KEY, `t${frame}`).setDepth(depth);
        // ShouldFlipTypeIcon: el borde redondeado mira hacia fuera.
        image.setFlipX(ref.side === (double ? 'opponent' : 'player') && type !== 'mystery' && type !== 'stellar');
        this.icons.push({ image, x, y: y + 11 * i, step, bounce });
      });
    }
    void this.run(0, SLIDE, () => this.closing);
  }

  /** Mueve los iconos de un sitio a otro, fotograma a fotograma. */
  private run(from: number, to: number, stop: () => boolean = () => false): Promise<void> {
    return everyFrame(this.scene, (n) => {
      if (stop() || !this.icons.some((i) => i.image.active)) return true;
      const out = from + Math.sign(to - from) * Math.min(Math.abs(to - from), n + 1);
      for (const i of this.icons) i.image.setPosition(i.x + i.step * out, i.y + i.bounce());
      // Los de fuera siguen el vaivén de su recuadro hasta que se esconden.
      return to === 0 && out === 0;
    }).done;
  }

  /** Se esconden otra vez detrás. */
  hide(): void {
    if (this.closing) return;
    this.closing = true;
    void this.run(SLIDE, 0).then(() => {
      for (const i of this.icons) i.image.destroy();
    });
  }
}
