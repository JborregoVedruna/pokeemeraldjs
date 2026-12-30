import { PERMANENT, type BattleOpening } from '../../../battle/BattleOpening';
import type { SideConditions, SideId } from '../../../battle/BattleTypes';
import type { BattleStat } from '../../../pokemon/Stats';
import type { Weather } from '../../../battle/Weather';
import type { BattleAnim } from '../../../events/DomainEvent';
import { MoveId } from '../../../pokemon/Move';
import { gen } from '../../../config/BattleRules';
import type { BattleCatalog } from './BattleCatalog';
import { opponentOf, type BattleDraft } from './BattleDraft';
import type { MoveExecutor } from './MoveExecutor';

/** El movimiento que hace lo mismo que el viento con el que se empieza. */
const TAILWIND = MoveId('tailwind');

/** Las zonas: su dato, lo que se dice y su animación (gStartingStatusStringIds). */
const ROOMS: Readonly<Record<string, readonly [string, string, BattleAnim]>> = {
  trick_room: ['trickRoom', 'STRINGID_DIMENSIONSWERETWISTED', 'trick_room'],
  magic_room: ['magicRoom', 'STRINGID_BIZARREARENACREATED', 'magic_room'],
  wonder_room: ['wonderRoom', 'STRINGID_BIZARREAREACREATED', 'wonder_room'],
};
/** Lo que dejan los Votos en un lado. */
const PLEDGES: Readonly<Record<string, readonly [string, string, BattleAnim]>> = {
  rainbow: ['rainbow', 'STRINGID_ARAINBOWAPPEAREDONSIDE', 'rainbow'],
  sea_of_fire: ['seaOfFire', 'STRINGID_SEAOFFIREENVELOPEDSIDE', 'sea_of_fire'],
  swamp: ['swamp', 'STRINGID_SWAMPENVELOPEDSIDE', 'swamp'],
};
const TERRAINS: Readonly<Record<string, string>> = {
  electric: 'STRINGID_TERRAINBECOMESELECTRIC', misty: 'STRINGID_TERRAINBECOMESMISTY', grassy: 'STRINGID_TERRAINBECOMESGRASSY', psychic: 'STRINGID_TERRAINBECOMESPSYCHIC',
};
/** Las trampas de entrada: el dato del lado y lo que se dice. */
const HAZARDS: Readonly<Record<string, readonly [keyof SideConditions, string]>> = {
  spikes: ['spikesLayers', 'STRINGID_SPIKESSCATTERED'], toxic_spikes: ['toxicSpikesLayers', 'STRINGID_POISONSPIKESSCATTERED'], sticky_web: ['stickyWeb', 'STRINGID_STICKYWEBUSED'],
  stealth_rock: ['stealthRock', 'STRINGID_POINTEDSTONESFLOAT'], sharp_steel: ['steelsurge', 'STRINGID_SHARPSTEELFLOATS'],
};
const WEATHERS: ReadonlySet<string> = new Set(['sun', 'rain', 'sandstorm', 'hail', 'snow', 'fog']);
/** El orden de TryFieldEffects: campos, zonas, viento, votos, trampas y tiempo. */
const ORDER = [/_terrain/, /_room/, /^tailwind/, /^(rainbow|sea_of_fire|swamp)/, /^(spikes|toxic_spikes|sticky_web|stealth_rock|sharp_steel)/, /^weather/] as const;

/** Pone un estado de los de un lado (`tailwind_player`, `rainbow_opponent_temporary`, `spikes_player_l2`…). */
const applySide = (draft: BattleDraft, exec: MoveExecutor, catalog: BattleCatalog, name: string, side: SideId, layers: number, temporary: boolean): void => {
  const conditions = draft.conditions[side];
  // Viento Afín: despierta lo que se activa con él, como el movimiento.
  if (name === 'tailwind') {
    if (conditions.tailwindTurns > 0) return;
    draft.conditions[side] = { ...conditions, tailwindTurns: !temporary ? PERMANENT : gen(catalog, 'tailwindTurns') >= 5 ? 4 : 3 };
    draft.message('STRINGID_TAILWINDBLEW', { atk: '', atkSide: side });
    draft.anim({ side, slot: 0 }, 'tailwind');
    const move = catalog.moves.get(TAILWIND);
    if (move) exec.abilities.tailwindStarted(draft, side, move);
    return;
  }
  const pledge = PLEDGES[name];
  if (pledge) {
    const [key, text, anim] = pledge;
    if (draft.fieldNum(`${key}:${side}`) > 0) return;
    draft.setField(`${key}:${side}`, temporary ? 4 : PERMANENT);
    draft.message(text, { eff: '', effSide: side });
    draft.anim({ side, slot: 0 }, anim);
    return;
  }
  const hazard = HAZARDS[name];
  if (!hazard) return;
  // Las que van por capas, con las que diga; las demás, puestas o no (si ya están, nada).
  const [key, text] = hazard;
  if (layers === 0 && conditions[key]) return;
  draft.conditions[side] = { ...conditions, [key]: layers || true };
  if (key === 'stickyWeb') draft.setField(`stickyWebBy:${side}`, `${opponentOf(side)}:0`);
  draft.message(text, { def: '', defSide: side });
};

/** Pone un estado inicial; `status` es su nombre (`openingStatus`). El que no se conozca, o ya esté, no hace nada. */
const applyStatus = (draft: BattleDraft, exec: MoveExecutor, catalog: BattleCatalog, status: string): void => {
  const temporary = status.endsWith('_temporary');
  const name = status.replace(/_temporary$/, '');
  // Campos: cinco turnos o para siempre.
  const terrain = name.replace(/_terrain$/, '');
  if (name.endsWith('_terrain') && TERRAINS[terrain]) {
    if (draft.field['terrain'] === terrain) return;
    draft.setField('terrain', terrain);
    draft.setField('terrainTurns', temporary ? 5 : PERMANENT);
    draft.emit({ type: 'battle.terrain_changed', battleId: draft.id, terrain });
    draft.message(TERRAINS[terrain]!, {});
    exec.abilities.onFieldChange(draft);
    return;
  }
  const room = ROOMS[name];
  if (room) {
    const [key, text, anim] = room;
    if (draft.fieldNum(key) > 0) return;
    draft.setField(key, temporary ? 5 : PERMANENT);
    draft.message(text, {});
    draft.anim({ side: 'player', slot: 0 }, anim);
    exec.items.look(draft);
    return;
  }
  // El tiempo: con la regla de la 9.ª, el que ya hay al empezar no se quita.
  const weather = name.replace(/^weather_/, '');
  if (name.startsWith('weather_') && WEATHERS.has(weather)) {
    if (draft.weather.weather === weather) return;
    draft.weather = { weather: weather as Weather, turnsLeft: temporary ? 5 : null };
    if (gen(catalog, 'overworldWeatherOverride') >= 9) draft.setField('overworldWeather', 1);
    draft.emit({ type: 'battle.weather_changed', battleId: draft.id, weather: weather as Weather });
    return;
  }
  // Lo de un lado: de quién es y, en las púas, cuántas capas.
  const side = /^(.+)_(player|opponent)(?:_l(\d))?$/.exec(name);
  if (side) applySide(draft, exec, catalog, side[1]!, side[2] as SideId, Number(side[3] ?? 0), temporary);
};

/** FIRST_TURN_EVENTS_STARTING_STATUS y _TOTEM_BOOST: pone lo que el combate trae de antes, en el orden del original. */
export const applyOpening = (draft: BattleDraft, exec: MoveExecutor, catalog: BattleCatalog, opening: BattleOpening): void => {
  // Con qué IA propia se decide: se apunta en el campo y la busca BattleAi.
  for (const [decision, name] of Object.entries(opening.ai ?? {})) draft.setField(`customAi:${decision}`, name);
  const place = (status: string): number => ORDER.findIndex((kind) => kind.test(status));
  for (const status of [...(opening.statuses ?? [])].sort((a, b) => place(a) - place(b))) applyStatus(draft, exec, catalog, status);
  for (const { at, stats } of opening.boosts ?? []) {
    const battler = draft.battler(at);
    if (!battler) continue;
    // Sin pasar de seis niveles arriba o abajo, y de una vez: ni Espejo Vil ni nada mira este cambio.
    const stages = { ...battler.stages };
    for (const [stat, amount] of Object.entries(stats) as [BattleStat, number][]) stages[stat] = Math.max(-6, Math.min(6, stages[stat] + amount));
    draft.updateBattler(at, { stages });
    draft.anim(at, 'totem_flare');
    draft.message('STRINGID_AURAFLAREDTOLIFE', { atk: exec.nameOf(draft, at), atkSide: at.side });
  }
};
