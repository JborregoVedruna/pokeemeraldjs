import { SpeciesId } from '../../domain/pokemon/Species';
import { EMPTY_WARDROBE, MON_SPOT, backdropsLeft, giftsFull, hasRoomFor, withAccessory, withBackdrop, type FashionPhoto, type WardrobeData, type WardrobeState } from '../../domain/fashion/Wardrobe';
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
    private readonly words: {
      /** Pide una palabra del chat fácil con ese título, o `null` si se sale. */
      ask(title: string): Promise<number | null>;
      text(word: number): Promise<string>;
    },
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
  async run(name: string, [a = 0, b = 0]: readonly number[], silent = false): Promise<WardrobeOutcome | null> {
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
      // Vestir al del hueco `a` (con `b`, se explica): si se ha guardado la foto. Verla, y si hay alguna en ese marco.
      case 'dress': return flag(!silent && (await this.dress(a, b !== 0)));
      case 'has_photo': return flag(this.state.photos?.[a] !== undefined);
      case 'show_photo': {
        const photo = this.state.photos?.[a];
        if (!photo || silent) return flag(!photo);
        await this.presenter.showFashionPhoto?.(photo, { picture: await this.picture(photo.mon), title: photo.word === undefined ? '' : await this.words.text(photo.word) });
        return flag(false);
      }
      // El título de la foto del jugador: se escribe una palabra, que queda también en el hueco `a`.
      case 'title': {
        const word = silent ? null : await this.words.ask(text('wardrobe.ask_title'));
        const photo = this.state.photos?.[0];
        if (word === null || !photo) return flag(false);
        this.state = { ...this.state, photos: { ...this.state.photos, 0: { ...photo, word } } };
        return { value: 1, strVars: { [a]: await this.words.text(word) } };
      }
      default: return null;
    }
  }

  /** Viste a un Pokémon del equipo y guarda la foto en el marco del jugador (Task_DressUp). */
  private async dress(slot: number, tutorial: boolean): Promise<boolean> {
    const mon = this.session.requirePlayer().data.party[slot];
    if (!mon || !this.presenter.openDressUp) return false;
    const { accessories, backdrops } = this.state;
    const species = await this.repository.getSpecies(mon.speciesId);
    const who = { speciesId: String(mon.speciesId), name: mon.nickname ?? species.name, ...(mon.shiny ? { shiny: true as const } : {}) };
    const photo = await this.presenter.openDressUp({
      picture: await this.picture(who), tutorial, start: { mon: who, at: MON_SPOT, backdrop: backdrops[0] ?? 0, items: [] },
      accessories: Object.entries(accessories).filter(([, count]) => count > 0).map(([id, count]) => ({ id: Number(id), count })), backdrops,
    });
    if (photo) this.state = { ...this.state, photos: { ...this.state.photos, 0: photo } };
    return photo !== null;
  }

  /** El retrato de una especie. */
  private async picture({ speciesId, shiny }: FashionPhoto['mon']): Promise<string> {
    const { sprites } = await this.repository.getSpecies(SpeciesId(speciesId));
    return shiny ? sprites.frontShiny : sprites.front;
  }
}
