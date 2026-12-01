import { expForLevel, type PokemonData } from '@pokejs/core';
import { COLORS, FONT, MENU_DEPTH, SMALL, background, destroyAll, frame, genderMark, lightText, monName, text, textureKey, type MenuContext } from './ui';

const STATS: readonly [keyof PokemonData['stats'], string][] = [
  ['hp', 'PS'], ['attack', 'ATAQUE'], ['defense', 'DEFENSA'], ['spAttack', 'AT. ESP.'], ['spDefense', 'DEF. ESP.'], ['speed', 'VELOCID.'],
];
const NATURE_ES: Readonly<Record<string, string>> = {
  hardy: 'FUERTE', lonely: 'HURAÑA', brave: 'AUDAZ', adamant: 'FIRME', naughty: 'PÍCARA', bold: 'OSADA', docile: 'DÓCIL',
  relaxed: 'PLÁCIDA', impish: 'AGITADA', lax: 'FLOJA', timid: 'MIEDOSA', hasty: 'ACTIVA', serious: 'SERIA', jolly: 'ALEGRE',
  naive: 'INGENUA', modest: 'MODESTA', mild: 'AFABLE', quiet: 'MANSA', bashful: 'TÍMIDA', rash: 'ALOCADA', calm: 'SERENA',
  gentle: 'AMABLE', sassy: 'GROSERA', careful: 'CAUTA', quirky: 'RARA',
};
const TYPE_COLORS: Readonly<Record<string, number>> = {
  normal: 0xa8a878, fire: 0xf08030, water: 0x6890f0, grass: 0x78c850, electric: 0xf8d030, ice: 0x98d8d8, fighting: 0xc03028,
  poison: 0xa040a0, ground: 0xe0c068, flying: 0xa890f0, psychic: 0xf85888, bug: 0xa8b820, rock: 0xb8a038, ghost: 0x705898,
  dragon: 0x7038f8, dark: 0x705848, steel: 0xb8b8d0, fairy: 0xee99ac,
};
const PAGES = ['INFO. POKéMON', 'HABILIDADES', 'MOVIMIENTOS'] as const;

/**
 * Datos de un Pokémon (pokemon_summary_screen.c): tres páginas (información y nota del
 * entrenador, características, movimientos) con izquierda/derecha; arriba/abajo cambian de
 * Pokémon. Devuelve el índice del último que se ha visto.
 */
export const runSummary = async (ctx: MenuContext, party: readonly PokemonData[], start: number): Promise<number> => {
  const { scene, catalog } = ctx;
  let index = start;
  let page = 0;
  const abilities = new Map<string, string>();
  let objects: { destroy(): void }[] = [];
  let cried = -1;
  const regionMap = await ctx.app.queries.regionMap();
  const draw = async (): Promise<void> => {
    destroyAll(objects);
    objects = [];
    const mon = party[index];
    if (!mon) return;
    const species = catalog.species.get(mon.speciesId);
    const front = species ? (mon.shiny ? species.sprites.frontShiny : species.sprites.front) : null;
    if (front) await ctx.load(() => {
      if (!scene.textures.exists(textureKey(front))) scene.load.spritesheet(textureKey(front), ctx.asset(front), { frameWidth: 64, frameHeight: 64 });
    });
    if (!abilities.has(mon.abilityId)) {
      const a = await ctx.app.queries.ability(mon.abilityId);
      abilities.set(mon.abilityId, a ? `${a.name.toUpperCase()}\n${a.description}` : String(mon.abilityId));
    }
    const o = objects;
    o.push(background(scene, 0x7098c8, 0x88b0d8));
    // Cabecera: página y flechas.
    const head = scene.add.graphics().setDepth(MENU_DEPTH).setScrollFactor(0);
    head.fillStyle(0x305080).fillRect(0, 0, 240, 16);
    o.push(head, lightText(scene, 6, 3, PAGES[page] ?? ''), lightText(scene, 236, 3, `${page > 0 ? '◀' : ' '}${page + 1}/3${page < 2 ? '▶' : ' '}`, 9).setOrigin(1, 0));
    // Columna izquierda: sprite, nombre y nivel.
    o.push(frame(scene, 4, 20, 84, 84));
    if (front && scene.textures.exists(textureKey(front))) o.push(scene.add.image(46, 60, textureKey(front), 0).setDepth(MENU_DEPTH + 2).setScrollFactor(0));
    o.push(frame(scene, 4, 106, 84, 50));
    o.push(text(scene, 10, 111, `${monName(catalog, mon)}${genderMark(mon)}`, FONT, MENU_DEPTH + 2));
    o.push(text(scene, 10, 124, `Nv${mon.level}`, FONT, MENU_DEPTH + 2));
    o.push(text(scene, 10, 137, species ? `/${species.name.toUpperCase()}` : '', SMALL, MENU_DEPTH + 2));
    // Página.
    o.push(frame(scene, 92, 20, 144, 136));
    const x = 100;
    const row = (y: number, label: string, value: string) => {
      o.push(text(scene, x, y, label, SMALL, MENU_DEPTH + 2), text(scene, 228, y, value, SMALL, MENU_DEPTH + 2).setOrigin(1, 0));
    };
    if (page === 0) {
      const types = species?.types ?? [];
      row(26, 'Nº', String(species?.nationalDex ?? '?').padStart(3, '0'));
      row(37, 'NOMBRE', species?.name.toUpperCase() ?? '');
      o.push(text(scene, x, 48, 'TIPO', SMALL, MENU_DEPTH + 2));
      types.forEach((t, i) => {
        const g = scene.add.graphics().setDepth(MENU_DEPTH + 2).setScrollFactor(0);
        g.fillStyle(TYPE_COLORS[t] ?? 0x888888).fillRoundedRect(150 + i * 40, 47, 38, 10, 2);
        o.push(g, lightText(scene, 169 + i * 40, 48, t.toUpperCase().slice(0, 7), 7, MENU_DEPTH + 3).setOrigin(0.5, 0));
      });
      row(59, 'E.O.', mon.originalTrainer?.name ?? '—');
      row(70, 'ID Nº', mon.originalTrainer ? String(mon.originalTrainer.id % 65536).padStart(5, '0') : '—');
      row(81, 'OBJETO', mon.heldItemId ? catalog.items.get(mon.heldItemId)?.name.toUpperCase() ?? String(mon.heldItemId) : 'NINGUNO');
      const place = mon.met?.mapSection ? regionMap?.sections[regionMap.aliases[mon.met.mapSection] ?? mon.met.mapSection]?.name ?? mon.met.mapSection : null;
      const memo = [`Naturaleza ${NATURE_ES[mon.nature] ?? mon.nature.toUpperCase()}.`, mon.met ? `Conocido al Nv${mon.met.level}${place ? ` en ${place}` : ''}.` : ''].filter(Boolean).join('\n');
      o.push(text(scene, x, 96, 'NOTAS DEL ENTRENADOR', { ...SMALL, color: '#506898' }, MENU_DEPTH + 2));
      o.push(text(scene, x, 107, memo, { ...SMALL, wordWrap: { width: 128 } }, MENU_DEPTH + 2));
    } else if (page === 1) {
      STATS.forEach(([k, label], i) => row(26 + i * 11, label, k === 'hp' ? `${mon.currentHp}/${mon.stats.hp}` : String(mon.stats[k])));
      const rate = species?.growthRate;
      const next = rate && mon.level < 100 ? Math.max(0, expForLevel(rate, mon.level + 1) - mon.experience) : 0;
      row(94, 'PTOS. EXP.', String(mon.experience));
      row(105, 'SIG. NIVEL', String(next));
      o.push(text(scene, x, 118, abilities.get(mon.abilityId) ?? '', { ...SMALL, wordWrap: { width: 128 } }, MENU_DEPTH + 2));
    } else {
      mon.moves.forEach((slot, i) => {
        const move = catalog.moves.get(slot.moveId);
        const y = 26 + i * 30;
        const g = scene.add.graphics().setDepth(MENU_DEPTH + 2).setScrollFactor(0);
        g.fillStyle(TYPE_COLORS[move?.type ?? ''] ?? 0x888888).fillRoundedRect(x, y, 34, 10, 2);
        o.push(g, lightText(scene, x + 17, y + 1, (move?.type ?? '').toUpperCase().slice(0, 7), 7, MENU_DEPTH + 3).setOrigin(0.5, 0));
        o.push(text(scene, x + 38, y, (move?.name ?? String(slot.moveId)).toUpperCase(), FONT, MENU_DEPTH + 2));
        const max = move ? Math.floor((move.pp * (5 + slot.ppUps)) / 5) : slot.pp;
        o.push(text(scene, 228, y + 12, `PP ${slot.pp}/${max}`, SMALL, MENU_DEPTH + 2).setOrigin(1, 0));
        o.push(text(scene, x + 38, y + 12, move ? `POT ${move.power || '---'} PRE ${move.accuracy || '---'}` : '', { ...SMALL, color: COLORS.dim }, MENU_DEPTH + 2));
      });
    }
    if (cried !== index) {
      cried = index;
      void ctx.audio?.playCry(String(mon.speciesId));
    }
  };
  await draw();
  try {
    for (;;) {
      const button = await ctx.input.next();
      if (button === 'b' || button === 'a') {
        ctx.sound('cancel');
        return index;
      }
      if (button === 'left' && page > 0) page--;
      else if (button === 'right' && page < PAGES.length - 1) page++;
      else if (button === 'up' && index > 0) index--;
      else if (button === 'down' && index < party.length - 1) index++;
      else continue;
      ctx.sound('select');
      await draw();
    }
  } finally {
    destroyAll(objects);
  }
};
