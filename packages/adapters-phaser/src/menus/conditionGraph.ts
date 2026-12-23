import Phaser from 'phaser';
import { EMPTY_GRAPH, SPARKLE_AT, sparkleCount, sparkleFrame, type GraphPoint } from './conditionLogic';
import { everyFrame } from './screenFx';
import type { MenuContext } from './ui';

/** El relleno: BG2, verde, mezclado 11/4 con el fondo. */
export const drawGraph = (graphics: Phaser.GameObjects.Graphics, points: readonly GraphPoint[]): void => {
  graphics.clear();
  if (points.every((p, i) => p.x === EMPTY_GRAPH[i]?.x && p.y === EMPTY_GRAPH[i]?.y)) return;
  graphics.fillStyle(0x00ff00, 11 / 16);
  graphics.fillPoints(points.map((p) => new Phaser.Math.Vector2(p.x, p.y)), true);
};

/** Los brillos alrededor de un Pokémon, según su lustre (CreateConditionSparkleSprites). `texture`: sus siete imágenes. */
export const conditionSparkles = (mon: Phaser.GameObjects.Image, sheen: number, texture: string): { destroy(): void } => {
  const count = sparkleCount(sheen);
  const { scene } = mon;
  const sprites = SPARKLE_AT.slice(0, count + 1).map(([x, y]) => scene.add.image(mon.x + x, mon.y + y, texture, 0).setDepth(mon.depth + 0.1).setScrollFactor(0).setVisible(false));
  const running = everyFrame(scene, (f) => sprites.forEach((s, i) => {
    const frame = sparkleFrame(count, i, f);
    s.setVisible(frame !== null);
    if (frame !== null) s.setFrame(frame);
  }));
  return {
    destroy: () => {
      running.stop();
      sprites.forEach((s) => s.destroy());
    },
  };
};

/** La lista de la derecha (LoadConditionSelectionIcons): Poké Ball (elegida y sin elegir), hueco y CANCELAR; hay que llamarla dentro de `ctx.load`. */
export const loadConditionIcons = (ctx: MenuContext): void => {
  const { scene } = ctx;
  for (const n of ['cond_cancel_0', 'cond_cancel_1', 'cond_placeholder']) if (!scene.textures.exists(`pokenav:${n}`)) scene.load.image(`pokenav:${n}`, ctx.asset(`pokenav/${n}.png`));
  for (const n of ['cond_ball', 'cond_sparkle']) if (!scene.textures.exists(`pokenav:${n}`)) scene.load.spritesheet(`pokenav:${n}`, ctx.asset(`pokenav/${n}.png`), { frameWidth: 16, frameHeight: 16 });
};
