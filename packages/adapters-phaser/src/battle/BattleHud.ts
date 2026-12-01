import Phaser from 'phaser';
import type { MajorStatusKind } from '@pokejs/core';
import { STATUS_COLOR, STATUS_LABEL } from './battleTexts';

const FONT = { fontFamily: 'monospace', color: '#1d1d2b' } as const;
const BAR_WIDTH = 48;

const hpColor = (ratio: number): number => (ratio > 0.5 ? 0x48c048 : ratio > 0.2 ? 0xe8b828 : 0xe04038);

export interface HudData {
  readonly name: string;
  readonly level: number;
  readonly hp: number;
  readonly maxHp: number;
  readonly status: MajorStatusKind;
  /** Progreso de experiencia hacia el siguiente nivel (0-1); solo para el jugador. */
  readonly expRatio?: number;
}

/** Recuadro de estado de un combatiente: nombre, nivel, barra de PS (y de EXP en el jugador). */
export class BattleHud {
  private readonly container: Phaser.GameObjects.Container;
  private readonly name: Phaser.GameObjects.Text;
  private readonly level: Phaser.GameObjects.Text;
  private readonly hpFill: Phaser.GameObjects.Rectangle;
  private readonly hpText: Phaser.GameObjects.Text | null;
  private readonly expFill: Phaser.GameObjects.Rectangle | null;
  private readonly statusTag: Phaser.GameObjects.Text;
  private hp = 0;
  private maxHp = 1;

  constructor(
    private readonly scene: Phaser.Scene,
    x: number,
    y: number,
    isPlayer: boolean,
  ) {
    const height = isPlayer ? 38 : 28;
    const width = 104;
    const bg = scene.add.rectangle(0, 0, width, height, 0xf8f8e8).setOrigin(0).setStrokeStyle(2, 0x1d1d2b);
    this.name = scene.add.text(5, 3, '', { ...FONT, fontSize: '9px' });
    this.level = scene.add.text(width - 5, 3, '', { ...FONT, fontSize: '8px' }).setOrigin(1, 0);
    const label = scene.add.text(5, 16, 'PS', { ...FONT, fontSize: '7px', color: '#e07020' });
    const barBg = scene.add.rectangle(20, 17, BAR_WIDTH + 2, 6, 0x1d1d2b).setOrigin(0);
    this.hpFill = scene.add.rectangle(21, 18, BAR_WIDTH, 4, 0x48c048).setOrigin(0);
    this.statusTag = scene.add.text(width - 5, 15, '', { fontFamily: 'monospace', fontSize: '7px', color: '#ffffff', padding: { x: 2, y: 0 } }).setOrigin(1, 0);
    const parts: Phaser.GameObjects.GameObject[] = [bg, this.name, this.level, label, barBg, this.hpFill, this.statusTag];
    if (isPlayer) {
      this.hpText = scene.add.text(width - 5, 24, '', { ...FONT, fontSize: '8px' }).setOrigin(1, 0);
      const expBg = scene.add.rectangle(20, 33, BAR_WIDTH + 30, 3, 0x1d1d2b).setOrigin(0);
      this.expFill = scene.add.rectangle(21, 34, 0, 1, 0x40a0f8).setOrigin(0);
      parts.push(this.hpText, expBg, this.expFill);
    } else {
      this.hpText = null;
      this.expFill = null;
    }
    this.container = scene.add.container(x, y, parts).setVisible(false);
  }

  set(data: HudData): void {
    this.name.setText(data.name);
    this.level.setText(`Nv${data.level}`);
    this.hp = data.hp;
    this.maxHp = Math.max(1, data.maxHp);
    this.drawHp(data.hp);
    this.setStatus(data.status);
    if (data.expRatio !== undefined) this.expFill?.setSize(Math.round((BAR_WIDTH + 28) * Math.min(1, data.expRatio)), 1);
    this.container.setVisible(true);
  }

  setStatus(status: MajorStatusKind): void {
    const label = STATUS_LABEL[status];
    this.statusTag.setText(label).setBackgroundColor(label ? `#${STATUS_COLOR[status].toString(16).padStart(6, '0')}` : 'rgba(0,0,0,0)');
  }

  setLevel(level: number): void {
    this.level.setText(`Nv${level}`);
  }

  hide(): void {
    this.container.setVisible(false);
  }

  /** Anima la barra de PS hasta `to` (más lento cuanto más cambia, como en el original). */
  animateHp(to: number, maxHp = this.maxHp): Promise<void> {
    this.maxHp = Math.max(1, maxHp);
    const from = this.hp;
    this.hp = to;
    const duration = Math.min(900, 250 + Math.abs(to - from) * 12);
    return new Promise((resolve) => {
      this.scene.tweens.addCounter({
        from,
        to,
        duration,
        onUpdate: (t) => this.drawHp(Math.round(t.getValue() ?? to)),
        onComplete: () => {
          this.drawHp(to);
          resolve();
        },
      });
    });
  }

  /** Anima la barra de experiencia; si `wraps`, la llena y vuelve a cero (subida de nivel). */
  animateExp(fromRatio: number, toRatio: number): Promise<void> {
    const fill = this.expFill;
    if (!fill) return Promise.resolve();
    const width = BAR_WIDTH + 28;
    return new Promise((resolve) => {
      this.scene.tweens.addCounter({
        from: fromRatio,
        to: Math.min(1, toRatio),
        duration: 500,
        onUpdate: (t) => fill.setSize(Math.round(width * (t.getValue() ?? toRatio)), 1),
        onComplete: () => resolve(),
      });
    });
  }

  private drawHp(hp: number): void {
    const ratio = Math.max(0, Math.min(1, hp / this.maxHp));
    this.hpFill.setSize(Math.max(0, Math.round(BAR_WIDTH * ratio)), 4).setFillStyle(hpColor(ratio));
    this.hpText?.setText(`${Math.max(0, hp)}/${this.maxHp}`);
  }
}
