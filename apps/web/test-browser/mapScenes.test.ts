import { afterEach, describe, expect, it } from 'vitest';
import type { IRendererPort, MovementStep, PokemonData } from '@pokejs/pokeengine';
import { at, orders, playThrough } from './play';
import type { Stage } from './stage';

let s: Stage;
afterEach(() => s.destroy());

type Sprite = Phaser.GameObjects.Sprite;
const screen = (): Required<IRendererPort> => (s.app.scripts as unknown as { presenter: Required<IRendererPort> }).presenter;
/** Las tripas del mapa: su gente y el jugador. */
const world = () => s.phaser.scene.getScene('OverworldScene') as unknown as Phaser.Scene & { player: Sprite; mapObjects: Map<number, Sprite> };
const party = (): readonly PokemonData[] => s.app.session.requirePlayer().data.party;
/** Alguien del mapa que no se mueva por su cuenta. */
const someone = (): readonly [number, Sprite] => {
  const still = new Set(s.app.session.currentMap!.data.events.flatMap((e) => (e.kind === 'npc' && !e.movement ? [e.localId] : [])));
  return [...world().mapObjects].find(([id, a]) => still.has(id) && a.visible && a.type === 'Sprite')!;
};
const things = (): number => world().children.list.length;
/** Pone en marcha la partida y espera a que se quite el cartel del lugar. */
const calm = async (stage: Promise<Stage>): Promise<Stage> => {
  const ready = await stage;
  await ready.run(300);
  return ready;
};

describe('la gente del mapa', () => {
  it('cada movimiento de un guion acaba donde debe', async () => {
    s = await calm(at('04-rustboro'));
    const [id, actor] = someone();
    const { x, y } = actor;
    const move = (...steps: MovementStep[]): Promise<void> => s.finish(JSON.stringify(steps[0]), screen().moveObject(id, steps));
    const from = (): readonly [number, number] => [(actor.x - x) / 16, (actor.y - y) / 16];
    await move({ kind: 'walk', direction: 'right', speed: 'normal' }, { kind: 'walk_diag', dx: 1, dy: 1, speed: 'fast' });
    expect(from()).toEqual([2, 1]);
    await move({ kind: 'jump', direction: 'left', distance: 2 }, { kind: 'jump', direction: 'up', distance: 1 });
    expect(from()).toEqual([0, 0]);
    await move({ kind: 'lock_facing', locked: true }, { kind: 'face', direction: 'up' }, { kind: 'walk', direction: 'down', speed: 'fast' });
    expect([actor.getData('facing'), ...from()]).toEqual(['up', 0, 1]);
    await move({ kind: 'lock_facing', locked: false }, { kind: 'walk', direction: 'up', speed: 'fast' }, { kind: 'face_original' });
    expect([actor.getData('facing'), ...from()]).toEqual([actor.getData('originalFacing'), 0, 0]);
    // De cara al jugador y de espaldas: lo contrario.
    await move({ kind: 'face_player' });
    const towards = actor.getData('facing') as string;
    await move({ kind: 'face_away_player' });
    expect({ up: 'down', down: 'up', left: 'right', right: 'left' }[towards]).toBe(actor.getData('facing'));
    await move({ kind: 'walk_in_place', direction: 'left', speed: 'fast' }, { kind: 'delay', frames: 4 }, { kind: 'wait_step', speed: 'fast' }, { kind: 'pose', frame: 3, frames: 8 }, { kind: 'landing_effect', on: false }, { kind: 'animate', on: false }, { kind: 'animate', on: true }, { kind: 'ignored', raw: 'x' }, { kind: 'keep_walking', pace: 'normal' as never });
    expect(from()).toEqual([0, 0]);
    await move({ kind: 'walk', direction: 'right', speed: 'slow', affine: 'attack' }, { kind: 'walk', direction: 'left', speed: 'slow', affine: 'south_start' }, { kind: 'walk', direction: 'left', speed: 'slow', affine: 'south' });
    expect(actor.rotation).not.toBe(0);
    await move({ kind: 'affine', on: false }, { kind: 'visibility', visible: false });
    expect([actor.rotation, actor.visible]).toEqual([0, false]);
    await move({ kind: 'visibility', visible: true }, { kind: 'transform', graphicsId: 'old_man' }, { kind: 'field_anim', anim: 'rock_smash' });
    expect([actor.visible, actor.texture.key]).toEqual([true, expect.stringContaining('old_man')]);
    expect(s.errors).toEqual([]);
  });

  it('los bocadillos de cada ánimo salen y se van', async () => {
    s = await calm(at('04-rustboro'));
    const [id] = someone();
    const before = things();
    for (const emote of ['exclamation', 'question', 'heart', 'double_exclamation', 'x', 'happy', 'neutral', 'sad', 'upset', 'angry', 'pensive', 'love', 'surprise', 'curious', 'music', 'poisoned'] as const) {
      const done = screen().moveObject(id, [{ kind: 'emote', emote: emote as never }]);
      await s.run(3);
      expect([emote, things() > before]).toEqual([emote, true]);
      await s.finish(emote, done);
    }
    await s.run(60);
    expect(things()).toBe(before);
    expect(s.errors).toEqual([]);
  });

  it('entrar en su Ball y salir; deslizarse, estallar y tapar con hierba', async () => {
    s = await calm(at('04-rustboro'));
    const [id, actor] = someone();
    await s.finish('entra', screen().moveObject(id, [{ kind: 'pokeball', phase: 'enter' }]));
    await s.finish('sale', screen().moveObject(id, [{ kind: 'pokeball', phase: 'exit', fast: true }]));
    expect([actor.visible, actor.scaleX]).toEqual([true, 1]);
    const here = { x: Math.floor(actor.x / 16), y: actor.y / 16 - 1 };
    await s.finish('se desliza', screen().slideObject(id, { x: here.x + 2, y: here.y }, 20));
    expect(actor.x / 16).toBeCloseTo(here.x + 2.5);
    await s.finish('listo', screen().setObjectAboveGrass(id, { emerging: true, front: true }));
    expect(actor.getData('fixedDepth')).toBeGreaterThan(0);
    await s.finish('listo', screen().clearEmergingGrass());
    await s.finish('listo', screen().setObjectFrame(id, 0));
    let bursts = 0;
    await s.finish('estalla', screen().shatterObject(id, { rumbleSound: 'x', burstSound: 'x', rumbleFrames: 20, fragments: 'deoxys_rock_fragments' }, () => void bursts++));
    expect([bursts, actor.visible]).toEqual([1, false]);
    // A quien no está, no le pasa nada.
    await screen().slideObject(9999, here, 5);
    await screen().shatterObject(9999, {} as never, () => void bursts++);
    expect(bursts).toBe(1);
    expect(s.errors).toEqual([]);
  });
});

describe('las escenas de Rojo Fuego, en el motor', () => {
  it('la vista previa de un sitio se va sola o con B', async () => {
    s = await calm((await import('./kanto')).kantoStage());
    const { mapPreviews } = await s.app.queries.gameConfig();
    const [preview] = Object.values((mapPreviews as unknown as { maps?: Record<string, { image: string }> })?.maps ?? mapPreviews ?? {}) as { image: string }[];
    expect(preview?.image).toBeTruthy();
    for (const style of ['fade_in', 'cave', 'basic'] as const) {
      const before = things();
      const done = screen().showMapPreview({ image: preview!.image, name: style === 'basic' ? null : style === 'cave' ? 'A VERY VERY LONG PLACE NAME' : 'MT. MOON', style, frames: 400, ...(style === 'cave' ? { fade: { in: 12, out: 8 } } : {}) });
      await s.until('se ve', () => things() > before, 200);
      await s.run(40);
      await s.press('a', 'b');
      await s.finish(`vista previa ${style}`, done, 300);
      expect([style, things()]).toEqual([style, before]);
    }
    await s.finish('una que no existe', screen().showMapPreview({ image: 'no/existe.png', name: null, style: 'basic', frames: 5 }));
  });

  it('el transbordador cruza hacia los dos lados y el barco se marcha', async () => {
    s = await calm((await import('./kanto')).kantoStage());
    for (const eastbound of [true, false]) {
      const before = things();
      await s.finish('el transbordador', screen().playFerry({ eastbound, sound: 'se_ship' }), 900);
      expect(things()).toBe(before);
      world().cameras.main.resetFX();
    }
    const [id, actor] = someone();
    const { x } = actor;
    const done = screen().playShipDeparture(id);
    await s.finish('el barco', done, 6000);
    expect(actor.x).not.toBe(x);
    expect(s.errors.filter((e) => !/no\/existe/.test(e))).toEqual([]);
  });
});

describe('ventanas sobre el mapa', () => {
  it('una llamada del POKéNAV, el tablón de récords, la ventana de la planta y el objeto recogido', async () => {
    s = await calm(at('04-rustboro'));
    const read = await playThrough(s, 'la llamada', screen().showMatchCall(['Hello? This is MOM.', 'Take care!']), ['a']);
    expect([...read].join(' ')).toContain('Take care!');
    const board = screen().showRecordsBoard({ title: 'RECORDS', top: 2, height: 8, numberPad: 24, rows: [{ text: 'Jumps', value: '12', textY: 20, numberY: 20 }] });
    await s.run(10);
    expect(s.texts()).toEqual(expect.arrayContaining(['RECORDS', 'Jumps', '12']));
    await s.press('a');
    await s.finish('se cierra', board);
    expect(s.texts()).not.toContain('RECORDS');
    await s.finish('la ventana', screen().showTextWindow({ left: 1, top: 1, width: 8, height: 4 }, [{ text: 'Now on:\n3F', y: 1 }, { text: 'R', y: 1, x: 60, align: 'right' }]));
    expect(s.texts()).toEqual(expect.arrayContaining(['Now on:', '3F', 'R']));
    await s.finish('listo', screen().closeTextWindow());
    expect(s.texts()).not.toContain('Now on:');
    for (const description of ['Heals 20 HP.', null]) {
      await s.finish('el objeto', screen().showItemDescription({ icon: 'items/potion.png', description }));
      if (description) expect(s.texts().join(' ')).toContain('Heals 20 HP.');
    }
    await s.finish('listo', screen().showItemDescription(null));
    await s.finish('la pantalla en negro', playThrough(s, 'el texto', screen().showWhiteoutMessage(['LEO scurried…', 'back home.']), ['a']));
    expect(s.errors).toEqual([]);
  });

  it('el Zahorí y el DexNav: cada estado se ve y luego se quita', async () => {
    s = await calm(at('15c-route117-grass'));
    const before = things();
    for (const state of ['none', 'slow', 'normal', 'fast', 'faster'] as const) {
      await s.finish(state, screen().showDowsing({ state, sounds: true }));
      await s.run(80);
      expect(things()).toBeGreaterThan(before);
    }
    await s.finish('listo', screen().showDowsing(null));
    await s.run(10);
    const { position } = s.app.session.requirePlayer();
    for (const effect of ['shaking_grass', 'shaking_long_grass', 'sand_hole', 'water_surfacing', 'cave_dust', 'sparkle'] as const) for (const concealed of [true, false]) {
      await s.finish(effect, screen().showDexNavSearch({ species: 'mudkip', at: { x: position.x + 2, y: position.y }, effect, concealed, rare: concealed, hideName: concealed, caught: !concealed, level: 12, searchLevel: 30, chain: 4, move: concealed ? null : 'surf', ability: 'Torrent', item: 'Potion', stars: 2 } as never));
      await s.run(40);
      expect(things()).toBeGreaterThan(before);
    }
    await s.finish('listo', screen().showDexNavSearch(null));
    await s.run(10);
    expect(things()).toBe(before);
    expect(s.errors).toEqual([]);
  });
});

describe('otras pantallas que piden los guiones', () => {
  it('elegir el inicial: se mira a los tres y se elige el del centro', async () => {
    s = await at('01-littleroot');
    const starters = ['treecko', 'torchic', 'mudkip'].map((speciesId) => ({ speciesId, name: speciesId.toUpperCase(), category: 'WOOD GECKO' }));
    let turn = 0;
    const work = screen().chooseStarter(starters as never);
    // Dice que no la primera vez.
    await playThrough(s, 'el inicial', work, () => (['right', 'right', 'left', 'left', 'left', 'a', 'a', 'b', 'right', 'a', 'a', 'a'] as const)[Math.min(turn++, 11)]!, { gap: 60 });
    expect([0, 1, 2]).toContain(await work);
    expect(s.errors).toEqual([]);
  });

  it('las cartas, con cada papel', async () => {
    s = await calm(at('04-rustboro'));
    const { mail } = await s.app.queries.gameConfig();
    for (const [i, itemId] of (mail?.items ?? []).entries()) {
      const read = await playThrough(s, itemId, screen().readMail({ itemId, words: ['HELLO', 'MY', 'FRIEND', 'HOW', 'ARE', 'YOU', 'TODAY', '', ''], author: 'ANA', species: 'mudkip', playerGender: i % 2 ? 'male' : 'female' }), ['a'], { gap: 60 });
      expect([itemId, [...read].join(' ')]).toEqual([itemId, expect.stringContaining('HELLO')]);
      expect([...read].join(' ')).toContain('ANA');
    }
  });

  it('los tiempos de la Colina Entrenador', async () => {
    s = await at('22p-trainer-hill');
    const read = await playThrough(s, 'el tablón', orders(s, ['special', 'ShowTrainerHillRecords']), ['a'], { gap: 40 });
    expect(read.size).toBeGreaterThan(4);
  });

  it('el cuadro del Domo: se mira a los participantes y los combates, y se sale', async () => {
    s = await at('23j-battle-dome');
    const { frontier } = await s.app.queries.gameConfig();
    const f = frontier!.dome!.functions;
    const call = (name: string, ...before: Parameters<typeof orders>[1][]) => orders(s, ...before, ['setvar', 'VAR_0x8004', f[name]!], ['special', 'CallBattleDomeFunction']);
    await s.finish('preparar', call('initTrainers'), 3000);
    for (const [name, limit] of [['showTourneyTree', 80], ['showOpponentInfo', 40], ['showStaticTourneyTree', 10], ['initResultsTree', 0], ['showPrevTourneyTree', 80]] as const) {
      let turns = 0;
      const read = await playThrough(s, name, call(name), () => (++turns > limit ? 'b' : (['a', 'right', 'down', 'a', 'left', 'right', 'up', 'b', 'down'] as const)[turns % 9]!), { gap: 30, limit: 60_000 });
      if (limit) expect([name, read.size > 2]).toEqual([name, true]);
    }
  });

  it('las cintas del POKéNAV', async () => {
    const ribbons = ['champion', 'effort', 'cool_normal', 'cool_super', 'beauty_normal', 'smart_master', 'tough_hyper', 'artist', 'winning', 'victory'];
    s = await at('26j-pokenav', { player: (p) => ({ ...p, flags: [...(p.flags as string[]), 'FLAG_SYS_RIBBON_GET'], party: (p.party as object[]).map((m, i) => ({ ...m, ribbons: ribbons.slice(i) })) }) });
    const { openMenu } = await import('./kanto');
    await openMenu(s, 'POKéNAV');
    await s.run(120);
    await s.press('down');
    await s.run(20);
    await s.press('down');
    await s.run(20);
    await s.press('down');
    await s.run(20);
    await s.press('a');
    await s.run(150);
    const read = new Set<string>();
    for (const b of ['a', 'a', 'right', 'right', 'down', 'left', 'up', 'b', 'down', 'up', 'a', 'down', 'b', 'b'] as const) {
      await s.press(b);
      await s.run(60);
      s.texts().forEach((t) => read.add(t));
    }
    expect([...read].some((t) => /RIBBON/i.test(t))).toBe(true);
    await s.backToMap();
    expect(s.errors).toEqual([]);
    void party;
  });
});
