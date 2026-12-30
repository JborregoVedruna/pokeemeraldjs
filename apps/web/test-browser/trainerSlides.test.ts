import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DomainEvent, TrainerSlideData } from '@pokejs/pokeengine';
import { at, orders, type Order } from './play';
import type { Stage } from './stage';

let s: Stage;
afterEach(() => { s.destroy(); vi.restoreAllMocks(); });

/** Pone esas frases en el juego: Esmeralda no trae ninguna. */
const withLines = (data: TrainerSlideData): void => {
  const real = window.fetch.bind(window);
  vi.spyOn(window, 'fetch').mockImplementation((input, init) =>
    String(input).endsWith('trainer_slides-en.json') ? Promise.resolve(new Response(JSON.stringify(data))) : real(input, init));
};
/** Empieza ese combate y pulsa A hasta que se lee la frase; se para con quien habla en pantalla. */
const until = async (line: string, order: Order[]): Promise<void> => {
  // El principio del combate se ve mientras dura el guion: no se espera a que acabe.
  void orders(s, ...order).catch((e: unknown) => s.errors.push(String(e)));
  for (let i = 0; !s.texts().join(' ').includes(line); i++) {
    if (i > 600) throw new Error(`No se lee «${line}». En pantalla: ${s.texts().join(' / ')}`);
    await s.press('a');
    await s.run(10);
  }
};
/** Los dibujos de entrenadores que se ven en el combate, con su sitio. */
const pictures = (): { readonly key: string; readonly x: number }[] =>
  s.phaser.scene.getScene('BattleScene').children.list.flatMap((o) => {
    const image = o as unknown as { type: string; x: number; visible: boolean; texture: { key: string } };
    return image.type === 'Image' && image.visible && /trainer/i.test(image.texture.key) ? [{ key: image.texture.key, x: image.x }] : [];
  });

describe('los entrenadores hablan en mitad del combate', () => {
  it('el rival entra por la derecha, lo dice y se va', async () => {
    withLines({ TRAINER_CALVIN_1: { before_first_turn: 'Here I come!' } });
    s = await at('24-mega');
    const said: DomainEvent[] = [];
    s.app.events.subscribeAll((e) => { if (e.type === 'battle.trainer_slide') said.push(e); });
    await until('Here I', [['trainerbattle_no_intro', 'TRAINER_CALVIN_1', 'MeteorFalls_StevensCave_Text_StevenDefeat']]);
    expect(said).toMatchObject([{ at: { side: 'opponent', slot: 0 }, text: 'Here I come!' }]);
    expect(pictures().map((p) => p.x)).toEqual([208]);
    // Se lee, se va y el combate sigue: se puede elegir.
    await s.press('a');
    await s.run(120);
    expect(pictures()).toEqual([]);
    expect(s.errors).toEqual([]);
  }, 300_000);

  it('el compañero, por la izquierda y de espaldas', async () => {
    withLines({ PARTNER_STEVEN: { before_first_turn: 'Together!' } });
    s = await at('24-mega');
    await until('Together', [['setmultitrainerbattle', 'TRAINER_CALVIN_1', 'MeteorFalls_StevensCave_Text_StevenDefeat', 'TRAINER_RICK', 'MeteorFalls_StevensCave_Text_StevenDefeat', 'PARTNER_STEVEN'], ['multi_do_fixed', 'MULTI_BATTLE_2_VS_2']]);
    expect(pictures().map((p) => p.x)).toEqual([80]);
    expect(s.errors).toEqual([]);
  }, 300_000);
});
