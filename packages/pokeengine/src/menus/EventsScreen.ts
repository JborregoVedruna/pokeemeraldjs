import { text as tr, type PasswordRules, type SpecialEvent } from '@pokejs/core';
import { runOptionPages, type OptionRow } from './OptionsScreen';
import { paginate } from './optionsLayout';
import { getActiveEvents, getOptions, SAVE_SLOT, setEventActive } from './settings';
import { MENU_DEPTH, type MenuContext } from './ui';

/**
 * EVENTOS (extra propio): los eventos especiales del juego (`GameConfig.specialEvents`), con el aspecto de OPCIONES. Todos
 * empiezan en OFF; al ponerlo en ON se dice dónde hay que ir, y pasa en la partida en la que se entre después.
 *
 * Si el juego tiene contraseñas (`GameConfig.passwords`), aquí se dicen las de la partida.
 */
export const runEvents = async (ctx: MenuContext, events: readonly SpecialEvent[], passwords?: PasswordRules): Promise<void> => {
  const rows: OptionRow[] = events.map((event) => ({
    kind: 'switch',
    label: tr(event.name),
    get: () => getActiveEvents().includes(event.id),
    set: (on) => setEventActive(event.id, on),
    // Al encenderlo, dónde está; al apagarlo no hay nada que contar.
    changed: async (on) => {
      if (on && event.hint) await ctx.say(tr(event.hint));
    },
  }));
  if (passwords) rows.push({ kind: 'action', label: tr(passwords.title), run: () => runPasswords(ctx, passwords) });
  await runOptionPages(ctx, { ...getOptions() }, tr('events.title'), paginate<OptionRow>(rows, { kind: 'nav', label: '' }));
};

/** Las contraseñas de la partida guardada, una por premio: al elegir una se dicen sus palabras y dónde se escriben. */
const runPasswords = async (ctx: MenuContext, { title, hint, noSave }: PasswordRules): Promise<void> => {
  const list = await ctx.app.queries.passwords(SAVE_SLOT);
  // Llevan el número del entrenador: sin partida no hay ninguna.
  if (!list) return void (await ctx.say(tr(noSave)));
  const rows = list.map(({ name, words }): OptionRow => {
    const [a = '', b = '', c = '', d = ''] = words;
    return { kind: 'action', label: tr(name), run: async () => void (await ctx.say(tr(hint, { first: `${a} ${b}`, second: `${c} ${d}` }))) };
  });
  // Por encima de la lista de eventos, que sigue debajo.
  await runOptionPages(ctx, { ...getOptions() }, tr(title), paginate<OptionRow>(rows, { kind: 'nav', label: '' }), undefined, MENU_DEPTH + 30);
};
