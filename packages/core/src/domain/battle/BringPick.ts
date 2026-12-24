import { feature, type FeatureConfig } from '../config/Features';
import type { PokemonData } from '../pokemon/PokemonInstance';
import type { Species } from '../pokemon/Species';

/**
 * Elegir equipo antes de combatir (bringxpicky, bxpy.c): se enseñan los dos equipos, el jugador elige con cuántos de los suyos
 * lucha y en qué orden, y los demás entrenadores eligen a los suyos por lo bien que les va contra lo que han visto.
 */
export interface BringPickRequest {
  readonly double: boolean;
  /** Cuántos se llevan y con cuántos se lucha. */
  readonly bring: number;
  readonly pick: number;
  readonly trainer: string;
  readonly defeat: readonly string[] | null;
  readonly trainerB?: string;
  readonly defeatB?: readonly string[] | null;
  readonly partner?: string;
}

/** Lo que se ve de los rivales en la pantalla y en su hoja de equipo (BXPY_OPEN_TEAM_SHEET_* y BXPY_TEAM_PREVIEW_*). */
export interface TeamSheet {
  readonly open: boolean;
  readonly ability: boolean;
  readonly item: 'hidden' | 'held' | 'full';
  readonly nature: boolean;
  readonly evs: boolean;
  readonly ivs: boolean;
  readonly tera: boolean;
  readonly moves: boolean;
  readonly species: 'hidden' | 'base' | 'full';
  readonly gender: boolean;
  readonly level: boolean;
}

type Config = { readonly features?: FeatureConfig };

/** Qué se ve del equipo del rival antes de elegir (`bringPick.teamSheet` y lo que muestra cada ajuste). */
export const teamSheet = (config: Config): TeamSheet => ({
  open: feature(config, 'bringPick.teamSheet'),
  ability: feature(config, 'bringPick.showAbility'),
  item: feature(config, 'bringPick.showItem'),
  nature: feature(config, 'bringPick.showNature'),
  evs: feature(config, 'bringPick.showEvs'),
  ivs: feature(config, 'bringPick.showIvs'),
  tera: feature(config, 'bringPick.showTera'),
  moves: feature(config, 'bringPick.showMoves'),
  species: feature(config, 'bringPick.showSpecies'),
  gender: feature(config, 'bringPick.showGender'),
  level: feature(config, 'bringPick.showLevel'),
});

/** BXPY_TransformSpeciesId: la especie que se enseña (la forma normal, la suya o ninguna). */
export const shownSpecies = (sheet: TeamSheet, id: string, species: ReadonlyMap<string, Species>): string | null =>
  (sheet.species === 'hidden' ? null : sheet.species === 'base' ? String(species.get(id)?.baseSpecies ?? id) : id);

/** Si se ven sus estadísticas: con el nivel, la naturaleza, los IV o los EV tapados se podrían adivinar (BXPY_SummaryScreen_ShouldHideStats). */
export const statsShown = (sheet: TeamSheet): boolean => sheet.level && sheet.ivs && sheet.evs && sheet.nature;

/** Lo que enseña la pantalla de elegir. En la segunda página, el compañero y el segundo rival. */
export interface BringPickView {
  readonly bring: number;
  readonly pick: number;
  readonly player: readonly PokemonData[];
  readonly partner: readonly PokemonData[] | null;
  readonly opponents: readonly { readonly name: string; readonly party: readonly PokemonData[] }[];
  readonly sheet: TeamSheet;
}

/** ¿Se puede llevar al combate? Ni huevos ni debilitados. */
export const canBring = (mon: PokemonData): boolean => !mon.isEgg && mon.currentHp > 0;

export type BringPickError =
  | { readonly key: 'too_many' | 'not_enough'; readonly count: number }
  | { readonly key: 'same_species' | 'same_item' | 'banned'; readonly names: readonly string[] };

/** Los que salen más de una vez, sin repetirlos. */
const repeated = (list: readonly string[]): string[] => [...new Set(list.filter((x, i) => list.indexOf(x) !== i))];

/** BXPY_Script_CheckErrors: todo lo que impide combatir con este equipo, en orden. */
export const bringPickErrors = (
  config: Config, party: readonly PokemonData[], request: Pick<BringPickRequest, 'bring' | 'partner'>,
  catalog: { readonly species: ReadonlyMap<string, Species>; readonly items: ReadonlyMap<string, { readonly name: string }> },
): BringPickError[] => {
  const able = party.filter(canBring);
  const own = party.filter((m) => !m.isEgg);
  const most = request.partner && feature(config, 'battle.halfTeams') ? Math.floor(request.bring / 2) : request.bring;
  const speciesName = (id: string): string => catalog.species.get(id)?.name ?? id;
  const errors: BringPickError[] = [];
  if (able.length > most) errors.push({ key: 'too_many', count: most });
  if (feature(config, 'bringPick.minimumMons') && able.length < most) errors.push({ key: 'not_enough', count: request.bring });
  const species = feature(config, 'bringPick.speciesClause') ? repeated(own.map((m) => String(m.speciesId))) : [];
  if (species.length > 0) errors.push({ key: 'same_species', names: species.map(speciesName) });
  const items = feature(config, 'bringPick.itemClause') ? repeated(party.flatMap((m) => (m.heldItemId ? [String(m.heldItemId)] : []))) : [];
  if (items.length > 0) errors.push({ key: 'same_item', names: items.map((id) => catalog.items.get(id)?.name ?? id) });
  const banned = feature(config, 'bringPick.specialClause') ? [...new Set(own.map((m) => String(m.speciesId)).filter((id) => catalog.species.get(id)?.frontierBanned))] : [];
  if (banned.length > 0) errors.push({ key: 'banned', names: banned.map(speciesName) });
  return errors;
};

/** BXPY_FormatProblemListList: «A,\lB & C». */
export const problemList = (names: readonly string[]): string =>
  names.reduce((text, name, i) => (i === 0 ? name : `${text}${i === names.length - 1 ? ' & ' : ',\\l'}${name}`), '');

/** ¿Se cura al equipo antes del combate? */
export const healsBefore = (config: Config): boolean => ['before', 'always'].includes(feature(config, 'bringPick.heal'));
/** ¿Se cura al equipo después del combate? */
export const healsAfter = (config: Config): boolean => ['after', 'always'].includes(feature(config, 'bringPick.heal'));

/** Cómo le va a un Pokémon contra un rival, para decidir a quién se lleva (BXPY_ScorePartyMons). */
export interface Matchup {
  readonly wins: boolean;
  readonly resists: boolean;
  readonly hitsHard: boolean;
  readonly faster: boolean;
}

/**
 * Los puntos que vale un enfrentamiento para el rival al elegir a quién lleva: por ganarlo, por aguantarlo… según los ajustes
 * `bringPick.*Points`.
 */
export const matchupPoints = (config: Config, m: Matchup): number =>
  (m.wins ? feature(config, 'bringPick.winPoints') : 0) + (m.resists ? feature(config, 'bringPick.defensePoints') : 0)
  + (m.hitsHard ? feature(config, 'bringPick.offensePoints') : 0) + (m.faster ? feature(config, 'bringPick.speedPoints') : 0);
