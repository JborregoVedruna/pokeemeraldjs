/** Deja pasar lo que esté esperando: los trabajos largos no se quedan con todo el proceso (las pruebas tienen que poder avisar). */
export const breathe = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));
