/**
 * Ficheros de partida en el navegador: descargar un JSON y elegir uno del disco.
 */

/** Descarga `data` como un fichero JSON. */
export const downloadJson = (fileName: string, data: unknown): void => {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

/**
 * Abre el selector de ficheros y devuelve el JSON elegido ya leído (`undefined` si se cancela;
 * si no es JSON, un objeto que el núcleo rechazará como partida no válida).
 */
export const pickJsonFile = (): Promise<unknown> =>
  new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.style.display = 'none';
    document.body.appendChild(input);
    let settled = false;
    const finish = (value: unknown): void => {
      if (settled) return;
      settled = true;
      input.remove();
      resolve(value);
    };
    input.addEventListener('change', () => {
      const file = input.files?.[0];
      if (!file) return finish(undefined);
      file.text().then(
        (raw) => {
          try {
            finish(JSON.parse(raw));
          } catch {
            finish({ invalid: true });
          }
        },
        () => finish(undefined),
      );
    });
    input.addEventListener('cancel', () => finish(undefined));
    input.click();
  });
