import type Phaser from 'phaser';
import { text as tr } from '@pokejs/core';
import { Layer, runFrames } from '../frameScreen';
import { GbaText } from '../../gba/GbaText';
import { frame, textureKey } from '../ui';
import { CURSOR, positionInSection, sectionAt, sectionKind } from './mapLogic';
import { DEPTH, type PokenavData, type PokenavShell } from './shell';

/** Los dibujos que necesita el mapa: el de la región, la leyenda y las ciudades. */
export const MAP_IMAGES = (data: PokenavData): string[] => ['map', 'city_legend', ...data.cities.map((c) => c.image)];

/** El punto fijo de la ampliación: la casilla del cursor grande. */
const PIVOT = { x: 0x38, y: 0x48 } as const;
const ZOOM_FRAMES = 16;
/** Desplazamiento de la ventana con la vista entera: asoma solo el nombre de la zona. */
const INFO_HIDDEN = 96;
/** sCityZoomText: la leyenda enseña 12 casillas de 64, espera y pasa a las 12 siguientes. */
const LEGEND = { tiles: 64, shown: 12, first: 150, wait: 120 } as const;

/** La leyenda de los planos (SpriteCB_CityZoomText): tres trozos de cuatro casillas que van corriendo. */
class Legend {
  private readonly parts: { readonly image: Phaser.GameObjects.Image; readonly home: number; tile: number }[];
  private step = 0;
  private delay: number = LEGEND.first;
  private turns = 0;
  constructor(scene: Phaser.Scene, readonly add: (o: Phaser.GameObjects.Image) => void) {
    const texture = scene.textures.get('pokenav:city_legend');
    for (let t = 0; t + 4 <= LEGEND.tiles; t++) if (!texture.has(`t${t}`)) texture.add(`t${t}`, 0, t * 8, 0, 32, 8);
    this.parts = [0, 1, 2].map((i) => {
      const image = scene.add.image(152 + i * 32, 132, 'pokenav:city_legend', `t${i * 4}`);
      add(image);
      return { image, home: i * 4, tile: i * 4 };
    });
  }
  /** Enseña o esconde la leyenda. */
  show(on: boolean): void {
    this.parts.forEach((p) => p.image.setVisible(on));
  }
  /** Un fotograma de sus iconos. */
  tick(): void {
    if (this.delay > 0) {
      this.delay--;
      return;
    }
    this.step = (this.step + 1) % 12;
    for (const p of this.parts) {
      p.tile = p.tile >= 60 ? 0 : p.tile + 1;
      p.image.setFrame(`t${p.tile}`);
    }
    if (this.turns < 4) {
      if (this.step === 0) {
        this.turns++;
        this.delay = LEGEND.wait;
      }
    } else if (this.parts[0]?.tile === this.parts[0]?.home) {
      this.turns = 0;
      this.step = 0;
      this.delay = LEGEND.wait;
    }
  }
}

/**
 * MAPA DE HOENN (pokenav_region_map.c, region_map.c): con A se amplía; ampliado, el plano de las ciudades visitadas y los
 * monumentos de las rutas. Devuelve si se quedó ampliado y, si se puede volar desde el mapa (R), a qué ciudad.
 */
export const runRegionMap = async (shell: PokenavShell, startZoomed: boolean): Promise<{ readonly zoomed: boolean; readonly fly: string | null }> => {
  const { ctx, data } = shell;
  const { scene } = ctx;
  const layer = new Layer(scene, 'pokenav', DEPTH.text);
  const se = (id: string): void => ctx.audio?.playSound(id);
  const region = await ctx.app.pokenav.regionMap();
  const flags = new Set(ctx.app.queries.player()?.flags ?? []);
  const iconPath = region.data.playerIcons[region.gender];
  await ctx.load(() => {
    for (const n of MAP_IMAGES(data)) if (!scene.textures.exists(`pokenav:${n}`)) scene.load.image(`pokenav:${n}`, ctx.asset(`pokenav/${n}.png`));
    if (!scene.textures.exists('pokenav:map_cursor')) scene.load.spritesheet('pokenav:map_cursor', ctx.asset('pokenav/map_cursor.png'), { frameWidth: 32, frameHeight: 32 });
    if (!scene.textures.exists('fly_map:cursor')) scene.load.spritesheet('fly_map:cursor', ctx.asset('fly_map/cursor_small.png'), { frameWidth: 16, frameHeight: 16 });
    if (!scene.textures.exists(textureKey(iconPath))) scene.load.image(textureKey(iconPath), ctx.asset(iconPath));
  });

  // El fondo afín da la vuelta: cuatro copias, para lo que se ve por encima y a la izquierda.
  const map = layer.keep(scene.add.container(0, 0, [[0, 0], [-512, 0], [0, -512], [-512, -512]].map(([x = 0, y = 0]) => scene.add.image(x, y, 'pokenav:map').setOrigin(0))).setDepth(DEPTH.back).setScrollFactor(0));
  // Fuera del mapa (las islas de los eventos) se ve oscuro y no se puede hacer nada más que salir.
  const position = region.position;
  if (!position) layer.keep(scene.add.rectangle(0, 0, 240, 160, 0, 6 / 16).setOrigin(0).setDepth(DEPTH.device).setScrollFactor(0));
  const player = { x: (position?.cellX ?? 0) + CURSOR.left, y: (position?.cellY ?? 0) + CURSOR.top };
  const at = { ...player };
  let zoomed = startZoomed && !!position;
  const scrollFor = (): { x: number; y: number } => ({ x: at.x * 8 - 0x34, y: at.y * 8 - 0x44 });
  let scroll = zoomed ? scrollFor() : { x: 0, y: 0 };
  /** CalcZoomScrollParams: `scale`, píxeles del mapa por píxel de pantalla (1 entero, 0,5 ampliado). */
  const place = (scale: number): void => {
    const x = scroll.x + PIVOT.x * (1 - scale);
    const y = scroll.y + PIVOT.y * (1 - scale);
    map.setScale(1 / scale).setPosition(-x / scale, -y / scale);
  };
  place(zoomed ? 0.5 : 1);

  // ---- el cursor y el jugador
  const small = layer.keep(scene.add.image(0, 0, 'fly_map:cursor', 0).setDepth(DEPTH.icons).setScrollFactor(0));
  const large = layer.keep(scene.add.image(56, 72, 'pokenav:map_cursor', 0).setDepth(DEPTH.icons).setScrollFactor(0));
  const icon = layer.keep(scene.add.image(0, 0, textureKey(iconPath)).setDepth(DEPTH.sprites).setScrollFactor(0));
  let cursorFrames = 0;
  let moving = false;
  const placeSprites = (frameNo: number): void => {
    const on = !!position && !moving;
    small.setVisible(on && !zoomed).setFrame(Math.floor(cursorFrames / 20) % 2);
    large.setVisible(on && zoomed).setFrame([0, 1, 2, 1][Math.floor(cursorFrames / 10) % 4] ?? 0);
    cursorFrames++;
    const [px, py] = zoomed ? [player.x * 16 - 0x30 - 2 * scroll.x, player.y * 16 - 0x42 - 2 * scroll.y] : [player.x * 8 + 4, player.y * 8 + 4];
    icon.setPosition(px, py).setVisible(on && Math.floor(frameNo / 17) % 2 === 0);
  };
  const placeCursor = (): void => void small.setPosition(8 * at.x + 4, 8 * at.y + 4);
  placeCursor();

  // ---- la ventana de información, que sube al ampliar
  const info = layer.keep(scene.add.container(0, zoomed ? 0 : INFO_HIDDEN).setDepth(DEPTH.window).setScrollFactor(0));
  info.add(frame(scene, 128, 24, 112, 120, 0, data.info.fill));
  const name = new GbaText(scene, 136, 33, '', { font: 'narrow', colors: data.info });
  const lines = Array.from({ length: 5 }, (_, i) => new GbaText(scene, 136, 49 + 16 * i, '', { font: 'narrow', colors: data.info }));
  const plan = scene.add.image(144, 48, `pokenav:${data.cities[0]?.image ?? 'map'}`).setOrigin(0).setVisible(false);
  info.add([name, ...lines, plan]);
  const legend = new Legend(scene, (o) => info.add(o));
  const flights = await ctx.app.queries.mapFlights();
  let target: string | null = null;
  // Con R se vuela, si se puede.
  const leaveHelp = ctx.help(undefined, (button) => button === 'r' && target !== null);
  /** UpdateRegionMapHelpBarText */
  const help = (): void => shell.setHelp(target ? (zoomed ? 'map_zoomed_in_canfly' : 'map_zoomed_out_canfly') : zoomed ? 'map_zoomed_in' : 'map_zoomed_out');
  const describe = (): void => {
    const id = position ? sectionAt(data.layout, at.x, at.y) : null;
    const kind = sectionKind(data, id, (f) => flags.has(f));
    target = flights.find((d) => d.visited && d.section === id)?.section ?? null;
    if (flights.length > 0) help();
    const index = positionInSection(data.layout, at.x, at.y);
    const city = kind === 'city' ? data.cities.find((c) => c.section === id && c.index === index) : undefined;
    name.setText(kind === 'none' || !id ? '' : region.data.sections[id]?.name ?? '');
    plan.setVisible(!!city);
    if (city) plan.setTexture(`pokenav:${city.image}`);
    legend.show(kind === 'city');
    const landmarks = kind === 'route' ? (data.landmarks.find((l) => l.section === id && l.index === index)?.names ?? []).filter((l) => !l.flag || flags.has(l.flag)) : [];
    lines.forEach((l, i) => l.setText(landmarks[i] ? tr(landmarks[i].text) : ''));
  };
  describe();

  help();
  let fly: string | null = null;
  let ready = false;
  void Promise.all([shell.showMain('region_map', { right: true, zoomed }), shell.fade('in')]).then(() => (ready = true));

  let step: { dx: number; dy: number; frames: number } | null = null;
  let zoom: { frame: number; readonly from: { x: number; y: number }; readonly to: { x: number; y: number } } | null = null;
  await runFrames(ctx, (b, f) => {
    const done = ((): true | undefined => {
      legend.tick();
      if (!ready) return b.flush(), undefined;
      if (zoom) {
        // UpdateRegionMapZoom y ChangeBgYForZoom, a la vez.
        zoom.frame++;
        const k = zoom.frame / ZOOM_FRAMES;
        const into = !zoomed;
        scroll = { x: Math.trunc(zoom.from.x + (zoom.to.x - zoom.from.x) * Math.min(1, k)), y: Math.trunc(zoom.from.y + (zoom.to.y - zoom.from.y) * Math.min(1, k)) };
        if (zoom.frame <= ZOOM_FRAMES) place(into ? 1 - k / 2 : 0.5 + k / 2);
        info.setY(into ? Math.max(0, INFO_HIDDEN - 4.5 * zoom.frame) : Math.min(INFO_HIDDEN, 4.5 * zoom.frame));
        if (zoom.frame * 4.5 >= INFO_HIDDEN) {
          zoomed = into;
          moving = false;
          zoom = null;
          cursorFrames = 0;
          placeCursor();
          help();
          shell.setZoomed('region_map', zoomed);
        }
        return undefined;
      }
      if (step) {
        if (zoomed) {
          // MoveRegionMapCursor_Zoomed: un píxel del mapa por fotograma; cada 8, puede cambiar de casilla.
          scroll = { x: scroll.x + step.dx, y: scroll.y + step.dy };
          place(0.5);
          if (--step.frames === 0) {
            at.x = Math.floor((scroll.x + 0x2c) / 8) + 1;
            at.y = Math.floor((scroll.y + 0x34) / 8) + 2;
            step = null;
            describe();
          }
        } else if (step.frames > 0) {
          small.x += 2 * step.dx;
          small.y += 2 * step.dy;
          step.frames--;
        } else {
          at.x += step.dx;
          at.y += step.dy;
          step = null;
          describe();
        }
        return undefined;
      }
      if (b.new('b')) return true;
      if (!position) return undefined;
      if (b.new('r') && target) {
        fly = target;
        return true;
      }
      if (b.new('a')) {
        se('se_select');
        zoom = { frame: 0, from: scroll, to: zoomed ? { x: 0, y: 0 } : scrollFor() };
        moving = true;
        return undefined;
      }
      const limits = zoomed
        ? { up: scroll.y > -0x34, down: scroll.y < 0x3c, left: scroll.x > -0x2c, right: scroll.x < 0xac }
        : { up: at.y > CURSOR.top, down: at.y < CURSOR.bottom, left: at.x > CURSOR.left, right: at.x < CURSOR.right };
      // Se puede ir en diagonal; de dos opuestos manda el último que mira (abajo y derecha).
      const dy = b.held('down') && limits.down ? 1 : b.held('up') && limits.up ? -1 : 0;
      const dx = b.held('right') && limits.right ? 1 : b.held('left') && limits.left ? -1 : 0;
      if (dx || dy) step = { dx, dy, frames: zoomed ? 8 : 4 };
      return undefined;
    })();
    placeSprites(f);
    return done;
  });

  // LoopedTask_ExitRegionMap
  se('se_select');
  await shell.fade('out');
  shell.clearLeft();
  leaveHelp();
  layer.destroy();
  await shell.slideHeader('down');
  return { zoomed, fly };
};
