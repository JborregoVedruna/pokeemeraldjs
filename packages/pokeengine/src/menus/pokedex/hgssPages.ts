import type Phaser from 'phaser';
import { evolutionLines, feature, otherForms, pokedexSpeciesId, preEvolutions, text as tr, type PokedexEntry, type PokedexListing, type Species } from '@pokejs/core';
import { fontHeight, fontToFit, wrapText, type GbaFontId } from '../../gba/GbaFonts';
import { TEXT_COLORS } from '../../gba/GbaText';
import { Layer, runFrames, type Buttons } from '../frameScreen';
import { areaPage } from './areaPage';
import { cryPage } from './cryPage';
import { evolutionText, hgssText } from './hgssLogic';
import { statsPage } from './hgssStats';
import { printMonInfo, queueTypes, sizePage, type NextPage, type PageHost } from './infoPages';
import { DEPTH, dexColors, entryAt, frontKey, loadFronts, look, pic, type DexFade, type DexView } from './shared';

const LOOKS = ['regional', 'national', 'results'];
/** Las imágenes de sus pantallas (sin el tema). */
export const HGSS_IMAGES = [
  'arrow',
  ...LOOKS.flatMap((l) => ['info', 'info_unowned', 'stats', 'stats_unowned', 'evolutions', 'forms', 'size', 'cry_on', 'cry_off', 'tabs_area'].map((n) => `${n}_${l}`)),
];

/** A dónde se va desde una de sus pantallas: a otra, a la lista, a la vista de al lado o a la ficha de otra especie. */
export type Destination = NextPage | 'exit' | 'scroll' | { readonly check: Species };

/** La clave del icono de una especie. */
const iconKey = (s: Species): string => `pokedex:icon:${s.id}`;

/**
 * Las pantallas de una especie al estilo HGSS: INFO, ÁREA, ESTADÍSTICAS, EVOLUCIONES (y FORMAS, con START), GRITO y TAMAÑO,
 * una detrás de otra con izquierda y derecha. Desde EVO y FORMAS se puede mirar a otra especie.
 */
export const runHgssPages = async (dex: DexView, listing: PokedexListing, fade: DexFade, sprite: Phaser.GameObjects.Image | null): Promise<void> => {
  const { ctx } = dex;
  let page: NextPage = 'info';
  let kept = sprite;
  /** La especie que se mira desde EVO o FORMAS (fromEvoPage), en vez de la de la lista. */
  let checked: PokedexEntry | null = null;
  for (;;) {
    const entry: PokedexEntry | undefined = checked ?? entryAt(listing, dex.selected);
    const species = entry?.species;
    if (!entry || !species) return;
    const host: PageHost = { dex, entry, species, fade };
    await loadFronts(ctx, [species]);
    let next: Destination;
    if (page === 'info') next = await infoPage(host, checked ? null : listing, kept);
    else if (page === 'area') next = await areaPage(host);
    else if (page === 'stats') next = await statsPage(host);
    else if (page === 'evolutions') next = await evolutionsPage(host);
    else if (page === 'forms') next = await formsPage(host);
    else if (page === 'cry') next = await cryPage(host);
    else next = await sizePage(host);
    kept = null;
    if (next === 'exit') return;
    if (typeof next === 'object') {
      checked = entryOf(dex, next.check);
      page = 'info';
    } else if (next !== 'scroll') page = next;
  }
};

/** La línea de una especie que no se ha elegido en la lista. */
const entryOf = (dex: DexView, species: Species): PokedexEntry => {
  const id = String(pokedexSpeciesId(species));
  const base = dex.ctx.catalog.species.get(id) ?? species;
  return { species, nationalDex: base.nationalDex, number: dex.mode === 'national' ? base.nationalDex : base.regionalDex ?? 0, seen: dex.seen.has(id), owned: dex.caught.has(id) };
};

/** Una pantalla: se enciende, atiende a los botones y se apaga. */
export const showPage = async (host: PageHost, layer: Layer, step: (buttons: Buttons, frame: number) => Destination | undefined): Promise<Destination> => {
  await host.fade.in();
  const next = await runFrames(host.dex.ctx, step);
  await host.fade.out();
  layer.destroy();
  return next;
};

/** INFO (Task_TryLoadInfoScreen_HGSS). Desde EVO o FORMAS no se puede pasar a la vista de al lado (sin `listing`). */
const infoPage = async (host: PageHost, listing: PokedexListing | null, kept: Phaser.GameObjects.Image | null): Promise<Destination> => {
  const { dex, entry, species } = host;
  const { ctx } = dex;
  const layer = new Layer(ctx.scene, 'pokedex', DEPTH.text);
  await ctx.load(() => queueTypes(ctx, species.types));
  layer.image(pic(dex.skin, `info${entry.owned ? '' : '_unowned'}_${look(dex)}`), 0, 0, DEPTH.back, 0);
  printMonInfo(layer, dex, species, entry.number, dex.mode === 'national' ? 4 : 3, entry.owned);
  const mon = layer.keep(kept ?? ctx.scene.add.image(48, 56, frontKey(species), 0).setScrollFactor(0)).setDepth(kept ? DEPTH.kept : DEPTH.over);
  const se = (id: string): void => ctx.audio?.playSound(id);
  return showPage(host, layer, (b) => {
    mon.setDepth(DEPTH.over);
    if (b.new('b')) return se('se_pc_off'), 'exit';
    if (b.new('right')) return se('se_pin'), 'area';
    const direction = b.new('up') ? -1 : b.new('down') ? 1 : 0;
    if (!direction || !listing) return undefined;
    let i = dex.selected + direction;
    while (i >= 0 && i < listing.count && !entryAt(listing, i)?.seen) i += direction;
    if (i < 0 || i >= listing.count) return undefined;
    dex.selected = i;
    dex.rotation += 16 * direction;
    return se('se_dex_scroll'), 'scroll';
  });
};

/** Los iconos de unas especies, que se mueven (CreateMonIcon). */
export class Icons {
  private readonly images: Phaser.GameObjects.Image[] = [];
  constructor(private readonly host: PageHost, private readonly layer: Layer) {}
  /** Carga los iconos que falten. */
  load(species: readonly Species[]): Promise<void> {
    const { ctx } = this.host.dex;
    return ctx.load(() => {
      for (const s of species) if (!ctx.scene.textures.exists(iconKey(s))) ctx.scene.load.spritesheet(iconKey(s), ctx.asset(s.sprites.icon), { frameWidth: 32, frameHeight: 32 });
    });
  }
  /** Pone el icono de una especie. */
  add(species: Species, x: number, y: number): void {
    const { scene } = this.layer;
    if (scene.textures.exists(iconKey(species))) this.images.push(this.layer.keep(scene.add.image(x, y, iconKey(species), 0).setDepth(DEPTH.over).setScrollFactor(0)));
  }
  /** Mueve los iconos. */
  animate(frame: number): void {
    for (const i of this.images) i.setFrame(Math.floor(frame / 8) % 2);
  }
}

/** Los rótulos de los botones de EVO y FORMAS (EvoFormsPage_PrintNavigationButtons). */
const buttonsText = (dex: DexView, key: 'EVO_Buttons' | 'FORMS_Buttons' | 'FORMS_Buttons_Submenu'): string => hgssText(`${key}${dex.skin?.lowercase ? '_Decapped' : ''}_PE`);

/** El nombre de una zona o de un mapa; si el mapa no es una zona, la de la que es parte (MAP_SHOAL_CAVE_LOW_TIDE_ICE_ROOM). */
const placeName = (id: string, sections: Readonly<Record<string, { readonly name: string }>>): string => {
  const words = id.replace(/^MAP(SEC)?_/, '').split('_');
  for (let n = words.length; n > 0; n--) {
    const name = sections[`MAPSEC_${words.slice(0, n).join('_')}`]?.name;
    if (name) return name;
  }
  return words.join(' ');
};

/** EVOLUCIONES (Task_LoadEvolutionScreen): de quién sale, en qué evoluciona y cómo. A mira a la elegida. */
const evolutionsPage = async (host: PageHost): Promise<Destination> => {
  const { dex, species } = host;
  const { ctx } = dex;
  const { catalog } = ctx;
  const colors = dexColors(dex);
  const layer = new Layer(ctx.scene, 'pokedex', DEPTH.text);
  const icons = new Icons(host, layer);
  const before = preEvolutions(species, catalog.species);
  const after = evolutionLines(species, catalog.species);
  await icons.load([species, ...before.map((p) => p.from), ...after.map((l) => l.into)]);
  const { sections } = (await ctx.app.pokenav.regionMap()).data;
  const names = { catalog, place: (id: string): string => placeName(id, sections) };
  const known = (s: Species): boolean => dex.seen.has(String(pokedexSpeciesId(s)));
  const caught = (s: Species): boolean => dex.caught.has(String(pokedexSpeciesId(s)));
  const nameOf = (s: Species): string => (known(s) || !feature(dex.config, 'pokedex.hideUnseenEvolutions') ? s.name : tr('gText_ThreeQuestionMarks'));
  const put = (value: string, x: number, y: number, font: GbaFontId = 'small'): void => void layer.text(value, x, y, { font, colors: colors.text });
  const ball = (s: Species, x: number, y: number): void => {
    if (caught(s)) layer.image(pic(dex.skin, 'caught_ball'), x, y - 1, DEPTH.text, 0);
    else put(tr('gText_OneDash'), x + 1, y - 1);
  };
  layer.image(pic(dex.skin, `evolutions_${look(dex)}`), 0, 0, DEPTH.back, 0);
  layer.text(buttonsText(dex, 'EVO_Buttons'), 15, 144, { font: 'small', colors: TEXT_COLORS.white });

  /** Los renglones que se pueden elegir, con su altura. */
  const targets: { readonly species: Species; readonly y: number }[] = [];
  let y = 51;
  before.forEach(({ from, into, megaItem }, i) => {
    const mega = megaItem !== undefined;
    const item = megaItem?.replace(/^ITEM_/, '').toLowerCase() ?? '';
    ball(from, mega ? 4 : 12, y);
    put(hgssText(mega ? 'EVO_PreEvo_PE_Mega' : 'EVO_PreEvo', { STR_VAR_1: into.name, STR_VAR_2: mega ? catalog.items.get(item)?.name ?? '' : nameOf(from) }), mega ? 13 : 21, y);
    icons.add(from, 18 + 32 * i, 31);
    targets.push({ species: from, y });
    y += 9;
  });
  icons.add(species, 18 + 32 * before.length, 31);
  if (after.length === 0 && species.formKind !== 'mega') put(hgssText('EVO_NONE', { STR_VAR_1: species.name }), 7, y);
  const drawn = new Set<string>();
  const crowded = species.evolutions.length > 6;
  for (const line of after) {
    const { into, depth } = line;
    const label = hgssText('EVO_Name', { STR_VAR_3: nameOf(into) });
    ball(into, 12 + 4 * depth, y);
    put(label, 21 + 4 * depth, y);
    if (!drawn.has(into.id) && drawn.size < 8) {
      const slot = before.length + drawn.size;
      icons.add(into, crowded ? 45 + 26 * slot : 50 + 32 * slot, 31);
      drawn.add(into.id);
    }
    // Para el nombre se reserva el ancho de la letra más ancha (5 píxeles) por cada una.
    const x = 21 + 8 * (depth + 1) + 5 * into.name.length;
    const how = feature(dex.config, 'pokedex.hideUnownedMethods') && !caught(into) ? `${tr('pokedex_plus_hgss.evo.evo_none.0')}.` : evolutionText(line, names);
    const font = fontToFit(how, 'small', 230 - x);
    const wrapped = wrapText(font, how, 230 - x);
    put(wrapped, x, y, font);
    targets.push({ species: into, y });
    y += 9 + (wrapped.split('\n').length - 1) * fontHeight(font);
  }

  // Solo se puede elegir a los que se han visto.
  const seen = targets.filter((t) => known(t.species));
  let at = 0;
  const arrow = layer.image(pic(dex.skin, 'arrow'), 7, 0, DEPTH.icons).setVisible(seen.length > 0);
  const place = (): void => void arrow.setY((seen[at]?.y ?? 51) + 7);
  place();
  const se = (id: string): void => ctx.audio?.playSound(id);
  return showPage(host, layer, (b, frame) => {
    icons.animate(frame);
    if (b.new('start')) return se('se_pin'), 'forms';
    const target = seen[at];
    if (target && b.new('up', 'down')) {
      at = (at + (b.new('down') ? 1 : -1) + seen.length) % seen.length;
      place();
    }
    if (target && b.new('a')) return se('se_pin'), { check: target.species };
    if (b.new('b')) return se('se_pc_off'), 'exit';
    if (b.new('left')) return se('se_pin'), 'stats';
    if (b.new('right')) return se('se_pin'), 'cry';
    return undefined;
  });
};

/** Formas por fila, y cuántas caben (la primera casilla es la suya). */
const COLUMNS = 7;
const MAX_FORMS = 4 * COLUMNS - 1;

/** FORMAS (Task_LoadFormsScreen): las demás formas de la especie; con A se elige una y se mira. */
const formsPage = async (host: PageHost): Promise<Destination> => {
  const { dex, species } = host;
  const { ctx } = dex;
  const layer = new Layer(ctx.scene, 'pokedex', DEPTH.text);
  const icons = new Icons(host, layer);
  const forms = otherForms(species, ctx.catalog.species).slice(0, MAX_FORMS);
  await icons.load([species, ...forms]);
  layer.image(pic(dex.skin, `forms_${look(dex)}`), 0, 0, DEPTH.back, 0);
  // Si no caben en dos filas (Unown), van más juntas; el original solo dibuja las 13 primeras.
  const spacing = forms.length >= 2 * COLUMNS ? 31 : 39;
  const cell = (n: number): readonly [number, number] => [18 + 34 * (n % COLUMNS), 31 + spacing * Math.floor(n / COLUMNS)];
  [species, ...forms].forEach((f, i) => icons.add(f, ...cell(i)));
  if (forms.length === 0) layer.text(hgssText('FORMS_NONE', { STR_VAR_1: species.name }), 5, 52, { font: 'small', colors: dexColors(dex).text });
  const help = layer.text(buttonsText(dex, 'FORMS_Buttons'), 6, 144, { font: 'small', colors: TEXT_COLORS.white });
  const arrow = layer.image(pic(dex.skin, 'arrow'), 0, 0, DEPTH.icons).setVisible(false);
  let choosing = false;
  let at = 1;
  const place = (): void => {
    const [x, y] = cell(at);
    arrow.setVisible(choosing).setPosition(x - 13, y + 3);
    help.setText(buttonsText(dex, choosing ? 'FORMS_Buttons_Submenu' : 'FORMS_Buttons'));
  };
  const se = (id: string): void => ctx.audio?.playSound(id);
  return showPage(host, layer, (b, frame) => {
    icons.animate(frame);
    if (!choosing) {
      if (b.new('a') && forms.length > 0) {
        choosing = true;
        place();
      } else if (b.new('start')) return se('se_pin'), 'evolutions';
      else if (b.new('b')) return se('se_pc_off'), 'exit';
      return undefined;
    }
    const step = b.new('right') ? 1 : b.new('left') ? -1 : b.new('down') ? COLUMNS : b.new('up') ? -COLUMNS : 0;
    if (step) {
      at = Math.max(1, Math.min(forms.length, at + step));
      place();
    }
    const form = forms[at - 1];
    if (b.new('a') && form) return se('se_pin'), { check: form };
    if (b.new('b')) {
      choosing = false;
      place();
    }
    return undefined;
  });
};
