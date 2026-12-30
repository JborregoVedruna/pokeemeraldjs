import type { SafariRules } from '@pokejs/core';
import { designatedEntries, parseFields } from './c/structs';

/**
 * Las zonas Safari (sSafariZones, src/data/safaris.h), en el orden de su enum.
 * @param events El número de cada una (SAFARI_EVENT_*).
 * @param folders El mapa de cada constante.
 */
export const safariZones = (code: string, events: ReadonlyMap<string, number>, folders: { get(constant: string): string | undefined }): SafariRules[] =>
  designatedEntries(code.slice(code.indexOf('{') + 1), 'SAFARI_EVENT_\\w+').flatMap(({ key, body }) => {
    const fields = parseFields(body);
    const n = (field: string): number => Number(fields.get(field) ?? 0);
    const yes = (field: string): boolean => /^(TRUE|1)$/.test((fields.get(field) ?? '').trim());
    const map = folders.get(/MAP_NUM\((MAP_\w+)\)/.exec(body)?.[1] ?? '');
    // SAFARI_EVENT_NONE va vacía.
    if (!map) return [];
    const actions = (fields.get('actions') ?? '').trim();
    return [{
      number: events.get(key) ?? 0, balls: n('startingBalls'), steps: n('startingSteps'), catchMultiplier: n('catchMultiplier'),
      ...(actions === 'SAFARI_ACTIONS_FRLG' ? { baitAndRocks: true } : actions === 'SAFARI_ACTIONS_RSE' ? {} : { ownTeam: true }),
      ...(yes('noEscape') ? { noEscape: true } : {}), ...(yes('exitWarpOnWhiteout') ? { leavesOnWhiteout: true } : {}),
      exit: { map, warp: Number(/\.warpId\s*=\s*(\d+)/.exec(body)?.[1] ?? 0) },
    }];
  });
