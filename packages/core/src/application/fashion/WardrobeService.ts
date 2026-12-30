import { EMPTY_WARDROBE, backdropsLeft, giftsFull, hasRoomFor, withAccessory, withBackdrop, type WardrobeData, type WardrobeState } from '../../domain/fashion/Wardrobe';
import { text, textPages } from '../../shared/Texts';
import type { IAudioPort } from '../ports/driven/IAudioPort';
import type { IDataRepositoryPort } from '../ports/driven/IDataRepositoryPort';
import type { IRandomPort } from '../ports/driven/IRandomPort';
import type { IRendererPort } from '../ports/driven/IRendererPort';
import type { GameSession } from '../session/GameSession';

/** Lo que deja una orden de guion: el número para su variable y los textos de los huecos. */
export interface WardrobeOutcome {
  readonly value?: number;
  readonly strVars?: Readonly<Record<number, string>>;
}

/** Los accesorios y los fondos del jugador (fashion_case.c), en los juegos que los tienen. */
export class WardrobeService {
  constructor(
    private readonly session: GameSession,
    private readonly repository: IDataRepositoryPort,
    private readonly presenter: IRendererPort,
    private readonly audio: IAudioPort,
    private readonly random: IRandomPort,
  ) {}

  /** Los que hay en el juego, o `null` si no tiene. */
  async data(): Promise<WardrobeData | null> {
    return (await this.repository.getWardrobe?.().catch(() => null)) ?? null;
  }

  /** Los que tiene el jugador. */
  get state(): WardrobeState {
    return this.session.requirePlayer().data.wardrobe ?? EMPTY_WARDROBE;
  }

  /** Cambia los que tiene. */
  set state(wardrobe: WardrobeState) {
    this.session.player = this.session.requirePlayer().with({ wardrobe });
  }

  /** El Pokémon que sigue al jugador le da un accesorio, y se dice; si ya no le caben más, también (FOLLOW_MON_TASK_STATE_GIVE_ACCESSORY). */
  async receive(id: number): Promise<void> {
    const data = await this.data();
    if (!data) return;
    const fits = hasRoomFor(data, this.state, id, 1);
    if (fits) {
      this.state = withAccessory(data, this.state, id, 1);
      void this.audio.playFanfare(data.fanfare);
    }
    // Al recibirlo se dice solo el nombre; si no cabe, con su artículo.
    const vars = { STR_VAR_1: this.session.requirePlayer().data.name, STR_VAR_2: text(`wardrobe.${fits ? 'accessory' : 'article'}.${id}`) };
    await this.presenter.showMessage(textPages(fits ? 'wardrobe.received' : 'wardrobe.no_room', vars), { ask: 'none' });
    await this.presenter.closeMessage();
  }

  /** Hace una orden de guion (`wardrobe <orden> <variable> …`). `null` si no la conoce o el juego no tiene accesorios. */
  async run(name: string, [a = 0, b = 0]: readonly number[]): Promise<WardrobeOutcome | null> {
    const data = await this.data();
    if (!data) return null;
    const flag = (yes: boolean): WardrobeOutcome => ({ value: yes ? 1 : 0 });
    switch (name) {
      // Dar un accesorio (cuál y cuántos) o un fondo.
      case 'give': this.state = withAccessory(data, this.state, a, b); return {};
      case 'give_backdrop': this.state = withBackdrop(this.state, a); return {};
      // Si caben, y si ya tiene todos los que se regalan.
      case 'room': return flag(hasRoomFor(data, this.state, a, b));
      case 'gifts_full': return flag(giftsFull(data, this.state));
      case 'backdrops_full': return flag(backdropsLeft(data, this.state).length === 0);
      // Uno al azar: de los accesorios de regalo, cualquiera; de los fondos, uno que le falte.
      case 'random_gift': return { value: data.gifts[this.random.nextInt(data.gifts.length)] ?? 0 };
      case 'random_backdrop': {
        const left = backdropsLeft(data, this.state);
        return { value: left[this.random.nextInt(Math.max(1, left.length))] ?? 0 };
      }
      // Su nombre, en el hueco de texto `b`.
      case 'name': return { strVars: { [b]: text(`wardrobe.accessory.${a}`) } };
      case 'backdrop_name': return { strVars: { [b]: text(`wardrobe.backdrop.${a}`) } };
      default: return null;
    }
  }
}
