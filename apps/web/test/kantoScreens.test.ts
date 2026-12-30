import { fileURLToPath } from 'node:url';
import { layeredFile } from '../../../packages/pokeengine/files/layers.mjs';
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { CARD_PHOTO_EGG, EMPTY_GAME_CONFIG, PlayerState, pokedexSummary, trainerStars } from '@pokejs/core';
import { PRESSED, RESET, ScreenMachine, TIMEOUT, type ScreenSounds } from '../../../packages/pokeengine/src/gba/ScreenMachine';
import { newScreen } from '../../../packages/pokeengine/src/gba/GbaPpu';
import { KANTO, hasKanto, readSave, startGame } from './harness';

const FIRERED = fileURLToPath(new URL('../../../packages/pokefirered/public', import.meta.url));
const file = (path: string): Buffer => readFileSync(layeredFile(FIRERED, path)!);
const quiet = (log: string[] = []): ScreenSounds => ({
  play: (s) => void log.push(s), pan: () => undefined, playing: () => false, stop: () => undefined, cry: (s) => void log.push(`cry ${s}`), crying: () => false,
  music: (s) => void log.push(s), fadeMusic: () => undefined, musicStopped: () => true,
});

describe.skipIf(!hasKanto)('pantallas de Rojo Fuego', () => {
  const texts = JSON.parse(hasKanto ? file('data/strings-en.json').toString() : '{}') as Record<string, string>;
  const meta = hasKanto ? (JSON.parse(file('assets/screens/engine.json').toString()) as { texts: string[]; sounds: string[] }) : { texts: [], sounds: [] };
  const machine = hasKanto ? new ScreenMachine(file('assets/screens/engine.js').toString(), inflateSync(file('assets/screens/engine.bin')), meta as never) : null!;
  const colors = (): number => {
    const out = newScreen();
    machine.render(out);
    return new Set(out).size;
  };

  it('el diploma dice la región de cada juego', () => {
    const { diploma } = JSON.parse(file('data/hall_of_fame.json').toString()) as { diploma: { regionalText: string } };
    expect(texts[diploma.regionalText]).toBe('KANTO');
  });

  it('el copyright y la película llegan solos a la portada, y con un botón se cortan', () => {
    const log: string[] = [];
    machine.open(0, quiet(log), 7);
    let frames = 0;
    let most = 0;
    while (!machine.frame(0, 0) && frames < 3000) if (++frames % 60 === 0) most = Math.max(most, colors());
    expect(frames).toBeGreaterThan(1000);
    expect(frames).toBeLessThan(2000);
    expect(most).toBeGreaterThan(15);
    expect(log).toContain('mus_rg_intro_fight');
    expect(log).toContain('cry nidorino');

    machine.open(0, quiet(), 7);
    let cut = 0;
    while (!machine.frame(cut > 300 ? 1 : 0, 0) && cut < 3000) cut++;
    expect(cut).toBeLessThan(frames);
  });

  it('la portada: START pasa al menú y, sin tocar nada, vuelve a empezar', () => {
    machine.open(1, quiet(), 7);
    let end = 0;
    for (let f = 0; f < 6000 && !end; f++) end = machine.frame(f > 400 && f % 30 === 0 ? 8 : 0, 0);
    expect(end).toBe(PRESSED);
    machine.open(1, quiet(), 7);
    end = 0;
    for (let f = 0; f < 20_000 && !end; f++) end = machine.frame(0, 0);
    expect([TIMEOUT, RESET]).toContain(end);
  });

  it('los créditos acaban, con todos sus textos', () => {
    const seen = new Set<number>();
    let lit = 0;
    machine.open(2, quiet(), 7);
    let end = 0;
    let frames = 0;
    for (; frames < 40_000 && !end; frames++) {
      end = machine.frame(frames % 60 === 0 ? 1 : 0, 0);
      if (machine.texts.length > 0 && machine.textLight === 1) lit++;
      for (const t of machine.texts) seen.add(t.text);
    }
    expect(end).toBeGreaterThan(0);
    expect(seen.size).toBeGreaterThan(20);
    // Y se ven: entre fundido y fundido, del todo.
    expect(lit).toBeGreaterThan(frames / 3);
    expect([...seen].filter((n) => !((meta.texts[n] ?? '') in texts))).toEqual([]);
  });

  it('la presentación: todos sus textos y sus sonidos están', () => {
    const oak = (JSON.parse(file('data/firered.json').toString()) as { oak: { names: Record<string, string[]>; music: Record<string, string> } }).oak;
    expect(Object.values(oak.names).flat().filter((k) => !texts[k])).toEqual([]);
    const songs = (JSON.parse(file('assets/audio/bank.json').toString()) as { songs: string[]; cries: string[] });
    expect(Object.values(oak.music).filter((s) => !songs.songs.includes(s))).toEqual([]);
    expect(meta.sounds.filter((s) => !songs.songs.includes(s))).toEqual([]);
    expect(['charizard', 'nidorino', 'nidoran_f'].filter((s) => !songs.cries.includes(s))).toEqual([]);
  });

  it('el Salón de la Fama lleva a la Meseta Añil y el script de allí pone los créditos', async () => {
    const calls: string[] = [];
    const game = await startGame(null, {
      showHallOfFame: async (_v, hooks) => { calls.push('salon'); await hooks.save(); },
      showCredits: async () => void calls.push('creditos'), softReset: async () => void calls.push('reinicio'),
    }, 7, {}, KANTO);
    await game.moveTo('05-gym-roxanne', { mapId: 'PokemonLeague_HallOfFame_Frlg', position: { x: 5, y: 6 }, facing: 'up' });
    for (let i = 0; i < 5 && !calls.includes('reinicio'); i++) await game.send({ type: 'world.tick' } as never);
    expect(calls).toEqual(['salon', 'creditos', 'reinicio']);
    const player = game.app.session.requirePlayer();
    expect(player.stat('entered_hof')).toBe(1);
    expect(player.getVar('VAR_MAP_SCENE_INDIGO_PLATEAU_EXTERIOR')).toBe(0);
  });

  it('la foto del equipo para la ficha', async () => {
    const game = await startGame(null, {}, 7, {}, KANTO);
    await game.moveTo('05-gym-roxanne', { mapId: 'CeladonCity_GameCorner_Frlg', position: { x: 11, y: 5 }, facing: 'down' });
    const scripts = await (game.app.scripts as unknown as { load(): Promise<{ labels: Record<string, unknown> }> }).load();
    scripts.labels['Prueba_Foto'] = { kind: 'script', commands: [{ op: 'setvar', args: ['VAR_0x8004', 2] }, { op: 'special', args: ['UpdateTrainerCardPhotoIcons'] }, { op: 'end', args: [] }] };
    const before = game.app.session.requirePlayer();
    game.app.session.player = before.with({ party: [...before.data.party.slice(0, 1), { ...before.data.party[0]!, isEgg: true }] });
    await game.app.scripts.run('Prueba_Foto');
    const player = game.app.session.requirePlayer();
    expect(player.getVar('VAR_TRAINER_CARD_MON_ICON_TINT_IDX')).toBe(2);
    expect(player.getVar('VAR_TRAINER_CARD_MON_ICON_1')).toBeGreaterThan(0);
    expect(player.getVar('VAR_TRAINER_CARD_MON_ICON_2')).toBe(CARD_PHOTO_EGG);
    expect(player.getVar('VAR_TRAINER_CARD_MON_ICON_3')).toBe(0);
  });

  it('el rival lleva el nombre que se le puso', async () => {
    const game = await startGame(null, {}, 7, {}, KANTO);
    await game.moveTo('05-gym-roxanne', { mapId: 'PalletTown_ProfessorOaksLab_Frlg', position: { x: 6, y: 8 }, facing: 'up' }, { rivalName: 'KAZ' });
    const scripts = game.app.scripts as unknown as { load(): Promise<{ labels: Record<string, unknown> }> };
    (await scripts.load()).labels['Prueba_Rival'] = { kind: 'script', commands: [{ op: 'trainerbattle_no_intro', args: ['TRAINER_RIVAL_OAKS_LAB_BULBASAUR', ''] }, { op: 'end', args: [] }] };
    await game.app.scripts.run('Prueba_Rival');
    const names = game.events.flatMap((e) => ('trainer' in e && e.trainer ? [(e.trainer as { name: string }).name] : []));
    expect(JSON.stringify([names, game.events])).toContain('KAZ');
    expect(JSON.stringify(game.events)).not.toContain('{RIVAL}');
  });
});

describe('ficha de entrenador', () => {
  it('las estrellas de cada juego: los récords solo cuentan si el juego los pide', () => {
    const save = readSave('05-gym-roxanne') as { player: Parameters<typeof PlayerState.fromJSON>[0] };
    const player = PlayerState.fromJSON({ ...save.player, minigameRecords: { salto: 200, bayas: 200 } });
    const dex = { ...pokedexSummary(player, [], 0), regionalComplete: false, nationalComplete: true };
    const config = { ...EMPTY_GAME_CONFIG, trainerCard: { starFlags: [] } };
    expect(trainerStars(player, config, dex)).toBe(0);
    const kanto = { ...config, trainerCard: { starFlags: [], nationalStar: true, recordStar: { salto: 200, bayas: 200 } } };
    expect(trainerStars(player, kanto, dex)).toBe(2);
    expect(trainerStars(player.with({ minigameRecords: { salto: 200 } }), kanto, dex)).toBe(1);
  });
});
