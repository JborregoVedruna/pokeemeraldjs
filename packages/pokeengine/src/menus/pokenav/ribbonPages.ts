import type Phaser from 'phaser';
import { hasText, text as tr, type RankedMon } from '@pokejs/core';
import { measureText } from '../../gba/GbaFonts';
import { Layer, runFrames } from '../frameScreen';
import { everyFrame } from '../screenFx';
import { runMonList } from './monListPage';
import { monPicture, monTextPieces } from './monText';
import { firstRibbon, moveRibbon, ribbonAt, ribbonCell, ribbonGrid, ribbonPositions } from './ribbonGrid';
import { DEPTH, slide, type PokenavShell } from './shell';

const PALETTES = [1, 2, 3, 4, 5];
const PICTURE = { on: 40, off: -32, y: 104 } as const;

/** Cuál se ve y cuántos hay (`  1/ 12`). */
const countText = (index: number, total: number): string => `${String(index + 1).padStart(3, ' ')}/${String(total).padStart(3, ' ')}`;

/** Las cintas de un Pokémon (pokenav_ribbons_summary.c): se pasa de uno a otro y, con A, se mira cada cinta. Devuelve por dónde iba. */
const runRibbonSummary = async (shell: PokenavShell, mons: readonly RankedMon[], start: number): Promise<number> => {
  const { ctx, data: { ribbons: data } } = shell;
  const { scene } = ctx;
  await ctx.load(() => {
    if (!scene.textures.exists('pokenav:ribbon_summary')) scene.load.image('pokenav:ribbon_summary', ctx.asset('pokenav/ribbon_summary.png'));
    for (const p of PALETTES) {
      if (!scene.textures.exists(`pokenav:ribbon_small_${p}`)) scene.load.spritesheet(`pokenav:ribbon_small_${p}`, ctx.asset(`pokenav/ribbon_small_${p}.png`), { frameWidth: 16, frameHeight: 16 });
      if (!scene.textures.exists(`pokenav:ribbon_big_${p}`)) scene.load.spritesheet(`pokenav:ribbon_big_${p}`, ctx.asset(`pokenav/ribbon_big_${p}.png`), { frameWidth: 32, frameHeight: 32 });
    }
  });
  const layer = new Layer(scene, 'pokenav', DEPTH.text);
  const window = (x: number, y: number, width: number, height: number, fill: number): Phaser.GameObjects.Rectangle => layer.keep(scene.add.rectangle(x, y, width, height, fill).setOrigin(0).setDepth(DEPTH.device).setScrollFactor(0));
  layer.image('ribbon_summary', 0, 0, DEPTH.back, 0);
  window(8, 40, 56, 16, data.index.fill);
  window(112, 8, 104, 16, data.name.fill);
  window(96, 104, 128, 32, data.description.fill);
  const picture = layer.keep(scene.add.image(PICTURE.on, PICTURE.y, '__DEFAULT').setDepth(DEPTH.icons).setScrollFactor(0));
  const big = layer.image('ribbon_summary', 0, 0, DEPTH.sprites).setVisible(false);
  const lines = [0, 1].map((i) => layer.text('', 96, 105 + 16 * i, { colors: data.description }));
  const describe = (first: string, second = ''): void => {
    lines[0]?.setText(first);
    lines[1]?.setText(second);
  };

  let index = start;
  let position = 0;
  let mon = mons[index]?.mon;
  let grid = ribbonGrid(data.icons, mon?.ribbons ?? []);
  let content = new Layer(scene, 'pokenav', DEPTH.text);
  const showCount = (): void => describe(tr('pokenav.ribbon_count', { count: mon?.ribbons?.length ?? 0 }));
  const showMon = async (): Promise<void> => {
    mon = mons[index]?.mon;
    if (!mon) return;
    const key = await monPicture(ctx, mon);
    if (key) picture.setTexture(key, 0);
    grid = ribbonGrid(data.icons, mon.ribbons ?? []);
    position = firstRibbon(grid);
    content.destroy();
    content = new Layer(scene, 'pokenav', DEPTH.text);
    for (const p of monTextPieces(ctx, mon, data.name)) content.text(p.text, 112 + p.x, 9, { colors: p.colors, ...(p.font ? { font: p.font } : {}) });
    const label = countText(index, mons.length);
    content.text(label, 8 + Math.floor((56 - measureText('normal', label)) / 2), 41, { colors: data.index });
    for (const at of ribbonPositions(grid)) {
      const ribbon = ribbonAt(grid, at);
      const { column, row } = ribbonCell(at);
      if (ribbon) content.image(`ribbon_small_${ribbon.palette}`, 88 + column * 16, 32 + row * 16, DEPTH.device, 0).setFrame(ribbon.icon);
    }
    showCount();
  };
  /** La cinta elegida crece hasta 32×32 o vuelve a su tamaño, en cuatro fotogramas. */
  const zoom = async (direction: 'in' | 'out'): Promise<void> => {
    const ribbon = ribbonAt(grid, position);
    if (!ribbon) return;
    const { column, row } = ribbonCell(position);
    if (direction === 'in') big.setTexture(`pokenav:ribbon_big_${ribbon.palette}`, ribbon.icon).setPosition(96 + column * 16, 40 + row * 16).setVisible(true);
    await everyFrame(scene, (f) => {
      big.setScale(direction === 'in' ? 0.5 + f / 8 : 1 - f / 8);
      return f >= 4;
    }).done;
    if (direction === 'out') big.setVisible(false);
  };
  const select = async (): Promise<void> => {
    await zoom('in');
    const id = ribbonAt(grid, position)?.id ?? '';
    const [first, second] = hasText(`ribbon.${id}`) ? tr(`ribbon.${id}`).split('\n') : [];
    describe(first ?? '', second);
  };

  shell.setHelp('ribbons_list');
  await showMon();
  await shell.fade('in');
  let looking = false;
  for (;;) {
    const button = await runFrames(ctx, (b) => {
      if (b.new('b')) return 'b';
      if (!looking) return b.repeat('up', 10, 3) && index > 0 ? 'up' : b.repeat('down', 10, 3) && index < mons.length - 1 ? 'down' : b.new('a') ? 'a' : undefined;
      return (['up', 'down', 'left', 'right'] as const).find((d) => b.repeat(d, 10, 3) && moveRibbon(grid, position, d) !== position);
    });
    ctx.audio?.playSound('se_select');
    if (button === 'b') {
      if (!looking) break;
      await zoom('out');
      showCount();
      shell.setHelp('ribbons_list');
      looking = false;
    } else if (button === 'a') {
      looking = true;
      await select();
      shell.setHelp('ribbons_check');
    } else if (looking) {
      await zoom('out');
      position = moveRibbon(grid, position, button);
      await select();
    } else {
      await slide(scene, PICTURE.on, PICTURE.off, 6, (x) => picture.setX(x));
      index += button === 'up' ? -1 : 1;
      await showMon();
      await slide(scene, PICTURE.off, PICTURE.on, 6, (x) => picture.setX(x));
    }
  }
  await shell.fade('out');
  content.destroy();
  layer.destroy();
  return index;
};

/** CINTAS (pokenav_ribbons_list.c): los Pokémon que tienen alguna, con cuántas, y las de cada uno. */
export const runRibbons = async (shell: PokenavShell, mons: readonly RankedMon[]): Promise<void> => {
  const { list, info } = shell.data.ribbons;
  let start = 0;
  for (let first = true; ; first = false) {
    shell.setHelp('ribbons_mon_list');
    const picked = await runMonList(shell, {
      image: 'ribbon_list', mons: mons.map((m) => m.mon), start, colors: list, info,
      describe: (i) => [{ text: countText(i, mons.length), center: true }],
      tail: (mon) => String(mon.ribbons?.length ?? 0),
      headers: () => (first ? shell.showMain('ribbons', { top: 16 }) : Promise.resolve()),
    });
    if (picked === null) return;
    start = await runRibbonSummary(shell, mons, picked);
  }
};
