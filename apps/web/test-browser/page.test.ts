import { afterEach, describe, expect, it, vi } from 'vitest';
import { FEATURES, VirtualPad, isFastForwardToggled, toggleFastForward, type PadButton, type RunGameOptions } from '@pokejs/pokeengine';

/** Lo que pone la página: los botones táctiles y qué juego se abre según la dirección. */
const started: RunGameOptions[] = [];
vi.mock('@pokejs/pokeengine', async (load) => ({ ...(await load<object>()), runGame: async (options: RunGameOptions) => { started.push(options); return { app: { id: 'app' } }; } }));

const page = (html: string): HTMLElement => {
  const root = document.createElement('div');
  root.innerHTML = html;
  document.body.append(root);
  return root;
};
const pointer = (type: string): PointerEvent => new PointerEvent(type, { pointerId: 1, bubbles: true, cancelable: true });

describe('los botones táctiles', () => {
  it('pulsar, soltar, perder el foco y dejar de escuchar', async () => {
    const { bindTouchControls } = await import('../src/game/touchControls');
    const root = page('<button data-pad="a"></button><button data-pad="up"></button><button data-fast-toggle></button>');
    const a = root.querySelector<HTMLElement>('[data-pad=a]')!;
    const fast = root.querySelector<HTMLElement>('[data-fast-toggle]')!;
    const pad = new VirtualPad();
    const heard: string[] = [];
    vi.spyOn(pad, 'press').mockImplementation((b: PadButton) => void heard.push(`+${b}`));
    vi.spyOn(pad, 'release').mockImplementation((b: PadButton) => void heard.push(`-${b}`));
    vi.spyOn(pad, 'releaseAll').mockImplementation(() => void heard.push('nada'));
    const stop = bindTouchControls(root, pad);
    a.dispatchEvent(pointer('pointerdown'));
    expect(a.classList.contains('is-pressed')).toBe(true);
    a.dispatchEvent(pointer('pointerup'));
    expect(a.classList.contains('is-pressed')).toBe(false);
    // El menú del navegador no sale al mantenerlo.
    const menu = new MouseEvent('contextmenu', { cancelable: true });
    a.dispatchEvent(menu);
    expect(menu.defaultPrevented).toBe(true);
    window.dispatchEvent(new Event('blur'));
    expect(heard).toEqual(['+a', '-a', 'nada']);
    const was = isFastForwardToggled();
    fast.dispatchEvent(pointer('pointerdown'));
    expect([isFastForwardToggled(), fast.getAttribute('aria-pressed'), fast.classList.contains('is-active')]).toEqual([!was, String(!was), !was]);
    // Con el teclado (sin ratón) también; con el ratón ya lo hizo al pulsar.
    fast.dispatchEvent(new MouseEvent('click', { detail: 1 }));
    expect(isFastForwardToggled()).toBe(!was);
    fast.dispatchEvent(new MouseEvent('click', { detail: 0 }));
    expect(isFastForwardToggled()).toBe(was);
    stop();
    a.dispatchEvent(pointer('pointerdown'));
    toggleFastForward();
    expect([heard.length, fast.getAttribute('aria-pressed')]).toEqual([3, String(was)]);
    toggleFastForward();
    root.remove();
  });
});

describe('la dirección de la página', () => {
  const url = location.href;
  afterEach(() => history.replaceState(null, '', url));
  const open = async (query: string): Promise<RunGameOptions> => {
    history.replaceState(null, '', `${location.pathname}?${query}`);
    const { bootstrap } = await import('../src/game/bootstrap');
    expect(await bootstrap(document.createElement('div'), '/')).toEqual({ id: 'app' });
    return started.at(-1)!;
  };

  it('sin nada, Esmeralda; con game=firered, Rojo Fuego y sus ficheros', async () => {
    const emerald = await open('');
    expect([emerald.baseUrl, emerald.save]).toEqual(['/', undefined]);
    const { loadEmeraldGame } = await import('@pokejs/pokeemerald');
    expect(emerald.game).toBe(loadEmeraldGame);
    expect((await open('game=firered')).baseUrl).toBe('/firered/');
  });

  it('la partida de pruebas, dónde y con qué funciones', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const plain = (await open('save=05-gym-roxanne')).save as { player: { name: string; location: object } };
    const moved = (await open('save=05-gym-roxanne&at=Route101,5,6,left&mode=surf&features=followers.enabled')) as RunGameOptions & { save: typeof plain; features: object };
    expect(moved.save.player).toMatchObject({ name: plain.player.name, movementMode: 'surf', location: { mapId: 'Route101', position: { x: 5, y: 6 }, facing: 'left' } });
    expect(moved.features).toEqual({ 'followers.enabled': true });
    expect(((await open('save=05-gym-roxanne&at=Route101,5,6')).save as typeof plain).player.location).toMatchObject({ facing: 'down' });
    expect(errors).not.toHaveBeenCalled();
    // Una de Esmeralda, en Rojo Fuego.
    expect((await open('game=firered&save=05-gym-roxanne')).save).toBeTruthy();
    // Lo que no existe se dice y se sigue.
    expect((await open('save=no-existe&features=no.existe')).save).toBeUndefined();
    expect(errors.mock.calls.map(([m]) => String(m))).toEqual([expect.stringContaining('no-existe'), expect.stringContaining('no.existe')].sort(() => 0));
    errors.mockRestore();
    const w = window as unknown as { pokejsSaves: string[]; pokejsFeatures: object };
    expect(w.pokejsSaves).toContain('05-gym-roxanne');
    expect(w.pokejsFeatures).toBe(FEATURES);
  });

  it('en desarrollo la consola tiene la partida y apunta lo que pasa', async () => {
    const debug = vi.spyOn(console, 'debug').mockImplementation(() => undefined);
    const { onReady } = await open('') as RunGameOptions & { onReady: (g: unknown) => void };
    let listen: (e: { type: string }) => void = () => undefined;
    onReady({ app: { events: { subscribeAll: (f: typeof listen) => (listen = f) } }, phaser: 1, pad: 2 });
    listen({ type: 'player.moved' });
    expect(debug).toHaveBeenCalledWith('[evento]', 'player.moved', { type: 'player.moved' });
    expect(window).toMatchObject({ pokejsGame: 1, pokejsPad: 2 });
    debug.mockRestore();
  });
});
