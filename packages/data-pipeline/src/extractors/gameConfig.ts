import { join } from 'node:path';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { exportGameCornerAssets } from '../lib/gameCorner';
import { writeJson } from '../lib/io';
import { emeraldConfig } from './config/emerald';
import { fireRedConfig } from './config/firered';
import { configTools } from './config/tools';

/** Lo de cada juego que el motor necesita como datos -> data/game_config.json (lo común, en config/common.ts, y lo suyo en su fichero). */
export const gameConfigExtractor: Extractor = {
  name: 'gameConfig',
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const warnings: string[] = [];
    const tools = configTools(ctx, warnings);
    const config = ctx.source.version === 'firered' ? fireRedConfig(tools) : emeraldConfig(tools);
    if (config.gameCorner) exportGameCornerAssets(ctx.source, ctx.assetsDir, config.gameCorner, warnings);
    const out = join(ctx.dataDir, 'game_config.json');
    writeJson(out, config);
    return { name: 'gameConfig', outputs: [out], count: 1, warnings };
  },
};
