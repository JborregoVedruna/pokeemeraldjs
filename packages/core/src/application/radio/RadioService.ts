import { todaysSwarm } from '../../domain/world/Swarms';
import type { GameConfig } from '../../domain/config/GameConfig';
import {
  addStatic, pickSome, programOnAir, radioConditionMet, radioDial, tunedStation,
  type RadioConfig, type RadioLine, type RadioMoment, type RadioPart, type RadioSignal,
} from '../../domain/radio/Radio';
import { text } from '../../shared/Texts';
import type { IAudioPort } from '../ports/driven/IAudioPort';
import type { IDataRepositoryPort } from '../ports/driven/IDataRepositoryPort';
import type { IRandomPort } from '../ports/driven/IRandomPort';
import type { GameSession } from '../session/GameSession';

/** Algo que se dice, ya escrito. `sets`: la bandera que se pone al oírlo. */
export interface RadioSpeech {
  readonly text: string;
  readonly sets?: string;
}

/** Un programa o unos anuncios, listos para oírse. */
export interface RadioSegment {
  readonly title: string;
  readonly host: string;
  readonly speech: readonly RadioSpeech[];
  /** La despedida, con la sintonía de fondo. */
  readonly closing: string | null;
  /** Desde qué frase se repite sin acabar nunca; `null` si se acaba. */
  readonly loop: number | null;
}

/** Lo que se coge en un punto del dial. */
export interface RadioTuning {
  readonly station: string;
  readonly signal: RadioSignal;
}

/** Lo que la radio necesita de quien la usa. */
export interface RadioEnvironment {
  readonly config: () => Promise<GameConfig>;
  readonly now: () => number;
  /** Vuelve a poner la música del mapa. */
  readonly restoreMusic: () => void;
}

/** Cuántas letras de cada 101 se pierden con poca señal. */
const STATIC_LEVEL = 70;

/** La radio: qué se coge, qué dicen y qué suena. Los programas los pone cada juego. */
export class RadioService {
  /** Dónde se dejó la aguja del dial. */
  position = 0;
  /** Lo último que se dijo en cada programa, para no repetirlo seguido. */
  private readonly told = new Map<RadioPart, RadioLine>();
  /** Toca anuncios en esa emisora. */
  private adsNext: string | null = null;

  constructor(private readonly session: GameSession, private readonly repository: IDataRepositoryPort, private readonly audio: IAudioPort, private readonly random: IRandomPort, private readonly env: RadioEnvironment) {}

  /** ¿Tiene el jugador una radio? */
  async available(): Promise<boolean> {
    return (await this.radio()) !== null;
  }

  /** Hasta dónde llega el dial. */
  async length(): Promise<number> {
    return (await this.radio())?.length ?? 0;
  }

  /** La radio del juego, si la hay y el jugador ya la tiene. */
  private async radio(): Promise<RadioConfig | null> {
    const { radio } = await this.env.config();
    return radio && this.session.requirePlayer().hasFlag(radio.flag) ? radio : null;
  }

  /** Dónde y cuándo se escucha, con el dial que toca. */
  private moment(radio: RadioConfig, station?: string): RadioMoment {
    const now = new Date(this.env.now());
    const player = this.session.requirePlayer();
    const here: RadioMoment = { player, map: String(player.mapId), day: now.getDay(), hour: now.getHours(), ...(station ? { station } : {}) };
    return { ...here, dial: radioDial(radio, here).id };
  }

  /** Lleva la aguja a un punto y dice qué se coge ahí. */
  async tune(position: number): Promise<RadioTuning | null> {
    const radio = await this.radio();
    this.position = position;
    this.adsNext = null;
    if (!radio) return null;
    const tuned = tunedStation(radio, radioDial(radio, this.moment(radio)).stations, position);
    return tuned && { station: tuned.id, signal: tuned.signal };
  }

  /** Entre emisoras no suena nada. */
  silence(): void {
    this.session.radioSong = null;
    this.audio.stopMusic(0);
  }

  /** Lo siguiente que echa una emisora, y pone su música. */
  async next(station: string): Promise<RadioSegment | null> {
    const radio = await this.radio();
    if (!radio) return null;
    const moment = this.moment(radio, station);
    // Tras un programa, un anuncio de los que valen aquí, con la música que hubiera.
    if (this.adsNext === station) {
      this.adsNext = null;
      const [ad] = pickSome(radio.ads.lines.filter((l) => radioConditionMet(radio, l.when, moment)), 1, this.random);
      if (ad) return { title: text(radio.ads.title), host: '', speech: [this.speech(ad)], closing: null, loop: null };
    }
    const program = radio.programs[programOnAir(radio, station, moment.hour) ?? ''];
    if (!program) return null;
    const music = program.music.find((m) => radioConditionMet(radio, m.when, moment))?.songs ?? [];
    this.play(music[this.random.nextInt(Math.max(1, music.length))]);
    // Cada parte, seguida de la anterior.
    const speech: RadioSpeech[] = [];
    let last = 0;
    for (const part of program.parts) {
      last = speech.length;
      speech.push(...(part.kind === 'say' ? this.say(radio, part, moment) : await this.sightings(radio, part, moment)));
    }
    if (program.ads) this.adsNext = station;
    return { title: text(program.title), host: program.host ? text(program.host) : '', speech, closing: program.closing ? text(program.closing) : null, loop: program.loopsLast ? last : null };
  }

  /** Un renglón oído con poca señal (`PrintRadioLine`). */
  noise(line: string): string {
    return addStatic(line, STATIC_LEVEL, this.random);
  }

  /** La sintonía de la despedida. */
  async jingle(): Promise<void> {
    this.play((await this.radio())?.jingle);
  }

  /** Se ha oído algo: queda apuntado si hace falta. */
  heard({ sets }: RadioSpeech): void {
    if (sets) this.session.player = this.session.requirePlayer().setFlag(sets);
  }

  /** Se guarda la radio: su música sigue sonando, y si no había ninguna vuelve la del mapa. */
  async close(): Promise<void> {
    this.adsNext = null;
    const { radioSong } = this.session;
    if (radioSong === null || radioSong === (await this.radio())?.jingle) this.env.restoreMusic();
  }

  /** Pone una canción de la radio en vez de la del mapa. */
  private play(song: string | undefined): void {
    if (!song || this.session.radioSong === song) return;
    this.session.radioSong = song;
    this.audio.playMusic(song);
  }

  /** Una cosa con sus huecos rellenos. */
  private speech({ text: key, sets, fill: slot }: RadioLine): RadioSpeech {
    const list = slot?.texts ?? [];
    const word = slot ? text(list[this.session.requirePlayer().getVar(slot.variable) % Math.max(1, list.length)] ?? '') : '';
    return { text: text(key, { STR_VAR_1: word }), ...(sets ? { sets } : {}) };
  }

  /** Lo que se dice en una parte. Si es una sola cosa, no la misma que la última vez. */
  private say(radio: RadioConfig, part: Extract<RadioPart, { kind: 'say' }>, moment: RadioMoment): RadioSpeech[] {
    const valid = part.lines.filter((l) => radioConditionMet(radio, l.when, moment));
    const fresh = part.count === 1 && valid.length > 1 ? valid.filter((l) => l !== this.told.get(part)) : valid;
    const picked = pickSome(fresh, part.count, this.random);
    if (picked[0]) this.told.set(part, picked[0]);
    return picked.map((l) => this.speech(l));
  }

  /** Dónde se han visto Pokémon (`RadioShow_PokemonTalk_*`): sitios distintos, y mejor los que faltan por capturar. */
  private async sightings(radio: RadioConfig, part: Extract<RadioPart, { kind: 'sightings' }>, moment: RadioMoment): Promise<RadioSpeech[]> {
    const { sections } = await this.repository.getRegionMap();
    const species = await this.repository.getAllSpecies();
    const caught = new Set<string>(moment.player.data.pokedex.caught.map(String));
    const [one, two] = part.phrases;
    // Las frases avanzan de 2, 4 o 6 en 6 desde un sitio al azar, y así no se repiten.
    const step = (this.random.nextInt(3) + 1) * 2;
    const start = [this.random.nextInt(one.length), this.random.nextInt(two.length)] as const;
    // Un mismo sitio puede tener varios mapas: se habla de él una vez.
    const places = new Map<string, readonly string[]>();
    const valid = part.places.filter((p) => p.species.length > 0 && radioConditionMet(radio, p.when, moment));
    for (const p of pickSome(valid, valid.length, this.random)) if (places.size < part.count && !places.has(p.section)) places.set(p.section, p.species);
    // La aparición masiva de hoy se cuenta la primera.
    const swarm = part.swarm ? todaysSwarm((await this.env.config()).swarms, moment.player) : null;
    const news = swarm && part.swarm ? [{ text: text(part.swarm, { STR_VAR_1: sections[swarm.section]?.name ?? '', STR_VAR_2: species.get(swarm.species as never)?.name.toUpperCase() ?? '' }) }] : [];
    return [...news, ...[...places].flatMap(([section, all], i) => {
      const missing = all.filter((id) => !caught.has(id));
      // Con uno solo por capturar, la mitad de las veces se habla de cualquiera.
      const pool = missing.length === 0 || (missing.length === 1 && this.random.nextInt(1000) < 500) ? all : missing;
      const name = species.get(pool[this.random.nextInt(pool.length)] as never)?.name.toUpperCase() ?? '';
      const phrase = (list: readonly string[], from: number): string => text(list[(from + i * step) % list.length] ?? '');
      return [
        { text: text(part.seen, { STR_VAR_1: sections[section]?.name ?? '', STR_VAR_2: name }) },
        { text: text(part.remark, { STR_VAR_2: name, [`STR_VAR_${part.slots[0]}`]: phrase(one, start[0]), [`STR_VAR_${part.slots[1]}`]: phrase(two, start[1]) }) },
      ];
    })];
  }
}
