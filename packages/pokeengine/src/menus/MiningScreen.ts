import type Phaser from 'phaser';
import { CLEARED, WALL, text as tr, type MiningController, type MiningTool, type StressStep } from '@pokejs/core';
import { BLACK, ScreenFade, everyFrame } from './screenFx';
import { runFrames } from './frameScreen';
import { MENU_DEPTH, textureKey, type MenuContext } from './ui';

/** data/mining.json: las casillas [dibujo, columna, fila] de cada paso de la grieta, y las que se quitan en el último tramo. */
interface MiningData {
  readonly stress: readonly (readonly (readonly [number, number, number])[])[];
  readonly last: readonly (readonly [number, number, number])[];
}

const DATA_KEY = 'mining:data';
const D = MENU_DEPTH;
/** La pared empieza debajo de las dos filas de la grieta (STRESS_LEVEL_OFFSET). */
const TOP = 32;
/** MiningUi_Shake: en qué fotograma se mueve todo y a dónde. */
const SHAKE: Readonly<Record<number, readonly [number, number]>> = { 0: [-1, 1], 3: [2, -2], 6: [0, 2], 9: [-2, -2], 12: [1, 1], 15: [0, 0] };
const SHAKE_FRAMES = 17;

/** El minijuego de minería (mining_minigame.c): el cursor elige la casilla, L y R la herramienta y A golpea. */
export const runMining = async (ctx: MenuContext, c: MiningController): Promise<void> => {
  const { scene } = ctx;
  const { game, sounds } = c;
  const leaveHelp = ctx.help(undefined, () => true);
  const key = (name: string): string => textureKey(`mining/${name}.png`);
  const objects = [...new Set([...game.items, ...game.stones].map((b) => `objects/${b.object.id.toLowerCase()}`))];
  await ctx.load(() => {
    if (!scene.cache.json.exists(DATA_KEY)) scene.load.json(DATA_KEY, ctx.asset('../data/mining.json'));
    for (const n of ['ui', 'message_box', 'collapse', 'hit_effect_hammer', 'hit_effect_pickaxe', ...objects]) if (!scene.textures.exists(key(n))) scene.load.image(key(n), ctx.asset(`mining/${n}.png`));
    for (const [n, frameWidth, frameHeight] of [['stress', 8, 8], ['terrain', 16, 16], ['cursor', 16, 16], ['buttons', 32, 64], ['hit_hammer', 32, 32], ['hit_pickaxe', 32, 32]] as const)
      if (!scene.textures.exists(key(n))) scene.load.spritesheet(key(n), ctx.asset(`mining/${n}.png`), { frameWidth, frameHeight });
  });
  const data = scene.cache.json.get(DATA_KEY) as MiningData | undefined;
  const se = (id: string): void => ctx.audio?.playSound(id);

  const root = scene.add.container(0, 0).setDepth(D).setScrollFactor(0);
  const image = (name: string, x: number, y: number, frame?: number): Phaser.GameObjects.Image => {
    const i = scene.add.image(x, y, key(name), frame);
    root.add(i);
    return i;
  };
  image('ui', 0, 0).setOrigin(0);
  for (const s of game.stones) image(`objects/${s.object.id.toLowerCase()}`, s.x * 16, TOP + s.y * 16).setOrigin(0);
  const items = game.items.map((s) => image(`objects/${s.object.id.toLowerCase()}`, s.x * 16, TOP + s.y * 16).setOrigin(0));
  const wall = game.layers.map((layer, i) => image('terrain', (i % WALL.width) * 16, TOP + Math.floor(i / WALL.width) * 16, layer).setOrigin(0));
  const buttons = { hammer: image('buttons', 217, 78, 0), pickaxe: image('buttons', 217, 138, 3) };
  const cursor = image('cursor', 8, TOP + 8, 0);
  const curtain = scene.add.tileSprite(0, 0, 240, 8, key('collapse')).setOrigin(0).setDepth(D + 1).setScrollFactor(0).setVisible(false);
  const cracks = new Map<string, Phaser.GameObjects.Image>();
  const crackCell = (tile: number, x: number, y: number): void => {
    const at = `${x},${y}`;
    let cell = cracks.get(at);
    if (!cell) {
      cell = image('stress', x * 8, y * 8, tile).setOrigin(0);
      root.moveBelow(cell, buttons.hammer);
      cracks.set(at, cell);
    }
    cell.setFrame(tile).setVisible(tile !== 0);
  };

  const paint = (): void => game.layers.forEach((layer, i) => void (layer === CLEARED ? wall[i]!.setVisible(false) : wall[i]!.setFrame(layer)));
  const crack = (step: StressStep): void => {
    for (const [tile, x, y] of data?.stress[step.frame] ?? []) crackCell(tile, x - step.position * 3, y);
    if (step.frame === 6 && step.position === 7) for (const [tile, x, y] of data?.last ?? []) crackCell(tile, x - step.position * 3, y);
  };

  let tool: MiningTool = 'pickaxe';
  let x = 0;
  let y = 0;
  const choose = (next: MiningTool): void => {
    tool = next;
    buttons.hammer.setFrame(next === 'hammer' ? 1 : 0);
    buttons.pickaxe.setFrame(next === 'hammer' ? 2 : 3);
    se(sounds.toolSwitch);
  };
  /** La sacudida de cada golpe; una de cada cinco veces no se mueve nada. `hit`: con la herramienta y el destello. */
  const shake = async (hit: boolean): Promise<void> => {
    const still = !game.collapsed && Math.random() < 0.2;
    const effect = hit ? image(`hit_effect_${tool}`, x * 16 + 8, TOP + y * 16 + 8) : null;
    const swing = hit ? image(`hit_${tool}`, x * 16 + 24, TOP + y * 16, 0) : null;
    cursor.setVisible(false);
    let step = 0;
    await everyFrame(scene, () => {
      const to = SHAKE[step];
      if (to && !still) root.setPosition(to[0], to[1]);
      if (step === 3 || step === 9) effect?.setVisible(false);
      if (step === 3) swing?.setVisible(false);
      if (step === 6 || step === 12) effect?.setVisible(!game.collapsed);
      if (step === 6) swing?.setVisible(!game.collapsed);
      if (step === 12) swing?.setFrame(1).setX(swing.x + 7);
      return ++step >= SHAKE_FRAMES;
    }).done;
    root.setPosition(0, 0);
    effect?.destroy();
    swing?.destroy();
  };
  /** Lo que se acaba de desenterrar destella en blanco (BeginNormalPaletteFade desde el blanco). */
  const sparkle = (index: number): void => {
    const item = items[index];
    if (!item) return;
    se(sounds.sparkle);
    const flash = scene.add.image(item.x, item.y, item.texture.key).setOrigin(0).setTintFill(0xffffff);
    root.addAt(flash, root.getIndex(item) + 1);
    scene.tweens.add({ targets: flash, alpha: 0, duration: 400, onComplete: () => flash.destroy() });
  };

  let ticks = 0;
  const timer = scene.time.addEvent({ delay: 1000 / 60, loop: true, callback: () => void cursor.setFrame([0, 1, 2, 1][Math.floor(ticks++ / 8) % 4]!) });
  const fade = new ScreenFade(scene, BLACK, 1);
  await fade.to(BLACK, 0);
  // MINING_USE_DEFAULT_MESSAGE_BOX: sus textos, con el cuadro propio de la minería.
  if (c.ownMessageBox) ctx.dialog.setSkin({ sheet: key('message_box') });
  await ctx.say(tr('mining.start', { count: game.items.length }));
  while (!game.collapsed && !game.complete) {
    await runFrames<true>(ctx, (b) => {
      if (b.new('a')) return true;
      if (b.repeat('left')) x = Math.max(0, x - 1);
      else if (b.repeat('right')) x = Math.min(WALL.width - 1, x + 1);
      else if (b.repeat('up')) y = Math.max(0, y - 1);
      else if (b.repeat('down')) y = Math.min(WALL.height - 1, y + 1);
      else if (b.new('r')) choose('hammer');
      else if (b.new('l')) choose('pickaxe');
      cursor.setPosition(x * 16 + 8, TOP + y * 16 + 8);
      return undefined;
    });
    const hit = game.hit(tool, x, y);
    paint();
    crack(hit.stress);
    se(hit.blocked ? sounds.dugUp : sounds[tool]);
    for (const i of hit.found) sparkle(i);
    if (game.collapsed) se(sounds.collapse);
    await shake(true);
    if (!game.collapsed) cursor.setVisible(true);
  }
  cursor.setVisible(false);
  if (game.collapsed) {
    for (let i = 0; i < 6; i++) await shake(false);
    curtain.setVisible(true);
    let frame = 0;
    await everyFrame(scene, () => {
      curtain.setSize(240, (Math.floor(frame / 2) + 1) * 8);
      return ++frame >= 40;
    }).done;
    await ctx.say(tr('mining.collapsed'));
  } else await ctx.say(tr('mining.complete'));
  for (const i of [...game.found].sort((a, b) => a - b)) {
    await ctx.say(tr('mining.obtained', { item: c.itemName(i) }));
    if (!(await c.take(i))) await ctx.say(tr('mining.bag_full'));
  }
  if (c.ownMessageBox) ctx.dialog.setSkin(null);
  se(sounds.close);
  await fade.to(BLACK, 1);
  leaveHelp();
  timer.remove();
  curtain.destroy();
  root.destroy(true);
  fade.destroy();
};
