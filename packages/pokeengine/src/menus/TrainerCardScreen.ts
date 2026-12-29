import type Phaser from 'phaser';
import { badgePages, CARD_PHOTO_EGG, PlayerState, pokedexSummary, text as tr, trainerStars } from '@pokejs/core';
import { measureText } from '../gba/GbaFonts';
import { TEXT_COLORS } from '../gba/GbaText';
import { ScrollArrow } from '../gba/ScrollArrow';
import { flipFrames, type FlipFrame } from './cardFlip';
import { Layer, runFrames } from './frameScreen';
import { BLACK, ScreenFade, everyFrame } from './screenFx';
import { MENU_DEPTH, destroyAll, type MenuContext } from './ui';

const D = MENU_DEPTH + 50;
const CARD = 'trainer_card:flip';
const BACK_RIGHT = 8 + 216;

/** Dónde va cada cosa (data/trainer_card.json), en píxeles de la pantalla. */
interface CardLayout {
  readonly left: number;
  readonly right: number;
  readonly name: number;
  /** El ID va centrado en este trozo. */
  readonly id: { readonly x: number; readonly width: number };
  readonly money: number;
  readonly pokedex: number;
  readonly time: number;
  readonly portrait: readonly [number, number];
  readonly badges: number;
  /** `nameLeft`: el nombre va solo y a la izquierda, en vez de «FICHA DE…» a la derecha. */
  readonly back: { readonly left: number; readonly nameLeft?: number };
  readonly photos?: readonly [number, number];
  readonly stickers?: readonly [number, number];
}
const LAYOUT_KEY = 'trainer_card:layout';

/** TintPalette_CustomTone y TintPalette_SepiaTone: el gris de cada color, por el tono de la foto (en 256avos). */
const PHOTO_TONES: Readonly<Record<number, readonly [number, number, number]>> = { 1: [0, 0, 0], 2: [500, 330, 310], 3: [307, 256, 240] };

/** El icono de un Pokémon (su primer dibujo) con el tono de la foto. */
const photoOf = (scene: Phaser.Scene, icon: string, tint: number): string => {
  const key = `trainer_card:photo:${icon}:${tint}`;
  if (scene.textures.exists(key)) return key;
  const canvas = scene.textures.createCanvas(key, 32, 32)!;
  const g = canvas.context;
  g.drawImage(scene.textures.get(icon).getSourceImage() as CanvasImageSource, 0, 0, 32, 32, 0, 0, 32, 32);
  const tone = PHOTO_TONES[tint];
  if (tone) {
    const img = g.getImageData(0, 0, 32, 32);
    for (let i = 0; i < img.data.length; i += 4) {
      const gray = (img.data[i] ?? 0) * 0.3 + (img.data[i + 1] ?? 0) * 0.59 + (img.data[i + 2] ?? 0) * 0.1133;
      tone.forEach((t, c) => (img.data[i + c] = Math.min(255, (gray * t) / 256)));
    }
    g.putImageData(img, 0, 0);
  }
  canvas.refresh();
  return key;
};

/** Ficha de entrenador (trainer_card.c): A le da la vuelta y desde el reverso la cierra; B vuelve atrás. Con más de ocho medallas, izquierda y derecha las pasan. `color`: el del fundido. */
export const runTrainerCard = async (ctx: MenuContext, color: number = BLACK): Promise<void> => {
  const { scene } = ctx;
  const config = await ctx.app.queries.gameConfig();
  const data = ctx.app.queries.player();
  if (!data) return;
  const state = PlayerState.fromJSON(data);
  const dex = pokedexSummary(state, ctx.catalog.species.values(), config.regionalDexSize);
  const stars = Math.min(4, trainerStars(state, config, dex));
  const portrait = config.playerPics[data.gender];
  // El equipo de las fotos (UpdateTrainerCardPhotoIcons).
  const { photos, stickers } = config.trainerCard;
  const icons = (photos?.vars ?? []).map((name) => {
    const n = state.getVar(name);
    if (n === CARD_PHOTO_EGG) return 'pokemon/egg/icon.png';
    return n > 0 ? [...ctx.catalog.species.values()].find((s) => s.nationalDex === n && !s.baseSpecies)?.sprites.icon ?? null : null;
  });
  const background = data.gender === 'female' ? 'bg_female' : `bg_male_${stars}`;
  await ctx.load(() => {
    for (const n of [background, `front_${stars}`, `back_${stars}`, 'star']) if (!scene.textures.exists(`trainer_card:${n}`)) scene.load.image(`trainer_card:${n}`, ctx.asset(`trainer_card/${n}.png`));
    if (!scene.textures.exists('trainer_card:badges')) scene.load.spritesheet('trainer_card:badges', ctx.asset('trainer_card/badges.png'), { frameWidth: 16, frameHeight: 16 });
    if (!scene.textures.exists(`trainer_card:${portrait}`)) scene.load.image(`trainer_card:${portrait}`, ctx.asset(portrait));
    if (!scene.cache.json.exists(LAYOUT_KEY)) scene.load.json(LAYOUT_KEY, ctx.asset('../data/trainer_card.json'));
    if (stickers && !scene.textures.exists('trainer_card:stickers')) scene.load.spritesheet('trainer_card:stickers', ctx.asset('trainer_card/stickers.png'), { frameWidth: 16, frameHeight: 16 });
    for (const i of icons) if (i && !scene.textures.exists(i)) scene.load.spritesheet(i, ctx.asset(i), { frameWidth: 32, frameHeight: 32 });
  });
  const at = scene.cache.json.get(LAYOUT_KEY) as CardLayout;
  const se = (id: string): void => ctx.audio?.playSound(id);
  const layer = new Layer(scene, 'trainer_card', D + 3);
  layer.image(background, 0, 0, D, 0);
  const card = layer.image(`front_${stars}`, 0, 0, D + 1, 0);
  const canvas = scene.textures.exists(CARD) ? (scene.textures.get(CARD) as Phaser.Textures.CanvasTexture) : scene.textures.createCanvas(CARD, 240, 160)!;
  const flipping = layer.keep(scene.add.image(0, 0, CARD).setOrigin(0).setDepth(D + 1).setScrollFactor(0).setVisible(false));

  // Las medallas, de ocho en ocho: se empieza por las últimas conseguidas. Con más de una página, dos flechas a los lados.
  const pages = badgePages(state, config);
  let page = pages.length - 1;
  let arrows: ScrollArrow[] = [];
  let content = new Layer(scene, 'trainer_card', D + 3);
  let colon: { stop(): void } | null = null;
  const clear = (): void => {
    colon?.stop();
    colon = null;
    arrows.forEach((arrow) => arrow.destroy());
    arrows = [];
    content.destroy();
    content = new Layer(scene, 'trainer_card', D + 3);
  };
  const right = (value: string, to: number, y: number, colors: { fg: number; shadow: number } = TEXT_COLORS.dark): void =>
    void content.text(value, to - measureText('normal', value), y, { colors });
  const dark = { colors: TEXT_COLORS.dark };

  const drawFront = (): void => {
    content.text(`${tr('gText_TrainerCardName')}${data.name}`, at.left, at.name, dark);
    const id = `${tr('gText_TrainerCardIDNo')}${String(data.trainerId % 65536).padStart(5, '0')}`;
    content.text(id, at.id.x + Math.floor((at.id.width - measureText('normal', id)) / 2), 17, dark);
    content.text(tr('gText_TrainerCardMoney'), at.left, at.money, dark);
    right(tr('ui.money', { amount: data.money }), at.right, at.money);
    if (config.flags.pokedex && state.hasFlag(config.flags.pokedex)) {
      const national = !!config.pokedex.nationalFlag && state.hasFlag(config.pokedex.nationalFlag);
      content.text(tr('gText_TrainerCardPokedex'), at.left, at.pokedex, dark);
      right(String(national ? dex.national.caught : dex.regional.caught), at.right, at.pokedex);
    }
    // El tiempo sigue corriendo y sus dos puntos parpadean cada 61 fotogramas.
    content.text(tr('gText_TrainerCardTime'), at.left, at.time, dark);
    const wide = measureText('normal', ':');
    const x = at.right - wide - 30;
    const hours = content.text('', x, at.time, dark);
    const dots = content.text(':', x + 18, at.time, dark);
    const minutes = content.text('', x + 18 + wide, at.time, dark);
    colon = everyFrame(scene, (f) => {
      if (f % 61 !== 0) return;
      const total = Math.floor(ctx.app.queries.playTimeMs() / 60_000);
      const h = String(Math.min(999, Math.floor(total / 60)));
      hours.setText(h).setX(x + 18 - measureText('normal', h));
      minutes.setText(String(total % 60).padStart(2, '0'));
      dots.setVisible((f / 61) % 2 === 0);
    });
    content.image(portrait, at.portrait[0], at.portrait[1], D + 2, 0);
    for (let i = 0; i < stars; i++) content.image('star', 120 + 8 * i, 56, D + 2, 0);
    const { first = 0, owned = [] } = pages[page] ?? {};
    owned.forEach((has, i) => {
      if (has) content.image('badges', 32 + 24 * i, at.badges, D + 2, 0).setFrame(first + i);
    });
    // Solo la flecha del lado al que quedan páginas.
    if (page > 0) arrows.push(new ScrollArrow(scene, 20, at.badges + 8, 'left', D + 3));
    if (page < pages.length - 1) arrows.push(new ScrollArrow(scene, 224, at.badges + 8, 'right', D + 3));
  };
  const drawBack = (): void => {
    if (at.back.nameLeft !== undefined) content.text(data.name, at.back.nameLeft, 17, dark);
    else right(tr('gText_Var1sTrainerCard', { STR_VAR_1: data.name }), BACK_RIGHT, 17);
    const row = (line: number, label: string, value: string, unit = ''): void => {
      const y = 41 + 16 * line;
      content.text(label, at.back.left, y, dark);
      right(unit, BACK_RIGHT, y);
      right(value, BACK_RIGHT - measureText('normal', unit), y, TEXT_COLORS.red);
    };
    // GAME_STAT_FIRST_HOF_PLAY_TIME: horas, minutos y segundos.
    const debut = config.gameClear ? state.stat(config.gameClear.firstTimeStat as Parameters<PlayerState['stat']>[0]) : 0;
    if (debut > 0) row(0, tr('gText_HallOfFameDebut'), `${Math.min(999, debut >> 16)}:${String((debut >> 8) & 0xff).padStart(2, '0')}:${String(debut & 0xff).padStart(2, '0')}`);
    // Los combates, los Pokécubos y los concursos con amigos son de la fase multijugador.
    const trades = state.stat('pokemon_trades');
    if (trades > 0) row(2, tr('gText_PokemonTrades'), String(trades));
    const points = data.frontier?.cardBattlePoints ?? 0;
    if (points > 0) row(5, tr('gText_BattlePtsWon'), String(points), 'BP');
    // PrintPokemonIconsOnCard y PrintStickersOnCard.
    const [px = 0, py = 0] = at.photos ?? [];
    icons.forEach((icon, i) => {
      if (icon && photos) content.keep(scene.add.image(px + 32 * i, py, photoOf(scene, icon, state.getVar(photos.tintVar))).setOrigin(0).setDepth(D + 2).setScrollFactor(0));
    });
    const [sx = 0, sy = 0] = at.stickers ?? [];
    stickers?.forEach((name, i) => {
      const color = state.getVar(name);
      if (color > 0) content.image('stickers', sx + 24 * i, sy, D + 2, 0).setFrame(i * 4 + color - 1);
    });
  };

  const show = ({ top, lines, dark: shade }: FlipFrame): void => {
    const g = canvas.context;
    const source = card.texture.getSourceImage() as CanvasImageSource;
    g.clearRect(0, 0, 240, 160);
    lines.forEach((line, i) => g.drawImage(source, 0, line, 240, 1, 0, top + i, 240, 1));
    if (shade > 0) {
      g.globalCompositeOperation = 'source-atop';
      g.fillStyle = `rgba(0,0,0,${shade})`;
      g.fillRect(0, 0, 240, 160);
      g.globalCompositeOperation = 'source-over';
    }
    canvas.refresh();
  };
  let back = false;
  const leaveHelp = ctx.help(() => (back ? 'trainer_card.back' : 'trainer_card.front'));
  const flip = async (): Promise<void> => {
    se('se_rg_card_flip');
    clear();
    const play = async (direction: 'down' | 'up'): Promise<void> => {
      const frames = flipFrames(direction);
      await everyFrame(scene, (f) => {
        const frame = frames[f];
        if (frame) show(frame);
        card.setVisible(false);
        flipping.setVisible(true);
        return f >= frames.length - 1;
      }).done;
    };
    await play('down');
    back = !back;
    card.setTexture(`trainer_card:${back ? 'back' : 'front'}_${stars}`);
    se('se_rg_card_flipping');
    await play('up');
    card.setVisible(true);
    flipping.setVisible(false);
    if (back) drawBack();
    else drawFront();
    se('se_rg_card_open');
  };

  drawFront();
  const fade = new ScreenFade(scene, color, 1);
  await fade.to(color, 0);
  se('se_rg_card_open');
  for (;;) {
    const button = await runFrames(ctx, (b) => (b.new('a') ? 'a' : b.new('b') ? 'b' : b.new('left') ? 'left' : b.new('right') ? 'right' : undefined));
    // De lado, otra página de medallas (solo en el anverso y si la hay).
    if (button === 'left' || button === 'right') {
      const next = page + (button === 'left' ? -1 : 1);
      if (back || !pages[next]) continue;
      page = next;
      se('se_select');
      clear();
      drawFront();
      continue;
    }
    if (back ? button === 'a' : button === 'b') break;
    await flip();
  }
  await fade.to(color, 1);
  leaveHelp();
  clear();
  destroyAll([layer]);
  fade.destroy();
};
