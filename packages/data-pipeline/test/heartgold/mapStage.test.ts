import { afterAll, describe, expect, it } from 'vitest';
import { unpackLz } from '../../src/heartgold/lz';
import { effectNumber, isStageMap, mapStageFiles, readMapStage, spotNumber } from '../../src/heartgold/mapStage';
import { encodeRgba, decodeOwnRgba } from '../../src/lib/png';
import { cleanUp, dictionaryOf, displayList, modelBlock, nitroOf, rgb, sourceOf, u16, u32, vertex } from './nitro';

afterAll(cleanUp);

describe('LZ de DS', () => {
  it('la clase 0x10 copia de lo ya escrito, aunque se pise', () => {
    // Una «a» suelta y una copia de cuatro, un byte más atrás; luego, una «b».
    expect(unpackLz(Buffer.from([0x10, 6, 0, 0, 0x40, 0x61, 0x10, 0x00, 0x62])).toString()).toBe('aaaaab');
  });

  it('la 0x11 tiene copias cortas, medianas y largas', () => {
    const letters = (...copy: number[]): number => unpackLz(Buffer.from([0x11, 0xff, 0xff, 0, 0x40, 0x61, ...copy, 0])).indexOf(0);
    expect([letters(0x30, 0x00), letters(0x00, 0x10, 0x00), letters(0x10, 0x00, 0x10, 0x00)]).toEqual([1 + 4, 1 + 0x12, 1 + 0x112]);
  });

  it('lo que no va comprimido se queda como estaba', () => {
    const plain = Buffer.from('BMD0');
    expect(unpackLz(plain)).toBe(plain);
  });
});

/** Los ficheros de la carpeta que son modelos. */
const MODELS = [0, 3, 6, 10, 18, 25, 28, 32, 34, 38, 55, 65];
/** La carpeta de los dibujos, con el mismo modelo en todos; las hojas, con una casilla que lleva un punto en la esquina. */
const legend = (): ReturnType<typeof sourceOf> => {
  const model = nitroOf('BMD0', modelBlock('m', { shapes: [displayList([0x40, u32(0)], vertex(0, 0, 0), vertex(1, 0, 0), vertex(0, 1, 0))], sbc: [4, 0, 5, 0, 1] }));
  const name = (id: number, kind: string): string => `files/demo/legend/legend_${String(id).padStart(8, '0')}.${kind}`;
  // Todas las animaciones son una de colores, que no cambia nada.
  const head = dictionaryOf([['a', u32(0)]]);
  const still = nitroOf('BMA0', Buffer.concat([Buffer.from('MAT0'), u32(0), dictionaryOf([['a', u32(8 + head.length)]]), Buffer.from('M\0AM', 'latin1'), u16(1, 0), dictionaryOf([['otro', u32(0, 0, 0, 0, 0x20000000)]])]));
  const tiles = Buffer.concat([Buffer.alloc(0x30), Buffer.alloc(32), Buffer.from([0x01]), Buffer.alloc(31)]);
  // La primera casilla, del derecho; la segunda, de lado; la tercera, boca abajo.
  const screen = Buffer.concat([Buffer.alloc(0x24), u16(1, 1 | 0x400, 1 | 0x800), Buffer.alloc(32 * 32 * 2 - 6)]);
  return sourceOf(Object.fromEntries([
    ...Array.from({ length: 75 }, (_, id) => id).filter((id) => id < 41 || id > 54).map((id) => (MODELS.includes(id) ? [name(id, 'NSBMD'), model] as const : [name(id, 'NSBMA'), still] as const)),
    [name(53, 'NCGR'), tiles], [name(54, 'NCLR'), Buffer.concat([Buffer.alloc(0x28), u16(0, rgb(31, 0, 0))])],
    ...Array.from({ length: 12 }, (_, i) => [name(41 + i, 'NSCR'), screen] as const),
  ]));
};

describe('lo que se ve encima del mapa', () => {
  const source = legend();
  const stage = readMapStage(source)!;
  const sceneOf = (name: string): string | undefined => stage.effects[effectNumber(name)]?.scene;

  it('cada efecto tiene su número, y con el que no hay se quitan todos', () => {
    expect(['bell_rise', 'eye', 'leaves', 'lighthouse'].map(sceneOf)).toEqual(['map_bell_rise', 'map_eye', 'map_leaves', 'map_lighthouse']);
    expect([sceneOf('none'), effectNumber('none')]).toEqual([undefined, 255]);
  });

  it('la campana sale y luego se queda flotando; al resonar, vuelve a flotar', () => {
    const next = (name: string): string | undefined => stage.effects[stage.effects[effectNumber(name)]!.next ?? -1]?.scene;
    expect([next('bell_rise'), next('bell_shimmer'), next('bell_idle')]).toEqual(['map_bell_idle', 'map_bell_idle', undefined]);
  });

  it('la luz del faro va sobre Ampharos, con sus golpes de luz', () => {
    expect(stage.effects[effectNumber('lighthouse')]).toMatchObject({ onObject: true, sounds: [0, 30, 50, 60, 70, 80].map((frame) => ({ id: 'seq_se_dp_fw411', frame })).concat({ id: 'seq_se_dp_f207', frame: 50 }) });
  });

  it('los encuadres de cada sitio y los de la llegada', () => {
    const spot = (...at: Parameters<typeof spotNumber>): number[] => Object.values(stage.spots[spotNumber(...at)]!);
    expect([spot('D17R0110', 'move', 1), spot('D17R0110', 'pan', 0), spot('D40R0107', 'move', 2), spot('D40R0107', 'pan', 1), spot('D40R0107', 'arrival', 1)])
      .toEqual([[96, 24, 0], [-96, 24, 200], [0, -82, 0], [0, -433, 200], [0, 0, 30]]);
    expect([isStageMap('D40R0107'), isStageMap('T20')]).toEqual([true, false]);
  });

  it('sin los dibujos, nada', () => {
    expect([readMapStage(sourceOf({})), mapStageFiles(sourceOf({}), encodeRgba)]).toEqual([undefined, []]);
  });

  it('los ficheros: una escena por efecto, y las hojas en una lámina de seis por dos', () => {
    const files = mapStageFiles(source, encodeRgba);
    expect(files.map((f) => f.path)).toEqual(stage.effects.flatMap((e) => [`films/${e.scene}.json`, `films/${e.scene}.png`]));
    const { width, height, rgba } = decodeOwnRgba(files.at(-1)!.data as Buffer);
    expect([width, height]).toEqual([1536, 512]);
    // El punto rojo de cada casilla: del derecho, de lado y boca abajo; el color 0 no se ve.
    const seen = [[0, 0], [15, 0], [16, 7], [1, 0], [256, 0], [0, 256]].map(([x, y]) => rgba[(y! * width + x!) * 4 + 3]);
    expect([seen, [...rgba.subarray(0, 4)]]).toEqual([[255, 255, 255, 0, 255, 255], [255, 0, 0, 255]]);
  });
});
