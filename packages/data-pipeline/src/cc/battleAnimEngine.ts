import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Compiler } from './compiler';
import { buildEngine, type MachineMeta } from './engine';

/** Lo que el juego necesita saber del motor compilado (assets/battle_anims/engine.json). */
export interface EngineMeta extends MachineMeta {
  /** Número de cada movimiento, animación general, estado y especial. */
  readonly moves: Readonly<Record<string, number>>;
  readonly general: Readonly<Record<string, number>>;
  readonly status: Readonly<Record<string, number>>;
  readonly special: Readonly<Record<string, number>>;
  readonly environments: Readonly<Record<string, number>>;
  readonly terrains: Readonly<Record<string, number>>;
  readonly types: Readonly<Record<string, number>>;
  readonly targets: Readonly<Record<string, number>>;
  readonly weather: Readonly<Record<string, number>>;
  readonly items: Readonly<Record<string, number>>;
  /** STAT_* y STAT_ANIM_* (el cambio de características). */
  readonly stats: Readonly<Record<string, number>>;
}

export interface Engine {
  readonly code: string;
  readonly image: Uint8Array;
  readonly meta: EngineMeta;
  readonly compiler: Compiler;
}

/** Ficheros del original que participan, además de los battle_anim*.c. */
const UNITS = ['sprite.c', 'task.c', 'palette.c', 'bg.c', 'gpu_regs.c', 'trig.c', 'scanline_effect.c', 'battle_bg.c', 'battle_gfx_sfx_util.c', 'graphics.c', 'battle_main.c', 'battle_util.c', 'battle_util2.c', 'malloc.c', 'math_util.c',
  'dma3_manager.c', 'main.c', 'battle_intro.c', 'pokeball.c', 'item_icon.c', 'util.c', 'contest.c', 'battle_controllers.c', 'pokemon.c', 'move.c', 'item.c', 'random.c', 'sound.c', 'decompress.c', 'data.c', 'battle_environment.c', 'battle_scripting.c', 'field_weather.c', 'field_weather_effect.c'];

/** Roots del pegamento (cc/glue/battleAnims.c). */
const ROOTS = ['HostInit', 'HostNewLook', 'HostCommander', 'HostSpecies', 'HostBattler', 'HostContestant', 'HostContestTarget', 'HostMove', 'HostLaunch', 'HostFrame', 'HostVBlank', 'HostVisible', 'HostSpriteX', 'HostSpriteY', 'HostTasks', 'HostTime', 'HostForm', 'Alloc_'];

/**
 * Compila el motor de las animaciones de combate del original: los scripts (data/battle_anim_scripts.s), los
 * battle_anim*.c y lo que usan (sprites, tareas, paletas, fondos), con el pegamento de cc/glue/battleAnims.c.
 */
export const buildBattleAnimEngine = (root: string): Engine => {
  const { code, image, compiler, meta, constants } = buildEngine(root, {
    glue: 'battleAnims.c', roots: ROOTS, scripts: ['asm/macros/battle_anim_script.inc', 'data/battle_anim_scripts.s'],
    units: [...readdirSync(join(root, 'src')).filter((f) => /^battle_anim.*\.c$/.test(f)).sort(), ...UNITS],
  });
  return {
    code, image, compiler,
    meta: {
      ...meta,
      moves: constants('MOVE_', /^MOVE_(TARGET|EFFECT|LIMITATION|RESULT)/), general: constants('B_ANIM_', /^B_ANIM_STATUS_/), status: constants('B_ANIM_STATUS_'), special: {},
      environments: constants('BATTLE_ENVIRONMENT_'), terrains: constants('B_TERRAIN_'), types: constants('TYPE_'), targets: constants('TARGET_'), weather: constants('B_WEATHER_'), items: constants('ITEM_', /^ITEM_(USE|FIELD|TYPE|B_USE)/),
      stats: constants('STAT_'),
    },
  };
};
