import type { Move } from '../../../pokemon/Move';
import type { PokemonData } from '../../../pokemon/PokemonInstance';
import type { PokemonType } from '../../../pokemon/PokemonType';
import { battleWeatherFor } from '../../../world/OverworldWeather';
import type { Weather } from '../../../battle/Weather';
import type { BattleCatalog } from './BattleCatalog';
import { hiddenPowerType } from './MoveEffects';

/** Meteorobola: el tipo del clima. */
export const weatherBallType = (weather: Weather): PokemonType => {
  switch (weather) {
    case 'sun':
    case 'harsh_sun':
      return 'fire';
    case 'rain':
    case 'heavy_rain':
      return 'water';
    case 'sandstorm':
      return 'rock';
    case 'hail':
    case 'snow':
      return 'ice';
    default:
      return 'normal';
  }
};

/** Las formas que cambian el tipo de Garrote Liana (máscaras), Furia Taurina (Tauros de Paldea) y Rueda Aural (Morpeko). */
const FORM_TYPES: Readonly<Record<string, PokemonType>> = {
  ogerpon_wellspring: 'water', ogerpon_hearthflame: 'fire', ogerpon_cornerstone: 'rock',
  tauros_paldea_combat: 'fighting', tauros_paldea_blaze: 'fire', tauros_paldea_aqua: 'water', morpeko_hangry: 'dark',
};

/** El tipo que ponen el propio Pokémon y lo que lleva (Poder Oculto, Sentencia, Garrote Liana…), o null. */
export const ownMoveType = (user: PokemonData, move: Move, catalog: BattleCatalog): PokemonType | null => {
  switch (move.effect.kind) {
    case 'hidden_power':
      return hiddenPowerType(user);
    case 'change_type_on_item': {
      // Sentencia (tablas), Tecno Shock (discos), Multiataque (memorias).
      const held = user.heldItemId ? catalog.items.get(user.heldItemId) : undefined;
      return held?.holdType && held.holdEffect === String(move.effect.params?.['holdEffect'] ?? '') ? (held.holdType as PokemonType) : null;
    }
    case 'tera_starstorm':
      return String(user.speciesId) === 'terapagos_stellar' ? 'stellar' : null;
    case 'ivy_cudgel':
    case 'raging_bull':
    case 'aura_wheel': {
      const form = Object.keys(FORM_TYPES).find((f) => String(user.speciesId).startsWith(f));
      return form ? FORM_TYPES[form]! : null;
    }
    default:
      return null;
  }
};

const ATE: Readonly<Record<string, PokemonType>> = { aerilate: 'flying', pixilate: 'fairy', refrigerate: 'ice', galvanize: 'electric', dragonize: 'dragon' };
/** Los que Normalidad no toca: su tipo ya cambia solo. */
const NOT_NORMALIZED: ReadonlySet<string> = new Set(['hidden_power', 'weather_ball', 'natural_gift', 'change_type_on_item', 'terrain_pulse']);

/** Tipo que pone una habilidad al movimiento (Piel Celeste, Normalidad, Voz Fluida…), o null. */
export const abilityMoveType = (ability: string, move: Move, type: PokemonType): PokemonType | null => {
  if (move.special?.kind === 'z' && move.category !== 'status') return null;
  if (ATE[ability] && type === 'normal' && move.id !== 'struggle') return ATE[ability]!;
  if (ability === 'normalize' && move.id !== 'struggle' && !NOT_NORMALIZED.has(move.effect.kind)) return 'normal';
  return ability === 'liquid_voice' && move.flags.sound ? 'water' : null;
};

/** GetDynamicMoveType fuera de combate: el tipo de un movimiento con el tiempo que hace en el mapa. */
export const fieldMoveType = (mon: PokemonData, move: Move, catalog: BattleCatalog, weather: string): PokemonType => {
  let type = ownMoveType(mon, move, catalog) ?? move.type;
  const held = mon.heldItemId ? catalog.items.get(mon.heldItemId) : undefined;
  if (move.effect.kind === 'weather_ball') {
    const covered = held?.holdEffect === 'utility_umbrella';
    const now = mon.abilityId === ('mega_sol' as never) ? 'sun' : battleWeatherFor(weather);
    type = covered && /sun|rain/.test(now) ? type : weatherBallType(now);
  } else if (move.effect.kind === 'revelation_dance') type = catalog.species.get(mon.speciesId)?.types[0] ?? type;
  else if (move.effect.kind === 'natural_gift') type = (held?.naturalGift?.type as PokemonType | undefined) ?? type;
  else if (move.effect.kind === 'terrain_pulse') type = weather === 'rain_thunderstorm' ? 'electric' : /^fog_(horizontal|diagonal)$/.test(weather) ? 'fairy' : type;
  return abilityMoveType(String(mon.abilityId), move, type) ?? type;
};
