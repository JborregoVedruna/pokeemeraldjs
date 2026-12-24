import { join } from 'node:path';
import { readText } from './io';

/** pokefirered, el decompilado del juego original: de él sale lo que expansion no conserva de Rojo Fuego. Solo se lee. */
export class OriginalSource {
  constructor(readonly root: string) {}

  /** La ruta de un fichero suyo. */
  path(relative: string): string {
    return join(this.root, relative);
  }

  /** Lee un fichero de texto, con los saltos de línea de Unix. */
  read(relative: string): string {
    return readText(this.root, relative).replace(/\r/g, '');
  }
}
