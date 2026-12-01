import { PlayerState, pokedexSummary, trainerStars, type BattleCatalog, type GameConfig, type PlayerStateData } from '@pokejs/core';
import { BUTTON_SOFT, formatPlayTime, h } from './dom';

/**
 * Ficha de entrenador (trainer_card.c): anverso con nombre, número de ID, dinero,
 * Pokédex, tiempo de juego y medallas; reverso con las estadísticas de la partida.
 * Las estrellas cambian el color de la ficha, como en el original.
 */
export class TrainerCardView {
  private back = false;

  constructor(
    private readonly el: HTMLElement,
    private readonly catalog: BattleCatalog,
    private readonly badgeNames: readonly string[],
  ) {}

  render(player: PlayerStateData | null, config: GameConfig | null, playTimeMs: number): void {
    if (!player || !config) {
      this.el.replaceChildren(h('p', { class: 'text-sm text-white/50' }, 'Sin partida cargada.'));
      return;
    }
    const state = PlayerState.fromJSON(player);
    const dex = pokedexSummary(state, this.catalog.species.values(), config.regionalDexSize);
    const stars = trainerStars(state, config, dex);
    // Colores de la ficha según las estrellas (verde, bronce, cobre, plata, oro).
    const colors = ['from-emerald-700 to-emerald-900', 'from-amber-700 to-amber-900', 'from-orange-600 to-red-900', 'from-slate-300 to-slate-500 text-slate-900', 'from-yellow-300 to-amber-500 text-amber-950'];
    const hasDex = !!config.flags.pokedex && state.hasFlag(config.flags.pokedex);
    const row = (label: string, value: string) =>
      h('div', { class: 'flex justify-between gap-2 border-b border-white/15 py-1 text-xs' }, h('span', { class: 'opacity-80' }, label), h('span', { class: 'font-mono font-semibold' }, value));
    const badges = config.flags.badges.map((flag, i) => {
      const got = state.hasFlag(flag);
      return h('span', {
        class: `flex h-8 items-center justify-center rounded-full text-[9px] font-semibold ${got ? 'bg-white/90 text-black' : 'bg-black/25 text-white/30'}`,
        title: this.badgeNames[i] ?? `Medalla ${i + 1}`,
      }, got ? (this.badgeNames[i] ?? String(i + 1)).slice(0, 4) : '·');
    });
    const front = [
      h('div', { class: 'flex items-baseline justify-between' },
        h('span', { class: 'text-sm font-bold tracking-wide' }, player.name),
        h('span', { class: 'font-mono text-xs' }, `ID Nº ${String(player.trainerId % 65536).padStart(5, '0')}`),
      ),
      row('DINERO', `${player.money.toLocaleString('es-ES')} ₽`),
      // GetCaughtMonsCount: los de la nacional si está activada; si no, los de la regional.
      hasDex ? row('POKéDEX', String(config.pokedex.nationalFlag && state.hasFlag(config.pokedex.nationalFlag) ? dex.national.caught : dex.regional.caught)) : null,
      row('TIEMPO', formatPlayTime(playTimeMs)),
      h('div', { class: 'mt-2 grid grid-cols-8 gap-1' }, ...badges),
    ];
    const stat = (k: Parameters<PlayerState['stat']>[0]) => String(state.stat(k));
    const backSide = [
      h('div', { class: 'text-sm font-bold tracking-wide' }, player.name),
      row('DEBUT EN EL SALÓN DE LA FAMA', config.flags.gameClear && state.hasFlag(config.flags.gameClear) ? 'Sí' : '—'),
      row('PASOS', stat('steps')),
      row('COMBATES', `${stat('total_battles')} (${stat('trainer_battles')} contra entrenadores)`),
      row('CAPTURAS', stat('pokemon_captures')),
      row('COMBATES POR CABLE', '0'),
      row('INTERCAMBIOS', '0'),
    ];
    this.el.replaceChildren(
      h('div', { class: `rounded-2xl bg-gradient-to-br p-3 text-white shadow-lg ${colors[Math.min(stars, colors.length - 1)]}` },
        h('div', { class: 'mb-1 flex items-center justify-between text-[10px] uppercase tracking-widest opacity-80' },
          h('span', {}, 'Ficha de entrenador'),
          h('span', { title: `${stars} estrellas` }, '★'.repeat(stars) || '—'),
        ),
        ...(this.back ? backSide : front),
      ),
      h('button', { class: `${BUTTON_SOFT} self-start`, onClick: () => { this.back = !this.back; this.render(player, config, playTimeMs); } }, this.back ? 'Ver anverso' : 'Dar la vuelta'),
    );
  }
}
