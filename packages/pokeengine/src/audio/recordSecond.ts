import { VOICE } from '@pokejs/core';

/** Lo que se graba, en milisegundos: un poco más de un segundo, porque el principio se pierde mientras arranca. */
const RECORD_MS = 1150;

/** Deja unas muestras en las que tiene la voz de un segundo: cada una es la media de las que caen en su trozo. */
export const lowerRate = (samples: Float32Array, rate: number): Float32Array => {
  const step = rate / VOICE.rate;
  return Float32Array.from({ length: VOICE.samples }, (_, i) => {
    const part = samples.subarray(Math.floor(i * step), Math.max(Math.floor(i * step) + 1, Math.floor((i + 1) * step)));
    return part.length > 0 ? part.reduce((sum, x) => sum + x, 0) / part.length : 0;
  });
};

/** Graba un segundo de lo que llega por el micrófono. */
export const recordSecond = async (stream: MediaStream, context: BaseAudioContext): Promise<Float32Array> => {
  const recorder = new MediaRecorder(stream);
  const pieces: Blob[] = [];
  const done = new Promise<void>((resolve, reject) => {
    recorder.ondataavailable = ({ data }) => pieces.push(data);
    recorder.onstop = () => resolve();
    recorder.onerror = () => reject(new Error('No se pudo grabar'));
  });
  recorder.start();
  setTimeout(() => { if (recorder.state !== 'inactive') recorder.stop(); }, RECORD_MS);
  await done;
  // El navegador lo da comprimido, cada uno a su manera: se descomprime y se queda con pocas muestras.
  const sound = await context.decodeAudioData(await new Blob(pieces, { type: recorder.mimeType }).arrayBuffer());
  return lowerRate(sound.getChannelData(0), sound.sampleRate);
};
