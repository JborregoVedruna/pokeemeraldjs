import { chooseMoveToReplace, learnedMoveText, type MoveLearnDialog, type PokemonData } from '@pokejs/core';
import { runSummary } from './SummaryScreen';
import { monName, type MenuContext } from './ui';

const moveName = (ctx: MenuContext, id: string): string => ctx.catalog.moves.get(id as never)?.name ?? id;

/** party_menu.c (MoveLearnFlow): "¿Borrar uno?", "¿Qué movimiento olvidar?" y la ficha en modo olvidar. null: no lo aprende.
 * `under`: la pantalla de debajo, que se quita mientras se ve la ficha. */
export const askMoveToForget = async (ctx: MenuContext, mon: PokemonData, moveId: string, under?: { hide(): void; show(): Promise<void> }): Promise<number | null> => {
  const config = await ctx.app.queries.gameConfig();
  const dialog: MoveLearnDialog = {
    message: async (pages) => {
      await ctx.say(pages.join('\n\n'));
    },
    ask: (pages) => ctx.say(pages.join('\n\n'), true),
    chooseMoveToForget: async (request) => {
      under?.hide();
      const slot = await runSummary(ctx, [request.mon], 0, { moveId: String(request.moveId), unforgettable: request.unforgettable });
      await under?.show();
      return slot;
    },
    playSe: (id) => ctx.audio?.playSound(id.toLowerCase()),
  };
  return chooseMoveToReplace(
    dialog,
    { mon, moveId: moveId as never, unforgettable: config.unforgettableMoves },
    { mon: monName(ctx.catalog, mon), move: moveName(ctx, moveId), known: mon.moves.map((m) => moveName(ctx, String(m.moveId))) },
    { style: 'party', unforgettable: config.unforgettableMoves, askStopConfirmation: config.moveLearning?.askStopConfirmation ?? false },
  );
};

/** Task_LearnedMove: el texto y la fanfarria de subir de nivel. */
export const sayLearned = async (ctx: MenuContext, mon: PokemonData, moveId: string): Promise<void> => {
  const fanfare = (await ctx.app.queries.gameConfig()).audio.levelUp;
  if (fanfare) void ctx.audio?.playFanfare(fanfare);
  await ctx.say(learnedMoveText('party', monName(ctx.catalog, mon), moveName(ctx, moveId)).join('\n\n'));
};
