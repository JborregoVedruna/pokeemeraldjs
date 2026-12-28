import { join } from 'node:path';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { helpData } from '../lib/help';
import { writeJson } from '../lib/io';
import { mapFolders } from './kanto';

/** La ayuda que se abre con L o R (help_system.c de pokefirered) -> help.json: sus temas, sus preguntas y en qué sitio sale cada una. */
export const helpExtractor: Extractor = {
  name: 'help',
  games: ['firered'],
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const { original } = ctx;
    if (!original) return { name: 'help', outputs: [], count: 0, warnings: ['Falta el decompilado de Rojo Fuego (POKEFIRERED_PATH)'] };
    const folders = mapFolders(ctx.source.root);
    const unknown = new Set<string>();
    // De los mapas de Kanto, unos pocos llevan _FRLG en su constante.
    const data = helpData(original, (constant) => {
      const folder = folders.get(`${constant}_FRLG`) ?? folders.get(constant);
      if (!folder) unknown.add(constant);
      return folder ?? constant;
    });
    const out = join(ctx.dataDir, 'help.json');
    writeJson(out, data);
    return { name: 'help', outputs: [out], count: Object.keys(data.places).length, warnings: [...unknown].map((constant) => `Mapa desconocido en la ayuda: ${constant}`) };
  },
};
