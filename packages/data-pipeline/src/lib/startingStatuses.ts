import { openingStatusOf } from '@pokejs/core';

/** «Starting Status: Electric Terrain Temporary / Spikes Player L2» de trainers.party: lo que ya hay en el campo al empezar. Sin la línea, nada. */
export const startingStatusesOf = (line: string | undefined): { readonly startingStatuses?: readonly string[] } => {
  const statuses = (line ?? '').split('/').map(openingStatusOf).filter(Boolean);
  return statuses.length > 0 ? { startingStatuses: statuses } : {};
};
