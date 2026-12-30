import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { EMPTY_GAME_CONFIG, SystemClock } from '@pokejs/core';
import { describe, expect, it } from 'vitest';
import { PlayClock } from '../../../packages/core/src/application/world/PlayClock';
import { isHandMade } from '../../../packages/data-pipeline/src/config';
import ui from '../../../packages/pokeengine/src/text/ui-en.json';

/**
 * Los extras propios del usuario (CLAUDE.md, sección 8): PROHIBIDO BORRARLOS O SOBRESCRIBIRLOS. Si esta prueba falla, se arregla lo que los ha
 * quitado; no se cambia la prueba salvo que el usuario lo pida.
 */
const read = (path: string): string => readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const options = read('packages/pokeengine/src/menus/OptionsScreen.ts');
const settings = read('packages/pokeengine/src/menus/settings.ts');
const texts = ui as Record<string, string>;

describe('extras propios del usuario', () => {
  it('OPCIONES tiene todas las suyas, en su orden', () => {
    const rows = options.slice(options.indexOf('const allRows'), options.indexOf('];', options.indexOf('const allRows')));
    const labels = [...rows.matchAll(/label: tr\('options\.(\w+)'\)/g)].map((m) => m[1]);
    expect(labels).toEqual(['text_speed_label', 'battle_scene', 'battle_style', 'sound', 'frame', 'audio', 'music', 'sounds', 'fast_forward', 'battle_rules', 'keyboard', 'export_save', 'import_save']);
    expect(labels.filter((l) => !texts[`options.${l}`])).toEqual([]);
  });

  it('cada submenú y cada acción siguen conectados', () => {
    for (const call of ['runRules(ctx, options)', 'runKeys(ctx, options)', 'exportSave(ctx)', 'importSave(ctx)', 'downloadJson(', 'pickJsonFile(', 'NAV_BUTTONS', 'KEYBOARD_BUTTONS', 'turnPage(']) expect(options).toContain(call);
  });

  it('no vuelve el MODO BOTONES', () => {
    expect(`${options}${settings}`).not.toMatch(/buttonMode|button_mode/i);
  });

  it('cada juego tiene una sola partida', () => {
    expect(settings).toContain("export const SAVE_SLOT = 'ranura-1';");
  });

  it('EVENTOS está en el menú principal, y los eventos empiezan apagados', () => {
    expect(read('packages/pokeengine/src/menus/TitleScreen.ts')).toContain('await runEvents(ctx,');
    expect(settings).toContain("getItem(eventsKey) ?? '[]'");
  });

  it('el mando táctil tiene el botón FF y alterna el avance rápido', () => {
    expect(read('apps/web/src/components/TouchControls.astro')).toMatch(/>\s*FF\s*</);
    expect(read('apps/web/src/game/touchControls.ts')).toContain('toggleFastForward()');
  });

  it('la intro propia sale antes de la película, con su Metagross variocolor y su dibujo intacto', () => {
    expect(read('packages/pokeemerald/src/EmeraldTitle.ts')).toContain('await runExpansionIntro(');
    const intro = read('packages/pokeemerald/src/ExpansionIntro.ts');
    expect(intro).toContain("'pokejs/intro_credits.png'");
    expect(intro).toContain("species: 'metagross', sheet: 'pokemon/metagross/front_shiny.png'");
    const picture = readFileSync(new URL('../../../packages/pokeemerald/public/assets/pokejs/intro_credits.png', import.meta.url));
    expect(createHash('sha256').update(picture).digest('hex')).toBe('83cbbde0626046d5324442499cb2a2a35279ecbf13ef85e963acdebdaf6addd7');
    expect(isHandMade('assets/pokejs/intro_credits.png')).toBe(true);
  });

  it('la hora del juego es la del dispositivo', () => {
    const device = { now: () => 1_234_567, isoNow: () => 'hoy' };
    const clock = new PlayClock(device, { player: { data: {} }, worldClock: null } as never, { getGameConfig: async () => EMPTY_GAME_CONFIG });
    expect(clock.now()).toBe(1_234_567);
    expect(Math.abs(new SystemClock().now() - Date.now())).toBeLessThan(1000);
    const config = JSON.parse(read('packages/pokeemerald/public/data/game_config.json')) as { features: Record<string, unknown> };
    expect(config.features['clock.playTime'] ?? false).toBe(false);
  });

  it('siguen apuntados como prohibidos de borrar', () => {
    const rules = read('CLAUDE.md');
    const section = rules.slice(rules.indexOf('### 8. EXTRAS PROPIOS DEL JUEGO (PROHIBIDO BORRAR O SOBRESCRIBIR)'), rules.indexOf('### 9.'));
    for (const extra of ['Paginación', 'Fast forward', 'BATTLE RULES', 'Keyboard', 'Exportar e importar save', 'AUDIO', 'Intro de créditos propia', 'Botón FF', 'Una partida por juego', 'EVENTOS en el menú principal', 'La hora es siempre la del dispositivo', 'Sin MODO BOTONES']) expect(section).toContain(extra);
  });
});
