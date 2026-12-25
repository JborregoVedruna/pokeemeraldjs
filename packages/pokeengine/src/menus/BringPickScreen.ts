import Phaser from 'phaser';
import { feature, shownSpecies, text as tr, type BringPickView, type PokemonData } from '@pokejs/core';
import { fontToFit, measureText, type GbaFontId } from '../gba/GbaFonts';
import { GbaText, type TextColors } from '../gba/GbaText';
import { runGbaMenu } from './GbaMenu';
import { sine } from './frameScreen';
import { BLACK, ScreenFade } from './screenFx';
import { runSummary } from './SummaryScreen';
import { MENU_DEPTH, destroyAll, lookSpecies, monName, textureKey, type MenuContext } from './ui';

/** data/bring_pick.json: los colores de sus textos en cada aspecto y el dibujo de cada tipo. */
interface BringPickData {
  readonly colors: Readonly<Record<string, Readonly<Record<'player' | 'chosen' | 'enemy' | 'help' | 'order', TextColors>>>>;
  readonly types: Readonly<Record<string, number>>;
}

const DATA_KEY = 'bring_pick:data';
const D = MENU_DEPTH + 40;
const SIZE = 6;
const UNKNOWN = 'bring_pick:unknown_icon';

/**
 * Elegir equipo antes de combatir (bxpy_interface.c): los del jugador a la izquierda (o los del compañero, en la segunda
 * página) y los del rival a la derecha. A abre el menú de uno propio o la ficha de los demás, SELECT cambia de página y START
 * empieza cuando ya están todos. Devuelve los elegidos, en orden.
 */
export const runBringPick = async (ctx: MenuContext, view: BringPickView): Promise<number[]> => {
  const { scene, catalog } = ctx;
  const skin = feature(catalog, 'bringPick.skin');
  const sounds = (await ctx.app.queries.gameConfig()).bringPick?.sounds;
  const se = (id: string | undefined): void => void (id && ctx.audio?.playSound(id));
  const own = (name: string): string => textureKey(`bring_pick/${skin}/${name}.png`);
  const typesKey = textureKey('bring_pick/types.png');
  const { sheet } = view;
  /** El icono que se enseña de cada uno: de los rivales, el de la especie que deja ver la hoja. */
  const iconOf = (mon: PokemonData, foe: boolean): string | null => {
    if (!foe) return lookSpecies(catalog, mon)?.sprites.icon ?? null;
    const id = shownSpecies(sheet, String(mon.speciesId), catalog.species);
    return id === null ? null : catalog.species.get(id)?.sprites.icon ?? null;
  };
  const everyone = [...view.player, ...(view.partner ?? [])].map((m) => iconOf(m, false)).concat(view.opponents.flatMap((o) => o.party.map((m) => iconOf(m, true))));
  await ctx.load(() => {
    if (!scene.cache.json.exists(DATA_KEY)) scene.load.json(DATA_KEY, ctx.asset('../data/bring_pick.json'));
    for (const n of ['wallpaper', 'party_bg', 'cursor']) if (!scene.textures.exists(own(n))) scene.load.image(own(n), ctx.asset(`bring_pick/${skin}/${n}.png`));
    const sheets: readonly (readonly [string, string, number, number])[] = [
      ...(['selected', 'selected_tail', 'gender'] as const).map((n) => [own(n), `bring_pick/${skin}/${n}.png`, 16, 16] as const),
      [own('highlight'), `bring_pick/${skin}/highlight.png`, 64, 32], [own('hp'), `bring_pick/${skin}/hp.png`, 32, 8], [typesKey, 'bring_pick/types.png', 16, 16],
      [UNKNOWN, 'dexnav/unknown_icon.png', 32, 32],
      ...[...new Set(everyone)].flatMap((icon) => (icon ? [[textureKey(icon), icon, 32, 32] as const] : [])),
    ];
    for (const [key, path, frameWidth, frameHeight] of sheets) if (!scene.textures.exists(key)) scene.load.spritesheet(key, ctx.asset(path), { frameWidth, frameHeight });
  });
  const data = scene.cache.json.get(DATA_KEY) as BringPickData | undefined;
  const colors = data?.colors[skin];
  const plain: TextColors = { fg: 0xffffff, shadow: 0 };

  const wallpaper = scene.add.tileSprite(0, 0, 240, 160, own('wallpaper')).setOrigin(0).setDepth(D).setScrollFactor(0);
  const board = scene.add.image(0, 0, own('party_bg')).setOrigin(0).setDepth(D + 1).setScrollFactor(0);
  const cursor = scene.add.image(2, 8, own('cursor')).setOrigin(0).setDepth(D + 6).setScrollFactor(0);
  const highlights = [0, 1, 2].map((i) => scene.add.image(8 + 64 * i, 3, own('highlight'), i).setOrigin(0).setDepth(D + 2).setScrollFactor(0));
  const fade = new ScreenFade(scene, BLACK, 1);

  let position = 0;
  let page = 0;
  let chosen: number[] = [];
  let drawn: { destroy(): void }[] = [];
  let icons: Phaser.GameObjects.Image[] = [];
  const pages = view.opponents.length > 1 || view.partner !== null ? 2 : 1;
  const left = (): readonly PokemonData[] => (page === 0 ? view.player : view.partner ?? []);
  const right = (): readonly PokemonData[] => view.opponents[page]?.party ?? [];
  const onFoe = (): boolean => position >= SIZE;
  const ready = (): boolean => chosen.length === view.pick;

  /** El original crea estos sprites como si fueran de 8×8 y luego les cambia el tamaño: su esquina queda 4 píxeles antes. */
  const image = (key: string, x: number, y: number, depth: number, frame = 0): Phaser.GameObjects.Image => {
    const i = scene.add.image(x - 4, y - 4, key, frame).setOrigin(0).setDepth(D + depth).setScrollFactor(0);
    drawn.push(i);
    return i;
  };
  const write = (value: string, x: number, y: number, c: TextColors | undefined, font: GbaFontId, depth = 4): void => {
    drawn.push(new GbaText(scene, x, y, value, { colors: c ?? plain, font }).setDepth(D + depth).setScrollFactor(0));
  };
  const icon = (mon: PokemonData, foe: boolean, x: number, y: number): void => {
    const path = iconOf(mon, foe);
    icons.push(image(path ? textureKey(path) : UNKNOWN, x, y, 4).setOrigin(0.5).setPosition(x, y));
  };
  /** Los que no tienen sexo no enseñan nada; el de los rivales puede taparse. */
  const gender = (mon: PokemonData, hidden: boolean, x: number, y: number): void => {
    if (hidden) image(own('gender'), x, y, 4, 2);
    else if (mon.gender !== 'genderless') image(own('gender'), x, y, 4, mon.gender === 'female' ? 0 : 1);
  };

  const draw = (): void => {
    destroyAll(drawn);
    drawn = [];
    icons = [];
    left().slice(0, SIZE).forEach((mon, i) => {
      const y = 24 * i;
      const c = position === i ? colors?.chosen : colors?.player;
      const name = monName(catalog, mon);
      write(name, 24, 2 + y, c, fontToFit(name, 'small_narrow', 64));
      const item = mon.heldItemId ? catalog.items.get(mon.heldItemId)?.name ?? '' : '';
      if (item) write(item, 24, 12 + y, c, fontToFit(item, 'small_narrow', 64));
      write(`{LV}${mon.level}`, 90, 2 + y, c, 'small');
      gender(mon, false, 103, 19 + y);
      icon(mon, false, 126, 10 + y);
      image(own('hp'), 113, 23 + y, 4, Phaser.Math.Clamp(Math.floor((mon.currentHp * 32) / mon.stats.hp) - 1, 0, 31));
      const order = page === 0 ? chosen.indexOf(i) : -1;
      if (order < 0) return;
      const lit = position === i ? 1 : 0;
      image(own('selected'), 15, 10 + y, 6, lit);
      image(own('selected_tail'), 129, 11 + y, 3, lit);
      write(String(order + 1), 13, 6 + y, colors?.order, 'small', 7);
    });
    const name = view.opponents[page]?.name ?? '';
    const font = fontToFit(name, 'small', 72);
    write(name, 224 - measureText(font, name), 0, colors?.enemy, font);
    right().slice(0, SIZE).forEach((mon, i) => {
      const y = 22 * i;
      write(`{LV}${sheet.level ? mon.level : '?'}`, 190, 22 + y, colors?.enemy, 'small');
      gender(mon, !sheet.gender, 220, 29 + y);
      icon(mon, true, 170, 20 + y);
      const id = shownSpecies(sheet, String(mon.speciesId), catalog.species);
      const types = id === null ? [] : [...new Set(catalog.species.get(id)?.types ?? [])];
      types.forEach((type, k) => data?.types[type] !== undefined && image(typesKey, 210 + 10 * k, 16 + y, 4, data.types[type]));
    });
    const help = [
      ready() ? tr('bring_pick.start') : tr('bring_pick.select', { count: view.pick }),
      ...(!onFoe() && page === 0 ? [tr('bring_pick.a_select')] : sheet.open ? [tr('bring_pick.a_summary')] : []),
      ...(pages > 1 ? [page === 0 ? tr('bring_pick.see_partners') : tr('bring_pick.see_player', { player: ctx.app.queries.player()?.name ?? '' })] : []),
    ].join(' ');
    write(help, 4, 144, colors?.help, 'small');
    for (const h of highlights) h.setVisible(!onFoe()).setY(3 + 24 * position);
  };

  let ticks = 0;
  const initialY = skin === 'champions' ? 19 : 20;
  const timer = scene.time.addEvent({
    delay: 1000 / 60, loop: true, callback: () => {
      ticks++;
      const swing = sine((ticks * 8) & 0xff) / 128;
      cursor.setPosition(2 + (onFoe() ? 144 : 0) + swing, (onFoe() ? initialY + (position - SIZE) * 22 : 12 + position * 24) - 4);
      if (skin === 'champions' && feature(catalog, 'bringPick.scrolling')) wallpaper.setTilePosition(ticks / 4, ticks / 4);
      for (const i of icons) i.setFrame(Math.floor(ticks / 8) % 2);
    },
  });

  /** BXPY_GoToPokemonSummary: la ficha de ese lado; de los rivales, solo lo que deja ver la hoja. */
  const summary = async (): Promise<void> => {
    const list = onFoe() ? right() : left();
    await fade.to(BLACK, 1, 16);
    const hidden = [wallpaper, board, cursor, ...highlights];
    destroyAll(drawn);
    drawn = [];
    icons = [];
    for (const o of hidden) o.setVisible(false);
    await fade.to(BLACK, 0, 0);
    const last = await runSummary(ctx, list, position % SIZE, undefined, onFoe() ? { sheet } : undefined);
    await fade.to(BLACK, 1, 0);
    for (const o of hidden) o.setVisible(true);
    position = (onFoe() ? SIZE : 0) + last;
    draw();
    await fade.to(BLACK, 0, 16);
  };

  draw();
  await fade.to(BLACK, 0, 16);
  for (;;) {
    const button = await ctx.input.nextRepeating(['up', 'down', 'left', 'right', 'a', 'start', 'select']);
    if (button === 'start') {
      if (ready()) break;
      continue;
    }
    if (button === 'select') {
      se(pages > 1 ? sounds?.page : sounds?.error);
      if (pages > 1) {
        page = 1 - page;
        draw();
      }
      continue;
    }
    if (button !== 'a') {
      // BXPY_ChangePosition: a los lados cambia de equipo en la misma fila; arriba y abajo dan la vuelta en la columna.
      const row = position % SIZE;
      if (button === 'left' || button === 'right') position = onFoe() ? row : row + SIZE;
      else position = position - row + ((row + (button === 'up' ? SIZE - 1 : 1)) % SIZE);
      se(sounds?.move);
      draw();
      continue;
    }
    const mon = (onFoe() ? right() : left())[position % SIZE];
    if (!mon) {
      se(sounds?.error);
      continue;
    }
    if (onFoe() || page === 1) {
      if (!onFoe() || sheet.open) await summary();
      continue;
    }
    se(sounds?.move);
    const index = position;
    const isChosen = chosen.includes(index);
    const options = [...(isChosen ? ['remove'] : ready() ? [] : ['add']), 'summary', 'cancel'];
    const picked = options[await runGbaMenu(ctx, options.map((o) => tr(`bring_pick.menu_${o}`)), { left: 21, top: 18 - options.length * 2, width: 8, height: options.length * 2, depth: D + 20, cancellable: true, wrap: true })];
    if (picked === 'summary') await summary();
    else if (picked === 'remove') {
      se(sounds?.remove);
      chosen = chosen.filter((i) => i !== index);
      draw();
    } else if (picked === 'add') {
      chosen = [...chosen, index];
      draw();
    }
  }
  await fade.to(BLACK, 1, 16);
  timer.remove();
  destroyAll([...drawn, ...highlights, wallpaper, board, cursor]);
  fade.destroy();
  return chosen;
};
