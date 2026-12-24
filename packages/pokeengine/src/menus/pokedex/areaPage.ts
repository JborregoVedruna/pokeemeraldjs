import type Phaser from 'phaser';
import { TIMES_OF_DAY, encounterTime, text as tr, type TimeOfDay } from '@pokejs/core';
import { textureKey } from '../ui';
import { AREA_WIDTH, areasOf, glowTiles } from './dexLogic';
import type { NextPage, PageHost } from './infoPages';
import { Layer, runFrames, sine } from '../frameScreen';
import { DEPTH, look, pic, type DexView } from './shared';

export const AREA_IMAGES = ['area_map', 'area_marker'];

/** FindMapsWithMon: las rutas y las cuevas donde sale; las errantes, donde estén ahora; sin los sitios aún sin descubrir. */
const findAreas = async (dex: DexView, speciesId: string, time: TimeOfDay): Promise<{ routes: Set<string>; spots: string[] }> => {
  const { ctx, data, player } = dex;
  const { scene } = ctx;
  const found = areasOf(data.wild, speciesId, encounterTime(dex.config, time));
  const routes = new Set(found.routes);
  const spots = found.spots.filter((s) => {
    const flag = data.landmarks[s];
    return !flag || player.flags.includes(flag);
  });
  for (const [i, roamer] of (player.roamers ?? []).entries()) {
    const mapId = ctx.app.session.roamerLocations[i];
    if (!roamer.active || roamer.mon.speciesId !== speciesId || !mapId) continue;
    const key = `map:${mapId}`;
    await ctx.load(() => {
      if (!scene.cache.json.exists(key)) scene.load.json(key, ctx.asset(`../data/maps/${mapId}.json`));
    });
    const section = (scene.cache.json.get(key) as { regionMapSection?: string } | undefined)?.regionMapSection;
    if (section) routes.add(section);
  }
  return { routes, spots };
};

/**
 * ÁREA (pokedex_area_screen.c): el mapa con las rutas brillando y, por turnos, un círculo en cada cueva. Si los encuentros
 * cambian con la hora, arriba y abajo eligen de cuál se ven.
 */
export const areaPage = async (host: PageHost): Promise<NextPage> => {
  for (let first = true; ; first = false) {
    const next = await areaAt(host, first);
    if (next !== 'other time') return next;
  }
};

/** Los rótulos de cada hora (GetTimeOfDayTextWithButton). */
const TIME_TEXTS: Readonly<Record<TimeOfDay, string>> = { morning: 'gText_Morning', day: 'gText_Day', evening: 'gText_Evening', night: 'gText_Night' };

/** La página de ÁREA a una hora; `other time` si se pide otra. */
const areaAt = async ({ dex, entry, species, fade }: PageHost, first: boolean): Promise<NextPage | 'other time'> => {
  const { ctx, data } = dex;
  const { scene } = ctx;
  const layer = new Layer(scene, 'pokedex', DEPTH.text);
  const { routes, spots } = await findAreas(dex, String(species.id), dex.areaTime);
  const timed = encounterTime(dex.config, dex.areaTime) !== null;
  const nothing = routes.size === 0 && spots.length === 0;
  const region = await ctx.app.pokenav.regionMap();
  const icon = region.data.playerIcons[region.gender];
  await ctx.load(() => {
    if (!scene.textures.exists('pokedex:area_glow')) scene.load.spritesheet('pokedex:area_glow', ctx.asset('pokedex/area_glow.png'), { frameWidth: 8, frameHeight: 8 });
    if (!scene.textures.exists('pokedex:area_unknown')) scene.load.spritesheet('pokedex:area_unknown', ctx.asset('pokedex/area_unknown.png'), { frameWidth: 32, frameHeight: 32 });
    if (!scene.textures.exists(textureKey(icon))) scene.load.image(textureKey(icon), ctx.asset(icon));
  });
  layer.keep(scene.add.rectangle(0, 0, 240, 160, 0).setOrigin(0).setDepth(DEPTH.back).setScrollFactor(0));
  // Todo el mapa va 8 píxeles más abajo que en el POKéNAV (PokedexAreaMapChangeBgY).
  layer.image('area_map', 0, 8, DEPTH.back, 0);
  const lit: Phaser.GameObjects.Image[] = [];
  const dark: Phaser.GameObjects.Image[] = [];
  glowTiles(data, routes).forEach((tile, i) => {
    const [x, y] = [(i % AREA_WIDTH) * 8, Math.floor(i / AREA_WIDTH) * 8 + 8];
    if (tile === 0 || x >= 240) return;
    const add = (depth: number): Phaser.GameObjects.Image => layer.keep(scene.add.image(x, y, 'pokedex:area_glow', tile).setOrigin(0).setDepth(depth).setScrollFactor(0));
    // La mezcla del original suma brillo·x/16 + mapa·y/16: primero se oscurece el mapa y luego se suma el brillo.
    dark.push(add(DEPTH.mons).setTintFill(0).setAlpha(0));
    lit.push(add(DEPTH.text).setBlendMode('ADD').setAlpha(0));
  });
  const markers = spots.flatMap((id) => {
    const s = region.data.sections[id];
    return s ? [layer.image('area_marker', 8 * (s.x + 1) + 4 + 4 * (s.width - 1), 8 * s.y + 28 + 4 * (s.height - 1), DEPTH.icons).setVisible(false)] : [];
  });
  if (region.position) {
    const { cellX, cellY } = region.position;
    layer.keep(scene.add.image((cellX + 1) * 8 + 4, (cellY + 2) * 8 + 12, textureKey(icon)).setDepth(DEPTH.over).setScrollFactor(0));
  }
  if (dex.skin) layer.image(pic(dex.skin, `tabs_area_${look(dex)}`), 0, 0, DEPTH.icons, 0);
  /** PrintAreaLabelText */
  const labelColors = (dex.skin && data.hgss?.[dex.skin.theme]?.[look(dex)]?.label) || data.areaLabels[look(dex)] || { fill: 0, shadow: 0 };
  const label = (key: string, x: number, width: number): void => {
    layer.keep(scene.add.rectangle(x, 144, width, 16, labelColors.fill).setOrigin(0).setDepth(DEPTH.icons).setScrollFactor(0));
    const value = layer.text(tr(`pokedex_area_screen.${key}`), 0, 144, { colors: { fg: 0xffffff, shadow: labelColors.shadow } }, DEPTH.icons + 1);
    value.setX(x + Math.floor((width - value.width) / 2));
  };
  if (timed) {
    label(TIME_TEXTS[dex.areaTime], 176, 64);
    if (nothing) label('gText_AreaUnknown', 96, 80);
  } else if (nothing) for (let i = 0; i < 3; i++) layer.keep(scene.add.image(160 + 32 * i, 140, 'pokedex:area_unknown', i).setDepth(DEPTH.over).setScrollFactor(0));

  // DoAreaGlow
  let showing: 'glow' | 'markers' = routes.size > 0 || markers.length === 0 ? 'glow' : 'markers';
  let [timer, lo, hi, wait, flashes] = [0, 0, 64, 0, 1];
  const glow = (): void => {
    if (showing === 'glow') {
      timer++;
      if (timer & 1) lo = (lo + 4) & 0x7f;
      else hi = (hi + 4) & 0x7f;
      lit.forEach((t) => t.setAlpha((sine(lo) >> 4) / 16));
      dark.forEach((t) => t.setAlpha(1 - (sine(hi) >> 4) / 16));
      if (timer === 64) {
        timer = 0;
        if (markers.length > 0) showing = 'markers';
      }
    } else if (++wait > 12) {
      wait = 0;
      flashes++;
      markers.forEach((m) => m.setVisible((flashes & 1) === 0));
      if (flashes > 4) {
        flashes = 1;
        if (routes.size > 0) showing = 'glow';
      }
    }
  };
  let ready = false;
  if (first) void fade.in().then(() => (ready = true));
  else ready = true;
  let next: NextPage | 'other time' | null = null;
  let faded = false;
  await runFrames(ctx, (b) => {
    glow();
    if (next) return faded || undefined;
    if (!ready) return b.flush(), undefined;
    if (b.new('b', 'left')) next = 'info';
    else if (b.new('right')) {
      if (entry.owned) next = dex.skin ? 'stats' : 'cry';
      else ctx.audio?.playSound('se_failure');
    } else if (timed && b.new('up', 'down')) {
      const i = TIMES_OF_DAY.indexOf(dex.areaTime) + (b.new('down') ? 1 : -1);
      dex.areaTime = TIMES_OF_DAY[(i + TIMES_OF_DAY.length) % TIMES_OF_DAY.length] ?? 'day';
      ctx.audio?.playSound('se_dex_page');
      next = 'other time';
      return true;
    }
    if (next) {
      ctx.audio?.playSound('se_dex_page');
      void fade.out().then(() => (faded = true));
    }
    return undefined;
  });
  layer.destroy();
  return next ?? 'info';
};
