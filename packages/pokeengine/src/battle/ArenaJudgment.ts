import Phaser from 'phaser';
import { GbaText, TEXT_COLORS } from '../gba/GbaText';
import { GbaWindow } from '../gba/GbaWindow';
import { rawText, text as tr } from '@pokejs/core';
import { measureText } from '../gba/GbaFonts';

/** Los símbolos del juicio (arena_judgment_symbols.png, 16×16): 0 cruz, 1 triángulo, 2 círculo, 3 raya. */
export const ARENA_SYMBOLS_KEY = 'battle:arena_judgment';

/**
 * La ventana del juicio de la Arena Batalla (BattleArena_ShowJudgmentWindow): la ventana 5..24 × 0..13, los nombres,
 * "VS", Mente / Técnica / Cuerpo, la raya de abajo y, categoría a categoría, el símbolo de cada uno (en 80 y 160) y el
 * marcador "n Judgment m".
 */
export class ArenaJudgmentWindow {
  private readonly objects: { destroy(): void }[] = [];
  private title: GbaText[] = [];
  private player = 0;
  private opponent = 0;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly categories: readonly number[],
    playerMon: string,
    opponentMon: string,
    private readonly depth: number,
  ) {
    const o = this.objects;
    o.push(new GbaWindow(scene, { left: 5, top: 0, width: 20, height: 14 }, { depth }));
    const text = (tileX: number, tileY: number, s: string, width?: number): GbaText => {
      const t = new GbaText(scene, tileX * 8, tileY * 8 + 1, s, { colors: TEXT_COLORS.dark }).setDepth(depth + 2);
      if (width) t.setX(tileX * 8 + Math.floor((width * 8 - t.width) / 2));
      o.push(t);
      return t;
    };
    text(6, 1, playerMon, 8);
    text(14, 1, tr('gText_Vs'), 2);
    text(16, 1, opponentMon, 8);
    text(12, 4, tr('gText_Mind'), 6);
    text(12, 6, tr('gText_Skill'), 6);
    text(12, 8, tr('gText_Body'), 6);
    for (let i = 0; i < 8; i++) o.push(scene.add.image(64 + i * 16, 84, ARENA_SYMBOLS_KEY, 3).setDepth(depth + 1));
    this.drawTitle();
  }

  /**
   * "n Judgment m" (gText_Judgment: {B_BUFF1}{CLEAR 13}Judgment{CLEAR 13}{B_BUFF2}), centrado en las 14 casillas desde
   * la 8: los {CLEAR n} son huecos de n píxeles.
   */
  private drawTitle(): void {
    for (const t of this.title.splice(0)) t.destroy();
    const raw = rawText('gText_Judgment') ?? '{B_BUFF1}{CLEAR 13}Judgment{CLEAR 13}{B_BUFF2}';
    const parts = raw.replace('{B_BUFF1}', String(this.player)).replace('{B_BUFF2}', String(this.opponent)).split(/(\{CLEAR \d+\})/);
    const pieces = parts.map((p) => {
      const gap = /^\{CLEAR (\d+)\}$/.exec(p);
      return gap ? { gap: Number(gap[1]) } : { str: p };
    });
    const width = pieces.reduce((w, p) => w + ('gap' in p ? p.gap ?? 0 : measureText('normal', p.str ?? '')), 0);
    let x = 8 * 8 + Math.floor((14 * 8 - width) / 2);
    for (const p of pieces) {
      if ('gap' in p) { x += p.gap ?? 0; continue; }
      if (!p.str) continue;
      const t = new GbaText(this.scene, x, 11 * 8 + 1, p.str, { colors: TEXT_COLORS.dark }).setDepth(this.depth + 2);
      this.title.push(t);
      x += measureText('normal', p.str);
    }
  }

  /** ShowJudgmentSprite de la categoría `index` (0 mente, 1 técnica, 2 cuerpo) y el marcador. */
  reveal(index: number): void {
    const c = this.categories[index];
    if (c === undefined) return;
    const y = 40 + index * 16;
    this.objects.push(this.scene.add.image(80, y, ARENA_SYMBOLS_KEY, c).setDepth(this.depth + 1));
    this.objects.push(this.scene.add.image(160, y, ARENA_SYMBOLS_KEY, 2 - c).setDepth(this.depth + 1));
    this.player += c;
    this.opponent += 2 - c;
    this.drawTitle();
  }

  /** Quita la ventana del juicio. */
  destroy(): void {
    for (const o of this.objects.splice(0)) o.destroy();
    for (const t of this.title.splice(0)) t.destroy();
  }
}
