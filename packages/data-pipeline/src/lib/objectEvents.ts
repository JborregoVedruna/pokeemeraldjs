import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { SourceContext } from './SourceContext';
import { parseJascPal } from './pal';
import { decodeIndexed } from './png';

/** Nombres del enum de event_objects.h en orden (su posición es el valor de OBJ_EVENT_GFX_*). */
export const objectEventGfxIds = (header: string): string[] => {
  const body = /enum\s*\{([\s\S]*?)NUM_OBJ_EVENT_GFX/.exec(header)?.[1] ?? '';
  return [...body.matchAll(/^\s*(OBJ_EVENT_GFX_[A-Z0-9_]+)\s*,/gm)].map((m) => m[1] ?? '');
};

/** Un fotograma ya en color (RGBA), del tamaño del objeto. */
export interface RgbaFrame {
  readonly width: number;
  readonly height: number;
  readonly rgba: Uint8Array;
}

export interface ObjectEventGraphics {
  readonly width: number;
  readonly height: number;
  readonly inanimate: boolean;
  /** shadowSize (SHADOW_SIZE_S/M/L; sin él, SHADOW_SIZE_NONE): la sombra que lleva con OW_OBJECT_VANILLA_SHADOWS a FALSE. */
  readonly shadow?: 's' | 'm' | 'l';
  /** Huellas (TRACKS_*); sin él, pisadas. */
  readonly tracks?: Tracks;
  /** Fotogramas lógicos (los que numeran las animaciones), ya resueltos desde la tabla de imágenes. */
  readonly frames: readonly RgbaFrame[];
}

/**
 * Lee los gráficos de un objeto del mapa (OBJ_EVENT_GFX_<ID>): su gObjectEventGraphicsInfo, la tabla
 * de imágenes (overworld_frame / overworld_ascending_frames), las imágenes (varias si son INCBIN
 * concatenados, p. ej. andar + correr) y la paleta de su OBJ_EVENT_PAL_TAG.
 */
export class ObjectEventGraphicsReader {
  private readonly pointers: string;
  private readonly infos: string;
  private readonly picTables: string;
  private readonly graphics: string;
  private readonly movement: string;

  constructor(private readonly source: SourceContext) {
    this.pointers = source.read('src/data/object_events/object_event_graphics_info_pointers.h');
    this.infos = source.read('src/data/object_events/object_event_graphics_info.h');
    this.picTables = source.read('src/data/object_events/object_event_pic_tables.h');
    this.graphics = source.read('src/data/object_events/object_event_graphics.h');
    this.movement = source.read('src/event_object_movement.c');
  }

  /** La paleta con esa etiqueta, o `null`. */
  private palette(tag: string): readonly (readonly [number, number, number])[] | null {
    const symbol = new RegExp(`\\{\\s*(gObjectEventPal_\\w+)\\s*,\\s*${tag}\\s*\\}`).exec(this.movement)?.[1];
    const path = symbol ? new RegExp(`${symbol}\\[\\]\\s*=\\s*INCGFX_U16\\("([^"]+)"`).exec(this.graphics)?.[1] : undefined;
    return path ? parseJascPal(this.source.read(path)) : null;
  }

  /** PNG de un gObjectEventPic_*: uno o varios (INCBIN de .4bpp concatenados). */
  private picFiles(pic: string): string[] {
    const line = new RegExp(`${pic}\\[\\]\\s*=\\s*INC(?:GFX|BIN)_U(?:8|16|32)\\(([^;]*)\\);`).exec(this.graphics)?.[1] ?? '';
    return [...line.matchAll(/"([^"]+?)\.(?:png|4bpp)"/g)].map((m) => `${m[1]}.png`);
  }

  /** Los dibujos de un personaje del mapa, o `null` si no existe. */
  read(id: string): ObjectEventGraphics | null {
    const info = new RegExp(`\\[OBJ_EVENT_GFX_${id.toUpperCase()}\\]\\s*=\\s*&(gObjectEventGraphicsInfo_\\w+)`).exec(this.pointers)?.[1];
    if (!info) return null;
    const body = new RegExp(`${info}\\s*=\\s*\\{([\\s\\S]*?)\\n\\};`).exec(this.infos)?.[1] ?? '';
    const field = (name: string): string => new RegExp(`\\.${name}\\s*=\\s*([^,\\n]+)`).exec(body)?.[1]?.trim() ?? '';
    const width = Number(field('width'));
    const height = Number(field('height'));
    const palette = this.palette(field('paletteTag'));
    const table = new RegExp(`${field('images')}\\[\\]\\s*=\\s*\\{([\\s\\S]*?)\\n\\};`).exec(this.picTables)?.[1] ?? '';
    if (!palette || !width || !height || !table) return null;

    // Fotogramas de cada imagen (en orden de lectura, bloques del tamaño del objeto).
    const picFrames = new Map<string, RgbaFrame[]>();
    const framesOf = (pic: string): RgbaFrame[] => {
      const cached = picFrames.get(pic);
      if (cached) return cached;
      const out: RgbaFrame[] = [];
      for (const file of this.picFiles(pic)) {
        const path = join(this.source.root, file);
        if (!existsSync(path)) continue;
        const { header, pixels } = decodeIndexed(readFileSync(path));
        const cols = Math.floor(header.width / width);
        const rows = Math.floor(header.height / height);
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const rgba = new Uint8Array(width * height * 4);
            for (let y = 0; y < height; y++) {
              for (let x = 0; x < width; x++) {
                const v = pixels[(r * height + y) * header.width + c * width + x] ?? 0;
                const [cr, cg, cb] = palette[v] ?? [0, 0, 0];
                rgba.set([cr, cg, cb, v === 0 ? 0 : 255], (y * width + x) * 4);
              }
            }
            out.push({ width, height, rgba });
          }
        }
      }
      picFrames.set(pic, out);
      return out;
    };

    const frames: RgbaFrame[] = [];
    for (const m of table.matchAll(/overworld_(ascending_frames|frame)\(\s*(\w+)\s*,\s*\d+\s*,\s*\d+\s*(?:,\s*(\d+)\s*)?\)/g)) {
      const all = framesOf(m[2] ?? '');
      if (m[1] === 'ascending_frames') frames.push(...all);
      else {
        const f = all[Number(m[3])];
        if (f) frames.push(f);
      }
    }
    // obj_frame_tiles(pic): una sola imagen del tamaño del objeto (estatuas, cajas…).
    for (const m of table.matchAll(/obj_frame_tiles\(\s*(\w+)\s*\)/g)) {
      const f = framesOf(m[1] ?? '')[0];
      if (f) frames.push(f);
    }
    if (frames.length === 0) return null;
    const shadow = shadowSizeOf(body);
    return { width, height, inanimate: /\.inanimate\s*=\s*TRUE/.test(body), ...(shadow ? { shadow } : {}), ...(tracksOf(body) ? { tracks: tracksOf(body) as Tracks } : {}), frames };
  }
}

export type Tracks = 'none' | 'bike' | 'slither' | 'spot' | 'bug';
/** Las huellas que deja un gráfico (TRACKS_*): nada si son pisadas normales. */
export const tracksOf = (body: string): Tracks | undefined => {
  const kind = /\bTRACKS_(\w+)/.exec(body)?.[1];
  return kind === 'NONE' ? 'none' : kind === 'BIKE_TIRE' ? 'bike' : kind === 'SLITHER' ? 'slither' : kind === 'SPOT' ? 'spot' : kind === 'BUG' ? 'bug' : undefined;
};

/** El tamaño de sombra de un gObjectEventGraphicsInfo (SHADOW_SIZE_NONE o sin campo: ninguna). */
export const shadowSizeOf = (body: string): 's' | 'm' | 'l' | undefined => {
  const size = /\.shadowSize\s*=\s*SHADOW_SIZE_(\w+)/.exec(body)?.[1];
  return size === 'S' ? 's' : size === 'M' ? 'm' : size === 'L' ? 'l' : undefined;
};
