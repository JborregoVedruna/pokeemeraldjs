/** Descomprime lo que el pipeline guarda con `deflateSync`. */
export const inflate = async (data: ArrayBuffer): Promise<Uint8Array> => {
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
};
