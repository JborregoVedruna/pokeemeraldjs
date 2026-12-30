import { describe, expect, it } from 'vitest';
import { JOHTO, dataWith, hasJohto, startGame, type Answers, type Spot } from './harness';

const SAVE = 'johto/29-red';

/** Corre un guion en ese sitio y dice qué objetos ha dado. */
const giftsOf = async (label: string, mapId: string, items: readonly string[], answers: Answers = {}, has: readonly string[] = []): Promise<Record<string, number>> => {
  const game = await startGame(SAVE, { showMessage: async () => true, ...answers }, 5, {}, JOHTO);
  await game.moveTo(SAVE, { mapId, position: { x: 5, y: 5 }, facing: 'up' } as unknown as Spot);
  let { inventory } = game.app.session.requirePlayer();
  for (const id of has) {
    const added = inventory.add('items', id as never, 1);
    if (added.ok) inventory = added.value;
  }
  game.app.session.player = game.app.session.requirePlayer().withInventory(inventory);
  await game.app.scripts.run(label, null);
  const after = game.app.session.requirePlayer().inventory;
  return Object.fromEntries(items.map((id) => [id, after.quantityOf(id as never) - inventory.quantityOf(id as never)]));
};

describe.skipIf(!hasJohto)('los guiones de Johto', () => {
  it('no queda ningún nombre sin valor: ni en las comparaciones, ni objetos que no existen', async () => {
    const data = dataWith({}, JOHTO);
    const [{ labels, constants = {} }, items] = [await data.getScripts(), await data.getAllItems()];
    const lost = new Set<string>();
    for (const [name, label] of Object.entries(labels)) {
      // Los de la base los vigilan las pruebas de los otros juegos; los tutores del Frente (banco 0002) esperan a las MT.
      if (!name.startsWith('Script_') || name.startsWith('Script_0002_') || label.kind !== 'script') continue;
      for (const { op, args } of label.commands) {
        for (const arg of args) {
          if (typeof arg !== 'string') continue;
          if (/^ITEM_(?!NONE$)/.test(arg) && !(arg in constants && items.has(arg.slice(5).toLowerCase() as never))) lost.add(`${name}: ${arg}`);
        }
        if (!/^(goto|call)_if_(eq|ne|lt|le|gt|ge)$|^(set|add|sub|copy)var$/.test(op)) continue;
        if (!String(args[0]).startsWith('VAR_')) lost.add(`${name}: ${op} ${String(args[0])}`);
        const value = args[1];
        if (typeof value === 'string' && !/^(VAR_\w+|TRUE|FALSE)$/.test(value) && !(value in constants)) lost.add(`${name}: ${value}`);
      }
    }
    expect([...lost]).toEqual([]);
  });

  it('lo que se da es lo que toca, y uno solo', async () => {
    // La MT de la Ruta 5 a cambio de un Caramelo Furia.
    expect(await giftsOf('Script_R05R0202_At006E', 'Route5', ['tm_explosion', 'rage_candy_bar'], {}, ['rage_candy_bar'])).toEqual({ tm_explosion: 1, rage_candy_bar: -1 });
    // Los objetos del Lago de la Furia, que pasan por dos variables.
    expect(await giftsOf('Script_T29_014', 'LakeOfRage', ['full_heal', 'max_revive', 'full_restore'])).toEqual({ full_heal: 1, max_revive: 0, full_restore: 0 });
  });
});
