import { FONT, MENU_DEPTH, background, cursor, destroyAll, frame, lightText, text, type MenuContext } from './ui';
import { getOptions, setOptions, type GameOptions } from './settings';

/**
 * OPCIONES (option_menu.c): velocidad del texto, música y efectos. Izquierda/derecha
 * cambian el valor; A en SALIR o B guardan y salen.
 */
export const runOptions = async (ctx: MenuContext): Promise<void> => {
  const { scene } = ctx;
  const options: GameOptions = { ...getOptions() };
  const rows = [
    { label: 'VEL. TEXTO', values: ['LENTA', 'MEDIA', 'RÁPIDA'], get: () => options.textSpeed, set: (v: number) => (options.textSpeed = v as 0 | 1 | 2) },
    { label: 'MÚSICA', values: ['SÍ', 'NO'], get: () => (options.music ? 0 : 1), set: (v: number) => (options.music = v === 0) },
    { label: 'EFECTOS', values: ['SÍ', 'NO'], get: () => (options.sounds ? 0 : 1), set: (v: number) => (options.sounds = v === 0) },
  ];
  const o: { destroy(): void }[] = [background(scene, 0x5870a8, 0x6880b8), lightText(scene, 8, 6, 'OPCIONES'), frame(scene, 4, 22, 232, 112)];
  const values = rows.map((_, i) => text(scene, 120, 32 + i * 18, '', FONT, MENU_DEPTH + 2));
  rows.forEach((r, i) => o.push(text(scene, 20, 32 + i * 18, r.label, FONT, MENU_DEPTH + 2)));
  o.push(text(scene, 20, 32 + rows.length * 18, 'SALIR', FONT, MENU_DEPTH + 2), ...values);
  const arrow = cursor(scene);
  o.push(arrow);
  let index = 0;
  const render = (): void => {
    rows.forEach((r, i) => values[i]?.setText(r.values.map((v, k) => (k === r.get() ? `[${v}]` : ` ${v} `)).join('')));
    arrow.setPosition(10, 32 + index * 18);
  };
  render();
  try {
    for (;;) {
      const b = await ctx.input.next();
      if (b === 'b' || (b === 'a' && index === rows.length)) break;
      if (b === 'up') index = (index + rows.length) % (rows.length + 1);
      else if (b === 'down') index = (index + 1) % (rows.length + 1);
      else if ((b === 'left' || b === 'right') && index < rows.length) {
        const r = rows[index];
        if (r) r.set((r.get() + (b === 'left' ? r.values.length - 1 : 1)) % r.values.length);
      } else continue;
      ctx.sound('select');
      render();
    }
  } finally {
    setOptions(options);
    destroyAll(o);
  }
};

