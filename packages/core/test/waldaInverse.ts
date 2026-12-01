/** Frase de Walda válida para un ID (inversa de TryCalculateWallpaper), para pruebas. */
export const waldaPhraseFor = (letters: string, length: number, trainerId: number, bg = 0x1234, fg = 0x5678, icon = 3, pattern = 2, key = 0x5a): string => {
  const tid = trainerId & 0xffff;
  const f = new Uint8Array(9);
  f[0] = bg & 0xff; f[1] = bg >> 8; f[2] = fg & 0xff; f[3] = fg >> 8; f[4] = icon; f[5] = pattern;
  f[6] = f[0] ^ f[2] ^ f[4] ^ (tid >> 8);
  f[7] = f[1] ^ f[3] ^ f[5] ^ (tid & 0xff);
  f[8] = key;
  const mask = ((key >> 4) | ((key >> 4) << 4)) & 0xff;
  for (let i = 0; i < 8; i++) f[i] = (f[i] ?? 0) ^ mask;
  const rotateRight = (data: Uint8Array, size: number, n: number) => {
    for (let s = 0; s < n; s++) {
      let carry = data[size - 1]! & 1;
      for (let j = 0; j < size; j++) {
        const next = data[j]! & 1;
        data[j] = ((data[j]! >> 1) | (carry << 7)) & 0xff;
        carry = next;
      }
    }
  };
  rotateRight(f, 8, key & 0xf);
  rotateRight(f, 9, 21);
  const bit = (d: Uint8Array, b: number) => (d[b >> 3]! >> (7 - (b % 8))) & 1;
  const bits = (d: Uint8Array, o: number, n: number) => { let v = 0; for (let i = 0; i < n; i++) v = (v << 1) | bit(d, o + i); return v; };
  const ids: number[] = [];
  for (let i = 0; i < length - 1; i++) ids.push(bits(f, 5 * i, 5));
  ids.push((bits(f, 5 * (length - 1), 2) << 3) | bits(f, 0, 3));
  return ids.map((i) => letters[i]).join('');
};
