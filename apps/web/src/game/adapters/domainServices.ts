import {
  createDomainServices,
  type BattleCatalog,
  type DomainServices,
  type IDataRepositoryPort,
  type IRandomPort,
  type Item,
} from '@pokejs/core';

/** Carga el catálogo (especies, movimientos, tipos y objetos) y crea los motores reales. */
export const loadDomainServices = async (
  data: IDataRepositoryPort,
  random: IRandomPort,
): Promise<{ services: DomainServices; catalog: BattleCatalog }> => {
  const [species, moves, typeChart] = await Promise.all([data.getAllSpecies(), data.getAllMoves(), data.getTypeChart()]);
  const items = await data.getAllItems().catch(() => new Map<string, Item>());
  const catalog: BattleCatalog = { species, moves, items, typeChart };
  return { services: createDomainServices(catalog, random), catalog };
};
