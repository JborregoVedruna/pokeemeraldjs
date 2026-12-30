import { describe, expect, it } from 'vitest';
import {
  addStatic, EMPTY_GAME_CONFIG, pickSome, programOnAir, radioConditionMet, radioDaysPassed, radioDial, radioEffect, RadioService, registerTexts, tunedStation, withBroadcast,
  type EncounterTable, type GameSession, type IAudioPort, type IDataRepositoryPort, type PlayerState, type RadioConfig, type RadioMoment, type RadioWhen,
} from '../src';
import { makePlayer, makePokemon } from './helpers';

const RADIO: RadioConfig = {
  flag: 'RADIO', badges: ['B1', 'B2'], length: 10,
  dials: [{ id: 'cave', stations: [], when: { maps: ['Cave'] } }, { id: 'town', stations: ['music', 'talk', 'news', 'empty'] }],
  stations: { music: { programs: ['music'], at: 2 }, talk: { programs: ['talk', 'story'], at: 5 }, news: { programs: ['news'], at: 8 }, empty: { programs: [], at: 10 }, everywhere: { programs: ['news'] } },
  programs: {
    music: { title: 'r.music', host: 'r.dj', music: [{ songs: ['old'], when: { days: [0] } }, { songs: ['march'] }], parts: [{ kind: 'say', count: 1, lines: [{ text: 'r.hello' }] }, { kind: 'say', count: 1, lines: [{ text: 'r.a' }] }], loopsLast: true },
    talk: {
      title: 'r.talk', music: [{ songs: ['oak'] }], closing: 'r.bye', ads: true,
      parts: [{
        kind: 'sightings', count: 2, seen: 'r.seen', remark: 'r.remark', phrases: [['r.a', 'r.b', 'r.c'], ['r.b', 'r.c', 'r.a']], slots: [3, 5],
        places: [{ section: 'S1', species: ['pidgey', 'rattata'] }, { section: 'S1', species: ['pidgey'] }, { section: 'S2', species: ['rattata'] }, { section: 'S3', species: [] }, { section: 'S4', species: ['pidgey'], when: { flags: ['FAR'] } }],
      }],
    },
    story: { title: 'r.story', music: [{ songs: ['oak'] }], parts: [{ kind: 'say', count: 1, lines: [{ text: 'r.a' }, { text: 'r.b' }] }] },
    news: { title: 'r.news', music: [], parts: [{ kind: 'say', count: 3, lines: [{ text: 'r.word', sets: 'HEARD', fill: { variable: 'WORD', texts: ['r.a', 'r.b'] } }, { text: 'r.word', fill: { variable: 'WORD', texts: [] } }] }] },
  },
  ads: { title: 'r.ads', lines: [{ text: 'r.c', when: { stations: ['talk'], dials: ['town'] } }] },
  jingle: 'jingle', effects: { march: { rate: 'up', code: 1 } }, daily: [{ variable: 'WORD', count: 3 }],
};
registerTexts('en', Object.fromEntries([...['music', 'dj', 'hello', 'a', 'b', 'c', 'talk', 'bye', 'story', 'news', 'ads'].map((k) => [`r.${k}`, k.toUpperCase()]), ['r.seen', '{STR_VAR_2} at {STR_VAR_1}'], ['r.remark', '{STR_VAR_2} {STR_VAR_3} {STR_VAR_5}{STR_VAR_9}'], ['r.word', 'Say {STR_VAR_1}']]));

const player = (flags: string[] = ['RADIO'], patch: object = {}): PlayerState => makePlayer({ x: 1, y: 1 }, 'down', [makePokemon('snorlax', 5)], { flags }).with(patch);
/** Un azar que da estos números, en orden, y luego 0. */
const dice = (...rolls: number[]) => ({ next: () => 0, nextInt: (max: number) => Math.min(max - 1, rolls.shift() ?? 0) }) as never;
const momentOf = (p: PlayerState, extra: Partial<RadioMoment> = {}): RadioMoment => ({ player: p, map: 'Town', day: 1, hour: 0, ...extra });

describe('lo que se oye en la radio', () => {
  it('cada condición', () => {
    const p = player(['F', 'B1']).setVar('V', 3);
    const met = (when?: RadioWhen, extra: Partial<RadioMoment> = {}): boolean => radioConditionMet(RADIO, when, momentOf(p, extra));
    expect([met(), met({}), met({ flags: ['F'] }), met({ flags: ['G'] }), met({ unless: ['F'] }), met({ unless: ['G'] })]).toEqual([true, true, true, false, false, true]);
    expect([2, 3, 4].map((from) => met({ range: { variable: 'V', from, to: 3 } }))).toEqual([true, true, false]);
    expect([met({ range: { variable: 'V', from: 0, to: 2 } }), met({ badges: 1 }), met({ badges: 2 }), met({ item: 'card' }), met({ lacks: 'card' })]).toEqual([false, true, false, false, true]);
    const bag = p.inventory.add('items', 'card' as never);
    const withCard = momentOf(bag.ok ? p.withInventory(bag.value) : p);
    expect([radioConditionMet(RADIO, { item: 'card' }, withCard), radioConditionMet(RADIO, { lacks: 'card' }, withCard)]).toEqual([true, false]);
    expect([met({ days: [1] }), met({ days: [2] }), met({ maps: ['Town'] }), met({ maps: ['Cave'] })]).toEqual([true, false, true, false]);
    expect([met({ dials: ['town'] }), met({ dials: ['town'] }, { dial: 'town' }), met({ stations: ['talk'] }), met({ stations: ['talk'] }, { station: 'talk' })]).toEqual([false, true, false, true]);
  });

  it('el dial depende del sitio', () => {
    expect([radioDial(RADIO, momentOf(player())).id, radioDial(RADIO, momentOf(player(), { map: 'Cave' })).id]).toEqual(['town', 'cave']);
    expect(radioDial({ ...RADIO, dials: [] }, momentOf(player()))).toEqual({ id: '', stations: [] });
  });

  it('una emisora se coge limpia en su sitio, con ruido al lado y nada más lejos', () => {
    const at = (n: number, stations: readonly string[] = ['music', 'talk']) => tunedStation(RADIO, stations, n);
    expect([at(2), at(1), at(4), at(7)]).toEqual([{ id: 'music', signal: 'clear' }, { id: 'music', signal: 'weak' }, { id: 'talk', signal: 'weak' }, null]);
    // La que no tiene sitio se coge en todo el dial.
    expect(at(9, ['everywhere'])).toEqual({ id: 'everywhere', signal: 'clear' });
  });

  it('los programas de una emisora se turnan cada hora', () => {
    expect([0, 1, 2].map((h) => programOnAir(RADIO, 'talk', h))).toEqual(['talk', 'story', 'talk']);
    expect([programOnAir(RADIO, 'empty', 0), programOnAir(RADIO, 'ninguna', 0)]).toEqual([null, null]);
  });

  it('elige cosas distintas, hasta donde haya', () => {
    expect(pickSome(['a', 'b', 'c'], 2, dice(1, 1))).toEqual(['b', 'c']);
    expect(pickSome(['a'], 3, dice())).toEqual(['a']);
  });

  it('el ruido se come letras, pero no los espacios', () => {
    expect(addStatic('ab cd', 70, dice(69, 70, 0, 100))).toBe('.b .d');
  });

  it('cambia los salvajes con su música', () => {
    const slot = (speciesId: string) => ({ speciesId, minLevel: 2, maxLevel: 3, weight: 50 });
    const table = { method: 'land', rate: 20, slots: [slot('pidgey'), slot('rattata')], broadcasts: { hoenn: { 1: 'whismur' } } } as unknown as EncounterTable;
    expect(withBroadcast(table, 'hoenn').slots.map((s) => String(s.speciesId))).toEqual(['pidgey', 'whismur']);
    expect([withBroadcast(table, 'sinnoh'), withBroadcast(table, null)]).toEqual([table, table]);
    expect([radioEffect(RADIO, 'march')?.rate, radioEffect(RADIO, 'oak'), radioEffect(RADIO, null), radioEffect(undefined, 'march')]).toEqual(['up', null, null, null]);
  });

  it('cada día cambia la contraseña por otra', () => {
    const p = player().setVar('WORD', 2);
    expect([radioDaysPassed(p, RADIO, dice(1)).getVar('WORD'), radioDaysPassed(p, RADIO, dice(2)).getVar('WORD')]).toEqual([1, 0]);
  });
});

describe('RadioService', () => {
  /** Una radio de prueba con lo que ha sonado. `hour`: la hora que es, un lunes. */
  const radioOf = (p: PlayerState, { config = RADIO as RadioConfig | null, rolls = [] as number[], hour = 0, map = 'Town', day = 28, extra = {} as object } = {}) => {
    const played: string[] = [];
    const session = { player: p.with({ location: { ...p.data.location, mapId: map as never } }), radioSong: null, requirePlayer: () => session.player } as unknown as GameSession & { player: PlayerState };
    const repository = {
      getRegionMap: async () => ({ sections: { S1: { name: 'ROUTE 1' } } }), getAllSpecies: async () => new Map([['pidgey', { name: 'Pidgey' }], ['rattata', { name: 'Rattata' }]]),
    } as unknown as IDataRepositoryPort;
    const audio = { playMusic: (id: string) => void played.push(id), stopMusic: () => void played.push('-') } as unknown as IAudioPort;
    const service = new RadioService(session, repository, audio, dice(...rolls), {
      config: async () => ({ ...EMPTY_GAME_CONFIG, ...(config ? { radio: config } : {}), ...extra }), now: () => new Date(2026, 11, day, hour).getTime(), restoreMusic: () => void played.push('map'),
    });
    return { service, session, played };
  };

  it('sin radio no hace nada', async () => {
    for (const r of [radioOf(player([])), radioOf(player(), { config: null })]) {
      expect([await r.service.available(), await r.service.length(), await r.service.tune(3), await r.service.next('talk')]).toEqual([false, 0, null, null]);
      await r.service.jingle();
      expect(r.played).toEqual([]);
    }
  });

  it('sintoniza según el sitio y recuerda dónde se dejó la aguja', async () => {
    const r = radioOf(player());
    expect([await r.service.available(), await r.service.length(), await r.service.tune(3), r.service.position]).toEqual([true, 10, { station: 'music', signal: 'weak' }, 3]);
    expect([await r.service.tune(7), await radioOf(player(), { map: 'Cave' }).service.tune(2)]).toEqual([{ station: 'news', signal: 'weak' }, null]);
  });

  it('la música del día, que repite lo último que dice', async () => {
    const r = radioOf(player());
    expect(await r.service.next('music')).toEqual({ title: 'MUSIC', host: 'DJ', speech: [{ text: 'HELLO' }, { text: 'A' }], closing: null, loop: 1 });
    // La misma canción no vuelve a empezar.
    await r.service.next('music');
    expect([r.played, r.session.radioSong]).toEqual([['march'], 'march']);
    const sunday = radioOf(player(), { day: 27 });
    await sunday.service.next('music');
    expect(sunday.played).toEqual(['old']);
  });

  it('dice dónde hay Pokémon, un sitio una vez, y después un anuncio', async () => {
    const r = radioOf(player());
    const talk = await r.service.next('talk');
    expect(talk).toMatchObject({ title: 'TALK', host: '', closing: 'BYE', loop: null });
    expect(talk!.speech.map((s) => s.text)).toEqual(['PIDGEY at ROUTE 1', 'PIDGEY A B', 'RATTATA at ', 'RATTATA C A']);
    expect(await r.service.next('talk')).toEqual({ title: 'ADS', host: '', speech: [{ text: 'C' }], closing: null, loop: null });
    expect((await r.service.next('talk'))?.title).toBe('TALK');
    // Al mover la aguja, el anuncio se pierde.
    await r.service.tune(5);
    expect((await r.service.next('talk'))?.title).toBe('TALK');
  });

  it('la aparición masiva de hoy se cuenta la primera', async () => {
    const swarms = { flag: 'SWARMS', variable: 'PLACE', places: [{ mapId: 'R1', method: 'land' as const, section: 'S1', species: 'rattata' }] };
    const [talk] = RADIO.programs['talk']!.parts;
    const config = { ...RADIO, programs: { ...RADIO.programs, talk: { ...RADIO.programs['talk']!, parts: [{ ...talk!, swarm: 'r.seen' }] } } } as RadioConfig;
    const said = async (flags: string[]): Promise<string[]> => (await radioOf(player(flags), { config, extra: { swarms } }).service.next('talk'))!.speech.map((s) => s.text);
    expect((await said(['RADIO', 'SWARMS']))[0]).toBe('RATTATA at ROUTE 1');
    expect(await said(['RADIO', 'SWARMS'])).toHaveLength(5);
    // Sin haber empezado, lo de siempre.
    expect(await said(['RADIO'])).toHaveLength(4);
  });

  it('sin anuncios que valgan, sigue el programa', async () => {
    const r = radioOf(player(), { config: { ...RADIO, ads: { title: 'r.ads', lines: [] } } });
    await r.service.next('talk');
    expect((await r.service.next('talk'))?.title).toBe('TALK');
  });

  it('prefiere hablar de los que faltan', async () => {
    // Azar: la canción, el paso, las dos frases, el orden de los tres sitios y, en el primero, si se habla de cualquiera.
    const seen = async (caught: string[], roll: number): Promise<string> => {
      const r = radioOf(player(['RADIO'], { pokedex: { seen: [], caught } }), { rolls: [0, 0, 0, 0, 0, 0, 0, roll] });
      return (await r.service.next('talk'))!.speech[0]!.text;
    };
    expect([await seen(['pidgey'], 500), await seen(['pidgey'], 499), await seen(['pidgey', 'rattata'], 0)]).toEqual(['RATTATA at ROUTE 1', 'PIDGEY at ROUTE 1', 'PIDGEY at ROUTE 1']);
  });

  it('no repite seguido el mismo capítulo', async () => {
    const r = radioOf(player(), { hour: 1 });
    const heard = [await r.service.next('talk'), await r.service.next('talk'), await r.service.next('talk')].map((s) => s!.speech[0]!.text);
    expect(heard).toEqual(['A', 'B', 'A']);
  });

  it('la contraseña del día, y queda apuntado que se ha oído', async () => {
    const r = radioOf(player().setVar('WORD', 1));
    const { speech } = (await r.service.next('news'))!;
    expect(speech).toEqual([{ text: 'Say B', sets: 'HEARD' }, { text: 'Say ' }]);
    for (const s of speech) r.service.heard(s);
    expect(r.session.player.hasFlag('HEARD')).toBe(true);
    expect(await r.service.next('empty')).toBeNull();
  });

  it('se guarda con la música puesta; sin ella o con la sintonía, vuelve la del mapa', async () => {
    const r = radioOf(player());
    await r.service.next('music');
    await r.service.close();
    expect(r.played).toEqual(['march']);
    await r.service.jingle();
    await r.service.close();
    r.service.silence();
    await r.service.close();
    expect(r.played).toEqual(['march', 'jingle', 'map', '-', 'map']);
  });

  it('con poca señal se pierden letras', () => {
    expect(radioOf(player(), { rolls: [0, 80] }).service.noise('ab')).toBe('.b');
  });
});
