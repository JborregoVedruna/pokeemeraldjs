/** Las estatuas del mapa: el dibujo de un personaje o de un Pokémon, en piedra. */
import type Phaser from 'phaser';

/** Lo que pesa cada color en la claridad (rojo, verde y azul), y entre qué grises se queda la piedra: ni negra ni blanca. */
const WEIGHTS = [0.3, 0.59, 0.11] as const;
const [DARK, LIGHT] = [56, 216] as const;
/** La piedra tira un poco a azul. */
const TINT = [0, 2, 10] as const;

/** Pasa a piedra unos puntos RGBA, sin tocar lo transparente. */
export const petrify = (rgba: Uint8ClampedArray): void => {
  for (let i = 0; i < rgba.length; i += 4) {
    if (!rgba[i + 3]) continue;
    // Su claridad, de 0 a 1, repartida entre los dos grises.
    const light = WEIGHTS.reduce((sum, weight, c) => sum + weight * (rgba[i + c] ?? 0), 0) / 255;
    const gray = DARK + light * (LIGHT - DARK);
    TINT.forEach((more, c) => { rgba[i + c] = Math.round(gray + more); });
  }
};

/** La misma hoja en piedra, con sus mismos cuadros; se hace la primera vez. Sin la hoja, su clave tal cual. */
export const stoneTexture = (scene: Phaser.Scene, key: string): string => {
  const stone = `${key}:stone`;
  if (scene.textures.exists(stone) || !scene.textures.exists(key)) return scene.textures.exists(stone) ? stone : key;
  const sheet = scene.textures.get(key);
  const image = sheet.getSourceImage() as HTMLImageElement;
  const canvas = scene.textures.createCanvas(stone, image.width, image.height);
  if (!canvas) return key;
  // Se copia, se pasa a piedra y se le ponen los cuadros de la original.
  canvas.context.drawImage(image, 0, 0);
  const pixels = canvas.context.getImageData(0, 0, image.width, image.height);
  petrify(pixels.data);
  canvas.context.putImageData(pixels, 0, 0);
  for (const name of sheet.getFrameNames()) {
    const { cutX, cutY, cutWidth, cutHeight } = sheet.get(name);
    canvas.add(name, 0, cutX, cutY, cutWidth, cutHeight);
  }
  canvas.refresh();
  return stone;
};
