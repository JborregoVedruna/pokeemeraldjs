import {
  createDomainServices,
  type BattleCatalog,
  type CustomAi,
  type DomainServices,
  type IDataRepositoryPort,
  type IRandomPort,
  type Item,
} from '@pokejs/core';

/** Carga el catálogo (especies, movimientos, tipos y objetos) y crea los motores reales. */
export const loadDomainServices = async (
  data: IDataRepositoryPort,
  random: IRandomPort,
  /** Las IA propias del juego, por su nombre (`GameDefinition.battleAi`). */
  customAi?: Readonly<Record<string, CustomAi>>,
): Promise<{ services: DomainServices; catalog: BattleCatalog }> => {
  const [species, moves, typeChart] = await Promise.all([data.getAllSpecies(), data.getAllMoves(), data.getTypeChart()]);
  const items = await data.getAllItems().catch(() => new Map<string, Item>());
  const abilities = data.getAllAbilities ? await data.getAllAbilities().catch(() => undefined) : undefined;
  const config = await data.getGameConfig().catch(() => null);
  const features = config?.features;
  const catalog: BattleCatalog = { species, moves, items, typeChart, ...(abilities ? { abilities } : {}), ...(features ? { features } : {}), ...(customAi ? { customAi } : {}), ...(config?.battleEnvironments ? { environments: config.battleEnvironments } : {}) };
  return { services: createDomainServices(catalog, random), catalog };
};
