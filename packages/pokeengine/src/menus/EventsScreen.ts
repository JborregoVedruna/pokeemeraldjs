import { text as tr, type SpecialEvent } from '@pokejs/core';
import { runOptionPages, type OptionRow } from './OptionsScreen';
import { paginate } from './optionsLayout';
import { getActiveEvents, getOptions, setEventActive } from './settings';
import type { MenuContext } from './ui';

/**
 * EVENTOS (extra propio): los eventos especiales del juego (`GameConfig.specialEvents`), con el aspecto de OPCIONES. Todos
 * empiezan en OFF; al ponerlo en ON se dice dónde hay que ir, y pasa en la partida en la que se entre después.
 */
export const runEvents = async (ctx: MenuContext, events: readonly SpecialEvent[]): Promise<void> => {
  const rows = events.map((event): OptionRow => ({
    kind: 'switch',
    label: tr(event.name),
    get: () => getActiveEvents().includes(event.id),
    set: (on) => setEventActive(event.id, on),
    // Al encenderlo, dónde está; al apagarlo no hay nada que contar.
    changed: async (on) => {
      if (on && event.hint) await ctx.say(tr(event.hint));
    },
  }));
  await runOptionPages(ctx, { ...getOptions() }, tr('events.title'), paginate<OptionRow>(rows, { kind: 'nav', label: '' }));
};
