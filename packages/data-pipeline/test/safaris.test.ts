import { describe, expect, it } from 'vitest';
import { safariZones } from '../src/lib/safaris';

/** Las zonas Safari de src/data/safaris.h, de un fichero en miniatura. */
const zone = (name: string, rest: string, map: string): string => `    [${name}] = {\n        .startingBalls = 30,\n        .startingSteps = 500,\n        .catchMultiplier = 150,\n        ${rest}\n        .exitWarp = {\n            .mapGroup = MAP_GROUP(${map}),\n            .mapNum = MAP_NUM(${map}),\n            .warpId = 2\n        }\n    },\n`;

describe('las zonas Safari', () => {
  it('salen todas con sus reglas y su salida; las vacías o sin mapa, no', () => {
    const code = `static const struct SafariData sSafariZones[SAFARI_EVENT_COUNT] = {\n    [SAFARI_EVENT_NONE] = {0},\n${zone('SAFARI_EVENT_A', '.actions = SAFARI_ACTIONS_RSE,', 'MAP_A')}${zone('SAFARI_EVENT_B', '.actions = SAFARI_ACTIONS_FRLG,\n        .noEscape = TRUE,', 'MAP_B')}${zone('SAFARI_EVENT_C', '.actions = SAFARI_ACTIONS_OWN,\n        .exitWarpOnWhiteout = TRUE,', 'MAP_A')}${zone('SAFARI_EVENT_D', '', 'MAP_NADA')}};`;
    const same = { balls: 30, steps: 500, catchMultiplier: 150 };
    expect(safariZones(code, new Map([['SAFARI_EVENT_A', 1], ['SAFARI_EVENT_B', 2]]), new Map([['MAP_A', 'A'], ['MAP_B', 'B']]))).toEqual([
      { number: 1, ...same, exit: { map: 'A', warp: 2 } },
      { number: 2, ...same, baitAndRocks: true, noEscape: true, exit: { map: 'B', warp: 2 } },
      { number: 0, ...same, ownTeam: true, leavesOnWhiteout: true, exit: { map: 'A', warp: 2 } },
    ]);
  });
});
