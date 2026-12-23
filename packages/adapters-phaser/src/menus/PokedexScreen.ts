import Phaser from 'phaser';
import { PlayerState, pokedexSummary, text as tr, type RegionMapData, type Species } from '@pokejs/core';
import { GbaText, TEXT_COLORS, type TextColors } from '../gba/GbaText';
import { runGbaMenu } from './GbaMenu';
import { MENU_DEPTH, destroyAll, textureKey, type MenuContext } from './ui';

const DATA_KEY = 'pokedex:data';
const IMAGES = [
  'list_hoenn', 'list_national', 'info_hoenn', 'info_national', 'caught_ball', 'scroll_bar', 'scroll_arrow', 'rotating_ball',
  'start_button', 'search_text', 'select_button', 'menu_text', 'seen_text', 'own_text', 'hoenn_text', 'national_text',
  ...Array.from({ length: 10 }, (_, d) => `hoenn_digit_${d}`),
];
/** Filas de la lista: 11 a la vista, el elegido en la sexta (BG2VOFS = 8: fila k en y = 16·k - 8). */
const ROWS = 11;

const pad3 = (n: number): string => String(n).padStart(3, '0');

/** Altura y peso en unidades imperiales (UNITS_IMPERIAL): 1'08" y 18.7 lbs. */
const imperialHeight = (dm: number): string => {
  const inches = Math.round((dm * 10) / 2.54);
  return `${Math.floor(inches / 12)}'${String(inches % 12).padStart(2, '0')}"`;
};
const imperialWeight = (hg: number): string => `${((hg * 1000) / 4536).toFixed(1)} lbs.`;

const loadAll = async (ctx: MenuContext): Promise<void> => {
  const { scene } = ctx;
  await ctx.load(() => {
    if (!scene.cache.json.exists(DATA_KEY)) scene.load.json(DATA_KEY, ctx.asset('../data/pokedex_screen.json'));
    for (const n of IMAGES) if (!scene.textures.exists(`pokedex:${n}`)) scene.load.image(`pokedex:${n}`, ctx.asset(`pokedex/${n}.png`));
  });
};

/**
 * POKéDEX (pokedex.c): la lista con el número, la Poké Ball de capturado y el nombre (fuente estrecha), el elegido
 * en el centro y su sprite a la izquierda, VISTOS/CAPTURADOS con sus cifras, la barra de desplazamiento y las
 * indicaciones START/SELECT. Con A, la ficha (INFO, con el grito). Con la nacional activada se elige antes cuál ver.
 */
export const runPokedex = async (ctx: MenuContext): Promise<void> => {
  const { scene, catalog } = ctx;
  const config = await ctx.app.queries.gameConfig();
  const regionMap = await ctx.app.queries.regionMap();
  const playerData = ctx.app.queries.player();
  if (!playerData) return;
  await loadAll(ctx);
  const state = PlayerState.fromJSON(playerData);
  const all = [...catalog.species.values()];
  const summary = pokedexSummary(state, all, config.regionalDexSize);
  const dexId = (id: string): string => (catalog.species.get(id as never)?.baseSpecies as string | undefined) ?? id;
  const seen = new Set((playerData.pokedex.seen as readonly string[]).map(dexId));
  const caught = new Set((playerData.pokedex.caught as readonly string[]).map(dexId));
  const nationalOn = !!config.pokedex.nationalFlag && state.hasFlag(config.pokedex.nationalFlag);
  const listColors: TextColors = (scene.cache.json.get(DATA_KEY) as { listText?: TextColors } | undefined)?.listText ?? TEXT_COLORS.dark;
  for (;;) {
    let mode: 'regional' | 'national' = 'regional';
    if (nationalOn) {
      const bg = scene.add.image(0, 0, 'pokedex:list_hoenn').setOrigin(0).setDepth(MENU_DEPTH).setScrollFactor(0);
      const choice = await runGbaMenu(ctx, [tr('pokedex.hoenn_dex'), tr('pokedex.national_dex')], { left: 1, top: 1, depth: MENU_DEPTH + 10 });
      bg.destroy();
      if (choice < 0) return;
      mode = choice === 0 ? 'regional' : 'national';
    }
    const numberOf = (s: Species): number | undefined => (mode === 'regional' ? s.regionalDex : s.nationalDex);
    const byNumber = new Map<number, Species>();
    for (const s of all) {
      if (s.baseSpecies) continue;
      const n = numberOf(s);
      if (n !== undefined && n > 0) byNumber.set(n, s);
    }
    const last = Math.max(1, ...[...byNumber].filter(([, s]) => seen.has(s.id)).map(([n]) => n));
    const counts = mode === 'regional' ? summary.regional : summary.national;
    const dex = mode === 'regional' ? 'hoenn' : 'national';
    let index = 0;
    let objects: { destroy(): void }[] = [];
    let listObjects: { destroy(): void }[] = [];
    const img = (x: number, y: number, key: string, origin = 0.5): Phaser.GameObjects.Image => {
      const i = scene.add.image(x, y, `pokedex:${key}`).setOrigin(origin).setDepth(MENU_DEPTH + 3).setScrollFactor(0);
      objects.push(i);
      return i;
    };
    // Fondo e interfaz (CreateInterfaceSprites).
    objects.push(scene.add.image(0, 0, `pokedex:list_${dex}`).setOrigin(0).setDepth(MENU_DEPTH).setScrollFactor(0));
    const upArrow = img(184, 4, 'scroll_arrow');
    const downArrow = img(184, 156, 'scroll_arrow').setFlipY(true);
    const bar = img(230, 20, 'scroll_bar');
    img(16, 120, 'start_button');
    img(48, 120, 'menu_text');
    img(16, 144, 'select_button');
    img(48, 144, 'search_text');
    img(32, 40, 'seen_text');
    img(32, 72, 'own_text');
    const digits = (n: number, y: number): void => {
      const s = pad3(Math.min(999, n));
      [24, 32, 40].forEach((x, k) => img(x, y, `hoenn_digit_${s[k]}`));
    };
    digits(counts.seen, 48);
    digits(counts.caught, 80);
    const spriteHolder: { img: Phaser.GameObjects.Image | null } = { img: null };
    objects.push({ destroy: () => spriteHolder.img?.destroy() });
    const showSprite = async (n: number): Promise<void> => {
      spriteHolder.img?.destroy();
      spriteHolder.img = null;
      const s = byNumber.get(n);
      if (!s || !seen.has(s.id)) return;
      const path = s.sprites.front;
      await ctx.load(() => {
        if (!scene.textures.exists(textureKey(path))) scene.load.spritesheet(textureKey(path), ctx.asset(path), { frameWidth: 64, frameHeight: 64 });
      });
      // CreateMonSpritesAtPos: el elegido en (0x60, 0x50).
      if (scene.textures.exists(textureKey(path))) spriteHolder.img = scene.add.image(0x60, 0x50, textureKey(path), 0).setDepth(MENU_DEPTH + 2).setScrollFactor(0);
    };
    /** CreateMonListEntry: Poké Ball en la casilla 17, número en la 18 y nombre en la 22. */
    const drawList = (): void => {
      destroyAll(listObjects);
      listObjects = [];
      for (let row = 0; row < ROWS; row++) {
        const n = index + 1 - 5 + row;
        if (n < 1 || n > last) continue;
        const y = row * 16 - 8 + 1;
        const s = byNumber.get(n);
        const known = !!s && seen.has(s.id);
        if (known && caught.has(s.id)) listObjects.push(scene.add.image(17 * 8, y - 1, 'pokedex:caught_ball').setOrigin(0).setDepth(MENU_DEPTH + 2).setScrollFactor(0));
        listObjects.push(new GbaText(scene, 18 * 8, y, `{NO}${pad3(n)}`, { font: 'narrow', colors: listColors }).setDepth(MENU_DEPTH + 2).setScrollFactor(0));
        const name = known && s ? s.name : '----------';
        listObjects.push(new GbaText(scene, 22 * 8, y, name, { font: 'narrow', colors: listColors }).setDepth(MENU_DEPTH + 2).setScrollFactor(0));
      }
      upArrow.setVisible(index > 0);
      downArrow.setVisible(index < last - 1);
      bar.setY(20 + Math.round(((index) / Math.max(1, last - 1)) * 120));
      void showSprite(index + 1);
    };
    const se = (id: string): void => ctx.audio?.playSound(id);
    drawList();
    let exit = false;
    try {
      for (;;) {
        const b = await ctx.input.next();
        const from = index;
        if (b === 'up' && index > 0) index--;
        else if (b === 'down' && index < last - 1) index++;
        else if (b === 'left') index = Math.max(0, index - 7);
        else if (b === 'right') index = Math.min(last - 1, index + 7);
        else if (b === 'b' || b === 'start') {
          se('se_pc_off');
          exit = true;
          break;
        } else if (b === 'a') {
          const s = byNumber.get(index + 1);
          if (!s || !seen.has(s.id)) {
            ctx.sound('error');
            continue;
          }
          se('se_pin');
          await runEntry(ctx, s, mode === 'regional' ? (s.regionalDex ?? 0) : s.nationalDex, caught.has(s.id), dex, regionMap, listColors);
          continue;
        } else continue;
        // TryDoPokedexScroll: de uno en uno, SE_DEX_SCROLL; de siete en siete, SE_DEX_PAGE.
        if (index !== from) se(b === 'left' || b === 'right' ? 'se_dex_page' : 'se_dex_scroll');
        drawList();
      }
    } finally {
      destroyAll(listObjects);
      destroyAll(objects);
      objects = [];
    }
    if (exit && !nationalOn) return;
  }
};

/** Ficha (LoadInfoScreen / PrintMonInfo): número y nombre, categoría, ALT. y PESO, y la descripción. */
const runEntry = async (ctx: MenuContext, s: Species, number: number, owned: boolean, dex: 'hoenn' | 'national', map: RegionMapData | null, colors: TextColors, options: { readonly caught?: boolean; readonly shiny?: boolean } = {}): Promise<void> => {
  const { scene } = ctx;
  // La ficha se dibuja por encima de la lista, que sigue viva debajo.
  const ENTRY_DEPTH = MENU_DEPTH + 10;
  const objects: { destroy(): void }[] = [];
  const put = (x: number, y: number, value: string): GbaText => {
    const t = new GbaText(scene, x, y, value, { colors }).setDepth(ENTRY_DEPTH + 3).setScrollFactor(0);
    objects.push(t);
    return t;
  };
  let page: 'info' | 'area' = 'info';
  const draw = async (): Promise<void> => {
    destroyAll(objects);
    objects.length = 0;
    if (page === 'area') {
      await drawArea();
      return;
    }
    objects.push(scene.add.image(0, 0, `pokedex:info_${dex}`).setOrigin(0).setDepth(ENTRY_DEPTH).setScrollFactor(0));
    const path = (options.shiny && s.sprites.frontShiny) || s.sprites.front;
    await ctx.load(() => {
      if (!scene.textures.exists(textureKey(path))) scene.load.spritesheet(textureKey(path), ctx.asset(path), { frameWidth: 64, frameHeight: 64 });
    });
    if (scene.textures.exists(textureKey(path))) objects.push(scene.add.image(48, 56, textureKey(path), 0).setDepth(ENTRY_DEPTH + 2).setScrollFactor(0));
    put(0x60, 0x19, `{NO}${pad3(number)}`);
    put(114 + 18, 0x19, s.name);
    put(0x64, 0x29, owned && s.category ? tr('pokedex.category', { category: s.category }) : tr('pokedex.unknown_category'));
    put(96, 57, tr('pokedex.height'));
    put(96, 73, tr('pokedex.weight'));
    put(129, 57, owned ? imperialHeight(s.heightDm) : `??'??"`);
    put(129, 73, owned ? imperialWeight(s.weightHg) : '????.? lbs.');
    const description = owned && s.description ? s.description : '';
    const d = put(0, 95, description);
    d.setX(Math.max(0, Math.floor((240 - d.width) / 2)));
  };
  /** ÁREA: el mapa de Hoenn con las zonas donde aparece, parpadeando (pokedex_area_screen.c). */
  const drawArea = async (): Promise<void> => {
    objects.push(scene.add.rectangle(0, 0, 240, 160, 0x000000).setOrigin(0).setDepth(ENTRY_DEPTH).setScrollFactor(0));
    // Los errantes de esta especie, en la sección del mapa en el que están ahora (pokedex_area_screen.c).
    const session = ctx.app.session;
    const roamerMaps = (session.player?.data.roamers ?? [])
      .map((r, i) => (r.active && r.mon.speciesId === s.id ? session.roamerLocations[i] : null))
      .filter((m): m is string => !!m);
    const roamerSections: string[] = [];
    for (const id of roamerMaps) {
      const key = `map:${id}`;
      await ctx.load(() => {
        if (!scene.cache.json.exists(key)) scene.load.json(key, ctx.asset(`../data/maps/${id}.json`));
      });
      const section = (scene.cache.json.get(key) as { regionMapSection?: string } | undefined)?.regionMapSection;
      if (section) roamerSections.push(section);
    }
    const sections = [...(s.areas ?? []), ...roamerSections].map((a) => map?.sections[map.aliases[a] ?? a]).filter((x): x is NonNullable<typeof x> => !!x);
    if (map) {
      const key = textureKey(map.image);
      await ctx.load(() => {
        if (!scene.textures.exists(key)) scene.load.image(key, ctx.asset(map.image));
      });
      if (scene.textures.exists(key)) {
        const image = scene.add.image(0, 0, key).setOrigin(0).setDepth(ENTRY_DEPTH + 1).setScrollFactor(0);
        const scale = Math.min(240 / image.width, 160 / image.height);
        image.setScale(scale);
        objects.push(image);
        const g = scene.add.graphics().setDepth(ENTRY_DEPTH + 2).setScrollFactor(0);
        g.fillStyle(0xf83838, 0.7);
        for (const sec of sections) g.fillRect((map.origin.x + sec.x) * map.cellSize * scale, (map.origin.y + sec.y) * map.cellSize * scale, sec.width * map.cellSize * scale, sec.height * map.cellSize * scale);
        objects.push(g);
        scene.tweens.add({ targets: g, alpha: 0.3, duration: 500, yoyo: true, repeat: -1 });
      }
    }
    if (sections.length === 0) {
      const t = new GbaText(scene, 0, 72, tr('pokedex.area_unknown'), { colors: TEXT_COLORS.white }).setDepth(ENTRY_DEPTH + 3).setScrollFactor(0);
      t.setX(Math.floor((240 - t.width) / 2));
      objects.push(t);
    }
  };
  await draw();
  void ctx.audio?.playCry(String(s.id));
  try {
    for (;;) {
      const b = await ctx.input.next();
      if (options.caught) {
        if (b !== 'a' && b !== 'b') continue;
        ctx.audio?.playSound('se_pc_off');
        return;
      }
      if (b === 'b') {
        ctx.audio?.playSound('se_pc_off');
        return;
      }
      if (b === 'a' && page === 'info') void ctx.audio?.playCry(String(s.id));
      if ((b === 'right' && page === 'info') || (b === 'left' && page === 'area')) {
        page = page === 'info' ? 'area' : 'info';
        ctx.audio?.playSound('se_dex_page');
        await draw();
      }
    }
  } finally {
    destroyAll(objects);
  }
};

/**
 * DisplayCaughtMonDexPage (Task_DisplayCaughtMonDexPage de pokedex.c): la ficha de un recién capturado, con su grito; se
 * cierra con A o B. Cambia el fondo por el de INFO sin las pestañas (es la misma pantalla con otros botones).
 */
export const runCaughtDexPage = async (ctx: MenuContext, speciesId: string, number: string, shiny: boolean): Promise<void> => {
  const { scene } = ctx;
  await loadAll(ctx);
  const s = ctx.catalog.species.get(speciesId as never);
  if (!s) return;
  const base = s.baseSpecies ? ctx.catalog.species.get(s.baseSpecies) ?? s : s;
  const national = Number(number) === base.nationalDex && base.regionalDex !== base.nationalDex;
  const data = scene.cache.json.get(DATA_KEY) as { listText?: TextColors } | undefined;
  await runEntry(ctx, { ...base, sprites: s.sprites, id: s.id }, Number(number), true, national ? 'national' : 'hoenn', null, data?.listText ?? TEXT_COLORS.dark, { caught: true, shiny });
};
