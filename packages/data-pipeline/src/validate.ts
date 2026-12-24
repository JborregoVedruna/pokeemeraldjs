import { INITIAL_SCOPE, OUT_ASSETS, OUT_DATA } from './config';
import { validateData } from './lib/validateData';

// Comprueba lo recién extraído (npm run validate).
const { errors, summary } = validateData(OUT_DATA, OUT_ASSETS, INITIAL_SCOPE.maps);
if (errors.length > 0) process.stderr.write([`${errors.length} errores:`, ...errors.map((e) => `  - ${e}`), ''].join('\n'));
else process.stdout.write(`OK: ${summary}.\n`);
process.exit(errors.length > 0 ? 1 : 0);
