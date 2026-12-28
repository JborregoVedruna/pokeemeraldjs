import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { beforeAll, describe, expect, it } from 'vitest';
import { AnimMachine, newScreen, type AnimBattler, type AnimEngineMeta, type AnimLaunch, type AnimSetup, type AnimSounds } from '../../../packages/pokeengine/src/battle/anims/AnimMachine';
import { breathe } from './harness';

const DIR = join(fileURLToPath(import.meta.url), '../../../../packages/pokeengine/public/assets/battle_anims');
const picture = { tiles: new Uint8Array(2048).fill(0x11), palette: new Uint16Array(16).fill(0x1f) };
const battler = (id: number, species: string): AnimBattler => ({
  id, species, picture, other: picture, size: [56, 56], offsetY: 8, elevation: 0, personality: 5, hp: 50, maxHp: 100, visible: true,
});
const single = [battler(0, 'swampert'), battler(1, 'pidgey')];
const double = [...single, battler(2, 'pikachu'), battler(3, 'gengar')];
/** Más que la más larga (las que lanza el entrenador esperan a su dibujo, que aquí no está). */
const LIMIT = 2400;
const TRAINER = new Set(['pokeblock_throw', 'rock_throw', 'ball_throw', 'ball_throw_with_trainer', 'critical_capture_throw']);

describe('animaciones de combate del original', () => {
  let machine: AnimMachine;
  let meta: AnimEngineMeta;
  let clock = 0;
  let until = 0;
  const heard = new Set<string>();
  const sounds: AnimSounds = {
    play: (song) => { heard.add(song); until = clock + 30; }, pan: () => undefined, playing: () => clock < until, stop: () => { until = 0; }, cry: () => undefined, crying: () => false,
  };
  const run = (launch: AnimLaunch, setup: Partial<AnimSetup> = {}): number => {
    machine.setup({ environment: 'grass', double: false, battlers: single, seed: 1, hour: 12, ...setup }, sounds);
    machine.launch(launch);
    clock = until = 0;
    while (machine.frame() && clock < LIMIT) clock++;
    return clock;
  };

  beforeAll(() => {
    meta = JSON.parse(readFileSync(join(DIR, 'engine.json'), 'utf8')) as AnimEngineMeta;
    machine = new AnimMachine(readFileSync(join(DIR, 'engine.js'), 'utf8'), new Uint8Array(inflateSync(readFileSync(join(DIR, 'engine.bin')))), meta);
  });

  it('las de todos los movimientos acaban, por los dos lados, en sus dos turnos y en dobles', async () => {
    const stuck: string[] = [];
    for (const id of Object.keys(meta.moves).filter((m) => !/^(none|unavailable|name|padding|default)/.test(m))) {
      await breathe();
      for (const turn of [0, 1]) for (const [attacker, target] of [[0, 1], [1, 0]] as const) if (run({ kind: 'move', id, attacker, target, turn, damage: 50, power: 80, friendship: 200 }) >= LIMIT) stuck.push(`${id} ${attacker} ${turn}`);
      if (run({ kind: 'move', id, attacker: 2, target: 3 }, { double: true, battlers: double }) >= LIMIT) stuck.push(`${id} dobles`);
    }
    expect(stuck).toEqual([]);
    expect([...machine.missing]).toEqual([]);
    expect(heard.size).toBeGreaterThan(130);
  }, 300_000);

  it('y las generales y de estado', async () => {
    const stuck: string[] = [];
    for (const kind of ['general', 'status'] as const)
      for (const id of Object.keys(meta[kind])) {
        await breathe();
        if (TRAINER.has(id) || id.startsWith('unused')) continue;
        for (const who of [0, 1]) if (run({ kind, id, attacker: who, target: who }) >= LIMIT) stuck.push(`${kind} ${id} ${who}`);
      }
    expect(stuck).toEqual([]);
  }, 300_000);

  it('en los concursos, con el escenario detrás', () => {
    const contest = { contest: true, battlers: [battler(2, 'swampert')], contestTarget: battler(0, 'pidgey') };
    for (const id of ['surf', 'swift', 'thunder', 'psychic', 'transform', 'role_play', 'solar_beam']) expect(run({ kind: 'move', id, attacker: 2, target: 3, turn: 1 }, contest), id).toBeLessThan(LIMIT);
  });

  it('dibuja la pantalla: el fondo, los Pokémon y la ola de Surf por encima', () => {
    const at = (screen: Uint32Array, x: number, y: number): number => screen[y * 240 + x] ?? 0;
    machine.setup({ environment: 'grass', double: false, battlers: single, seed: 1, hour: 12 }, sounds);
    machine.launch({ kind: 'move', id: 'surf', attacker: 0, target: 1 });
    machine.frame();
    const before = newScreen();
    machine.render(before);
    // El cuadrado rojo del dibujo de prueba, donde va el del jugador.
    const [r, g, b] = [0, 8, 16].map((n) => (at(before, 72, 90) >> n) & 0xff) as [number, number, number];
    expect(r).toBeGreaterThan(Math.max(g, b) + 60);
    for (let i = 0; i < 70; i++) machine.frame();
    const after = newScreen();
    machine.render(after);
    expect(at(after, 72, 90)).not.toBe(at(before, 72, 90));
    expect((at(after, 20, 90) >> 16) & 0xff).toBeGreaterThan(150);
  });

  describe('con los dibujos nuevos (`particles.*`), cambian solo los que se piden y acaban igual', () => {
    const fresh = (mask: number, terrains = false): AnimMachine => {
      const m = new AnimMachine(readFileSync(join(DIR, 'engine.js'), 'utf8'), new Uint8Array(inflateSync(readFileSync(join(DIR, 'engine.bin')))), meta);
      m.newLook(mask, terrains);
      return m;
    };
    /** Lo que dura y lo que se ve; suelta el hilo antes de empezar para que Vitest no crea que se ha colgado. */
    const film = async (m: AnimMachine, id: string, setup: Partial<AnimSetup> = {}): Promise<string> => {
      await breathe();
      m.setup({ environment: 'grass', double: false, battlers: single, seed: 1, hour: 12, ...setup }, sounds);
      m.launch({ kind: 'move', id, attacker: 0, target: 1, turn: ['fly', 'curse'].includes(id) ? 0 : 1, damage: 50, power: 80 });
      let hash = 0;
      let frames = 0;
      const screen = newScreen();
      clock = until = 0;
      while (m.frame() && frames++ < LIMIT) {
        clock++;
        if (frames % 2) continue;
        m.render(screen);
        for (let i = 0; i < screen.length; i += 3) hash = (Math.imul(hash, 31) + (screen[i] ?? 0)) | 0;
      }
      expect(frames).toBeLessThan(LIMIT);
      return `${frames}:${hash}`;
    };
    // Uno por cada función, en el orden de sus bits. El de Sol Matinal es igual que el de antes en expansion.
    const examples = ['swords_dance', 'leech_seed', 'horn_attack', 'rock_slide', 'razor_leaf', 'ember', 'mean_look', 'bite', 'karate_chop', 'spikes', 'fly', 'curse', 'baton_pass', 'morning_sun', 'tackle', 'surf'];
    it.each(examples.map((id, bit) => [id, bit] as const).filter(([id]) => id !== 'morning_sun'))('%s', async (id, bit) => {
      const before = await film(fresh(0), id);
      expect(await film(fresh(1 << bit), id)).not.toBe(before);
      expect((await film(fresh(0xffff & ~(1 << bit)), id)).split(':')[0]).toBe(before.split(':')[0]);
    }, 300_000);

    it('los campos cambian de fondo, y lo que no tiene dibujo nuevo se queda igual', async () => {
      const old = fresh(0);
      const all = fresh(0xffff, true);
      expect(await film(all, 'tail_whip', { terrain: 'electric' })).not.toBe(await film(old, 'tail_whip', { terrain: 'electric' }));
      expect(await film(all, 'tail_whip')).toBe(await film(old, 'tail_whip'));
    }, 300_000);
  });
});
