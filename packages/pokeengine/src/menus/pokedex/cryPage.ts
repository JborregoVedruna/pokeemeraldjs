import type Phaser from 'phaser';
import { text as tr, type CryWave } from '@pokejs/core';
import { CryNeedle, WAVE_HEIGHT, waveY } from './dexLogic';
import type { NextPage, PageHost } from './infoPages';
import { Layer, runFrames, sine } from '../frameScreen';
import { DEPTH, dexColors, frontKey, look, pic } from './shared';

export const CRY_IMAGES = [...['regional', 'national', 'results'].flatMap((l) => [`cry_on_${l}`, `cry_off_${l}`]), 'cry_background', 'cry_meter', 'cry_needle'];

/** gSoundInfo: el mezclador del original va a 13379 Hz, y la onda coge una muestra de cada dos. */
const SAMPLE_STEP = 2 / 13379;
/** La onda: una tira que corre dos píxeles por fotograma hacia la izquierda y se dibuja por la derecha. */
class Waveform {
  private readonly canvas: Phaser.Textures.CanvasTexture;
  private y = WAVE_HEIGHT / 2;
  private head = 0;
  constructor(layer: Layer, private readonly colors: readonly string[]) {
    const { textures } = layer.scene;
    if (textures.exists('pokedex:cry_wave')) textures.remove('pokedex:cry_wave');
    this.canvas = textures.createCanvas('pokedex:cry_wave', 240, WAVE_HEIGHT) as Phaser.Textures.CanvasTexture;
    for (let x = 0; x < 240; x++) this.column(x, 0);
    this.canvas.refresh();
    // La ventana de la onda está detrás del fondo, que tiene un hueco ahí.
    layer.keep(layer.scene.add.image(0, 96, 'pokedex:cry_wave').setOrigin(0).setDepth(DEPTH.back).setScrollFactor(0));
  }
  /** Dibuja una columna de la onda. */
  private column(x: number, amplitude: number): void {
    const { context } = this.canvas;
    const background = this.canvas.manager.get('pokedex:cry_background').getSourceImage() as CanvasImageSource;
    for (let y = 0; y < WAVE_HEIGHT; y += 8) context.drawImage(background, (this.head + x) % 8, 0, 1, 8, x, y, 1, 8);
    const to = waveY(amplitude);
    const step = to > this.y ? -1 : 1;
    let y = to;
    do {
      // Los colores van del centro a los picos: 15…8 y 8…15, de tres en tres líneas.
      const band = (Math.floor(y / 3) - 1) & 0xf;
      context.fillStyle = this.colors[band < 8 ? 7 - band : band - 8] ?? '#fff';
      context.fillRect(x, y, 1, 1);
      y += step;
    } while (step < 0 ? y > this.y : y < this.y);
    this.y = to;
  }
  /** Corre la onda dos columnas y dibuja las nuevas. */
  advance(first: number, second: number): void {
    const { context } = this.canvas;
    context.globalCompositeOperation = 'copy';
    context.drawImage(this.canvas.getSourceImage() as CanvasImageSource, -2, 0);
    context.globalCompositeOperation = 'source-over';
    this.head = (this.head + 2) % 8;
    this.column(238, first);
    this.column(239, second);
    this.canvas.refresh();
  }
}

/** GRITO (pokedex_cry_screen.c): con A suena el grito, sin música, con su onda y el medidor. */
export const cryPage = async ({ dex, entry, species, fade }: PageHost): Promise<NextPage> => {
  const { ctx, data } = dex;
  const { scene, audio } = ctx;
  const layer = new Layer(scene, 'pokedex', DEPTH.text);
  const id = String(species.id);
  let wave: CryWave | null = null;
  void audio?.cryWave?.(id).then((w) => (wave = w));
  void audio?.fadeMusic?.('out', 0);
  const strip = new Waveform(layer, data.waves.map((c) => `#${c.toString(16).padStart(6, '0')}`));
  const back = layer.image(pic(dex.skin, `cry_off_${look(dex)}`), 0, 0, DEPTH.mons, 0);
  // Detrás del medidor, el estilo HGSS deja negro el fondo (FillCryMeterWindowTilemapWithBg).
  if (dex.skin) layer.keep(scene.add.rectangle(144, 24, 80, 64, 0).setOrigin(0).setDepth(DEPTH.mons).setScrollFactor(0));
  layer.image('cry_meter', 144, 24, DEPTH.text, 0);
  const needleImage = layer.image('cry_needle', 184, 80, DEPTH.icons);
  layer.text(tr('gText_CryOf'), 82, 33, { colors: dexColors(dex).text });
  layer.text(species.name, 82, 49, { colors: dexColors(dex).text });
  layer.keep(scene.add.image(48, 56, frontKey(species), 0).setDepth(DEPTH.over).setScrollFactor(0));

  const needle = new CryNeedle();
  const buffer = new Array<number>(16).fill(0);
  let state = 0;
  let playing = 0;
  let startedAt = 0;
  let repeatDelay = 0;
  let countdown = 0;
  let now = 0;
  const play = (): void => {
    const mine = ++playing;
    startedAt = now;
    state = 1;
    void (audio?.playCry(id, { volume: 125, original: true }) ?? Promise.resolve()).then(() => {
      if (mine === playing) playing = 0;
    });
  };
  /** BufferCryWaveformSegment: lo que suena en este fotograma. */
  const capture = (): void => {
    const w = wave;
    for (let i = 0; i < 16; i++) buffer[i] = w ? Math.round((w.samples[Math.floor(((now - startedAt) / 60 + i * SAMPLE_STEP) * w.sampleRate)] ?? 0) * 125) : 0;
  };
  /** UpdateCryWaveformWindow */
  const update = (): void => {
    if (repeatDelay) repeatDelay--;
    if (countdown && --countdown === 0) {
      play();
      strip.advance(0, 0);
      return;
    }
    if (state === 1) capture();
    else if (state > 8) {
      if (!playing) state = 0;
      else {
        capture();
        state = 1;
      }
    }
    if (state === 0) {
      strip.advance(0, 0);
      return;
    }
    strip.advance(buffer[2 * (state - 1)] ?? 0, buffer[2 * state - 1] ?? 0);
    state++;
  };
  let ready = false;
  void fade.in().then(() => (ready = true));
  let next: NextPage | null = null;
  let faded = false;
  await runFrames(ctx, (b, frame) => {
    now = frame;
    if (!next) {
      update();
      needle.update(state, buffer);
    }
    needleImage.setRotation((-needle.rotation * Math.PI) / 128);
    needleImage.setPosition(184 + Math.trunc((sine(needle.rotation + 0x7f) * 24) / 256), 80 + Math.trunc((sine(needle.rotation + 0x7f + 64) * 24) / 256));
    if (next) return faded || undefined;
    back.setTexture(`pokedex:${pic(dex.skin, `cry_${playing ? 'on' : 'off'}_${look(dex)}`)}`);
    if (!ready) return b.flush(), undefined;
    if (b.new('a')) {
      // CryScreenPlayButton: si ya sonaba, se corta y empieza de nuevo a los dos fotogramas.
      if (!countdown && !repeatDelay) {
        repeatDelay = 4;
        if (playing) {
          audio?.stopCry?.();
          countdown = 2;
        } else play();
      }
      return undefined;
    }
    if (b.new('b')) next = 'info';
    else if (b.new('left')) next = dex.skin ? 'evolutions' : 'area';
    else if (b.new('right')) {
      if (entry.owned) next = 'size';
      else audio?.playSound('se_failure');
    }
    if (next) {
      audio?.playSound(next === 'info' ? 'se_pc_off' : 'se_dex_page');
      void audio?.fadeMusic?.('in', 0);
      void fade.out().then(() => (faded = true));
    }
    return undefined;
  });
  layer.destroy();
  scene.textures.remove('pokedex:cry_wave');
  return next ?? 'info';
};
