import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { GameConfig } from '@pokejs/core';
import { INITIAL_SCOPE } from '../config';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { PaletteRam, composeTilemap, loadPalette, spriteRgba, type RgbaImage } from '../lib/gbaGraphics';
import { writeBinary } from '../lib/io';
import { encodeRgba } from '../lib/png';

type Source = ExtractContext['source'];

/** Los special de Rojo Fuego y Verde Hoja que no tiene Esmeralda. */
export const FIRERED_SPECIAL_ACTIONS: GameConfig['specials']['actions'] = {
  // ---- mapa
  SetVermilionTrashCans: 'trash_cans.set',
  AnimateTeleporterHousing: 'teleporter.housing',
  AnimateTeleporterCable: 'teleporter.cable',
  SetIcefallCaveCrackedIceMetatiles: 'thin_ice.restore',
  ForcePlayerOntoBike: 'player.mount_bike',
  ForcePlayerToStartSurfing: 'player.start_surfing',
  SeafoamIslandsB4F_CurrentDumpsPlayerOnLand: 'player.stop_surfing',
  ShakeScreen: 'camera.shake',
  DoFallWarp: 'player.fall',
  // ---- ascensores
  DrawElevatorCurrentFloorWindow: 'elevator.show_floor',
  CloseElevatorCurrentFloorWindow: 'elevator.close_window',
  AnimateElevator: 'elevator.move',
  GetElevatorFloor: 'elevator.current_floor',
  InitElevatorFloorSelectMenuPos: 'elevator.menu_position',
  // ---- barcos
  GetSeagallopNumber: 'ferry.number',
  DoSeagallopFerryScene: 'ferry.sail',
  IsPlayerLeftOfVermilionSailor: 'ferry.left_of_sailor',
  DoSSAnneDepartureCutscene: 'cruise_ship.depart',
};
/** En expansion no hacen nada: los tiempos los lleva el propio cartel. */
export const FIRERED_IGNORED = ['DisableMsgBoxWalkaway', 'SetWalkingIntoSignVars'] as const;

/** MAP_* -> carpeta del mapa. */
const mapFolders = (root: string): Map<string, string> => {
  const dir = join(root, 'data/maps');
  const out = new Map<string, string>();
  for (const name of readdirSync(dir)) {
    const file = join(dir, name, 'map.json');
    if (existsSync(file)) out.set((JSON.parse(readFileSync(file, 'utf8')) as { id: string }).id, name);
  }
  return out;
};

/** Lo de Kanto que va en la configuración del juego. */
export const kantoConfig = (source: Source, metatile: (name: string) => number): Required<Pick<GameConfig, 'ferry' | 'departingShip'>> & { readonly field: Partial<GameConfig['field']>; readonly elevator: Partial<NonNullable<GameConfig['elevator']>> } => {
  const folders = mapFolders(source.root);
  const specials = source.read('src/field_specials.c').replace(/\r/g, '');
  const tasks = source.read('src/field_tasks.c').replace(/\r/g, '');
  const table = (name: string): string => new RegExp(`${name}\\[\\](?:\\[\\d*\\])?\\s*=\\s*\\{([\\s\\S]*?)\\n\\};`).exec(specials)?.[1] ?? '';
  const nums = (name: string): number[] => [...table(name).matchAll(/\d+/g)].map((m) => Number(m[0]));
  const rows = (name: string): number[][] => [...table(name).matchAll(/\{([^{}]*)\}/g)].map((m) => [...(m[1] ?? '').matchAll(/METATILE_\w+/g)].map((t) => metatile(t[0])));
  // GetElevatorFloor e InitElevatorFloorSelectMenuPos: un switch por mapa.
  const body = (name: string): string => new RegExp(`\\n\\w+ ${name}\\(void\\)\\n\\{([\\s\\S]*?)\\n\\}`).exec(specials)?.[1] ?? '';
  const floorOfMap: Record<string, number> = {};
  let waiting: string[] = [];
  for (const m of body('GetElevatorFloor').matchAll(/case MAP_NUM\((MAP_\w+)\)|floor = (\d+);/g)) {
    if (m[1]) waiting.push(folders.get(m[1]) ?? m[1]);
    else {
      for (const map of waiting) floorOfMap[map] = Number(m[2]);
      waiting = [];
    }
  }
  const menuPositionOfMap: Record<string, { scroll: number; cursor: number }> = {};
  waiting = [];
  let scroll = 0;
  for (const m of body('InitElevatorFloorSelectMenuPos').matchAll(/case MAP_NUM\((MAP_\w+)\)|sElevatorScroll = (\d+);|sElevatorCursorPos = (\d+);/g)) {
    if (m[1]) waiting.push(folders.get(m[1]) ?? m[1]);
    else if (m[2]) scroll = Number(m[2]);
    else {
      for (const map of waiting) menuPositionOfMap[map] = { scroll, cursor: Number(m[3]) };
      waiting = [];
    }
  }
  const ice = [...(/sIcefallCaveIceCoords\[\]\[2\]\s*=\s*\{([\s\S]*?)\n\};/.exec(tasks)?.[1] ?? '').matchAll(/\{\s*(\d+),\s*(\d+)\s*\}/g)].map((m, i) => ({ x: Number(m[1]), y: Number(m[2]), flag: `FLAG_TEMP_${(i + 1).toString(16).toUpperCase()}` }));

  // Los barcos rápidos (seagallop.c).
  const gallop = source.read('src/seagallop.c').replace(/\r/g, '');
  const ports: { mapId: string; x: number; y: number }[] = [];
  const order: string[] = [];
  for (const m of gallop.matchAll(/\[(SEAGALLOP_\w+)\]\s*=\s*\{MAP_GROUP\((MAP_\w+)\),\s*MAP_NUM\(\w+\),\s*(0x\w+|\d+),\s*(0x\w+|\d+)\}/g)) {
    order.push(m[1] ?? '');
    ports.push({ mapId: folders.get(m[2] ?? '') ?? m[2] ?? '', x: Number(m[3]), y: Number(m[4]) });
  }
  const eastbound = [...gallop.matchAll(/\[SEAGALLOP_\w+\]\s*=\s*(0x[0-9a-f]+)/g)].map((m) => ports.map((_, to) => to).filter((to) => (Number(m[1]) >> to) & 1));
  const port = (name: string): number => order.indexOf(name);
  const numberBody = /u8 GetSeagallopNumber\(void\)\n\{([\s\S]*?)\n\}/.exec(gallop)?.[1] ?? '';
  const numbers = [...numberBody.matchAll(/if \(([\s\S]*?)\)\n\s*return (\d+);/g)].map((m) => {
    const names = [...new Set([...(m[1] ?? '').matchAll(/SEAGALLOP_\w+/g)].map((x) => port(x[0])))];
    return (m[1] ?? '').includes('&&') ? { both: names, number: Number(m[2]) } : { either: names, both: [], number: Number(m[2]) };
  });
  return {
    field: {
      trashCans: { count: 15, columns: 5 },
      teleporter: {
        lights: [metatile('METATILE_SeaCottage_Teleporter_Light_Yellow'), metatile('METATILE_SeaCottage_Teleporter_Light_Red')],
        glow: [metatile('METATILE_SeaCottage_Teleporter_Door_HalfGlowing'), metatile('METATILE_SeaCottage_Teleporter_Door_FullGlowing')],
        idleLight: metatile('METATILE_SeaCottage_Teleporter_Light_Green'), door: metatile('METATILE_SeaCottage_Teleporter_Door'),
        ball: [metatile('METATILE_SeaCottage_Teleporter_CableBall_Top'), metatile('METATILE_SeaCottage_Teleporter_CableBall_Bottom')],
        cable: [metatile('METATILE_SeaCottage_Teleporter_Cable_Top'), metatile('METATILE_SeaCottage_Teleporter_Cable_Bottom')],
      },
      // IcefallCaveIcePerStepCallback: cada casilla de hielo fino lleva su flag y, al romperse, VAR_TEMP_1 hace caer.
      flaggedIce: {
        tiles: ice, fallVar: 'VAR_TEMP_1', crackedMetatile: metatile('METATILE_SeafoamIslands_CrackedIce'), brokenMetatile: metatile('METATILE_SeafoamIslands_IceHole'),
        crackSound: 'se_ice_crack', breakSound: 'se_ice_break', delayFrames: 4,
      },
      hidePopupFlag: 'FLAG_HIDE_MAP_NAME_POPUP',
      // Solo hay una bici (MovePlayerOnStandardBike).
      singleBike: true,
    },
    elevator: {
      tripLength: nums('sElevatorAnimationDuration'), lightCycles: nums('sElevatorWindowAnimDuration'),
      ascending: rows('sElevatorWindowMetatilesGoingUp'), descending: rows('sElevatorWindowMetatilesGoingDown'),
      floorWindow: { left: 21, top: 0, width: 9, height: 6 }, nowOn: 'gText_ElevatorNowOn', floorVar: 'VAR_ELEVATOR_FLOOR', defaultFloor: 4, floorOfMap, menuPositionOfMap,
    },
    ferry: { ports, eastbound, numbers, otherNumber: 6, sound: 'se_ship', sailor: { mapId: folders.get('MAP_VERMILION_CITY') ?? '', x: 24 } },
    departingShip: { localId: 1, horn: 'se_rg_ss_anne_horn' },
  };
};

const previewImages = (source: Source): Map<string, string> => {
  const text = source.read('src/map_preview_screen.c');
  return new Map([...text.matchAll(/(s\w+MapPreview)Tiles\[\]\s*=\s*INC\w+\("graphics\/map_preview\/(\w+)\/tiles\.png"/g)].map((m) => [m[1] ?? '', m[2] ?? '']));
};

/** sMapPreviewScreenData, solo de los sitios que se exportan. */
export const mapPreviews = (source: Source): Pick<GameConfig, 'mapPreviews'> => {
  const text = source.read('src/map_preview_screen.c').replace(/\r/g, '');
  const images = previewImages(source);
  const used = new Set(INITIAL_SCOPE.maps.map((m) => (JSON.parse(source.read(`data/maps/${m}/map.json`)) as { region_map_section?: string }).region_map_section));
  const list = [...text.matchAll(/\[MPS_\w+\]\s*=\s*\{([\s\S]*?)\n\s*\}/g)].flatMap((m) => {
    const body = m[1] ?? '';
    const field = (name: string): string => new RegExp(`\\.${name}\\s*=\\s*(\\w+)`).exec(body)?.[1] ?? '';
    const image = images.get(field('tilesptr').replace(/Tiles$/, ''));
    const section = field('mapsec');
    if (!image || !used.has(section)) return [];
    const style = field('type') === 'MPS_TYPE_CAVE' ? ('cave' as const) : field('type') === 'MPS_TYPE_FADE_IN' ? ('fade_in' as const) : ('basic' as const);
    const flag = field('flagId');
    return [{ section, style, flag: !flag || flag === 'MPS_FLAG_NULL' ? null : flag, named: field('nameDisabled') !== 'TRUE', image: `map_preview/${image}.png` }];
  });
  return list.length > 0 ? { mapPreviews: list } : {};
};

/** Los gráficos de las vistas previas, el barco rápido y el S.S. Anne. */
export const kantoExtractor: Extractor = {
  name: 'kanto',
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const { source } = ctx;
    const outputs: string[] = [];
    const save = (path: string, img: RgbaImage): void => {
      const out = join(ctx.assetsDir, path);
      writeBinary(out, encodeRgba(img.width, img.height, img.rgba));
      outputs.push(out);
    };
    const text = source.read('src/map_preview_screen.c').replace(/\r/g, '');
    for (const { image } of mapPreviews(source).mapPreviews ?? []) {
      const name = image.replace(/^map_preview\/|\.png$/g, '');
      const dir = join(source.root, 'graphics/map_preview', name);
      // Con usesAllPalettes, las 16; si no, tres a partir de la 13.
      const symbol = [...previewImages(source)].find(([, folder]) => folder === name)?.[0] ?? '';
      const entry = new RegExp(`\\{[^{}]*${symbol}Tiles[^{}]*\\}`).exec(text)?.[0] ?? '';
      const colors = loadPalette(join(dir, 'tiles.png'));
      const palette = /usesAllPalettes\s*=\s*TRUE/.test(entry) ? new PaletteRam().load(colors, 0) : new PaletteRam().load(colors.slice(0, 48), 13 * 16);
      save(image, composeTilemap({ tiles: join(dir, 'tiles.png'), map: join(dir, 'tilemap.bin'), palette, widthTiles: 30, heightTiles: 20 }));
    }
    if (source.version !== 'firered') return { name: 'kanto', outputs, count: outputs.length, warnings: [] };
    const boat = (name: string): string => join(source.root, 'graphics/seagallop', name);
    const water = new PaletteRam().load(loadPalette(boat('water.png')), 4 * 16);
    for (const side of ['wb', 'eb']) save(`ferry/water_${side}.png`, composeTilemap({ tiles: boat('water.png'), map: boat(`${side}_tilemap.bin`), palette: water, widthTiles: 32, heightTiles: 32 }));
    for (const name of ['ferry_sprite', 'wake']) save(`ferry/${name}.png`, spriteRgba(boat(`${name}.png`), loadPalette(boat('ferry_and_wake.pal'))));
    const ship = (name: string): string => join(source.root, 'graphics/ss_anne', name);
    for (const name of ['wake', 'smoke']) save(`ferry/ship_${name}.png`, spriteRgba(ship(`${name}.png`), loadPalette(ship('wake.png'))));
    return { name: 'kanto', outputs, count: outputs.length, warnings: [] };
  },
};
