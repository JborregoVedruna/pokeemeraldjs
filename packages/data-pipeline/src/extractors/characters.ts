import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { writeBinary, writeJson } from '../lib/io';
import { ObjectEventGraphicsReader, objectEventGfxIds, type RgbaFrame, type Tracks } from '../lib/objectEvents';
import { crop, loadPalette, spriteRgba } from '../lib/gbaGraphics';
import { encodeRgba } from '../lib/png';

/** Avatares del jugador (PLAYER_AVATAR_GFX_* de event_objects.h) por modo. */
const PLAYER_GFX = {
  male: { normal: 'brendan_normal', mach_bike: 'brendan_mach_bike', acro_bike: 'brendan_acro_bike', surfing: 'brendan_surfing', underwater: 'brendan_underwater' },
  female: { normal: 'may_normal', mach_bike: 'may_mach_bike', acro_bike: 'may_acro_bike', surfing: 'may_surfing', underwater: 'may_underwater' },
} as const;

/** Los de Rojo Fuego: una sola bici. */
const FIRERED_PLAYER_GFX = {
  male: { normal: 'red_normal', mach_bike: 'red_bike', acro_bike: 'red_bike', surfing: 'red_surf', underwater: 'red_surf' },
  female: { normal: 'green_normal', mach_bike: 'green_bike', acro_bike: 'green_bike', surfing: 'green_surf', underwater: 'green_surf' },
} as const;

/** Fotogramas lógicos de las animaciones estándar (object_event_anims.h): quieto y los dos pasos, por dirección. */
const STAND = { down: 0, up: 1, left: 2 } as const;
const STEP1 = { down: 3, up: 5, left: 7 } as const;
const STEP2 = { down: 4, up: 6, left: 8 } as const;

/** El dibujo mirando al otro lado. */
const flipH = (f: RgbaFrame): RgbaFrame => {
  const rgba = new Uint8Array(f.rgba.length);
  for (let y = 0; y < f.height; y++) {
    for (let x = 0; x < f.width; x++) {
      const from = (y * f.width + x) * 4;
      const to = (y * f.width + (f.width - 1 - x)) * 4;
      rgba.set(f.rgba.subarray(from, from + 4), to);
    }
  }
  return { ...f, rgba };
};

/**
 * Hoja estándar del motor: 3 columnas (quieto, paso 1, paso 2) × 4 filas (abajo, arriba,
 * izquierda, derecha). La derecha es la izquierda en espejo, como en el original (hFlip).
 * `base` desplaza los fotogramas lógicos (9 = los de correr del avatar del jugador).
 */
const standardSheet = (frames: readonly RgbaFrame[], base: number): { width: number; height: number; rgba: Uint8Array } => {
  const first = frames[base] ?? frames[0];
  if (!first) throw new Error('sin fotogramas');
  const { width, height } = first;
  const count = frames.length - base;
  const pick = (i: number): RgbaFrame => {
    if (count >= 9) return frames[base + i] ?? first;
    // Menos fotogramas: solo las orientaciones (o uno solo para todo).
    if (count >= 3) return frames[base + (i <= 2 ? i : i <= 4 ? 0 : i <= 6 ? 1 : 2)] ?? first;
    return first;
  };
  const rows: RgbaFrame[][] = (['down', 'up', 'left'] as const).map((d) => [pick(STAND[d]), pick(STEP1[d]), pick(STEP2[d])]);
  rows.push((rows[2] ?? []).map(flipH));
  const sheetW = width * 3;
  const sheetH = height * 4;
  const rgba = new Uint8Array(sheetW * sheetH * 4);
  rows.forEach((row, r) =>
    row.forEach((f, c) => {
      for (let y = 0; y < height; y++) {
        rgba.set(f.rgba.subarray(y * width * 4, (y + 1) * width * 4), ((r * height + y) * sheetW + c * width) * 4);
      }
    }),
  );
  return { width: sheetW, height: sheetH, rgba };
};

export interface CharacterSpriteIndex {
  readonly sprites: Readonly<Record<string, { readonly sheet: string; readonly frameWidth: number; readonly frameHeight: number; readonly shadow?: 's' | 'm' | 'l'; readonly tracks?: Tracks; /** Cuántos puntos baja el dibujo de los pies (lo que se alarga hacia delante). */ readonly sink?: number }>>;
  /** Las sombras (field_effects/pics/shadow_*.png) como máscara negra: se dibujan semitransparentes. */
  readonly shadows?: Readonly<Record<'s' | 'm' | 'l', string>>;
  /** OBJ_EVENT_GFX_* por valor (para VAR_OBJ_GFX_ID_n): id en minúsculas sin prefijo. */
  readonly gfx: readonly string[];
  readonly player: Readonly<Record<'male' | 'female', Readonly<Record<string, string>>>>;
}

/**
 * Personas y Pokémon que andan por los mapas (graphics/object_events/pics): una hoja estándar por
 * gráfico usado en los mapas exportados, los que ponen los scripts en VAR_OBJ_GFX_ID_n (el rival…)
 * y los avatares del jugador (andar, correr, bicis, surf) -> assets/characters/<id>.png e index.json.
 * Los objetos inanimados los exporta fieldProps.
 */
export const charactersExtractor: Extractor = {
  name: 'characters',
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const { source } = ctx;
    const warnings: string[] = [];
    const reader = new ObjectEventGraphicsReader(source);
    const gfx = objectEventGfxIds(source.read('include/constants/event_objects.h')).map((n) => n.replace(/^OBJ_EVENT_GFX_/, '').toLowerCase());

    const wanted = new Set<string>(Object.values((ctx.source.version === 'firered' ? FIRERED_PLAYER_GFX : PLAYER_GFX)).flatMap((g) => Object.values(g)));
    const mapsDir = join(ctx.dataDir, 'maps');
    for (const file of readdirSync(mapsDir).filter((f) => f.endsWith('.json'))) {
      const map = JSON.parse(readFileSync(join(mapsDir, file), 'utf8')) as { events: { graphicsId?: string }[]; layouts?: Record<string, { events?: { graphicsId?: string }[] }> };
      // También los objetos que ponen sus layouts (los entrenadores de los pisos de la Colina Entrenador).
      const events = [...map.events, ...Object.values(map.layouts ?? {}).flatMap((l) => l.events ?? [])];
      for (const e of events) if (e.graphicsId && !/^(?:var_|0$)/.test(e.graphicsId)) wanted.add(e.graphicsId);
    }
    // Los entrenadores del Frente y de las Carpas (salen en las salas con VAR_OBJ_GFX_ID_*).
    const frontierFile = join(ctx.dataDir, 'frontier.json');
    if (existsSync(frontierFile)) {
      const frontier = JSON.parse(readFileSync(frontierFile, 'utf8')) as { rosters: Record<string, { trainers: { graphicsId?: string }[] }> };
      for (const roster of Object.values(frontier.rosters)) for (const t of roster.trainers) if (t.graphicsId) wanted.add(t.graphicsId);
    }
    // Los Ases del Frente (gFrontierBrainInfo.objEventGfx): salen con SET_BRAIN_OBJECT en VAR_OBJ_GFX_ID_0.
    const configFile = join(ctx.dataDir, 'game_config.json');
    if (existsSync(configFile)) {
      const config = JSON.parse(readFileSync(configFile, 'utf8')) as { frontier?: { brains?: { gfx?: string }[] } };
      for (const b of config.frontier?.brains ?? []) if (b.gfx) wanted.add(b.gfx);
    }
    const scriptsFile = join(ctx.dataDir, 'scripts.json');
    if (existsSync(scriptsFile)) {
      const constants = (JSON.parse(readFileSync(scriptsFile, 'utf8')) as { constants: Record<string, number> }).constants;
      for (const name of Object.keys(constants)) if (name.startsWith('OBJ_EVENT_GFX_')) wanted.add(name.replace(/^OBJ_EVENT_GFX_/, '').toLowerCase());
    }

    // Y todos los demás que trae expansion, los use o no un juego; los que no son personas ni tienen hoja propia no avisan.
    const asked = new Set(wanted);
    for (const id of gfx) wanted.add(id);

    const sprites: Record<string, { sheet: string; frameWidth: number; frameHeight: number; shadow?: 's' | 'm' | 'l'; tracks?: Tracks }> = {};
    const save = (id: string, frames: readonly RgbaFrame[], base: number, look: { readonly shadow?: 's' | 'm' | 'l'; readonly tracks?: Tracks } = {}): void => {
      const sheet = standardSheet(frames, base);
      const path = `characters/${id}.png`;
      writeBinary(join(ctx.assetsDir, path), encodeRgba(sheet.width, sheet.height, sheet.rgba));
      sprites[id] = { sheet: path, frameWidth: sheet.width / 3, frameHeight: sheet.height / 4, ...(look.shadow ? { shadow: look.shadow } : {}), ...(look.tracks ? { tracks: look.tracks } : {}) };
    };
    for (const id of [...wanted].sort()) {
      const g = reader.read(id);
      if (!g) {
        if (asked.has(id)) warnings.push(`Sin gráficos para ${id}`);
        continue;
      }
      if (g.inanimate || !g.frames[0]) continue;
      save(id, g.frames, 0, g);
      // El avatar normal lleva detrás los fotogramas de correr (andar + correr en la misma imagen).
      if (g.frames.length >= 18) save(`${id}_running`, g.frames, 9, g);
    }
    // Pescar (OBJ_EVENT_GFX_*_FISHING): los 12 fotogramas tal cual (0-3 oeste, 4-7 norte, 8-11 sur; el este en
    // espejo), para las animaciones de sacar y guardar la caña y de que pique (sAnimTable_Fishing). Y los 5 de la pose
    // de los movimientos de campo (OBJ_EVENT_GFX_*_FIELD_MOVE).
    for (const id of ctx.source.version === 'firered' ? ['red_fish', 'green_fish', 'red_field_move', 'green_field_move'] : ['brendan_fishing', 'may_fishing', 'brendan_field_move', 'may_field_move']) {
      const g = reader.read(id);
      const first = g?.frames[0];
      if (!g || !first) {
        warnings.push(`Sin gráficos para ${id}`);
        continue;
      }
      const strip = new Uint8Array(first.width * g.frames.length * first.height * 4);
      g.frames.forEach((f, i) => {
        for (let y = 0; y < f.height; y++) strip.set(f.rgba.subarray(y * f.width * 4, (y + 1) * f.width * 4), (y * first.width * g.frames.length + i * f.width) * 4);
      });
      const path = `characters/${id}.png`;
      writeBinary(join(ctx.assetsDir, path), encodeRgba(first.width * g.frames.length, first.height, strip));
      sprites[id] = { sheet: path, frameWidth: first.width, frameHeight: first.height };
    }
    // La tabla de surf (field_effects/pics/surf_blob.png): sur, norte y oeste (el este, en espejo).
    const blobFile = join(source.root, 'graphics/field_effects/pics/surf_blob.png');
    if (existsSync(blobFile)) {
      const blob = spriteRgba(blobFile);
      save('surf_blob', [0, 1, 2].map((i) => ({ width: 32, height: 32, rgba: crop(blob, i * 32, 0, 32, 32).rgba })), 0);
    }
    // El de Treparrocas, con los colores del jugador (su hoja va norte, sur y oeste).
    const climbFile = join(source.root, 'graphics/field_effects/pics/rock_climb_blob.png');
    if (existsSync(climbFile)) {
      const blob = spriteRgba(climbFile, loadPalette(join(source.root, 'graphics/object_events/palettes/brendan.pal')));
      save('rock_climb_blob', [1, 0, 2].map((i) => ({ width: 32, height: 32, rgba: crop(blob, i * 32, 0, 32, 32).rgba })), 0);
    }
    const firered = ctx.source.version === 'firered';
    const avatars = firered ? FIRERED_PLAYER_GFX : PLAYER_GFX;
    const player = {
      male: { ...avatars.male, running: `${avatars.male.normal}_running`, fishing: firered ? 'red_fish' : 'brendan_fishing', field_move: firered ? 'red_field_move' : 'brendan_field_move' },
      female: { ...avatars.female, running: `${avatars.female.normal}_running`, fishing: firered ? 'green_fish' : 'may_fishing', field_move: firered ? 'green_field_move' : 'may_field_move' },
    };
    // Las sombras (FLDEFFOBJ_SHADOW_S/M/L): el dibujo como máscara negra (su paleta es la del clima y se mezclan).
    const shadows: Record<string, string> = {};
    for (const [size, name] of [['s', 'small'], ['m', 'medium'], ['l', 'large']] as const) {
      const file = join(source.root, `graphics/field_effects/pics/shadow_${name}.png`);
      if (!existsSync(file)) continue;
      const img = spriteRgba(file);
      for (let i = 0; i < img.rgba.length; i += 4) if (img.rgba[i + 3]) img.rgba.set([0, 0, 0, 255], i);
      const path = `characters/shadow_${size}.png`;
      writeBinary(join(ctx.assetsDir, path), encodeRgba(img.width, img.height, img.rgba));
      shadows[size] = path;
    }
    // Las luces de la noche (gFieldEffectLightTemplates), cada una con su paleta.
    for (const [look, name, palette] of [['ball', 'light', 'light'], ['center_sign', 'poke_center_light', 'neon_light'], ['mart_sign', 'mart_light', 'neon_light']] as const) {
      const file = join(source.root, `graphics/object_events/pics/misc/${name}.png`);
      if (!existsSync(file)) continue;
      const img = spriteRgba(file, loadPalette(join(source.root, `graphics/object_events/palettes/${palette}.pal`)));
      writeBinary(join(ctx.assetsDir, `field_effects/light_${look}.png`), encodeRgba(img.width, img.height, img.rgba));
    }
    const index: CharacterSpriteIndex = { sprites, gfx, player, ...(Object.keys(shadows).length === 3 ? { shadows: shadows as Record<'s' | 'm' | 'l', string> } : {}) };
    const file = join(ctx.assetsDir, 'characters', 'index.json');
    writeJson(file, index);
    return { name: 'characters', outputs: [file], count: Object.keys(sprites).length, warnings };
  },
};
