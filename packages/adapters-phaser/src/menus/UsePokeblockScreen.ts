import type Phaser from 'phaser';
import { CONDITION_ORDER, EMPTY_CONDITION, text as tr, textPages, type Condition, type ConditionStat, type PokemonData } from '@pokejs/core';
import { wrapText } from '../gba/GbaFonts';
import { GbaText, TEXT_COLORS } from '../gba/GbaText';
import { GbaWindow } from '../gba/GbaWindow';
import { runYesNo } from './GbaMenu';
import { drawGraph, loadConditionIcons } from './conditionGraph';
import { conditionGraphPoints, graphStep } from './conditionLogic';
import { BLACK, ScreenFade, everyFrame, wait, waitOrPress } from './screenFx';
import { FRAMES_PER_CHAR, getOptions } from './settings';
import { MENU_DEPTH, destroyAll, monName, textureKey, type MenuContext } from './ui';

const DIR = 'pokeblock';
export interface UsePokeblockOptions {
  readonly party: () => readonly PokemonData[];
  readonly blockName: string;
  /** Darle el Pokécubo: null si no se lo come (brillo al máximo). */
  readonly feed?: (partyIndex: number) => { readonly before: Condition; readonly after: Condition; readonly enhancements: Readonly<Record<ConditionStat, number>>; readonly reaction: number } | null;
}

/**
 * ChooseMonToGivePokeblock (use_pokeblock.c): el gráfico de condición del Pokémon elegido, la lista del equipo a la
 * derecha (Poké Balls y CANCEL), "¿X recibe un POKéCUBO?", la escena de comer y lo que mejoró.
 */
export const runUsePokeblock = async (ctx: MenuContext, options: UsePokeblockOptions): Promise<void> => {
  const { scene } = ctx;
  const depth = MENU_DEPTH + 40;
  const files = ['use_graph.png', 'use_updown.png', 'feeding_bg.png', 'case.png'];
  await ctx.load(() => {
    for (const f of files) if (!scene.textures.exists(textureKey(`${DIR}/${f}`))) scene.load.image(textureKey(`${DIR}/${f}`), ctx.asset(`${DIR}/${f}`));
    loadConditionIcons(ctx);
    if (!scene.textures.exists('cond:updown')) scene.load.spritesheet('cond:updown', ctx.asset(`${DIR}/use_updown.png`), { frameWidth: 32, frameHeight: 16 });
  });
  const party = options.party().filter((p) => !p.isEgg);
  const all = options.party();
  const objects: { destroy(): void }[] = [];
  const add = <T extends { destroy(): void }>(o: T): T => {
    objects.push(o);
    return o;
  };
  add(scene.add.rectangle(0, 0, 240, 160, 0x000000).setOrigin(0).setScrollFactor(0).setDepth(depth - 1));
  add(scene.add.image(0, 0, textureKey(`${DIR}/use_graph.png`)).setOrigin(0).setScrollFactor(0).setDepth(depth));
  // El relleno del pentágono (BG2 con la paleta de graph_data.pal fundida 11/4 sobre el fondo).
  const graph = add(scene.add.graphics().setScrollFactor(0).setDepth(depth + 1));
  const name = add(new GbaText(scene, 13 * 8, 8 + 1, '', { colors: TEXT_COLORS.dark }).setScrollFactor(0).setDepth(depth + 2));
  const nature = add(new GbaText(scene, 2, 14 * 8 + 1, '', { colors: TEXT_COLORS.white }).setScrollFactor(0).setDepth(depth + 4));
  let pic: Phaser.GameObjects.Image | null = null;
  // Lista: una Poké Ball por Pokémon (x 226), huecos (x 230) y CANCEL (x 222), cada 20 píxeles.
  const balls = all.map((_p, i) => add(scene.add.sprite(226, i * 20 + 8, 'pokenav:cond_ball', 0).setScrollFactor(0).setDepth(depth + 2)));
  for (let i = all.length; i < 6; i++) add(scene.add.image(230, i * 20 + 8, 'pokenav:cond_placeholder').setScrollFactor(0).setDepth(depth + 2));
  const cancel = add(scene.add.image(222, 6 * 20 + 8, 'pokenav:cond_cancel_1').setScrollFactor(0).setDepth(depth + 2));
  const selections = party.length + 1;
  let selection = 0;
  const partyIndex = (sel: number): number => all.indexOf(party[sel]!);

  const show = async (): Promise<void> => {
    balls.forEach((b, i) => b.setFrame(i === partyIndex(selection) && selection < party.length ? 0 : 1));
    cancel.setTexture(`pokenav:cond_cancel_${selection === party.length ? 0 : 1}`);
    pic?.destroy();
    pic = null;
    const mon = party[selection];
    if (!mon) {
      name.setText('');
      nature.setText('');
      graph.clear();
      return;
    }
    const species = ctx.catalog.species.get(mon.speciesId);
    const front = species ? (mon.shiny ? species.sprites.frontShiny : species.sprites.front) : null;
    if (front) {
      if (!scene.textures.exists(textureKey(front))) await ctx.load(() => scene.load.spritesheet(textureKey(front), ctx.asset(front), { frameWidth: 64, frameHeight: 64 }));
      pic = scene.add.image(38, 104, textureKey(front), 0).setScrollFactor(0).setDepth(depth + 2);
    }
    name.setText(`${monName(ctx.catalog, mon)}/${tr('gText_LevelSymbol')}${mon.level}`);
    nature.setText(`${tr('use_pokeblock.sText_NatureSlash')}${tr(`nature.${mon.nature}`)}`);
    drawGraph(graph, conditionGraphPoints({ ...EMPTY_CONDITION, ...mon.condition }));
  };

  // Ventana de texto (WIN_TEXT 1,17 de 28×2 con DrawTextBorderOuter).
  let box: GbaWindow | null = null;
  const msg = add(new GbaText(scene, 8, 17 * 8 + 1, '', { colors: TEXT_COLORS.dark }).setScrollFactor(0).setDepth(depth + 6));
  const say = (value: string): void => {
    box ??= add(new GbaWindow(scene, { left: 1, top: 17, width: 28, height: 2 }, { depth: depth + 5 }));
    box.setVisible(true);
    msg.setText(value).setVisible(true);
  };
  const unsay = (): void => {
    box?.setVisible(false);
    msg.setText('');
  };

  const fade = new ScreenFade(scene, BLACK, 1);
  try {
    await show();
    await fade.to(BLACK, 0);
    for (;;) {
      const b = await ctx.input.next();
      if (b === 'up' || b === 'down') {
        ctx.sound('select');
        selection = (selection + (b === 'down' ? 1 : selections - 1)) % selections;
        await show();
        continue;
      }
      if (b === 'b' || (b === 'a' && selection === party.length)) {
        ctx.sound('select');
        break;
      }
      if (b !== 'a' || !options.feed) continue;
      ctx.sound('select');
      const mon = party[selection]!;
      // AskUsePokeblock: "X gets a POKéBLOCK?" y SÍ/NO en 24,11.
      say(`${monName(ctx.catalog, mon)}${tr('use_pokeblock.sText_GetsAPokeBlockQuestion')}`);
      const yes = await runYesNo(ctx, 24, 11, depth + 10);
      if (!yes) {
        unsay();
        continue;
      }
      const result = options.feed(partyIndex(selection));
      if (!result) {
        say(tr('use_pokeblock.sText_WontEatAnymore'));
        await ctx.input.next(['a', 'b']);
        unsay();
        continue;
      }
      unsay();
      await fade.to(BLACK, 1);
      // La escena de comer trae su propio fundido: esta pantalla se esconde mientras tanto.
      const toggle = (on: boolean): void => {
        for (const o of objects) (o as unknown as { setVisible?: (v: boolean) => void }).setVisible?.(on);
        pic?.setVisible(on);
      };
      toggle(false);
      fade.set(BLACK, 0);
      await feedingScene(ctx, mon, options.blockName, result.reaction, depth + 20);
      fade.set(BLACK, 1);
      toggle(true);
      (box as GbaWindow | null)?.setVisible(false);
      // ShowPokeblockResults: el gráfico pasa a la nueva condición y se dice qué mejoró.
      const [from, to] = [conditionGraphPoints(result.before), conditionGraphPoints(result.after)];
      drawGraph(graph, from);
      await fade.to(BLACK, 0);
      await ctx.input.next(['a', 'b']);
      for (let step = 0; step < 10; step++) {
        drawGraph(graph, graphStep(from, to, step));
        await wait(scene, 1);
      }
      // LoadAndCreateUpDownSprites: una flecha en cada condición que subió.
      // sUpDownCoordsOnGraph: junto al nombre de cada condición.
      const UPDOWN: Readonly<Record<ConditionStat, readonly [number, number]>> = { cool: [156, 36], tough: [117, 59], smart: [117, 118], cute: [197, 118], beauty: [197, 59] };
      const arrows = CONDITION_ORDER.map((stat) =>
        result.enhancements[stat] !== 0 ? add(scene.add.sprite(UPDOWN[stat][0], UPDOWN[stat][1], 'cond:updown', result.enhancements[stat] > 0 ? 0 : 1).setScrollFactor(0).setDepth(depth + 3)) : null,
      );
      await wait(scene, 16);
      const enhanced = CONDITION_ORDER.filter((stat) => result.enhancements[stat] !== 0);
      const label: Record<ConditionStat, string> = { cool: 'gText_Coolness', tough: 'gText_Toughness', smart: 'gText_Smartness', cute: 'gText_Cuteness', beauty: 'gText_Beauty' };
      if (enhanced.length === 0) say(tr('use_pokeblock.sText_NothingChanged'));
      for (let i = 0; i < Math.max(1, enhanced.length); i++) {
        const stat = enhanced[i];
        if (stat) say(`${tr(label[stat])}${tr('use_pokeblock.sText_WasEnhanced')}`);
        await ctx.input.next(['a', 'b']);
      }
      for (const a of arrows) a?.destroy();
      unsay();
      break;
    }
    await fade.to(BLACK, 1);
  } finally {
    fade.destroy();
    destroyAll(objects);
  }
};

/**
 * PreparePokeblockFeedScene (pokeblock_feed.c): el Pokémon (de frente, mirando a la derecha) en 48,80, el estuche
 * en 188,100, el Pokécubo que sale volando hacia él, el salto con su grito y "X ate / happily ate / disdainfully ate".
 */
const feedingScene = async (ctx: MenuContext, mon: PokemonData, blockName: string, reaction: number, depth: number): Promise<void> => {
  const { scene } = ctx;
  const objects: { destroy(): void }[] = [];
  objects.push(scene.add.image(0, 0, textureKey(`${DIR}/feeding_bg.png`)).setOrigin(0).setScrollFactor(0).setDepth(depth));
  const species = ctx.catalog.species.get(mon.speciesId);
  const front = species ? (mon.shiny ? species.sprites.frontShiny : species.sprites.front) : null;
  const pic = front && scene.textures.exists(textureKey(front)) ? scene.add.image(48, 80, textureKey(front), 0).setFlipX(true).setScrollFactor(0).setDepth(depth + 1) : null;
  if (pic) objects.push(pic);
  objects.push(scene.add.image(188, 100, textureKey(`${DIR}/case.png`)).setScrollFactor(0).setDepth(depth + 1));
  const fade = new ScreenFade(scene, BLACK, 1);
  try {
    await fade.to(BLACK, 0);
    await wait(scene, 30);
    // SpriteCB_ThrownPokeblock: 4 px a la izquierda por imagen, sube y cae (velocidad -12, +1 cada imagen hasta 10).
    const block = scene.add.image(174, 84, textureKey(`${DIR}/case.png`)).setScale(0.15).setScrollFactor(0).setDepth(depth + 2);
    objects.push(block);
    let speed = -12;
    await new Promise<void>((resolve) => {
      everyFrame(scene, () => {
        block.x -= 4;
        block.y += speed;
        speed++;
        if (speed === 10) {
          block.setVisible(false);
          resolve();
          return true;
        }
        return false;
      });
    });
    // StartMonJumpForPokeblock: salta hacia el Pokécubo (4 px por imagen) y grita en lo alto.
    if (pic) {
      let s = -8;
      await new Promise<void>((resolve) => {
        everyFrame(scene, () => {
          pic.x += 4;
          pic.y += s;
          s++;
          if (s === 0) void ctx.audio?.playCry(String(mon.speciesId));
          if (s === 9) {
            resolve();
            return true;
          }
          return false;
        });
      });
    }
    await wait(scene, 30);
    // Task_PrintAtePokeblockMessage (ventana 1,15 de 28×4).
    const key = reaction > 0 ? 'pokeblock_feed.sText_Var1HappilyAteVar2' : reaction < 0 ? 'pokeblock_feed.sText_Var1DisdainfullyAteVar2' : 'pokeblock_feed.sText_Var1AteTheVar2';
    objects.push(new GbaWindow(scene, { left: 1, top: 15, width: 28, height: 4 }, { frame: 'dialog', depth: depth + 3 }));
    const line = wrapText('normal', textPages(key, { STR_VAR_1: monName(ctx.catalog, mon), STR_VAR_2: blockName }).join('\n'), 28 * 8);
    const t = new GbaText(scene, 8, 15 * 8 + 1, '', { colors: TEXT_COLORS.dark }).setScrollFactor(0).setDepth(depth + 4);
    objects.push(t);
    const perChar = FRAMES_PER_CHAR[getOptions().textSpeed] ?? 1;
    let n = 0;
    while (n < line.length) {
      if (await waitOrPress(ctx, perChar, ['a', 'b'])) n = line.length;
      else n++;
      t.setText(line.slice(0, n));
    }
    await ctx.input.next(['a', 'b']);
    await fade.to(BLACK, 1);
  } finally {
    fade.destroy();
    destroyAll(objects);
  }
};
