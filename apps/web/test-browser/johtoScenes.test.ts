import { afterEach, describe, expect, it } from 'vitest';
import type { IRendererPort } from '@pokejs/pokeengine';
import { at } from './play';
import type { Stage } from './stage';

let s: Stage;
afterEach(() => s.destroy());

type Sprite = Phaser.GameObjects.Sprite;
/** HeartGold con esas medallas de más. */
const johto = (...badges: number[]): Promise<Stage> => at('johto/05-gym-bugsy', {
  heartgold: true, player: (player) => ({ ...player, flags: [...(player['flags'] as string[]), ...badges.map((n) => `FLAG_BADGE${String(n).padStart(2, '0')}_GET`)] }),
});
/** Los dibujos de esa hoja que se ven, con su número dentro de ella. */
const drawn = (texture: string): number[] => s.phaser.scene.getScenes(true).flatMap((scene) => scene.children.list)
  .filter((o) => (o as Sprite).texture?.key === texture && (o as Sprite).visible).map((o) => Number((o as Sprite).frame.name)).sort((a, b) => a - b);
/** Abre la ficha desde el menú. */
const openCard = async (): Promise<void> => {
  await s.run(300);
  const name = s.app.session.requirePlayer().data.name;
  await s.press('start');
  await s.until('el menú', () => s.texts().includes('SAVE'));
  // El cursor recuerda dónde estaba: se baja hasta que está a la altura del nombre.
  const row = s.labels().find((l) => l.text === name)!.y;
  for (let i = 0; i < 10 && !s.labels().some((l) => l.text === '▶' && Math.abs(l.y - row) < 4); i++) await s.press('down');
  await s.press('a');
  await s.until('la ficha', () => drawn('trainer_card:badges').length > 0);
  await s.run(60);
};

describe('la ficha de HeartGold', () => {
  it('con medallas de Kanto, empieza por ellas y se cambia de página de lado', async () => {
    s = await johto(9, 12, 16);
    await openCard();
    expect(drawn('trainer_card:badges')).toEqual([8, 11, 15]);
    // Por la derecha no hay más.
    await s.press('right');
    expect(drawn('trainer_card:badges')).toEqual([8, 11, 15]);
    await s.press('left');
    expect(drawn('trainer_card:badges')).toEqual([0]);
    await s.press('right');
    expect(drawn('trainer_card:badges')).toEqual([8, 11, 15]);
    // Por detrás no hay medallas que pasar.
    await s.press('a');
    await s.run(90);
    await s.press('left');
    expect(drawn('trainer_card:badges')).toEqual([]);
    expect(s.errors).toEqual([]);
  });

  it('sin ninguna de Kanto, solo las de Johto', async () => {
    s = await johto(2);
    await openCard();
    await s.press('right');
    expect(drawn('trainer_card:badges')).toEqual([0, 1]);
  });
});

describe('Golpe Cabeza en el mapa', () => {
  it('embiste el árbol, caen hojas y vuelve a su sitio', async () => {
    s = await johto();
    await s.run(300);
    const scene = s.phaser.scene.getScene('OverworldScene') as unknown as Phaser.Scene & { player: Sprite };
    const { x, y } = scene.player;
    const screen = (s.app.scripts as unknown as { presenter: Required<IRendererPort> }).presenter;
    for (const facing of ['up', 'down', 'left', 'right'] as const) {
      let [moved, leaves] = [false, 0];
      const shaking = screen.playTreeShake({ x: 5, y: 5 }, facing);
      const watch = (): boolean => {
        moved ||= scene.player.x !== x || scene.player.y !== y;
        leaves = Math.max(leaves, scene.children.list.filter((o) => (o as Sprite).texture?.key === 'field_effect:secret_power_tree').length);
        return moved && leaves >= 2;
      };
      await s.until('la embestida', watch);
      await s.finish('el árbol se para', shaking);
      expect([scene.player.x, scene.player.y]).toEqual([x, y]);
    }
    expect(s.errors).toEqual([]);
  });
});

describe('los puentes de HeartGold', () => {
  /** Una partida en la Ruta 26, en esa casilla del puente. */
  const onBridge = (movementMode: string): Promise<Stage> => at('johto/05-gym-bugsy', {
    heartgold: true, player: (player) => ({ ...player, movementMode, location: { mapId: 'Route26', position: { x: 19, y: 104 }, facing: 'down' } }),
  });
  type Scene = Phaser.Scene & { player: Sprite; layers: { above: Phaser.Tilemaps.TilemapLayer } };

  it('quien anda por él se ve encima, y quien navega, debajo', async () => {
    for (const [mode, over] of [['walk', true], ['surf', false]] as const) {
      s = await onBridge(mode);
      await s.run(120);
      const scene = s.phaser.scene.getScene('OverworldScene') as unknown as Scene;
      expect(scene.layers.above.getTileAt(19, 104)).not.toBeNull();
      expect([mode, scene.player.depth > scene.layers.above.depth]).toEqual([mode, over]);
      expect(s.errors).toEqual([]);
      if (over) await s.destroy();
    }
  });

  it('el mar se mueve', async () => {
    s = await onBridge('surf');
    await s.run(60);
    const { above } = (s.phaser.scene.getScene('OverworldScene') as unknown as Scene).layers;
    const shown = (): string => JSON.stringify((above.tileset[0] as unknown as { texCoordinates: object[] }).texCoordinates);
    const before = shown();
    await s.run(40);
    expect(shown()).not.toBe(before);
  });
});

describe('escribir el nombre', () => {
  it('el protagonista de 32 de ancho sale entero', async () => {
    s = await johto();
    await s.run(120);
    const { dialog } = s.phaser.scene.getScene('OverworldScene') as unknown as { dialog: { askText(prompt: string, initial: string, length: number, naming: object): Promise<string> } };
    const typed = dialog.askText('', 'GOLD', 7, { kind: 'player', playerGender: 'male' });
    const icon = (): Sprite | undefined => s.phaser.scene.getScenes(true).flatMap((scene) => scene.children.list).find((o) => (o as Sprite).texture?.key === 'naming:icon:characters/hero.png') as Sprite | undefined;
    await s.until('la pantalla', () => icon() !== undefined);
    expect([icon()!.width, icon()!.height]).toEqual([32, 32]);
    // START va al botón de aceptar.
    await s.press('start');
    await s.press('a');
    expect(await s.finish('el nombre', typed)).toBe('GOLD');
    expect(s.errors).toEqual([]);
  });
});
