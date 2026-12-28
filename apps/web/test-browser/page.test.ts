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
    const { GAMES, requestedGame } = await import('../src/game/games');
    expect(await bootstrap(document.createElement('div'), '/', requestedGame(location.search, true) ?? GAMES[0]!)).toEqual({ id: 'app' });
    return started.at(-1)!;
  };

  it('con game=emerald, Esmeralda; con game=firered o game=heartgold, el suyo y sus ficheros', async () => {
    const emerald = await open('game=emerald');
    expect([emerald.baseUrl, emerald.save]).toEqual(['/', undefined]);
    const { loadEmeraldGame } = await import('@pokejs/pokeemerald');
    expect(emerald.game).toBe(loadEmeraldGame);
    expect((await open('game=firered')).baseUrl).toBe('/firered/');
    expect((await open('game=heartgold')).baseUrl).toBe('/heartgold/');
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

describe('la portada', () => {
  const HTML = '<nav data-game-picker hidden><a href="?game=emerald" data-game="emerald">E</a><a href="?game=firered" data-game="firered">F</a><a href="?game=heartgold" data-game="heartgold">H</a></nav><div data-game-screen hidden><div data-game-root></div><div data-load-error hidden></div></div>';
  const hidden = (root: HTMLElement): boolean[] => ['game-picker', 'game-screen', 'load-error'].map((n) => root.querySelector(`[data-${n}]`)!.hasAttribute('hidden'));

  it('la dirección dice qué juego; si no lo dice (o no existe), se elige', async () => {
    const { requestedGame } = await import('../src/game/games');
    const asked = (search: string, dev = true): string | undefined => requestedGame(search, dev)?.id;
    expect([asked('?game=emerald'), asked('?game=firered', false), asked(''), asked('?game=otro&save=x')]).toEqual(['emerald', 'firered', undefined, undefined]);
    // Los enlaces de pruebas de siempre, de Esmeralda; publicado sin modo desarrollo, la portada.
    expect([asked('?save=05-gym-roxanne'), asked('?features=x'), asked('?save=05-gym-roxanne', false)]).toEqual(['emerald', 'emerald', undefined]);
  });

  it('sin juego sale la portada, con el primero marcado, y las flechas pasan de uno a otro', async () => {
    const { openPage } = await import('../src/game/openPage');
    const root = page(HTML);
    const before = started.length;
    await openPage(root, '', '/', true);
    expect([hidden(root), started.length]).toEqual([[false, true, true], before]);
    const marked = (): string | undefined => (document.activeElement as HTMLElement).dataset['game'];
    const read = [marked()];
    for (const key of ['ArrowRight', 'ArrowRight', 'ArrowLeft', 'ArrowDown', 'x']) { window.dispatchEvent(new KeyboardEvent('keydown', { key, cancelable: true })); read.push(marked()); }
    expect(read).toEqual(['emerald', 'firered', 'heartgold', 'firered', 'heartgold', 'heartgold']);
    root.remove();
  });

  it('con juego se abre ese, al reiniciarse sigue en él y, si no carga, se dice', async () => {
    const { openPage } = await import('../src/game/openPage');
    const root = page(HTML);
    await openPage(root, '?game=firered', '/', true);
    expect([hidden(root), started.at(-1)!.baseUrl]).toEqual([[true, false, true], '/firered/']);
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(started, 'push').mockImplementation(() => { throw new Error('sin conexión'); });
    await openPage(root, '?game=emerald', '/', true);
    expect([hidden(root), errors.mock.calls.length]).toEqual([[true, false, false], 1]);
    vi.restoreAllMocks();
    root.remove();
  });

  it('cada juego tiene su nombre y su región en los textos', async () => {
    const { GAMES } = await import('../src/game/games');
    const texts = (await import('../src/text/web-en.json')).default as Record<string, string>;
    for (const g of GAMES) expect([g.id, !!texts[`picker.${g.id}.name`], !!texts[`picker.${g.id}.region`]]).toEqual([g.id, true, true]);
  });
});
