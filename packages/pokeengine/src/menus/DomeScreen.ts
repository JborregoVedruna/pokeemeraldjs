import Phaser from 'phaser';
import { text as tr, type DomeTreeView } from '@pokejs/core';
import { measureText } from '../gba/GbaFonts';
import { GbaText, TEXT_COLORS, type TextColors } from '../gba/GbaText';
import { BLACK, ScreenFade } from './screenFx';
import { MENU_DEPTH, textureKey, type MenuContext } from './ui';

/**
 * El cuadro del torneo del Domo Batalla (battle_dome.c, CB2_TourneyTree) con los gráficos que exporta `domeScreen`:
 * el cuadro con los nombres (los eliminados en gris, el jugador en rojo) y las líneas de avance encendidas
 * (DrawTourneyAdvancementLine), las Poké Balls que abren la ficha de cada participante (DisplayTrainerInfoOnCard: su
 * dibujo, sus tres Pokémon, potencial, estilo y estadísticas) y de cada combate (DisplayMatchInfoOnCard: los dos con
 * sus Pokémon y quién ganó y cómo), y el botón de salir.
 */

const D = (name: string) => `dome/${name}.png`;
const NAME_COLORS: TextColors = { fg: 0xffffff, shadow: 0x5a5a52 };
const OUT_COLORS: TextColors = { fg: 0xa4a49c, shadow: 0x5a5a52 };
const PLAYER_COLORS: TextColors = { fg: 0xd5d5cd, shadow: 0xe60808 };
const CARD_COLORS = TEXT_COLORS.dark;

/** sInfoTrainerMonX/Y (ficha de participante) y sLeft/RightTrainerMonX/Y (ficha de combate). */
const INFO_MON = [[104, 38], [136, 62], [104, 78]] as const;
const LEFT_MON = [[96, 56], [96, 80], [96, 104]] as const;
const RIGHT_MON = [[144, 56], [144, 80], [144, 104]] as const;

/** El icono de una especie, o `null`. */
const icon = (ctx: MenuContext, species: string): string | null => ctx.catalog.species.get(species)?.sprites.icon ?? null;

/** El cuadro del torneo del Domo, con lo que se sabe de cada uno. */
export const runDomeTree = async (ctx: MenuContext, view: DomeTreeView): Promise<void> => {
  const { scene } = ctx;
  const { playerPics } = await ctx.app.queries.gameConfig();
  const pics = view.trainers.map((t) => t.sprite ?? (t.player ? playerPics[ctx.app.session?.player?.data.gender ?? 'male'] : null));
  const icons = view.trainers.flatMap((t) => t.species.map((s) => icon(ctx, s)));
  await ctx.load(() => {
    for (const n of ['tree', 'card', 'match_card', 'line_down', 'line_up']) if (!scene.textures.exists(textureKey(D(n)))) scene.load.image(textureKey(D(n)), ctx.asset(D(n)));
    if (!scene.textures.exists(textureKey(D('tree_tiles')))) scene.load.spritesheet(textureKey(D('tree_tiles')), ctx.asset(D('tree_tiles')), { frameWidth: 8, frameHeight: 8 });
    if (!scene.textures.exists(textureKey(D('ball')))) scene.load.spritesheet(textureKey(D('ball')), ctx.asset(D('ball')), { frameWidth: 16, frameHeight: 16 });
    for (const b of ['cancel', 'exit']) if (!scene.textures.exists(textureKey(D(b)))) scene.load.spritesheet(textureKey(D(b)), ctx.asset(D(b)), { frameWidth: 32, frameHeight: 16 });
    for (const p of pics) if (p && !scene.textures.exists(textureKey(p))) scene.load.spritesheet(textureKey(p), ctx.asset(p), { frameWidth: 64, frameHeight: 64 });
    for (const i of icons) if (i && !scene.textures.exists(textureKey(i))) scene.load.spritesheet(textureKey(i), ctx.asset(i), { frameWidth: 32, frameHeight: 32 });
  });
  const depth = MENU_DEPTH + 40;
  const root = scene.add.container(0, 0).setScrollFactor(0).setDepth(depth);
  const fade = new ScreenFade(scene, BLACK, 1);
  const text = (c: Phaser.GameObjects.Container, x: number, y: number, s: string, colors: TextColors, font: 'normal' | 'short' = 'short', letterSpacing = 0): GbaText => {
    const t = new GbaText(scene, x, y, s, { colors, font, letterSpacing });
    c.add(t);
    return t;
  };
  const textWidth = (s: string, font: 'normal' | 'short', spacing = 0): number => measureText(font, s) + spacing * Math.max(0, [...s].length - 1);

  // ---- el cuadro
  const tree = scene.add.container(0, 0);
  root.add(tree);
  tree.add(scene.add.image(0, 0, textureKey(D('tree'))).setOrigin(0));
  // El brillo: BG2 (arriba de la línea 91) y BG3 (abajo, por el efecto de línea de barrido que le cambia la prioridad),
  // que bajan y suben medio píxel por fotograma; BG3 empieza 11 píxeles más abajo (ChangeBgY(3, 0xB00)).
  const glows: { s: Phaser.GameObjects.TileSprite; x: number; y: number; down: boolean }[] = [];
  let scroll = 0;
  const drawLines = (list: readonly (readonly number[])[]): void => {
    for (const [x = 0, y = 0] of list) {
      const down = y * 8 < 91;
      const s = scene.add.tileSprite(x * 8, y * 8, 8, 8, textureKey(D(down ? 'line_down' : 'line_up'))).setOrigin(0);
      glows.push({ s, x: x * 8, y: y * 8, down });
      tree.add(s);
    }
    for (const [x = 0, y = 0, entry = 0] of list) {
      const img = scene.add.image(x * 8, y * 8, textureKey(D('tree_tiles')), entry & 0x3ff).setOrigin(0);
      if (entry & 0x400) img.setFlipX(true);
      if (entry & 0x800) img.setFlipY(true);
      tree.add(img);
    }
  };
  const glowTimer = scene.time.addEvent({
    delay: 1000 / 60, loop: true,
    callback: () => {
      scroll += 0.5;
      for (const g of glows) g.s.setTilePosition(g.x, g.down ? g.y - scroll : g.y + 11 + scroll);
    },
  });
  drawLines(view.lines);
  // gText_BattleTourney centrado en 0x70 desde la casilla 8, con separación 2.
  const title = tr('gText_BattleTourney');
  text(tree, 64 + Math.floor((0x70 - textWidth(title, 'short', 2)) / 2), 8 + 1, title, NAME_COLORS, 'short', 2);
  const names = view.trainers.map((t, i) => {
    const [side = 0, y = 0] = view.namePositions[i] ?? [];
    const colors = t.player ? PLAYER_COLORS : t.out ? OUT_COLORS : NAME_COLORS;
    const x = side === 0 ? 0x3d - textWidth(t.name, 'short', 2) : 22 * 8 + 3;
    return text(tree, x, 24 + y, t.name, colors, 'short', 2);
  });
  const interactive = view.mode === 'tree' || view.mode === 'previous';
  const balls: Phaser.GameObjects.Image[] = [];
  let exit: Phaser.GameObjects.Image | null = null;
  if (interactive) {
    for (const [x = 0, y = 0] of view.pokeballCoords) {
      const b = scene.add.image(x, y, textureKey(D('ball')), 0);
      balls.push(b);
      tree.add(b);
    }
    exit = scene.add.image(218, 12, textureKey(D(view.mode === 'previous' ? 'exit' : 'cancel')), 0);
    tree.add(exit);
  }

  // ---- las fichas
  const card = scene.add.container(0, 0).setVisible(false);
  root.add(card);
  const showTrainerCard = (i: number): void => {
    card.removeAll(true);
    const t = view.trainers[i];
    if (!t) return;
    card.add(scene.add.image(0, 0, textureKey(D('card'))).setOrigin(0));
    const pic = pics[i];
    if (pic && scene.textures.exists(textureKey(pic))) card.add(scene.add.image(48, 64, textureKey(pic), 0));
    t.species.forEach((s, k) => {
      const ic = icon(ctx, s);
      const [mx, my] = INFO_MON[k] ?? [0, 0];
      if (ic && scene.textures.exists(textureKey(ic))) card.add(scene.add.image(mx, my, textureKey(ic), 0));
      const name = ctx.catalog.species.get(s)?.name ?? s;
      // Los nombres en sus ventanas (16,5), (19,7) con x 7 y (16,10); y 0, 4 y 0.
      const pos = [[16 * 8, 5 * 8], [19 * 8 + 7, 7 * 8 + 4], [16 * 8, 10 * 8]][k] ?? [0, 0];
      text(card, pos[0] ?? 0, (pos[1] ?? 0) + 1, name, CARD_COLORS, 'short');
    });
    text(card, 16 + Math.floor((0xd0 - textWidth(t.title, 'short', 2)) / 2), 16 + 1, t.title, CARD_COLORS, 'short', 2);
    text(card, 16, 12 * 8 + 4, tr(t.potential), CARD_COLORS, 'normal');
    text(card, 16, 12 * 8 + 20, tr(t.style), CARD_COLORS, 'normal');
    text(card, 16, 12 * 8 + 36, tr(t.stats), CARD_COLORS, 'normal');
  };
  const showMatchCard = (m: number): void => {
    card.removeAll(true);
    const match = view.matches[m];
    if (!match) return;
    card.add(scene.add.image(0, 0, textureKey(D('match_card'))).setOrigin(0));
    const [a = -1, b = -1] = match.trainers;
    for (const [idx, px, mons] of [[a, 48, LEFT_MON], [b, 192, RIGHT_MON]] as const) {
      const t = view.trainers[idx];
      if (!t) continue;
      const pic = pics[idx];
      if (pic && scene.textures.exists(textureKey(pic))) card.add(scene.add.image(px, 88, textureKey(pic), 0));
      t.species.forEach((s, k) => {
        const ic = icon(ctx, s);
        const [mx, my] = mons[k] ?? [0, 0];
        if (ic && scene.textures.exists(textureKey(ic))) card.add(scene.add.image(mx, my, textureKey(ic), 0));
      });
      const left = idx === a ? 2 * 8 : 20 * 8;
      text(card, left + Math.floor((0x40 - textWidth(t.name, 'short', 2)) / 2), 5 * 8 + 2, t.name, CARD_COLORS, 'short', 2);
    }
    const head = tr(match.title);
    text(card, 5 * 8 + Math.floor((0xa0 - textWidth(head, 'short', 2)) / 2), 2 * 8 + 2, head, CARD_COLORS, 'short', 2);
    const win = tr(match.result, match.vars);
    text(card, 2 * 8 + Math.floor((26 * 8 - textWidth(win, 'normal')) / 2), 16 * 8, win, CARD_COLORS, 'normal');
  };

  try {
    if (view.mode === 'opponent') {
      tree.setVisible(false);
      showTrainerCard(view.opponent);
      card.setVisible(true);
      await fade.to(BLACK, 0, 16);
      await ctx.input.next(['a', 'b']);
      ctx.sound('select');
    } else {
      await fade.to(BLACK, 0, 16);
      if (!interactive) {
        // Task_HandleStaticTourneyTreeInput: los eliminados de esta ronda en gris, las líneas nuevas y 64 fotogramas.
        for (const i of view.revealOut ?? []) {
          const t = view.trainers[i];
          if (t && names[i]) names[i]!.setColors(t.player ? PLAYER_COLORS : OUT_COLORS);
        }
        drawLines(view.revealLines ?? []);
        await new Promise<void>((r) => scene.time.delayedCall((64 * 1000) / 60, () => r()));
        await ctx.input.next(['a', 'b']);
        ctx.sound('select');
      } else {
        // El cursor: las Poké Balls (16 participantes y 15 combates) y el botón de salir (el último).
        const points = [...view.pokeballCoords.map(([x = 0, y = 0]) => ({ x, y })), { x: 218, y: 12 }];
        let cursor = points.length - 1;
        const paint = (): void => {
          balls.forEach((b, i) => b.setFrame(i === cursor ? 1 : 0));
          exit?.setFrame(cursor === points.length - 1 ? 1 : 0);
        };
        paint();
        for (;;) {
          const btn = await ctx.input.next(['a', 'b', 'up', 'down', 'left', 'right']);
          if (btn === 'b') { ctx.sound('select'); break; }
          if (btn === 'a') {
            ctx.sound('select');
            if (cursor === points.length - 1) break;
            if (cursor < view.trainers.length) showTrainerCard(cursor);
            else showMatchCard(cursor - view.trainers.length);
            tree.setVisible(false);
            card.setVisible(true);
            await ctx.input.next(['a', 'b']);
            ctx.sound('select');
            card.setVisible(false);
            tree.setVisible(true);
            continue;
          }
          // UpdateTourneyTreeCursor: el punto más cercano en esa dirección.
          const here = points[cursor]!;
          const dir = ({ up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] } as Record<string, number[]>)[btn] ?? [0, 0];
          let best = -1;
          let bestScore = Infinity;
          points.forEach((p, i) => {
            if (i === cursor) return;
            const dx = p.x - here.x;
            const dy = p.y - here.y;
            const along = dx * (dir[0] ?? 0) + dy * (dir[1] ?? 0);
            if (along <= 0) return;
            const across = Math.abs(dx * (dir[1] ?? 0)) + Math.abs(dy * (dir[0] ?? 0));
            const score = along + across * 2;
            if (score < bestScore) { bestScore = score; best = i; }
          });
          if (best >= 0) { cursor = best; ctx.sound('select'); paint(); }
        }
      }
    }
    await fade.to(BLACK, 1, 16);
  } finally {
    glowTimer.remove();
    root.destroy(true);
    fade.destroy();
  }
};
