import { SpeciesId } from '../../domain/pokemon/Species';
import type { IDataRepositoryPort } from '../ports/driven/IDataRepositoryPort';

/**
 * Especies tal como se apuntan en la Pokédex: una forma alternativa (Rattata de Alola, Deoxys
 * Ataque, una Mega…) cuenta como su especie base, igual que en el original.
 */
export const pokedexIds = async (data: IDataRepositoryPort, ids: readonly string[]): Promise<string[]> =>
  Promise.all(ids.map(async (id) => ((await data.getSpecies(SpeciesId(id)).catch(() => null))?.baseSpecies as string | undefined) ?? id));

/** La especie con la que se apunta en la Pokédex: la base, si es una forma. */
export const pokedexId = async (data: IDataRepositoryPort, id: string): Promise<string> => (await pokedexIds(data, [id]))[0] ?? id;
