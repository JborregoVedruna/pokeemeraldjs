import { PlayerState, pokedexSummary, trainerStars } from '@pokejs/core';
import { FONT, MENU_DEPTH, background, destroyAll, formatPlayTime, lightText, text, type MenuContext } from './ui';

/** Colores de la ficha según las estrellas (verde, bronce, cobre, plata, oro). */
const CARD_COLORS = [0x58a868, 0xb87838, 0xc85838, 0xa8b0b8, 0xe8c040];

/**
 * Ficha de entrenador (trainer_card.c): anverso con nombre, ID, dinero, Pokédex, tiempo y
 * medallas; A le da la vuelta (estadísticas) y B sale.
 */
export const runTrainerCard = async (ctx: MenuContext): Promise<void> => {
  const { scene } = ctx;
  const config = await ctx.app.queries.gameConfig();
  let back = false;
  let objects: { destroy(): void }[] = [];
  const draw = (): void => {
    destroyAll(objects);
    const data = ctx.app.queries.player();
    if (!data) return;
    const state = PlayerState.fromJSON(data);
    const dex = pokedexSummary(state, ctx.catalog.species.values(), config.regionalDexSize);
    const stars = trainerStars(state, config, dex);
    const o: { destroy(): void }[] = [];
    o.push(background(scene, 0x404858, 0x505868));
    const color = CARD_COLORS[Math.min(stars, CARD_COLORS.length - 1)] ?? 0x58a868;
    const g = scene.add.graphics().setDepth(MENU_DEPTH).setScrollFactor(0);
    g.fillStyle(0x283040).fillRoundedRect(10, 10, 220, 140, 8);
    g.fillStyle(color).fillRoundedRect(12, 12, 216, 136, 7);
    g.fillStyle(0xf8f8f0).fillRoundedRect(20, 30, 200, back ? 110 : 76, 4);
    o.push(g);
    o.push(lightText(scene, 20, 16, 'FICHA DE ENTRENADOR', 9), lightText(scene, 220, 16, '★'.repeat(stars), 9).setOrigin(1, 0));
    const row = (y: number, label: string, value: string) =>
      o.push(text(scene, 28, y, label, FONT, MENU_DEPTH + 2), text(scene, 212, y, value, FONT, MENU_DEPTH + 2).setOrigin(1, 0));
    if (!back) {
      row(36, `NOMBRE: ${data.name}`, `ID Nº${String(data.trainerId % 65536).padStart(5, '0')}`);
      row(52, 'DINERO', `${data.money.toLocaleString('es-ES')}₽`);
      if (config.flags.pokedex && state.hasFlag(config.flags.pokedex)) {
        const national = !!config.pokedex.nationalFlag && state.hasFlag(config.pokedex.nationalFlag);
        row(66, 'POKéDEX', String(national ? dex.national.caught : dex.regional.caught));
      }
      row(80, 'TIEMPO', formatPlayTime(ctx.app.queries.playTimeMs()));
      // Medallas: ocho huecos.
      const badges = scene.add.graphics().setDepth(MENU_DEPTH + 2).setScrollFactor(0);
      config.flags.badges.forEach((flag, i) => {
        const x = 34 + i * 24;
        badges.fillStyle(0x283040).fillCircle(x, 126, 9);
        badges.fillStyle(state.hasFlag(flag) ? [0xb8b8c0, 0xc87048, 0xf8d030, 0xf85838, 0xe89090, 0x88c8f8, 0xf0a8d8, 0x58c8b8][i % 8] ?? 0xf8f8f8 : 0x506070).fillCircle(x, 126, 7);
      });
      o.push(badges);
    } else {
      const stat = (k: Parameters<PlayerState['stat']>[0]) => String(state.stat(k));
      row(36, data.name, '');
      row(50, 'SALÓN DE LA FAMA', config.flags.gameClear && state.hasFlag(config.flags.gameClear) ? 'SÍ' : '---');
      row(64, 'PASOS', stat('steps'));
      row(78, 'COMBATES', stat('total_battles'));
      row(92, 'CONTRA ENTRENAD.', stat('trainer_battles'));
      row(106, 'CAPTURAS', stat('pokemon_captures'));
      row(120, 'COMB. CABLE', '0');
    }
    objects = o;
  };
  draw();
  try {
    for (;;) {
      const b = await ctx.input.next(['a', 'b']);
      if (b === 'b') {
        ctx.sound('cancel');
        return;
      }
      back = !back;
      ctx.sound('select');
      draw();
    }
  } finally {
    destroyAll(objects);
  }
};
