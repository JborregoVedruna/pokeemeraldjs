import { join } from 'node:path';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { writeJson } from '../lib/io';

const SCRIPT = 'data/scripts/new_game.inc';

/**
 * Flags que el juego activa al empezar partida (EventScript_ResetAllMapFlags):
 * ocultan a los personajes que aún no deben aparecer en la historia.
 */
export const newGameExtractor: Extractor = {
  name: 'newGame',
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const text = ctx.source.read(SCRIPT);
    const LABEL = ctx.source.version === 'firered' ? 'EventScript_ResetAllMapFlagsFrlg::' : 'EventScript_ResetAllMapFlags::';
    const start = text.indexOf(LABEL);
    if (start < 0) throw new Error(`No se encontró ${LABEL} en ${SCRIPT}`);
    const end = text.indexOf('\n\tend', start);
    const block = text.slice(start, end < 0 ? undefined : end);
    const flags = [...block.matchAll(/^\s*setflag\s+(FLAG_\w+)/gm)].map((m) => m[1] ?? '').filter(Boolean);
    const out = join(ctx.dataDir, 'new_game.json');
    writeJson(out, { flags });
    return { name: 'newGame', outputs: [out], count: flags.length, warnings: [] };
  },
};
