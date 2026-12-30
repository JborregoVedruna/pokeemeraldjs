import { afterEach, describe, expect, it } from 'vitest';
import type { FeatureConfig, IRendererPort } from '@pokejs/pokeengine';
import { kantoStage } from './kanto';
import { at, orders, type Order } from './play';
import type { Stage } from './stage';

let s: Stage;
afterEach(() => s.destroy());

/** La pantalla, como la ven los guiones. */
const screen = (): Required<IRendererPort> => (s.app.scripts as unknown as { presenter: Required<IRendererPort> }).presenter;
const has = (text: string): boolean => s.texts().some((t) => t.includes(text));
/** Cuatro de nivel 100: solo el primero vuela. */
const four = (p: Record<string, unknown>): Record<string, unknown> =>
  ({ ...p, party: ['pidgeot', 'golem', 'starmie', 'manectric'].map((speciesId, i) => ({ ...(p['party'] as object[])[0], uid: `q${i}`, speciesId, nickname: null })) });
/** Pone en marcha una partida con esa función encendida y le da unas órdenes de guion. */
const play = async (features: FeatureConfig, ...list: Order[]): Promise<void> => {
  s = await at('23-battle-frontier', { features, player: four });
  void orders(s, ...list);
};
/** Pulsa A hasta que pase algo. */
const until = async (what: string, test: () => boolean): Promise<void> => {
  for (let i = 0; i < 600 && !test(); i++) { await s.press('a'); await s.run(12); }
  await s.until(what, test, 1);
};

describe('las funciones opcionales, en pantalla', () => {
  it('combate aéreo: sale el que vuela y los demás no combaten', async () => {
    await play({ 'skyBattle.flag': 'FLAG_TEMP_1', 'skyBattle.variable': 'VAR_TEMP_5' }, ['special', 'TrySkyBattle'], ['trainerbattle_no_intro', 'TRAINER_ALEXA', 'MeteorFalls_StevensCave_Text_StevenDefeat']);
    await until('sale Pidgeot', () => has('Go! Pidgeot'));
    // El combate sabe que es aéreo: Golem no puede salir.
    expect(s.app.session.battle?.field?.skyBattle).toBeTruthy();
    expect(s.errors).toEqual([]);
  });

  it('la IA juega por el jugador: se gana sin elegir nada', async () => {
    await play({ 'battle.aiPlaysFlag': '*' }, ['setwildbattle', 'SPECIES_SABLEYE', 5], ['dowildbattle']);
    await s.until('empieza', () => s.app.session.battle);
    const seen = new Set<string>();
    for (let i = 0; i < 400 && s.app.session.battle; i++) { await s.press('a'); await s.run(12); s.texts().forEach((t) => seen.add(t)); }
    expect([...seen].some((t) => t.includes('Pidgeot used'))).toBe(true);
    expect(seen).not.toContain('Run');
    expect(s.app.session.lastBattleOutcome).toBe('win');
    expect(s.errors).toEqual([]);
  });

  it('elegir equipo y combatir solo con los elegidos', async () => {
    await play({ 'bringPick.flag': '*' }, ['lock'], ['bringxpicky', 'BXPY_BATTLE_SINGLE', 4, 2, 'TRAINER_GABRIELLE_1', 'NULL'], ['release']);
    await s.until('la elección', () => has('GABRIELLE'));
    await s.run(60);
    // Se añaden el segundo y el tercero, y se empieza.
    for (const b of ['down', 'a', 'a', 'down', 'a', 'a', 'start'] as const) { await s.press(b); await s.run(30); }
    await until('sale el segundo', () => has('Go! Golem'));
    expect(s.app.session.battle?.sides.player.party.map((m) => m.speciesId)).toEqual(['golem', 'starmie']);
    expect(s.errors).toEqual([]);
  });

  it('volar desde el mapa del POKéNAV, con R sobre una ciudad visitada', async () => {
    s = await at('23-battle-frontier', { at: ['Route102', 10, 10, 'down'], features: { 'fly.fromMapFlag': '*' } });
    await s.run(60);
    await s.press('start');
    await s.until('el menú', () => has('EXIT'));
    await s.run(20);
    const rows = s.texts().filter((t) => /^(POKé\w+|BAG|SAVE|OPTION|EXIT)$/.test(t));
    for (let i = 0; i < rows.indexOf('POKéNAV'); i++) { await s.press('down'); await s.run(10); }
    await s.press('a');
    await s.until('el POKéNAV', () => has('HOENN region'));
    await s.run(120);
    await s.press('a');
    await s.until('el mapa', () => has('ROUTE 102'));
    await s.run(60);
    // En la ruta no hay adónde volar; en la ciudad de al lado, sí.
    expect(s.texts().join(' ')).not.toContain('FLY');
    for (let i = 0; i < 6 && !has('PETALBURG'); i++) { await s.press('left'); await s.run(20); }
    expect(s.texts().join(' ')).toContain('FLY');
    await s.press('r');
    await s.until('se llega', () => s.app.session.requirePlayer().data.location.mapId === 'PetalburgCity', 2000);
    await s.backToMap();
    expect(s.errors).toEqual([]);
  });
});

describe('los créditos de Rojo Fuego', () => {
  it.each(['male', 'female'] as const)('llegan hasta el final (%s)', async (gender) => {
    s = await kantoStage({}, { gender });
    await s.finish('los créditos', screen().showCredits({ gender } as never), 25_000);
    expect(s.errors).toEqual([]);
  }, 600_000);
});
