import { text as tr, textPages, type ContestController } from '@pokejs/core';
import { measureText, wrapText } from '../gba/GbaFonts';
import { GbaText, TEXT_COLORS } from '../gba/GbaText';
import { BLACK, ScreenFade, wait, waitOrPress } from './screenFx';
import { FRAMES_PER_CHAR, getOptions } from './settings';
import { MENU_DEPTH, destroyAll, textureKey, type MenuContext } from './ui';

const DIR = 'contest';

/**
 * ShowContestResults (contest_util.c): "Announcing the results!", los resultados de la primera ronda y de las
 * actuaciones con sus barras, y "{entrenador}'s {Pokémon} won!" con el estandarte y el ganador.
 */
export const runContestResults = async (ctx: MenuContext, controller: ContestController): Promise<void> => {
  const { scene } = ctx;
  const depth = MENU_DEPTH + 20;
  const { entry, game } = controller;
  const standings = entry.standings ?? game.finalStandings();
  const titleCat = `results_title_${entry.category}`;
  const files = ['results_bg', 'results_interface', 'results_winner_banner', titleCat];
  await ctx.load(() => {
    for (const f of files) if (!scene.textures.exists(textureKey(`${DIR}/${f}.png`))) scene.load.image(textureKey(`${DIR}/${f}.png`), ctx.asset(`${DIR}/${f}.png`));
  });
  const objects: { destroy(): void }[] = [];
  const add = <T extends { destroy(): void }>(o: T): T => {
    objects.push(o);
    return o;
  };
  add(scene.add.rectangle(0, 0, 240, 160, 0x000000).setOrigin(0).setScrollFactor(0).setDepth(depth - 1));
  for (const f of ['results_bg', 'results_interface', titleCat]) {
    if (scene.textures.exists(textureKey(`${DIR}/${f}.png`))) add(scene.add.image(0, 0, textureKey(`${DIR}/${f}.png`)).setOrigin(0).setScrollFactor(0).setDepth(depth));
  }
  // Una fila por participante: nombre, entrenador y la barra de puntos.
  const rowY = (i: number): number => 40 + i * 24;
  entry.contestants.forEach((c, i) => {
    add(new GbaText(scene, 8, rowY(i), c.nickname, { font: 'narrow', colors: TEXT_COLORS.dark }).setScrollFactor(0).setDepth(depth + 1));
    const trainer = `${tr('gText_Slash')}${c.trainerName}`;
    add(new GbaText(scene, 96 - measureText('narrow', trainer), rowY(i), trainer, { font: 'narrow', colors: TEXT_COLORS.dark }).setScrollFactor(0).setDepth(depth + 1));
  });
  const bars = entry.contestants.map((_c, i) => add(scene.add.rectangle(100, rowY(i) + 4, 0, 6, 0xf85888).setOrigin(0).setScrollFactor(0).setDepth(depth + 1)));
  const bars2 = entry.contestants.map((_c, i) => add(scene.add.rectangle(100, rowY(i) + 4, 0, 6, 0x5878f8).setOrigin(0).setScrollFactor(0).setDepth(depth + 1)));
  const max = Math.max(1, ...standings.total.map((t) => Math.abs(t)));
  const msg = add(new GbaText(scene, 8, 136, '', { colors: TEXT_COLORS.dark }).setScrollFactor(0).setDepth(depth + 2));
  const say = async (key: string, vars: Record<string, string> = {}): Promise<void> => {
    const shown = wrapText('normal', textPages(key, vars).join('\n'), 224);
    const perChar = FRAMES_PER_CHAR[getOptions().textSpeed] ?? 1;
    let n = 0;
    while (n < shown.length) {
      if (await waitOrPress(ctx, perChar, ['a', 'b'])) n = shown.length;
      else n++;
      msg.setText(shown.slice(0, n));
    }
    await ctx.input.next(['a', 'b']);
  };
  const grow = async (which: typeof bars, values: readonly number[], offset: readonly number[]): Promise<void> => {
    for (let step = 1; step <= 30; step++) {
      which.forEach((b, i) => {
        const w = Math.max(0, ((values[i] ?? 0) * 132 * step) / 30 / max);
        b.setX(100 + offset[i]!).setSize(w, 6);
      });
      await wait(scene, 1);
    }
  };
  const fade = new ScreenFade(scene, BLACK, 1);
  try {
    await fade.to(BLACK, 0);
    await say('gText_AnnouncingResults');
    await say('gText_PreliminaryResults');
    await grow(bars, game.round1, [0, 0, 0, 0]);
    await say('gText_Round2Results');
    const offsets = game.round1.map((r) => Math.max(0, (r * 132) / max));
    await grow(bars2, standings.round2, offsets);
    const winner = standings.place.indexOf(0);
    const w = entry.contestants[winner];
    if (scene.textures.exists(textureKey(`${DIR}/results_winner_banner.png`))) add(scene.add.image(0, 0, textureKey(`${DIR}/results_winner_banner.png`)).setOrigin(0).setScrollFactor(0).setDepth(depth + 3));
    const species = w ? ctx.catalog.species.get(w.species as never) : undefined;
    const front = species?.sprites.front;
    if (front) {
      if (!scene.textures.exists(textureKey(front))) await ctx.load(() => scene.load.spritesheet(textureKey(front), ctx.asset(front), { frameWidth: 64, frameHeight: 64 }));
      add(scene.add.image(120, 72, textureKey(front), 0).setScrollFactor(0).setDepth(depth + 4));
    }
    ctx.audio?.playMusic('mus_contest_winner');
    await say('gText_ContestantsMonWon', { STR_VAR_1: w?.trainerName ?? '', STR_VAR_2: w?.nickname ?? '' });
    await fade.to(BLACK, 1);
  } finally {
    fade.destroy();
    destroyAll(objects);
  }
};
