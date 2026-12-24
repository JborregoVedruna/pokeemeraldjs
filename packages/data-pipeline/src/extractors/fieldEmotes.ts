import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { writeBinary, writeJson } from '../lib/io';
import { crop, hstack, loadPalette, spriteRgba } from '../lib/gbaGraphics';
import { composeSheet, encodeSheet, readSheet } from '../lib/indexedLayers';
import { encodeRgba } from '../lib/png';

/**
 * Bocadillos sobre la cabeza (trainer_see.c): "!" y "?" con la paleta de MAY (sSpriteTemplate_ExclamationQuestionMark)
 * y el corazón con la de NPC_1 (sSpriteTemplate_HeartIcon).
 */
export const fieldEmotesExtractor: Extractor = {
  name: 'fieldEmotes',
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const root = ctx.source.root;
    const pic = (n: string): string => join(root, 'graphics/field_effects/pics', `${n}.png`);
    const pal = (n: string): string => join(root, 'graphics/object_events/palettes', `${n}.pal`);
    const outputs: string[] = [];
    for (const [name, palette] of [['emotion_exclamation', 'may'], ['emotion_question', 'may'], ['emotion_heart', 'npc_1']] as const) {
      if (!existsSync(pic(name)) || !existsSync(pal(palette))) continue;
      const img = spriteRgba(pic(name), loadPalette(pal(palette)));
      const out = join(ctx.assetsDir, 'field_effects', `${name}.png`);
      writeBinary(out, encodeRgba(img.width, img.height, img.rgba));
      outputs.push(out);
    }
    // Los otros dos (sEmotion_DoubleExclamationMarkGfx, sEmotion_XGfx) y los ánimos del Pokémon que sigue al jugador
    // (sEmotion_Gfx: dos dibujos por ánimo, con su paleta) y las Balls de las que sale (gObjectEventPic_*Ball).
    const image = (from: string, to: string, palette?: string): void => {
      const file = join(root, from);
      if (!existsSync(file)) return;
      const img = spriteRgba(file, loadPalette(palette ? join(root, palette) : file));
      const out = join(ctx.assetsDir, 'field_effects', to);
      writeBinary(out, encodeRgba(img.width, img.height, img.rgba));
      outputs.push(out);
    };
    image('graphics/field_effects/pics/emotion_double_exclamation.png', 'emotion_double_exclamation.png', 'graphics/object_events/palettes/may.pal');
    image('graphics/field_effects/pics/emote_x.png', 'emotion_x.png', 'graphics/object_events/palettes/may.pal');
    image('graphics/misc/emotes.png', 'emotes.png', 'graphics/misc/emotes.pal');
    for (const f of readdirSync(join(root, 'graphics/object_events/pics/misc'))) {
      const ball = /^ball_(\w+)\.png$/.exec(f)?.[1];
      if (ball) image(`graphics/object_events/pics/misc/${f}`, `follower_balls/${ball}_ball.png`);
    }
    // Efectos de campo animados (field_effect_objects.h): hoja de fotogramas con su paleta y las duraciones de su
    // animación en fotogramas, en field_effects/index.json. La ceniza que levanta el jugador en la hierba
    // (gFieldEffectObjectTemplate_Ash: 16×16, paleta FLDEFF_PAL_TAG_GENERAL_1, sAnim_Ash).
    const fieldPal = (n: string): string => join(root, 'graphics/field_effects/palettes', `${n}.pal`);
    const effects: Record<string, { sheet: string; frameWidth: number; frameHeight: number; durations: number[]; frames?: number[] }> = {};
    // Poder Secreto (fldeff_misc.c): la roca que se rompe, la enredadera que cae y el arbusto que se aparta.
    for (const [name, palette, size, durations] of [
      ['ash', 'general_1', 16, [12, 12, 8, 12, 12]],
      // Gimnasio de Lavaridge: la nube al hundirse o salir de la arena y el chorro que lanza hacia arriba.
      ['ash_puff', 'ash', 16, [6, 6, 6, 6, 6]],
      ['ash_launch', 'ash', 16, [6, 6, 6, 6, 6]],
      ['secret_power_cave', 'secret_power_cave', 16, [8, 8, 8, 8, 8]],
      ['secret_power_tree', 'secret_power_plant', 16, [8, 8, 8, 8, 8]],
      ['secret_power_shrub', 'secret_power_plant', 16, [8, 8, 8, 8, 8]],
    ] as const) {
      if (!existsSync(pic(name)) || !existsSync(fieldPal(palette))) continue;
      const img = spriteRgba(pic(name), loadPalette(fieldPal(palette)));
      const out = join(ctx.assetsDir, 'field_effects', `${name}.png`);
      writeBinary(out, encodeRgba(img.width, img.height, img.rgba));
      outputs.push(out);
      effects[name] = { sheet: `field_effects/${name}.png`, frameWidth: size, frameHeight: size, durations: [...durations] };
    }
    // La hierba que se mueve al pisarla y tapa los pies (sAnim_TallGrass y sAnim_LongGrass): qué fotograma y cuánto.
    for (const [name, frames, durations] of [
      ['tall_grass', [1, 2, 3, 4, 0], [10, 10, 10, 10, 10]],
      ['long_grass', [1, 2, 0, 3, 0, 3, 0], [3, 3, 4, 4, 4, 4, 4]],
      ['ripple', [0, 1, 2, 3, 0, 1, 2, 4], [12, 9, 9, 9, 9, 9, 11, 11]],
    ] as const) {
      if (!existsSync(pic(name)) || !existsSync(fieldPal('general_1'))) continue;
      const img = spriteRgba(pic(name), loadPalette(fieldPal('general_1')));
      const out = join(ctx.assetsDir, 'field_effects', `${name}.png`);
      writeBinary(out, encodeRgba(img.width, img.height, img.rgba));
      outputs.push(out);
      effects[name] = { sheet: `field_effects/${name}.png`, frameWidth: 16, frameHeight: 16, durations: [...durations], frames: [...frames] };
    }
    // Lo que levanta quien cae o sale (sAnim_JumpTallGrass, _JumpLongGrass, _JumpBigSplash, _JumpSmallSplash,
    // _GroundImpactDust), las burbujas y el brillo de los variocolor.
    for (const [name, palette, width, height, durations] of [
      ['jump_tall_grass', 'general_1', 16, 8, [8, 8, 8, 8]],
      ['jump_long_grass', 'general_1', 16, 16, [4, 4, 8, 8, 8, 8]],
      ['jump_big_splash', 'general_0', 16, 16, [8, 8, 8, 8]],
      // Efectos del suelo (GroundFx): huellas, hierba corta, aguas termales, chapoteo, arena y ondas.
      ['sand_footprints', 'general_0', 16, 16, [1, 1]],
      ['deep_sand_footprints', 'general_0', 16, 16, [1, 1]],
      ['bike_tire_tracks', 'general_0', 16, 16, [1, 1, 1, 1]],
      ['slither_tracks', 'general_0', 16, 16, [1, 1, 1, 1]],
      ['spot_tracks', 'general_0', 16, 16, [1, 1]],
      ['bug_tracks', 'general_0', 16, 16, [1, 1]],
      ['short_grass', 'general_1', 16, 16, [4, 4]],
      ['hot_springs_water', 'general_1', 16, 16, [4]],
      ['splash', 'general_0', 16, 8, [4, 4]],
      ['sand_pile', 'general_0', 16, 8, [4, 4, 4]],
      ['jump_small_splash', 'general_0', 16, 8, [4, 4, 4]],
      ['ground_impact_dust', 'general_0', 16, 8, [8, 8, 8]],
      ['bubbles', 'general_0', 16, 32, [4, 4, 4, 6, 6, 4, 4, 4]],
      ['shiny_sparkle', 'general_0', 16, 32, [4, 4, 4, 6, 6, 4, 4, 4]],
      ['rock_climb_dust', 'big_dust', 32, 32, [12, 12, 12]],
      // El árbol y la roca pintados con los que se tapan los ninjas (sAnim_TreeDisguiseReveal).
      ['tree_disguise', 'npc_3', 16, 32, [4, 4, 4, 4, 4, 4, 4]],
      ['mountain_disguise', 'npc_2', 16, 32, [4, 4, 4, 4, 4, 4, 4]],
    ] as const) {
      const colors = palette.startsWith('npc_') ? pal(palette) : fieldPal(palette);
      if (!existsSync(pic(name)) || !existsSync(colors)) continue;
      const img = spriteRgba(pic(name), loadPalette(colors));
      const out = join(ctx.assetsDir, 'field_effects', `${name}.png`);
      writeBinary(out, encodeRgba(img.width, img.height, img.rgba));
      outputs.push(out);
      effects[name] = { sheet: `field_effects/${name}.png`, frameWidth: width, frameHeight: height, durations: [...durations] };
    }
    // Los trozos de la roca de Deoxys (sImages_DeoxysRockFragment), con el color de su último nivel.
    const fragments = ['top_left', 'top_right', 'bottom_left', 'bottom_right'].map((n) => pic(`deoxys_rock_fragment_${n}`));
    if (fragments.every((f) => existsSync(f)) && existsSync(fieldPal('deoxys_rock_11'))) {
      const img = hstack(fragments.map((f) => spriteRgba(f, loadPalette(fieldPal('deoxys_rock_11')))));
      const out = join(ctx.assetsDir, 'field_effects', 'deoxys_rock_fragments.png');
      writeBinary(out, encodeRgba(img.width, img.height, img.rgba));
      outputs.push(out);
      effects['deoxys_rock_fragments'] = { sheet: 'field_effects/deoxys_rock_fragments.png', frameWidth: 8, frameHeight: 8, durations: [1, 1, 1, 1] };
    }
    // El Zahorí de Rubí Omega y Zafiro Alfa: una fila por ritmo (none, slow, normal, fast, faster), con el color que pone cada
    // uno en su paleta (ChangeDowsingColor).
    for (const [gender, name] of [['male', 'oras_dowsing_brendan'], ['female', 'oras_dowsing_may']] as const) {
      if (!existsSync(pic(name)) || !existsSync(fieldPal('oras_dowsing'))) continue;
      const base = loadPalette(fieldPal('oras_dowsing'));
      const slot = ctx.source.number('I_ORAS_DOWSING_COLOR_PAL');
      const colors = [[131, 131, 131], [56, 120, 255], [24, 216, 24], [255, 255, 40], [255, 0, 0]] as const;
      const rows = colors.map((c) => spriteRgba(pic(name), base.map((p, i) => (i === slot ? c : p))));
      const [first] = rows;
      if (!first) continue;
      const rgba = new Uint8Array(first.rgba.length * rows.length);
      rows.forEach((row, i) => rgba.set(row.rgba, i * first.rgba.length));
      const out = join(ctx.assetsDir, 'field_effects', `dowsing_${gender}.png`);
      writeBinary(out, encodeRgba(first.width, first.height * rows.length, rgba));
      outputs.push(out);
    }
    // Vuelo: el pájaro, con los colores del jugador (LoadPlayerObjectEventPalette).
    for (const [gender, palette] of [['male', 'brendan'], ['female', 'may']] as const) {
      if (!existsSync(pic('bird')) || !existsSync(pal(palette))) continue;
      const img = spriteRgba(pic('bird'), loadPalette(pal(palette)));
      const out = join(ctx.assetsDir, 'field_effects', `bird_${gender}.png`);
      writeBinary(out, encodeRgba(img.width, img.height, img.rgba));
      outputs.push(out);
    }
    // La franja del Pokémon que usa un movimiento de campo (FldEff_FieldMoveShowMon), al aire libre y en interiores.
    for (const name of ['field_move_streaks', 'field_move_streaks_indoors']) {
      const map = join(root, 'graphics/field_effects/pics', `${name}.bin`);
      if (!existsSync(pic(name)) || !existsSync(map)) continue;
      const out = join(ctx.assetsDir, 'field_effects', `${name}.png`);
      writeBinary(out, encodeSheet(composeSheet(readSheet(pic(name)), readFileSync(map), 32, 10), loadPalette(pic(name))));
      outputs.push(out);
    }
    // Bases secretas: el destello de la alfombra de purpurina (gFieldEffectObjectTemplate_Sparkle, paleta NPC_2; el
    // sprite se borra a los 32 fotogramas) y la columna de arena del adorno (sSpriteTemplate_SandPillar: tres dibujos de
    // 16×32 con la paleta 5 del tileset de las bases).
    const sparkle = pic('sparkle');
    if (existsSync(sparkle) && existsSync(pal('npc_2'))) {
      const img = spriteRgba(sparkle, loadPalette(pal('npc_2')));
      const out = join(ctx.assetsDir, 'field_effects', 'sparkle.png');
      writeBinary(out, encodeRgba(img.width, img.height, img.rgba));
      outputs.push(out);
      effects['sparkle'] = { sheet: 'field_effects/sparkle.png', frameWidth: 16, frameHeight: 16, durations: [8, 8, 8, 8] };
    }
    // Máquina del Centro Pokémon (FldEff_PokecenterHeal): la bola que brilla con sus 9 estados de paleta (normal,
    // PokeballGlowEffect_Flash1 con el contador 0-3 y Flash2 con el contador 0-3: MultiplyInvertedPaletteRGBComponents
    // de los colores 8, 6, 2, 5 y 3 con sPokeballGlowReds/Greens/Blues) y el monitor (dos dibujos de 24×16, general_0).
    const fxPal = (n: string): string => join(root, 'graphics/field_effects/palettes', `${n}.pal`);
    const glow = pic('pokeball_glow');
    if (existsSync(glow) && existsSync(fxPal('pokeball_glow'))) {
      const base = loadPalette(fxPal('pokeball_glow'));
      const reds = [16, 12, 8, 0];
      const blues = [0, 0, 0, 0];
      const brighten = (c: number, k: number): number => {
        const v = c >> 3;
        const out = v + (((0x1f - v) * k) >> 4);
        return (out << 3) | (out >> 2);
      };
      const variant = (phases: Readonly<Record<number, number>>): typeof base =>
        base.map((rgb, i) => {
          const phase = phases[i];
          if (phase === undefined) return rgb;
          return [brighten(rgb[0], reds[phase] ?? 0), brighten(rgb[1], reds[phase] ?? 0), brighten(rgb[2], blues[phase] ?? 0)] as const;
        });
      const frames = [base];
      for (let c = 0; c < 4; c++) frames.push(variant({ 8: (c + 3) & 3, 6: (c + 2) & 3, 2: (c + 1) & 3, 5: c, 3: c }));
      for (let c = 0; c < 4; c++) frames.push(variant({ 8: c, 6: c, 2: c, 5: c, 3: c }));
      const img = hstack(frames.map((p) => spriteRgba(glow, p)));
      const out = join(ctx.assetsDir, 'field_effects', 'pokeball_glow.png');
      writeBinary(out, encodeRgba(img.width, img.height, img.rgba));
      outputs.push(out);
      // El monitor de Kanto usa la paleta de las bolas: sus dos dibujos (de 32×16, uno por fila) en cada fase del brillo.
      if (ctx.source.version === 'firered') {
        const file = join(root, 'graphics/field_effects/pics/pokecenter_monitor/frlg.png');
        const monitor = hstack(frames.map((p) => crop(spriteRgba(file, p), 0, 0, 32, 32)));
        const monitorOut = join(ctx.assetsDir, 'field_effects', 'pokecenter_monitor_frlg.png');
        writeBinary(monitorOut, encodeRgba(monitor.width, monitor.height, monitor.rgba));
        const record = join(root, 'graphics/field_effects/pics/hof_monitor_frlg.png');
        const hall = spriteRgba(record, loadPalette(record));
        const hallOut = join(ctx.assetsDir, 'field_effects', 'hof_monitor_frlg.png');
        writeBinary(hallOut, encodeRgba(hall.width, hall.height, hall.rgba));
        outputs.push(monitorOut, hallOut);
      }
    }
    const monitorFrames = [0, 1].map((i) => join(root, 'graphics/field_effects/pics/pokecenter_monitor', `${i}.png`));
    if (monitorFrames.every((f) => existsSync(f)) && existsSync(fxPal('general_0'))) {
      const img = hstack(monitorFrames.map((f) => spriteRgba(f, loadPalette(fxPal('general_0')))));
      const out = join(ctx.assetsDir, 'field_effects', 'pokecenter_monitor.png');
      writeBinary(out, encodeRgba(img.width, img.height, img.rgba));
      outputs.push(out);
    }
    // Los monitores del Salón de la Fama (FldEff_HallOfFameRecord): el grande de 64×16 y el pequeño de 32×16.
    for (const name of ['hof_monitor_big', 'hof_monitor_small']) {
      if (!existsSync(pic(name)) || !existsSync(fxPal('hof_monitor'))) continue;
      const img = spriteRgba(pic(name), loadPalette(fxPal('hof_monitor')));
      const out = join(ctx.assetsDir, 'field_effects', `${name}.png`);
      writeBinary(out, encodeRgba(img.width, img.height, img.rgba));
      outputs.push(out);
    }
    const pillarPal = join(root, 'data/tilesets/primary/secret_base/palettes/05.pal');
    const pillarFrames = [0, 1, 2].map((i) => join(root, 'graphics/field_effects/pics/sand_pillar', `${i}.png`));
    if (existsSync(pillarPal) && pillarFrames.every((f) => existsSync(f))) {
      const img = hstack(pillarFrames.map((f) => spriteRgba(f, loadPalette(pillarPal))));
      const out = join(ctx.assetsDir, 'field_effects', 'sand_pillar.png');
      writeBinary(out, encodeRgba(img.width, img.height, img.rgba));
      outputs.push(out);
      effects['sand_pillar'] = { sheet: 'field_effects/sand_pillar.png', frameWidth: 16, frameHeight: 32, durations: [6, 6, 6] };
    }
    // Puertas giratorias (rotating_gate.c): un dibujo por forma, con la paleta OBJ_EVENT_PAL_TAG_NPC_1.
    for (const n of ['l1', 'l2', 'l3', 'l4', 't1', 't2', 't3', 't4']) {
      const file = join(root, 'graphics/rotating_gates', `${n}.png`);
      if (!existsSync(file) || !existsSync(pal('npc_1'))) continue;
      const img = spriteRgba(file, loadPalette(pal('npc_1')));
      const out = join(ctx.assetsDir, 'rotating_gates', `${n}.png`);
      writeBinary(out, encodeRgba(img.width, img.height, img.rgba));
      outputs.push(out);
    }
    const index = join(ctx.assetsDir, 'field_effects', 'index.json');
    writeJson(index, effects);
    outputs.push(index);
    return { name: 'fieldEmotes', outputs, count: outputs.length, warnings: [] };
  },
};
