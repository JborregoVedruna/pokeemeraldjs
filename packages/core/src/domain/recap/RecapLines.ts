import { rivalNameOf, type GameConfig } from '../config/GameConfig';
import type { BattleState, SideId } from '../battle/BattleTypes';
import type { Item } from '../items/Item';
import type { PlayerState } from '../player/PlayerState';
import type { PokemonData } from '../pokemon/PokemonInstance';
import type { Trainer } from '../trainer/Trainer';
import { effortOf, type RecapConfig, type RecapLine, type RecapWord } from './Recap';

/** Una frase del resumen, por el final de su clave. */
const line = (name: string, vars: RecapLine['vars'] = {}): RecapLine => ({ key: `gText_QuestLog_${name}`, vars });
/** Otro texto del resumen, dentro de una frase. */
const text = (name: string): RecapWord => ({ of: 'text', id: `gText_QuestLog_${name}` });
/** El nombre de algo. */
const word = (of: Exclude<Extract<RecapWord, object>['of'], 'text'>, id: string): RecapWord => ({ of, id });
/** El nombre de un Pokémon: el de su especie. */
const species = (mon: Pick<PokemonData, 'speciesId'> | null | undefined): RecapWord => word('species', String(mon?.speciesId ?? ''));

/** Dos del equipo que se cambian de sitio. */
export const reorderLine = (player: PlayerState, a: PokemonData, b: PokemonData): RecapLine =>
  line('SwitchMon1WithMon2', { PLAYER: player.data.name, STR_VAR_1: species(a), STR_VAR_2: species(b) });

/** Un objeto usado (LoadEvent_UsedItem): una MT o MO, uno clave, la cuerda huida y los demás, con a quién o sin nadie. */
export const usedItemLine = (player: PlayerState, item: Item, map: string, target?: PokemonData, forgot?: string): RecapLine => {
  const id = word('item', String(item.id));
  if (item.effect.kind === 'teach_move') {
    const kind = String(item.id).startsWith('hm') ? 'HM' : 'TM';
    const vars = { STR_VAR_1: species(target), STR_VAR_2: word('move', String(item.effect.moveId)) };
    return forgot ? line(`MonReplacedMoveWith${kind}`, { ...vars, STR_VAR_3: word('move', forgot) }) : line(`MonLearnedMoveFrom${kind}`, vars);
  }
  if (item.pocket === 'key_items') return line('UsedTheKeyItem', { STR_VAR_1: id });
  if (item.effect.kind === 'escape') return line('UsedEscapeRope', { PLAYER: player.data.name, STR_VAR_2: word('map', map) });
  if (target) return line('UsedItemOnMonAtThisLocation', { STR_VAR_1: id, STR_VAR_2: species(target) });
  return line('UsedTheItem', { PLAYER: player.data.name, STR_VAR_1: id });
};

/** Un objeto que se le da a un Pokémon; si llevaba otro (`taken`), el cambio. `from`: el equipo, la mochila o el PC. */
export const gaveItemLine = (player: PlayerState, mon: PokemonData, item: string, taken: string | null, from: 'party' | 'bag' | 'pc'): RecapLine => {
  const [who, what] = [species(mon), word('item', item)];
  const { name } = player.data;
  if (from === 'pc') {
    return taken
      ? line('SwappedHeldItemFromPC', { STR_VAR_1: what, STR_VAR_2: who, STR_VAR_3: word('item', taken) })
      : line('GaveMonHeldItemFromPC', { PLAYER: name, STR_VAR_1: what, STR_VAR_2: who });
  }
  if (taken) return line('SwappedHeldItemsOnMon', { STR_VAR_1: who, STR_VAR_2: word('item', taken), STR_VAR_3: what });
  return line(from === 'bag' ? 'GaveMonHeldItem2' : 'GaveMonHeldItem', { PLAYER: name, STR_VAR_1: who, STR_VAR_2: what });
};

/** Un objeto que se le quita. */
export const tookItemLine = (mon: PokemonData, item: string): RecapLine => line('TookHeldItemFromMon', { STR_VAR_1: species(mon), STR_VAR_2: word('item', item) });

/** Curarse en un Centro Pokémon. */
export const restedLine = (): RecapLine => line('MonsWereFullyRestoredAtCenter');

/** Un objeto que se guarda en el PC del jugador o se saca de él. */
export const pcItemLine = (player: PlayerState, item: string, stored: boolean): RecapLine =>
  stored ? line('StoredItemInPC', { STR_VAR_1: word('item', item) }) : line('WithdrewItemFromPC', { PLAYER: player.data.name, STR_VAR_1: word('item', item) });

/** De dónde sale o adónde va un Pokémon en el PC: el equipo (`null`) o una caja, por su número. */
type Spot = number | null;

/** Un Pokémon que cambia de sitio en el PC, o dos que se lo cambian (`swapped`: el que estaba donde se deja). `null`, si no se cuenta. */
export const boxesLine = (mon: PokemonData, from: Spot, to: Spot, swapped: PokemonData | null, boxName: (box: number) => string): RecapLine | null => {
  if (from === null && to === null) return null;
  const [a, b] = [species(mon), species(swapped)];
  if (from === null || to === null) {
    const box = boxName(from ?? to ?? 0);
    // El de la caja, primero.
    if (swapped) return line('SwitchedPartyMonForPCMon', { DYNAMIC_0: box, DYNAMIC_1: from === null ? b : a, DYNAMIC_2: from === null ? a : b });
    return from === null ? line('DepositedMonInPC', { DYNAMIC_0: a, DYNAMIC_1: box }) : line('WithdrewMonFromPC', { DYNAMIC_0: box, DYNAMIC_1: a });
  }
  if (from === to) return swapped ? line('SwitchedMonsWithinBox', { DYNAMIC_0: boxName(from), DYNAMIC_1: a, DYNAMIC_2: b }) : line('MovedMonWithinBox', { DYNAMIC_0: boxName(from), DYNAMIC_1: a });
  return swapped
    ? line('SwitchedMonsBetweenBoxes', { DYNAMIC_0: boxName(from), DYNAMIC_1: a, DYNAMIC_2: boxName(to), DYNAMIC_3: b })
    : line('MovedMonToNewBox', { DYNAMIC_0: boxName(from), DYNAMIC_1: a, DYNAMIC_2: boxName(to) });
};

/** Varios de golpe de una caja a otra, o a otro sitio de la misma. */
export const groupLine = (from: number, to: number, boxName: (box: number) => string): RecapLine =>
  line('SwitchedMultipleMons', { DYNAMIC_0: boxName(from), DYNAMIC_1: from === to ? text('ADifferentSpot') : boxName(to) });

/** Lo que se ha comprado o vendido en una visita a la tienda: el último objeto, cuántos, por cuánto y si ha habido más de una compra. */
export interface RecapTrade {
  readonly item: string;
  readonly quantity: number;
  readonly total: number;
  readonly several: boolean;
}

/** Topes de lo que se cuenta de la tienda. */
const MAX_TRADE = { quantity: 999, total: 999_999 } as const;

/** Suma otra compra (o venta) a las de esta visita. */
export const addTrade = (before: RecapTrade | null, item: string, quantity: number, price: number): RecapTrade => ({
  item, several: before !== null,
  quantity: Math.min(MAX_TRADE.quantity, (before?.quantity ?? 0) + quantity),
  total: Math.min(MAX_TRADE.total, (before?.total ?? 0) + price * quantity),
});

/** Lo comprado en una tienda. */
export const boughtLine = (map: string, { item, quantity, total }: RecapTrade): RecapLine => {
  const vars = { DYNAMIC_0: word('map', map), DYNAMIC_1: word('item', item) };
  return quantity < 2 ? line('BoughtItem', vars) : line('BoughtItemsIncludingItem', { ...vars, DYNAMIC_2: total });
};

/** Lo vendido en una tienda. */
export const soldLine = (player: PlayerState, map: string, { item, quantity, total, several }: RecapTrade): RecapLine =>
  several
    ? line('SoldItemsIncludingItem', { DYNAMIC_0: word('map', map), DYNAMIC_1: word('item', item), DYNAMIC_2: total })
    : line('SoldNumOfItem', { DYNAMIC_0: player.data.name, DYNAMIC_1: word('map', map), DYNAMIC_2: word('item', item), DYNAMIC_3: quantity === 1 ? text('JustOne') : quantity });

/** Un objeto de la historia conseguido. */
export const storyItemLine = (player: PlayerState, map: string, item: string): RecapLine =>
  line('ObtainedItemInLocation', { PLAYER: player.data.name, STR_VAR_1: word('map', map), STR_VAR_2: word('item', item) });

/** Un sitio al que se llega por primera vez. */
export const arrivedLine = (map: string): RecapLine => line('ArrivedInLocation', { STR_VAR_1: word('map', map) });

/** Dónde se guardó la partida: lo último que se cuenta. */
export const savedLine = (player: PlayerState): RecapLine => line('SavedGameAtLocation', { PLAYER: player.data.name, STR_VAR_1: word('map', String(player.mapId)) });

/** Un movimiento usado fuera de combate. `to`: el mapa al que lleva, o del que se sale. `null`, si el juego no lo cuenta. */
export const fieldMoveLine = (config: RecapConfig, mon: PokemonData, move: string, to: string): RecapLine | null => {
  const key = config.fieldMoves[move];
  if (!key) return null;
  return { key, vars: { STR_VAR_1: species(mon), STR_VAR_2: word('map', to), STR_VAR_3: to === config.home ? text('Home') : { of: 'text', id: 'gText_PokemonCenter' } } };
};

/** Los que hay en el campo de un lado. */
const fielded = (state: BattleState, side: SideId): PokemonData[] =>
  state.sides[side].active.flatMap((a) => state.sides[side].party.find((p) => p.uid === a?.pokemonUid) ?? []);

/** Lo que se cuenta de un entrenador vencido (TrySetQuestLogBattleEvent): el último suyo, con quién se le ganó y cómo; del campeón, tres frases. */
export const trainerLines = (game: Pick<GameConfig, 'rivalName'> & { readonly recap: RecapConfig }, player: PlayerState, map: string, trainer: Pick<Trainer, 'trainerClass' | 'name'>, state: BattleState): readonly RecapLine[] => {
  const { classes } = game.recap;
  const own = fielded(state, 'player');
  const mine = species(own.find((p) => p.currentHp > 0) ?? own[0]);
  const theirs = species(fielded(state, 'opponent')[0]);
  const sum = (of: (p: PokemonData) => number): number => own.reduce((total, p) => total + of(p), 0);
  const effort = effortOf(sum((p) => p.currentHp), sum((p) => p.stats.hp));
  const rival = rivalNameOf(game, player.data);
  if (trainer.trainerClass === classes.champion) {
    const { name } = player.data;
    return [
      line('PlayerBattledChampionRival', { DYNAMIC_0: name, DYNAMIC_1: rival }),
      line('PlayerSentOutMon1RivalSentOutMon2', { DYNAMIC_0: rival, DYNAMIC_1: theirs, DYNAMIC_2: name, DYNAMIC_3: mine }),
      line('WonTheMatchAsAResult', { DYNAMIC_0: text((['Coolly', 'Somehow', 'Barely'] as const)[effort]) }),
    ];
  }
  const how = text((['Handily', 'Tenaciously', 'Somehow'] as const)[effort]);
  if (trainer.trainerClass === classes.elite) return [line('TookOnEliteFoursMonWithMonAndWon', { DYNAMIC_0: trainer.name, DYNAMIC_1: theirs, DYNAMIC_2: mine, DYNAMIC_3: how })];
  const name = trainer.name.replace('{RIVAL}', rival);
  return [line(trainer.trainerClass === classes.leader ? 'TookOnGymLeadersMonWithMonAndWon' : 'TookOnTrainersMonWithMonAndWon', { DYNAMIC_0: word('map', map), DYNAMIC_1: name, DYNAMIC_2: theirs, DYNAMIC_3: mine, DYNAMIC_4: how })];
};
