import type Phaser from 'phaser';
import { PlayerState, pokedexSummary, text as tr, trainerStars } from '@pokejs/core';
import { measureText } from '../gba/GbaFonts';
import { TEXT_COLORS } from '../gba/GbaText';
import { flipFrames, type FlipFrame } from './cardFlip';
import { Layer, runFrames } from './frameScreen';
import { BLACK, ScreenFade, everyFrame } from './screenFx';
import { MENU_DEPTH, destroyAll, type MenuContext } from './ui';

const D = MENU_DEPTH + 50;
const CARD = 'trainer_card:flip';
/** Líneas (WIN_CARD_TEXT empieza en 8, 8). */
const LEFT = 8 + 16;
const FRONT_RIGHT = 8 + 128;
const BACK_RIGHT = 8 + 216;

/** Ficha de entrenador (trainer_card.c): A le da la vuelta y desde el reverso la cierra; B vuelve atrás. `color`: el del fundido. */
export const runTrainerCard = async (ctx: MenuContext, color: number = BLACK): Promise<void> => {
  const { scene } = ctx;
  const config = await ctx.app.queries.gameConfig();
  const data = ctx.app.queries.player();
  if (!data) return;
  const state = PlayerState.fromJSON(data);
  const dex = pokedexSummary(state, ctx.catalog.species.values(), config.regionalDexSize);
  const stars = Math.min(4, trainerStars(state, config, dex));
  const portrait = data.gender === 'female' ? 'may' : 'brendan';
  const background = data.gender === 'female' ? 'bg_female' : `bg_male_${stars}`;
  await ctx.load(() => {
    for (const n of [background, `front_${stars}`, `back_${stars}`, 'star']) if (!scene.textures.exists(`trainer_card:${n}`)) scene.load.image(`trainer_card:${n}`, ctx.asset(`trainer_card/${n}.png`));
    if (!scene.textures.exists('trainer_card:badges')) scene.load.spritesheet('trainer_card:badges', ctx.asset('trainer_card/badges.png'), { frameWidth: 16, frameHeight: 16 });
    if (!scene.textures.exists(`trainer_card:${portrait}`)) scene.load.image(`trainer_card:${portrait}`, ctx.asset(`trainers/${portrait}.png`));
  });
  const se = (id: string): void => ctx.audio?.playSound(id);
  const layer = new Layer(scene, 'trainer_card', D + 3);
  layer.image(background, 0, 0, D, 0);
  const card = layer.image(`front_${stars}`, 0, 0, D + 1, 0);
  const canvas = scene.textures.exists(CARD) ? (scene.textures.get(CARD) as Phaser.Textures.CanvasTexture) : scene.textures.createCanvas(CARD, 240, 160)!;
  const flipping = layer.keep(scene.add.image(0, 0, CARD).setOrigin(0).setDepth(D + 1).setScrollFactor(0).setVisible(false));

  let content = new Layer(scene, 'trainer_card', D + 3);
  let colon: { stop(): void } | null = null;
  const clear = (): void => {
    colon?.stop();
    colon = null;
    content.destroy();
    content = new Layer(scene, 'trainer_card', D + 3);
  };
  const right = (value: string, to: number, y: number, colors: { fg: number; shadow: number } = TEXT_COLORS.dark): void =>
    void content.text(value, to - measureText('normal', value), y, { colors });
  const dark = { colors: TEXT_COLORS.dark };

  const drawFront = (): void => {
    content.text(`${tr('gText_TrainerCardName')}${data.name}`, LEFT, 41, dark);
    const id = `${tr('gText_TrainerCardIDNo')}${String(data.trainerId % 65536).padStart(5, '0')}`;
    content.text(id, 128 + Math.floor((96 - measureText('normal', id)) / 2), 17, dark);
    content.text(tr('gText_TrainerCardMoney'), LEFT, 65, dark);
    right(tr('ui.money', { amount: data.money }), FRONT_RIGHT, 65);
    if (config.flags.pokedex && state.hasFlag(config.flags.pokedex)) {
      const national = !!config.pokedex.nationalFlag && state.hasFlag(config.pokedex.nationalFlag);
      content.text(tr('gText_TrainerCardPokedex'), LEFT, 81, dark);
      right(String(national ? dex.national.caught : dex.regional.caught), FRONT_RIGHT, 81);
    }
    // El tiempo sigue corriendo y sus dos puntos parpadean cada 61 fotogramas.
    content.text(tr('gText_TrainerCardTime'), LEFT, 97, dark);
    const wide = measureText('normal', ':');
    const x = FRONT_RIGHT - wide - 30;
    const hours = content.text('', x, 97, dark);
    const dots = content.text(':', x + 18, 97, dark);
    const minutes = content.text('', x + 18 + wide, 97, dark);
    colon = everyFrame(scene, (f) => {
      if (f % 61 !== 0) return;
      const total = Math.floor(ctx.app.queries.playTimeMs() / 60_000);
      const h = String(Math.min(999, Math.floor(total / 60)));
      hours.setText(h).setX(x + 18 - measureText('normal', h));
      minutes.setText(String(total % 60).padStart(2, '0'));
      dots.setVisible((f / 61) % 2 === 0);
    });
    content.image(portrait, 153, 40, D + 2, 0);
    for (let i = 0; i < stars; i++) content.image('star', 120 + 8 * i, 56, D + 2, 0);
    config.flags.badges.slice(0, 8).forEach((flag, i) => {
      if (state.hasFlag(flag)) content.image('badges', 32 + 24 * i, 120, D + 2, 0).setFrame(i);
    });
  };
  const drawBack = (): void => {
    right(tr('gText_Var1sTrainerCard', { STR_VAR_1: data.name }), BACK_RIGHT, 17);
    const row = (line: number, label: string, value: string, unit = ''): void => {
      const y = 41 + 16 * line;
      content.text(label, LEFT, y, dark);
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
    const button = await runFrames(ctx, (b) => (b.new('a') ? 'a' : b.new('b') ? 'b' : undefined));
    if (back ? button === 'a' : button === 'b') break;
    await flip();
  }
  await fade.to(color, 1);
  clear();
  destroyAll([layer]);
  fade.destroy();
};
