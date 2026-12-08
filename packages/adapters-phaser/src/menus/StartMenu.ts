import { text as tr } from '@pokejs/core';
import { runGbaMenu } from './GbaMenu';
import { runBag } from './BagScreen';
import { runOptions } from './OptionsScreen';
import { runParty } from './PartyScreen';
import { runPokedex } from './PokedexScreen';
import { runPokenav } from './PokenavScreen';
import { runSave } from './SaveScreen';
import { runTrainerCard } from './TrainerCardScreen';
import { MENU_DEPTH, type MenuContext } from './ui';

type Entry = 'pokedex' | 'pokemon' | 'bag' | 'pokenav' | 'player' | 'save' | 'options' | 'exit';

/**
 * Menú START (start_menu.c): POKéDEX y POKéNAV solo cuando se tienen, POKéMON con
 * equipo, MOCHILA, el nombre del jugador (su ficha), GUARDAR, OPCIONES y SALIR. El cursor
 * recuerda la última opción. Devuelve cuando se cierra (o cuando algo lo cierra solo).
 */
export const runStartMenu = async (ctx: MenuContext, remembered: { index: number }): Promise<void> => {
  const config = await ctx.app.queries.gameConfig();
  for (;;) {
    const player = ctx.app.queries.player();
    if (!player) return;
    const has = (flag: string) => !!flag && player.flags.includes(flag);
    const entries: Entry[] = [];
    if (has(config.flags.pokedex)) entries.push('pokedex');
    if (player.party.length > 0) entries.push('pokemon');
    entries.push('bag');
    if (has(config.flags.pokenav)) entries.push('pokenav');
    entries.push('player', 'save', 'options', 'exit');
    const labels = entries.map((e) =>
      e === 'player'
        ? player.name
        : tr({ pokedex: 'gText_MenuPokedex', pokemon: 'gText_MenuPokemon', bag: 'gText_MenuBag', pokenav: 'gText_MenuPokenav', save: 'gText_MenuSave', options: 'gText_MenuOption', exit: 'gText_MenuExit' }[e]),
    );
    // AddStartMenuWindow: ventana 22,1 de 7 casillas y 2·n+2 de alto; filas de 16 px desde y=9 (InitMenuNormal).
    const picked = await runGbaMenu(ctx, labels, {
      left: 22, top: 1, width: 7, height: entries.length * 2 + 2, textTop: 9, wrap: true, startCloses: true,
      initial: Math.min(remembered.index, labels.length - 1), depth: MENU_DEPTH + 10,
    });
    if (picked < 0) return;
    remembered.index = picked;
    const entry = entries[picked];
    if (entry === 'exit' || !entry) return;
    // Algunas pantallas cierran el menú del todo (usar un movimiento de campo, un objeto en el mundo…).
    let close = false;
    if (entry === 'pokedex') await runPokedex(ctx);
    else if (entry === 'pokemon') close = await runParty(ctx, { mode: 'field' });
    else if (entry === 'bag') close = await runBag(ctx);
    else if (entry === 'pokenav') await runPokenav(ctx);
    else if (entry === 'player') await runTrainerCard(ctx);
    else if (entry === 'save') close = await runSave(ctx);
    else if (entry === 'options') await runOptions(ctx);
    if (close) return;
  }
};
