import type Phaser from 'phaser';
import { text as tr, type PokedexEntry, type PokedexListing, type Species } from '@pokejs/core';
import { measureText } from '../../gba/GbaFonts';
import { everyFrame } from '../screenFx';
import type { MenuContext } from '../ui';
import { AREA_IMAGES, areaPage } from './areaPage';
import { CRY_IMAGES, cryPage } from './cryPage';
import { Layer, runFrames } from '../frameScreen';
import { DEPTH, entryAt, frontKey, loadFronts, look, type DexData, type DexFade, type DexScreen, type DexView } from './shared';

const LOOKS = ['hoenn', 'national', 'results'];
export const INFO_IMAGES = [
  ...LOOKS.flatMap((l) => [`info_${l}`, `info_unowned_${l}`, `size_${l}`, ...[0, 1, 2, 3].map((i) => `bar_${i}_${l}`), ...[0, 1, 2].map((i) => `subbar_${i}_${l}`)]),
  ...AREA_IMAGES,
  ...CRY_IMAGES,
];
export const CAUGHT_IMAGES = ['info_caught_hoenn', 'info_caught_national', 'info_new_hoenn', 'info_new_national'];

const SCREENS: readonly DexScreen[] = ['area', 'cry', 'size', 'cancel'];

/** A qué pantalla se va desde una de las de la ficha. */
export type NextPage = 'info' | 'area' | 'cry' | 'size';

/** Lo que comparten las pantallas de la ficha: la especie, el fundido y la barra de pestañas, que nunca se apaga. */
export interface PageHost {
  readonly dex: DexView;
  readonly entry: PokedexEntry;
  readonly species: Species;
  readonly fade: DexFade;
}

/** ConvertMonHeightToImperialString: 5'07”, con los pies de una cifra corridos un hueco. */
const height = (dm: number): { readonly text: string; readonly x: number } => {
  const inches = Math.round((dm * 100) / 25.4);
  const feet = Math.floor(inches / 12);
  return { text: `${feet}'${String(inches % 12).padStart(2, '0')}”`, x: feet < 10 ? 18 : 12 };
};
/** ConvertMonWeightToImperialString: cuatro cifras de libras, con huecos en vez de ceros a la izquierda. */
const weight = (hg: number): { readonly text: string; readonly x: number } => {
  const text = (Math.round((hg * 10000) / 4536) / 10).toFixed(1);
  return { text: `${text} lbs.`, x: Math.max(0, 6 - text.length) * measureText('normal', '0') };
};

/** PrintMonInfo: número, nombre, categoría, medidas, descripción y huella (de lo no capturado, interrogantes). */
export const printMonInfo = (layer: Layer, data: DexData, s: Species, number: number, digits: number, owned: boolean): void => {
  const put = (value: string, x: number, y: number): void => void layer.text(value, x, y, { colors: data.listText });
  put('{NO}', 0x60, 0x19);
  put(String(number).padStart(digits, '0'), 0x60 + measureText('normal', '{NO}') + 1, 0x19);
  put(s.name, 114 + 6 * digits, 0x19);
  put(owned && s.category ? tr('pokedex.category', { category: s.category }) : tr('gText_5MarksPokemon'), 0x64, 0x29);
  put(tr('pokedex.sText_HTHeight'), 96, 57);
  put(tr('pokedex.sText_WTWeight'), 96, 73);
  const unknown = (key: string): string => tr(key).replace(/\{CLEAR_TO \d+\}/g, '');
  const h = owned ? height(s.heightDm) : { text: unknown('pokedex.sText_UnkHeight'), x: 12 };
  const w = owned ? weight(s.weightHg) : { text: unknown('pokedex.sText_UnkWeight'), x: 0 };
  put(h.text, 129 + h.x, 57);
  put(w.text, 129 + w.x, 73);
  if (owned && s.description) {
    const d = layer.text(s.description, 0, 95, { colors: data.listText });
    d.setX(Math.max(0, Math.floor((240 - d.width) / 2)));
  }
  // DrawFootprint: la ventana de 16×16 de la casilla (25, 8).
  layer.keep(layer.scene.add.image(200, 64, 'pokedex:footprints', s.nationalDex).setOrigin(0).setTintFill(data.footprint).setDepth(DEPTH.text).setScrollFactor(0));
};

/**
 * La ficha de una especie y sus pantallas (LoadInfoScreen): arriba y abajo pasan a la siguiente vista; izquierda y derecha
 * eligen ÁREA, GRITO, TAMAÑO o SALIR. Deja en `dex.selected` la última que se vio.
 */
export const runInfoPages = async (dex: DexView, listing: PokedexListing, fade: DexFade, sprite: Phaser.GameObjects.Image | null): Promise<void> => {
  const { ctx } = dex;
  const { scene } = ctx;
  const bar = scene.add.image(0, 0, `pokedex:bar_0_${look(dex)}`).setOrigin(0).setDepth(DEPTH.over).setScrollFactor(0);
  let page: NextPage = 'info';
  /** Al llegar desde la lista suena el grito y la barra también aparece; al volver de otra pantalla, no. */
  let fresh = true;
  let kept = sprite;
  try {
    for (;;) {
      const entry = entryAt(listing, dex.selected);
      const species = entry?.species;
      if (!entry || !species) return;
      const host: PageHost = { dex, entry, species, fade };
      await loadFronts(ctx, [species]);
      if (page !== 'info') {
        dex.screen = page;
        bar.setTexture(`pokedex:subbar_${SCREENS.indexOf(page)}_${look(dex)}`).setDepth(DEPTH.kept);
        page = page === 'area' ? await areaPage(host) : page === 'cry' ? await cryPage(host) : await sizePage(host);
        continue;
      }
      bar.setTexture(`pokedex:bar_${SCREENS.indexOf(dex.screen)}_${look(dex)}`).setDepth(fresh ? DEPTH.over : DEPTH.kept);
      const next = await infoPage(host, listing, bar, fresh, kept);
      kept = null;
      if (next === 'exit') return;
      fresh = next === 'scroll';
      if (next !== 'scroll') page = next;
    }
  } finally {
    bar.destroy();
  }
};

const infoPage = async (host: PageHost, listing: PokedexListing, bar: Phaser.GameObjects.Image, fresh: boolean, kept: Phaser.GameObjects.Image | null): Promise<NextPage | 'scroll' | 'exit'> => {
  const { dex, entry, species, fade } = host;
  const { ctx } = dex;
  const layer = new Layer(ctx.scene, 'pokedex', DEPTH.text);
  const se = (id: string): void => ctx.audio?.playSound(id);
  layer.image(`info${entry.owned ? '' : '_unowned'}_${look(dex)}`, 0, 0, DEPTH.back, 0);
  printMonInfo(layer, dex.data, species, entry.number, dex.national ? 4 : 3, entry.owned);
  const mon = kept ? layer.keep(kept) : layer.keep(ctx.scene.add.image(48, 56, frontKey(species), 0).setScrollFactor(0).setDepth(DEPTH.over));
  await fade.in();
  mon.setDepth(DEPTH.over);
  // PlayCry_NormalNoDucking: la música no baja (ya va a la mitad), y hasta que acaba no atiende a los botones.
  if (fresh) {
    ctx.audio?.stopCry?.();
    await ctx.audio?.playCry(String(species.id), { volume: 125 });
  }
  const next = await runFrames<NextPage | 'scroll' | 'exit'>(ctx, (b) => {
    if (b.new('b')) return se('se_pc_off'), 'exit';
    if (b.new('a')) {
      if (dex.screen === 'cancel') return se('se_pc_off'), 'exit';
      if (dex.screen === 'size' && !entry.owned) return se('se_failure'), undefined;
      return se('se_pin'), dex.screen;
    }
    const step = b.new('left') ? -1 : b.new('right') ? 1 : 0;
    const screen = SCREENS[SCREENS.indexOf(dex.screen) + step];
    if (step && screen) {
      dex.screen = screen;
      bar.setTexture(`pokedex:bar_${SCREENS.indexOf(screen)}_${look(dex)}`);
      se('se_dex_page');
    }
    // TryDoInfoScreenScroll: a la vista anterior o siguiente.
    const direction = b.new('up') ? -1 : b.new('down') ? 1 : 0;
    if (direction) {
      let i = dex.selected + direction;
      while (i >= 0 && i < listing.count && !entryAt(listing, i)?.seen) i += direction;
      if (i >= 0 && i < listing.count) {
        dex.selected = i;
        dex.rotation += 16 * direction;
        return se('se_dex_scroll'), 'scroll';
      }
    }
    return undefined;
  });
  bar.setDepth(next === 'exit' || next === 'scroll' ? DEPTH.over : DEPTH.kept);
  await fade.out();
  layer.destroy();
  return next;
};

/** TAMAÑO (Task_LoadSizeScreen): las siluetas del Pokémon y del jugador, cada una a la escala que dice su especie. */
const sizePage = async ({ dex, species, fade }: PageHost): Promise<NextPage> => {
  const { ctx, data, player } = dex;
  const { scene } = ctx;
  const layer = new Layer(scene, 'pokedex', DEPTH.text);
  const trainer = `trainers/${player.gender === 'female' ? 'may' : 'brendan'}.png`;
  await ctx.load(() => {
    if (!scene.textures.exists(trainer)) scene.load.image(trainer, ctx.asset(trainer));
  });
  layer.image(`size_${look(dex)}`, 0, 0, DEPTH.back, 0);
  const title = layer.text(tr('gText_SizeComparedTo') + player.name, 0, 121, { colors: data.listText });
  title.setX(Math.floor((240 - title.width) / 2));
  const sizes = data.species[species.nationalDex] ?? { scale: 256, y: 0, trainerScale: 256, trainerY: 0 };
  const shadow = (key: string, x: number, y: number, scale: number): void => {
    layer.keep(scene.add.image(x, 56 + y, key, 0).setScale(256 / scale).setTintFill(0).setDepth(DEPTH.over).setScrollFactor(0));
  };
  shadow(trainer, 152, sizes.trainerY, sizes.trainerScale);
  shadow(frontKey(species), 88, sizes.y, sizes.scale);
  await fade.in();
  const next = await runFrames<NextPage>(ctx, (b) => {
    if (b.new('b')) return ctx.audio?.playSound('se_pc_off'), 'info';
    if (b.new('left')) return ctx.audio?.playSound('se_dex_page'), 'cry';
    return undefined;
  });
  await fade.out();
  layer.destroy();
  return next;
};

/**
 * DisplayCaughtMonDexPage: la ficha de un recién capturado, sin pestañas y con los cuadros parpadeando. Al cerrarla se apaga
 * todo menos el Pokémon, que empieza a deslizarse al centro (la escena de combate sigue desde ahí).
 */
export const runCaughtPage = async (ctx: MenuContext, data: DexData, species: Species, number: number, national: boolean, shiny: boolean, fade: DexFade): Promise<void> => {
  const { scene } = ctx;
  const layer = new Layer(scene, 'pokedex', DEPTH.text);
  const name = national ? 'national' : 'hoenn';
  await loadFronts(ctx, [species]);
  if (shiny) await loadFronts(ctx, [species], true);
  const back = layer.image(`info_caught_${name}`, 0, 0, DEPTH.back, 0);
  const title = layer.text(tr('pokedex.sText_PokedexRegistration'), 0, 0, { colors: data.listText });
  title.setX(Math.floor((240 - title.width) / 2));
  printMonInfo(layer, data, species, number, national ? 4 : 3, true);
  const mon = layer.keep(scene.add.image(48, 56, frontKey(species), 0).setDepth(DEPTH.over).setScrollFactor(0));
  await fade.in();
  void ctx.audio?.playCry(String(species.id));
  await runFrames(ctx, (b, frame) => {
    back.setTexture(`pokedex:info_${(frame + 1) & 16 ? 'new' : 'caught'}_${name}`);
    return b.new('a', 'b') ? true : undefined;
  });
  mon.setDepth(DEPTH.kept);
  void everyFrame(scene, (f) => {
    mon.x += 2;
    mon.y += mon.y < 80 ? 1 : 0;
    return f >= 15;
  });
  await fade.out();
  layer.destroy();
};
