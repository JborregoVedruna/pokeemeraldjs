/** Las pantallas de las competiciones de Pokémon que no son la prueba: elegir equipo, el estadio, el cartel, los resultados y las listas de récords. */
import { text as tr, type AthleticRow, type AthleticsScreen } from '@pokejs/core';
import type Phaser from 'phaser';
import { fontToFit, measureText } from '../gba/GbaFonts';
import { GbaText, TEXT_COLORS, type TextColors } from '../gba/GbaText';
import { characterFrame } from '../graphics/CharacterSprites';
import { athleticsPath, loadAthletics, monWalker, runAthleticEvent, TEAM_COLORS, walkerKey } from './AthleticsField';
import { BLACK, ScreenFade, disposables, everyFrame, image } from './screenFx';
import { frame, lookSpecies, MENU_DEPTH, monName, textureKey, type MenuContext } from './ui';

/** Las capas: el fondo, lo de encima y los textos. */
const [BACK, ITEMS, TEXTS] = [MENU_DEPTH, MENU_DEPTH + 2, MENU_DEPTH + 4] as const;
/** La lista para elegir: cuántos se ven, dónde empieza y lo que mide cada renglón. */
const PICK = { rows: 7, x: 16, y: 26, row: 16, panel: 128 } as const;
/** Los que forman un equipo. */
const TEAM = 3;
/** Las cinco características, como se enseñan, por su puesto en los datos; y lo más que llegan. */
const STATS = [0, 3, 4, 2, 1] as const;
const MOST_STARS = 5;
/** Las estrellas: la llena, la de la característica de la copa y la vacía. */
const [STAR, KEY_STAR, NO_STAR] = [0, 1, 3] as const;
/** Dónde se ponen los cuatro equipos en el estadio. */
const STAGE = { x: 30, gap: 60, trainer: 84, mons: 108, spread: 18 } as const;

/** Un texto fijo en pantalla, en la letra más grande que quepa. */
const write = (ctx: MenuContext, value: string, x: number, y: number, width: number, colors: TextColors = TEXT_COLORS.dark, align: 'left' | 'center' | 'right' = 'left'): GbaText => {
  const font = fontToFit(value, 'normal', width);
  const room = width - measureText(font, value);
  return new GbaText(ctx.scene, x + (align === 'center' ? Math.floor(room / 2) : align === 'right' ? room : 0), y, value, { colors, font }).setDepth(TEXTS).setScrollFactor(0);
};

/** Una tira de dibujos en su sitio. */
const strip = (ctx: MenuContext, name: string, at: number, x: number, y: number, depth: number = ITEMS): Phaser.GameObjects.Image =>
  ctx.scene.add.image(x, y, textureKey(athleticsPath(name)), at).setScrollFactor(0).setDepth(depth);

/** Enseña una pantalla desde el negro, hace lo suyo y vuelve al negro, quitándolo todo. */
const framed = async <T>(ctx: MenuContext, body: (kept: ReturnType<typeof disposables>) => Promise<T>, before: (kept: ReturnType<typeof disposables>) => void): Promise<T> => {
  const kept = disposables();
  const fade = new ScreenFade(ctx.scene, BLACK, 1);
  try {
    before(kept);
    await fade.to(BLACK, 0);
    const result = await body(kept);
    await fade.to(BLACK, 1);
    return result;
  } finally {
    for (const o of kept.all) o.destroy();
    fade.destroy();
  }
};

/** El dibujo pequeño de un Pokémon, si ya está cargado. */
const icon = (ctx: MenuContext, path: string | undefined, x: number, y: number): Phaser.GameObjects.Image | null =>
  path && ctx.scene.textures.exists(textureKey(path)) ? ctx.scene.add.image(x, y, textureKey(path), 0).setScrollFactor(0).setDepth(ITEMS + 1) : null;

/** Carga los dibujos pequeños de unas especies. */
const loadIcons = (ctx: MenuContext, paths: readonly (string | undefined)[]): Promise<void> => ctx.load(() => {
  for (const path of new Set(paths)) if (path && !ctx.scene.textures.exists(textureKey(path))) ctx.scene.load.spritesheet(textureKey(path), ctx.asset(path), { frameWidth: 32, frameHeight: 32 });
});

/** Elegir a los tres que compiten: la lista a la izquierda y, a la derecha, cómo está hoy el que se mira. */
const runPick = async (ctx: MenuContext, screen: Extract<AthleticsScreen, { kind: 'pick' }>): Promise<readonly number[] | null> => {
  const { scene, catalog } = ctx;
  const { mons } = screen;
  const iconOf = mons.map(({ mon }) => lookSpecies(catalog, mon)?.sprites.icon);
  await loadAthletics(ctx, ['records'], []);
  await loadIcons(ctx, iconOf);
  const chosen: number[] = [];
  let at = 0;
  let top = 0;
  const shown = disposables();
  /** Vuelve a dibujar la lista y la ficha. */
  const draw = (): void => {
    for (const o of shown.all.splice(0)) o.destroy();
    for (let i = top; i < Math.min(mons.length, top + PICK.rows); i++) {
      const y = PICK.y + (i - top) * PICK.row;
      const order = chosen.indexOf(i);
      shown.add(write(ctx, monName(catalog, (mons[i] as (typeof mons)[number]).mon), PICK.x + 8, y, 78));
      // El orden en el que se ha elegido.
      if (order >= 0) shown.add(write(ctx, String(order + 1), PICK.x + 88, y, 10, TEXT_COLORS.red));
      if (i === at) shown.add(write(ctx, '▶', PICK.x - 1, y, 10));
    }
    const one = mons[at];
    if (!one) return;
    const small = icon(ctx, iconOf[at], PICK.panel + 22, 42);
    if (small) shown.add(small);
    // La medalla de esta copa, si esa especie ya la tiene.
    if (one.medals & (1 << screen.medal)) shown.add(strip(ctx, 'medals', screen.medal, PICK.panel + 84, 42));
    STATS.forEach((stat, row) => {
      const y = 62 + row * 14;
      shown.add(write(ctx, tr(`athletics.stat.${row}`), PICK.panel + 6, y, 38));
      const stars = (one.stats[stat] ?? 0) + 1;
      for (let i = 0; i < MOST_STARS; i++) shown.add(strip(ctx, 'stars', i < stars ? (stat === screen.focus ? KEY_STAR : STAR) : NO_STAR, PICK.panel + 52 + i * 11, y + 8));
    });
  };
  return framed(ctx, async () => {
    try {
      for (;;) {
        const button = await ctx.input.nextRepeating(['a', 'b', 'up', 'down', 'start']);
        if (button === 'up' || button === 'down') {
          // La lista da la vuelta, y la ventana sigue al cursor.
          at = (at + (button === 'up' ? -1 : 1) + mons.length) % Math.max(1, mons.length);
          top = Math.min(Math.max(top, at - PICK.rows + 1), at);
          ctx.sound('select');
          draw();
          continue;
        }
        if (button === 'b' && chosen.length > 0) chosen.pop();
        else if (button === 'b') return null;
        else if (button === 'a' && chosen.includes(at)) chosen.splice(chosen.indexOf(at), 1);
        else if (button === 'a' && chosen.length < TEAM && mons[at]) chosen.push(at);
        ctx.sound('select');
        draw();
        // Con los tres, se pregunta si vale así.
        if (chosen.length === TEAM && button !== 'b') {
          if (await ctx.say(tr('athletics.sure'), true)) return [...chosen];
          chosen.pop();
          draw();
        }
      }
    } finally {
      for (const o of shown.all) o.destroy();
    }
  }, (kept) => {
    kept.add(image(ctx, athleticsPath('records'), 0, 0, BACK));
    kept.add(write(ctx, screen.title, 8, 2, 224, TEXT_COLORS.white, 'center'));
    kept.add(frame(scene, 4, 18, 120, 128, BACK + 1));
    kept.add(frame(scene, PICK.panel - 2, 18, 112, 128, BACK + 1));
    kept.add(write(ctx, tr('athletics.pick_help'), 8, 145, 224, TEXT_COLORS.white, 'center'));
    draw();
  });
};

/** La presentación y la ceremonia: los cuatro entrenadores con sus Pokémon, y lo que se va diciendo. */
const runStage = async (ctx: MenuContext, screen: Extract<AthleticsScreen, { kind: 'stage' }>): Promise<null> => {
  const { scene } = ctx;
  const people = await loadAthletics(ctx, ['stage'], screen.teams);
  /** Quien se mueve: el equipo del que se habla da saltitos, y el que gana, también sus Pokémon. */
  let looked = -1;
  let winner = -1;
  const totals = disposables();
  const walkers: { readonly body: Phaser.GameObjects.Image; readonly team: number; readonly mon: boolean; readonly y: number }[] = [];
  let life: { stop(): void } | null = null;
  try {
    return await framed(ctx, async (kept) => {
      for (const line of screen.lines) {
        looked = line.team ?? -1;
        if (line.winner !== undefined && winner < 0) {
          winner = line.winner;
          kept.add(strip(ctx, 'crown', 1, STAGE.x + winner * STAGE.gap, STAGE.trainer - 36, TEXTS));
        }
        if (line.totals) {
          // Los puntos, encima de cada uno.
          for (const o of totals.all.splice(0)) o.destroy();
          line.totals.forEach((points, team) => totals.add(write(ctx, String(points), STAGE.x + team * STAGE.gap - 24, 8, 48, TEXT_COLORS.dark, 'center')));
        }
        await ctx.say(line.text);
      }
      return null;
    }, (kept) => {
      kept.add(image(ctx, athleticsPath('stage'), 0, 0, BACK));
      const names = kept.add(scene.add.graphics().setScrollFactor(0).setDepth(BACK + 1));
      screen.teams.forEach((team, t) => {
        const x = STAGE.x + t * STAGE.gap;
        // El nombre, sobre el color de su equipo.
        names.fillStyle(TEAM_COLORS[t] ?? 0xffffff, 1).fillRect(x - 28, 24, 56, 13).fillStyle(0xffffff, 0.85).fillRect(x - 28, 8, 56, 15);
        kept.add(write(ctx, team.name, x - 26, 22, 52, TEXT_COLORS.white, 'center'));
        /** Pone a alguien en el estadio. */
        const stand = (key: string, left: number, y: number, mon: boolean): void => {
          if (!scene.textures.exists(key)) return;
          const body = kept.add(scene.add.image(left, y, key, 0).setOrigin(0.5, 1).setScrollFactor(0).setDepth(ITEMS + (mon ? 1 : 0)));
          walkers.push({ body, team: t, mon, y });
        };
        stand(walkerKey(people[t] ?? ''), x, STAGE.trainer, false);
        team.mons.forEach((mon, m) => stand(walkerKey(monWalker(mon)), x + (m - 1) * STAGE.spread, STAGE.mons + (m === 1 ? 4 : 0), true));
      });
      life = everyFrame(scene, (tick) => {
        for (const { body, team, mon, y } of walkers) {
          if (mon) body.setFrame(characterFrame('down', Math.floor(tick / 16) % 2 === 0 ? 1 : 2));
          const jumps = team === winner || (!mon && team === looked);
          body.setY(y - (jumps ? Math.abs(Math.round(Math.sin(tick / 6) * 5)) : 0));
        }
      });
    });
  } finally {
    (life as { stop(): void } | null)?.stop();
    for (const o of totals.all) o.destroy();
  }
};

/** El cartel de una prueba: su escena y su nombre, y luego las reglas, los botones y el récord. */
const runCard = async (ctx: MenuContext, screen: Extract<AthleticsScreen, { kind: 'card' }>): Promise<null> => {
  const { event } = screen;
  await loadAthletics(ctx, [`scene_${event}`, `banner_${event}`], []);
  return framed(ctx, async () => {
    await ctx.input.next(['a', 'b', 'start']);
    ctx.sound('select');
    // Cada texto, en su página.
    const pages = [screen.about, screen.rules, tr(`athletics.controls.${event}`), screen.needs, ...(screen.best === null ? [] : [tr('athletics.best', { score: screen.best })])].filter((page) => page !== '');
    await ctx.say(pages.join('\n\n'));
    return null;
  }, (kept) => {
    kept.add(image(ctx, athleticsPath(`scene_${event}`), 0, 0, BACK));
    kept.add(image(ctx, athleticsPath(`banner_${event}`), 0, 0, BACK + 1));
    kept.add(write(ctx, screen.name, 50, 24, 140, TEXT_COLORS.dark, 'center'));
    kept.add(write(ctx, screen.place, 26, 57, 188, TEXT_COLORS.dark, 'center'));
  });
};

/** Los resultados de una prueba: los cuatro equipos por su puesto, con su marca, sus puntos y lo que llevan. */
const runResults = async (ctx: MenuContext, screen: Extract<AthleticsScreen, { kind: 'results' }>): Promise<null> => {
  await loadAthletics(ctx, ['results'], []);
  return framed(ctx, async () => {
    await ctx.say(screen.lines.join('\n\n'));
    return null;
  }, (kept) => {
    kept.add(image(ctx, athleticsPath('results'), 0, -14, BACK));
    kept.add(ctx.scene.add.rectangle(0, 146, 240, 14, 0x00306a).setOrigin(0).setScrollFactor(0).setDepth(BACK));
    kept.add(write(ctx, screen.name, 62, 9, 116, TEXT_COLORS.dark, 'center'));
    const bands = kept.add(ctx.scene.add.graphics().setScrollFactor(0).setDepth(BACK + 1));
    // El primero, arriba; los empatados, en el orden de los equipos.
    const order = screen.rows.map((row, team) => ({ ...row, team })).sort((a, b) => a.place - b.place || a.team - b.team);
    order.forEach(({ place, score, points, total, team }, i) => {
      const y = 36 + i * 18;
      bands.fillStyle(0xffffff, 0.92).fillRect(8, y, 224, 16).fillStyle(TEAM_COLORS[team] ?? 0xffffff, 1).fillRect(8, y, 5, 16);
      kept.add(write(ctx, String(place + 1), 17, y, 10, place === 0 ? TEXT_COLORS.red : TEXT_COLORS.dark));
      kept.add(write(ctx, screen.teams[team]?.name ?? '', 30, y, 62));
      kept.add(write(ctx, score, 92, y, 60, TEXT_COLORS.dark, 'right'));
      kept.add(write(ctx, `+${points}`, 154, y, 34, TEXT_COLORS.blue, 'right'));
      kept.add(write(ctx, String(total), 192, y, 36, TEXT_COLORS.dark, 'right'));
    });
  });
};

/** Lo que mide un renglón de una lista: con equipo, hacen falta los dibujos. */
const rowHeight = (rows: readonly AthleticRow[]): number => (rows.some(({ team, medals }) => team || medals !== undefined) ? 32 : 16);

/** Una lista de récords, medallas o trofeos, por hojas. */
const runTable = async (ctx: MenuContext, screen: Extract<AthleticsScreen, { kind: 'table' }>): Promise<null> => {
  const { rows } = screen;
  await loadAthletics(ctx, ['records'], []);
  const iconOf = (species: string): string | undefined => ctx.catalog.species.get(species)?.sprites.icon;
  await loadIcons(ctx, rows.flatMap(({ team }) => (team ?? []).map(iconOf)));
  const height = rowHeight(rows);
  const visible = Math.floor(128 / height);
  const last = Math.max(0, Math.ceil(rows.length / visible) - 1);
  let page = 0;
  const shown = disposables();
  /** Dibuja la hoja en la que se está. */
  const draw = (): void => {
    for (const o of shown.all.splice(0)) o.destroy();
    rows.slice(page * visible, (page + 1) * visible).forEach(({ label, value, team, medals, trophy }, i) => {
      const y = 24 + i * height;
      const middle = y + height / 2;
      const pictures = (team ?? []).flatMap((species, n) => icon(ctx, iconOf(species), 104 + n * 26, middle - 2) ?? []);
      pictures.forEach((one) => shown.add(one));
      shown.add(write(ctx, label, 12, middle - 8, height > 16 ? 78 : 160));
      if (value !== undefined) shown.add(write(ctx, value, 164, middle - 8, 64, TEXT_COLORS.dark, 'right'));
      // Las medallas que tiene, en su orden; el trofeo, junto a la marca.
      if (medals !== undefined) for (let n = 0; n < 5; n++) if (medals & (1 << n)) shown.add(strip(ctx, 'medals', n, 134 + n * 21, middle));
      if (trophy) shown.add(strip(ctx, 'crown', trophy > 1 ? 1 : 0, 180, middle));
    });
    if (last > 0) shown.add(write(ctx, `${page + 1}/${last + 1}`, 196, 2, 36, TEXT_COLORS.white, 'right'));
  };
  return framed(ctx, async () => {
    try {
      for (;;) {
        const button = await ctx.input.next(['a', 'b', 'up', 'down', 'left', 'right']);
        ctx.sound('select');
        if (button === 'b' || (button === 'a' && page === last)) return null;
        // A pasa a la hoja siguiente; arriba y abajo van y vienen.
        page = Math.min(last, Math.max(0, page + (button === 'up' || button === 'left' ? -1 : 1)));
        draw();
      }
    } finally {
      for (const o of shown.all) o.destroy();
    }
  }, (kept) => {
    kept.add(image(ctx, athleticsPath('records'), 0, 0, BACK));
    kept.add(write(ctx, screen.title, 8, 2, 180, TEXT_COLORS.white));
    kept.add(frame(ctx.scene, 0, 16, 240, 144, BACK + 1));
    draw();
  });
};

/** Una pantalla de las competiciones, por su clase. */
export const runAthletics = (ctx: MenuContext, screen: AthleticsScreen): Promise<readonly number[] | null> => {
  switch (screen.kind) {
    case 'pick': return runPick(ctx, screen);
    case 'stage': return runStage(ctx, screen);
    case 'card': return runCard(ctx, screen);
    case 'event': return runAthleticEvent(ctx, screen);
    case 'results': return runResults(ctx, screen);
    case 'table': return runTable(ctx, screen);
  }
};
