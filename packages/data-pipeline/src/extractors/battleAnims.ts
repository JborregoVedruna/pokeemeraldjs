import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { writeBinary, writeJson } from '../lib/io';
import { pngPalette, spriteRgba } from '../lib/gbaGraphics';
import { encodeRgba } from '../lib/png';

/** Un sprite del script de animación: su gráfico (ANIM_TAG_*) y sobre quién se crea. */
interface AnimSprite {
  readonly tag: string;
  readonly on: 'attacker' | 'target';
}

/** Lo que el motor usa de la animación de un movimiento. */
interface MoveAnim {
  /** Los sprites distintos, en orden de aparición (hasta 3). */
  readonly sprites: readonly AnimSprite[];
  /** Los efectos de sonido (SE_*), en orden (hasta 4). */
  readonly sounds: readonly string[];
  /** gHorizontalLungeSpriteTemplate / AnimTask_TranslateMonEllipse…: el atacante se lanza. */
  readonly lunge: boolean;
  /** AnimTask_ShakeMon sobre el objetivo. */
  readonly shake: boolean;
}

/** Animaciones generales que usa el motor: el Pokécubo de la Zona Safari y las mecánicas de forma. */
const GENERAL_ANIMS: readonly (readonly [string, string])[] = [
  ['pokeblock_throw', 'gBattleAnimGeneral_PokeblockThrow'],
  ['mega', 'gBattleAnimGeneral_MegaEvolution'],
  ['primal_alpha', 'General_PrimalReversion_Alpha'],
  ['primal_omega', 'General_PrimalReversion_Omega'],
  ['ultra_burst', 'gBattleAnimGeneral_UltraBurst'],
  ['z_move', 'gBattleAnimGeneral_ZMoveActivate'],
  ['dynamax', 'gBattleAnimGeneral_DynamaxGrowth'],
  ['tera', 'gBattleAnimGeneral_TeraActivate'],
];
const MAX_SPRITES = 3;
const MAX_SOUNDS = 4;

/**
 * Animaciones de los movimientos (data/battle_anim_scripts.s): de cada script, siguiendo sus `call`/`goto`, los
 * sprites que crea (`createsprite` y las macros de golpe: la plantilla da su ANIM_TAG_* y su tamaño), los sonidos
 * (`playsewithpan`, `loopsewithpan`, `playse`…), si el atacante se lanza y si el objetivo tiembla. Exporta
 * battle_anims.json y los gráficos de cada ANIM_TAG_* que se usa (battle_anims/<tag>.png, con su paleta). No es el
 * intérprete del original (cada animación tiene su código en C): la escena los combina de forma genérica.
 */
export const battleAnimsExtractor: Extractor = {
  name: 'battleAnims',
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const { source } = ctx;
    const root = source.root;
    const warnings: string[] = [];
    const outputs: string[] = [];

    // Script de cada movimiento (moves_info.h).
    const movesInfo = source.read('src/data/moves_info.h');
    const scriptOf = new Map<string, string>();
    for (const m of movesInfo.matchAll(/\[MOVE_(\w+)\]\s*=\s*\{([\s\S]*?)\n\s{4}\},/g)) {
      const label = /\.battleAnimScript\s*=\s*(\w+)/.exec(m[2] ?? '')?.[1];
      if (m[1] && label) scriptOf.set(m[1].toLowerCase(), label);
    }

    // Etiquetas del archivo de scripts.
    const lines = source.read('data/battle_anim_scripts.s').split(/\r?\n/);
    const labels = new Map<string, string[]>();
    let current: string[] | null = null;
    for (const raw of lines) {
      const label = /^(\w+):{1,2}\s*$/.exec(raw.trim());
      if (label?.[1]) {
        current = [];
        labels.set(label[1], current);
        continue;
      }
      current?.push(raw.replace(/@.*$/, '').trim());
    }

    // Plantillas de sprite (src/battle_anim_*.c y demás): su ANIM_TAG_* y el tamaño del OAM.
    const templates = new Map<string, { tag: string; w: number; h: number }>();
    for (const file of readdirSync(join(root, 'src')).filter((f) => f.endsWith('.c'))) {
      const text = readFileSync(join(root, 'src', file), 'utf8');
      if (!text.includes('SpriteTemplate')) continue;
      for (const m of text.matchAll(/const struct SpriteTemplate (\w+)\s*=\s*\{([\s\S]*?)\};/g)) {
        const tag = /\.tileTag\s*=\s*(ANIM_TAG_\w+)/.exec(m[2] ?? '')?.[1];
        const size = /\.oam\s*=\s*&\w*?(\d+)x(\d+)/.exec(m[2] ?? '');
        if (m[1] && tag) templates.set(m[1], { tag, w: Number(size?.[1] ?? 32), h: Number(size?.[2] ?? 32) });
      }
    }

    // ANIM_TAG_* -> gráfico y paleta (gBattleAnimPicTable / gBattleAnimPaletteTable con BATTLE_ANIMATION).
    const battleAnimH = source.read('src/data/battle_anim.h');
    const pick = (expr: string): string => {
      const cond = /^(\w+)\s*==\s*TRUE\s*\?\s*(\w+)\s*:\s*(\w+)$/.exec(expr.trim());
      if (!cond) return expr.trim();
      return source.number(cond[1] ?? '') ? cond[2] ?? '' : cond[3] ?? '';
    };
    const tagGfx = new Map<string, { gfx: string; pal: string }>();
    for (const m of battleAnimH.matchAll(/BATTLE_ANIMATION\((ANIM_TAG_\w+),\s*([^,]+(?:\?[^,]+)?),\s*\w+,\s*([^)]+)\)/g)) {
      if (m[1]) tagGfx.set(m[1], { gfx: pick(m[2] ?? ''), pal: pick(m[3] ?? '') });
    }
    const graphicsC = source.read('src/graphics.c');
    const pathOf = (symbol: string): string | null => new RegExp(`\\b${symbol}\\[\\]\\s*=\\s*INCGFX_U\\d+\\("([^"]+)"`).exec(graphicsC)?.[1] ?? null;

    // Recorre un script (y lo que llama) recogiendo sprites, sonidos y gestos.
    const collect = (label: string, anim: { sprites: AnimSprite[]; sounds: string[]; lunge: boolean; shake: boolean }, depth: number, seen: Set<string>): void => {
      if (depth > 4 || seen.has(label)) return;
      seen.add(label);
      for (const line of labels.get(label) ?? []) {
        const [op = '', ...rest] = line.split(/\s+/);
        const args = rest.join(' ').split(',').map((a) => a.trim());
        if (op === 'call' || op === 'goto') collect(args[0] ?? '', anim, depth + 1, seen);
        else if (/^jumpif|^choosetwoturnanim|^jumpargeq|^jumpreteq/.test(op)) {
          for (const a of args) if (labels.has(a)) collect(a, anim, depth + 1, seen);
        } else if (op === 'createsprite' || /hitsplat_sprite$/.test(op)) {
          const template = op === 'createsprite' ? args[0] ?? '' : 'gBasicHitSplatSpriteTemplate';
          // Las macros de golpe dicen dónde con relative_to=; createsprite, con su battler.
          const battler = op === 'createsprite' ? args[1] : (args.find((x) => x.startsWith('relative_to=')) ?? '').replace('relative_to=', '');
          if (template === 'gHorizontalLungeSpriteTemplate' || template === 'gVerticalDipSpriteTemplate') {
            anim.lunge = true;
            continue;
          }
          const t = templates.get(template);
          if (!t || anim.sprites.length >= MAX_SPRITES || anim.sprites.some((s) => s.tag === t.tag)) continue;
          anim.sprites.push({ tag: t.tag, on: battler === 'ANIM_ATTACKER' ? 'attacker' : 'target' });
        } else if (/^(playsewithpan|loopsewithpan|playse|panse|playsewithpan_)/.test(op) || op === 'createsoundtask') {
          // Algunos scripts no separan los argumentos con coma: solo cuenta la primera palabra.
          const se = args.map((a) => a.split(/\s+/)[0] ?? '').find((a) => /^SE_/.test(a));
          if (se && anim.sounds.length < MAX_SOUNDS && !anim.sounds.includes(se.toLowerCase())) anim.sounds.push(se.toLowerCase());
        } else if (op === 'createvisualtask' && args[0] === 'AnimTask_ShakeMon' && args[2] === 'ANIM_TARGET') anim.shake = true;
        else if (op === 'createvisualtask' && /AnimTask_TranslateMon|AnimTask_HorizontalShake/.test(args[0] ?? '') && args[2] === 'ANIM_ATTACKER') anim.lunge = true;
      }
    };

    // Solo los movimientos exportados.
    const movesFile = join(ctx.dataDir, 'moves.json');
    const exported = existsSync(movesFile) ? (JSON.parse(readFileSync(movesFile, 'utf8')) as { id: string }[]).map((m) => m.id) : [...scriptOf.keys()];
    const moves: Record<string, MoveAnim> = {};
    const usedTags = new Map<string, { w: number; h: number }>();
    for (const id of exported) {
      const label = scriptOf.get(id);
      if (!label) continue;
      const anim = { sprites: [] as AnimSprite[], sounds: [] as string[], lunge: false, shake: false };
      collect(label, anim, 0, new Set());
      moves[id] = anim;
      for (const s of anim.sprites) {
        const t = [...templates.values()].find((x) => x.tag === s.tag);
        if (t && !usedTags.has(s.tag)) usedTags.set(s.tag, { w: t.w, h: t.h });
      }
    }
    // Animaciones generales que usa el motor (B_ANIM_*): lanzar un Pokécubo en la Zona Safari.
    const general: Record<string, MoveAnim> = {};
    for (const [id, label] of GENERAL_ANIMS) {
      const anim = { sprites: [] as AnimSprite[], sounds: [] as string[], lunge: false, shake: false };
      collect(label, anim, 0, new Set());
      general[id] = anim;
      for (const s of anim.sprites) {
        const t = [...templates.values()].find((x) => x.tag === s.tag);
        if (t && !usedTags.has(s.tag)) usedTags.set(s.tag, { w: t.w, h: t.h });
      }
    }
    // Gráficos de cada ANIM_TAG_* usado, con su paleta.
    const tags: Record<string, { file: string; w: number; h: number }> = {};
    for (const [tag, size] of usedTags) {
      const gfx = tagGfx.get(tag);
      const png = gfx ? pathOf(gfx.gfx) : null;
      const pal = gfx ? pathOf(gfx.pal) : null;
      if (!png || !existsSync(join(root, png))) {
        warnings.push(`${tag}: sin gráfico`);
        continue;
      }
      const palette = pal && existsSync(join(root, pal)) && pal.endsWith('.png') ? pngPalette(join(root, pal)) : undefined;
      const img = spriteRgba(join(root, png), palette);
      const file = `battle_anims/${tag.replace(/^ANIM_TAG_/, '').toLowerCase()}.png`;
      writeBinary(join(ctx.assetsDir, file), encodeRgba(img.width, img.height, img.rgba));
      outputs.push(join(ctx.assetsDir, file));
      tags[tag] = { file, w: Math.min(size.w, img.width), h: Math.min(size.h, img.height) };
    }
    const out = join(ctx.dataDir, 'battle_anims.json');
    writeJson(out, { tags, moves, general });
    outputs.push(out);
    return { name: 'battleAnims', outputs, count: Object.keys(moves).length, warnings };
  },
};
