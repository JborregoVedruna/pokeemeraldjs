import type { GameConfig } from '../../domain/config/GameConfig';
import type { PokemonData } from '../../domain/pokemon/PokemonInstance';
import { photoMap, photoMode, swapPhotos, withoutPhoto, type Photo } from '../../domain/photos/Photos';
import { MapId } from '../../domain/world/WorldMap';
import { TilePosition } from '../../domain/world/TilePosition';
import { firstLiveMon } from '../../domain/world/Follower';
import { text as t } from '../../shared/Texts';
import type { IDataRepositoryPort } from '../ports/driven/IDataRepositoryPort';
import type { IRendererPort } from '../ports/driven/IRendererPort';
import type { GameSession } from '../session/GameSession';

/** Lo que tarda en irse a negro y en volver, en milisegundos. */
const FADE = 250;

/** Lo que las fotos necesitan del resto del juego. */
interface PhotoHost {
  config(): Promise<GameConfig>;
  now(): number;
  /** El dibujo de un Pokémon andando por el mapa. */
  graphicsOf(mon: PokemonData): Promise<string | null>;
  /** El nombre de una zona del mapa de la región. */
  sectionName(section: string): Promise<string>;
}

/** El fotógrafo y el álbum (field_take_photo.c, photo_album.c). Cada foto guarda la escena, y al mirarla se vuelve a montar en su mapa. */
export class PhotoService {
  constructor(private readonly session: GameSession, private readonly repository: IDataRepositoryPort, private readonly presenter: IRendererPort, private readonly host: PhotoHost) {}

  /** Las fotos del álbum. */
  get photos(): readonly Photo[] {
    return this.session.requirePlayer().data.photos ?? [];
  }

  /** ¿No cabe ninguna más? Sin álbum en el juego, tampoco. */
  async full(): Promise<boolean> {
    return this.photos.length >= ((await this.host.config()).photos?.max ?? 0);
  }

  /** FieldSystem_TakePhoto: con la pantalla en negro, se va al sitio de la foto, se posa, se dispara y se vuelve. */
  async take(index: number, silent = false): Promise<void> {
    const { photos: config } = await this.host.config();
    const spot = config?.spots[index];
    if (!config || !spot || (await this.full())) return;
    const player = this.session.requirePlayer();
    const { party, movementMode } = player.data;
    const map = await this.repository.getMap(MapId(spot.map)).catch(() => null);
    if (!map) return;
    // El equipo entero, o solo el primero que puede luchar si se posa con alguien.
    const lead = party[firstLiveMon(party)] ?? party[0];
    const posing = spot.subject ? party.filter((mon) => mon === lead) : party;
    const mons = await Promise.all(posing.map((mon) => (mon.isEgg ? null : this.host.graphicsOf(mon))));
    const photo: Photo = {
      ...spot, mode: photoMode(movementMode), mons, lead: lead ? await this.nameOf(lead) : '', place: await this.host.sectionName(map.data.regionMapSection ?? ''), at: this.host.now(),
    };
    this.session.player = player.with({ photos: [...this.photos, photo] });
    if (silent) return;
    await this.stage(photo);
    await this.presenter.showPhoto?.({ shutter: config.shutter });
    // De vuelta a donde se estaba, todavía en negro: lo destapa el guion.
    await this.presenter.showMap(this.session.effectiveMap(), this.session.requirePlayer());
  }

  /** FieldSystem_ViewSavedPhotos: el álbum y, desde él, cada foto en su sitio, hasta que se cierra. */
  async open(): Promise<void> {
    if (!this.presenter.openPhotoAlbum) return;
    await this.presenter.fadeOut(FADE);
    let [at, staged] = [0, false];
    for (;;) {
      const picked = await this.presenter.openPhotoAlbum({
        photos: () => this.photos.map((photo) => ({ icon: photo.icon, caption: this.caption(photo) })),
        swap: (a, b) => this.save(swapPhotos(this.photos, a, b)),
        remove: (i) => this.save(withoutPhoto(this.photos, i)),
      }, at);
      if (picked === null) break;
      staged = true;
      at = await this.look(picked);
    }
    // Si se ha ido a mirar alguna, hay que volver a poner el mapa de antes.
    if (staged) await this.presenter.showMap(this.session.effectiveMap(), this.session.requirePlayer());
    await this.presenter.fadeIn(FADE);
  }

  /** Mira una foto y, con las flechas, las de al lado. Devuelve en cuál se ha quedado. */
  private async look(from: number): Promise<number> {
    for (let at = from; ;) {
      const photo = this.photos[at];
      if (!photo) return 0;
      await this.stage(photo);
      const next = await this.presenter.showPhoto?.({ caption: this.caption(photo), many: this.photos.length > 1 }) ?? 0;
      if (next === 0) return at;
      // De la última se pasa a la primera, y al revés.
      at = (at + next + this.photos.length) % this.photos.length;
    }
  }

  /** Monta la escena de una foto. El jugador de la partida no se mueve: solo se dibuja allí. */
  private async stage(photo: Photo): Promise<void> {
    const map = photoMap(await this.repository.getMap(MapId(photo.map)), photo);
    const player = this.session.requirePlayer().moveTo(map.id, TilePosition.of(photo.x, photo.y), 'down').with({ movementMode: photo.mode });
    await this.presenter.showMap(map, player);
  }

  /** Lo que se lee de una foto: dónde, de quién y cuándo (formatPhotoFlavorText). */
  private caption(photo: Photo): string {
    const date = new Date(photo.at);
    /** Con dos cifras. */
    const two = (n: number): string => String(n).padStart(2, '0');
    return t(photo.mons.filter(Boolean).length > 1 ? 'photos.captionMany' : 'photos.caption', {
      PLAYER: this.session.requirePlayer().data.name, STR_VAR_1: photo.place, STR_VAR_2: photo.lead, STR_VAR_3: `${two(date.getMonth() + 1)}/${two(date.getDate())}/${date.getFullYear()}`,
    });
  }

  /** El mote de un Pokémon o, si no tiene, el nombre de su especie. */
  private async nameOf(mon: PokemonData): Promise<string> {
    return mon.nickname ?? (await this.repository.getSpecies(mon.speciesId))?.name ?? '';
  }

  /** Guarda cómo queda el álbum. */
  private save(photos: readonly Photo[]): void {
    this.session.player = this.session.requirePlayer().with({ photos });
  }
}
