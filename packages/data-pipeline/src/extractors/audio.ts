import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SONG_EVENT, type AudioBank, type EnvelopeData, type SampleData, type SongData, type SongEvent, type VoiceData, type VoicegroupData } from '@pokejs/core';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { readBinary, writeBinary, writeJson } from '../lib/io';

const MIDI_DIR = 'sound/songs/midi';
const VOICEGROUP_DIR = 'sound/voicegroups';

/** Música y efectos que usa el motor fuera de los scripts (combate, menús, overworld). */
const ENGINE_SONGS = [
  'mus_vs_wild', 'se_ball_open', 'mus_victory_wild', 'mus_caught', 'mus_level_up', 'mus_heal', 'mus_obtain_item',
  'se_select', 'se_wall_hit', 'se_ledge', 'se_door', 'se_exit', 'se_effective', 'se_super_effective',
  'se_not_effective', 'se_faint', 'se_ball_throw', 'se_ball', 'se_flee', 'se_save', 'se_pin',
  // Movimientos de campo: Corte y Golpe Roca (fldeff_cut.c, fldeff_rocksmash.c).
  'se_m_cut', 'se_m_rock_throw',
  // Lo tocan specials en C (puertas del gimnasio de Petalburg).
  'se_unlock',
  // La captura: la bola que absorbe, el chasquido al quedarse dentro y la melodía corta (battle_anim_throw.c).
  'se_ball_trade', 'se_rg_ball_click', 'mus_rg_caught_intro',
  // Tiendas y PC (src/shop.c, src/player_pc.c, pokemon_storage_system.c).
  'se_shop', 'se_pc_on', 'se_pc_login', 'se_pc_off',
  // Eclosión (egg_hatch.c): la música de la evolución, el crujido y el estallido del huevo, y la fanfarria.
  'mus_evolution_intro', 'mus_evolution', 'se_egg_hatch', 'mus_evolved',
  // Llamadas del MATCH CALL (match_call.c) y el "¡Puf!" al olvidar un movimiento (SE_BALL_BOUNCE_1).
  'se_pokenav_call', 'se_ball_bounce_1', 'se_failure',
  // Licuadora de bayas (berry_blender.c): la música, el motor, los aciertos, las bayas que caen y el aterrizaje.
  'se_contest_heart', 'se_contest_icon_change', 'se_contest_icon_clear', 'mus_contest_results',
  'se_contest_curtain_fall', 'se_contest_curtain_rise', 'se_exp_max', 'se_contest_condition_lose',
  'mus_cycling', 'se_berry_blender', 'se_ice_stairs', 'se_success', 'se_ball_tray_exit', 'se_ball_tray_ball', 'se_fall', 'se_truck_door',
  // Zona Safari: lanzar un Pokécubo (gBattleAnimGeneral_PokeblockThrow).
  'se_m_jump_kick', 'se_m_tail_whip',
  // Escena de Rayquaza (rayquaza_scene.c): lluvia, truenos, la música de Rayquaza, la carga, el remolino, el grito.
  'se_downpour', 'se_downpour_stop', 'se_thunder', 'mus_rayquaza_appears', 'se_intro_blast', 'se_m_whirlpool', 'se_mugshot', 'se_sliding_door',
  // Salón de la Fama y créditos (hall_of_fame.c, credits.c).
  'mus_rg_poke_flute',
  'mus_hall_of_fame', 'se_applause', 'mus_credits', 'mus_end',
  // Los truenos de la tormenta (UpdateThunderSound).
  'se_thunder', 'se_thunder2',
  // La lluvia (SetRainStrengthFromSoundEffect), en bucle, y su final (PlayRainStoppingSoundEffect).
  'se_rain', 'se_rain_stop', 'se_thunderstorm', 'se_thunderstorm_stop', 'se_downpour', 'se_downpour_stop',
  // Lo que suena en las pantallas y en la escena de combate: Pokédex, ficha, PC, objetos, experiencia, la barra del equipo,
  // los botes de la bola, la Arena, los concursos y las caídas.
  'se_dex_page', 'se_dex_search', 'se_rg_card_open', 'se_rg_card_flip', 'se_rg_card_flipping', 'se_use_item', 'se_glass_flute',
  'se_repel', 'se_itemfinder', 'se_exp', 'se_ball_tray_enter', 'se_ball_bounce_2', 'se_ball_bounce_3', 'se_ball_bounce_4',
  'se_arena_timeup1', 'se_arena_timeup2', 'se_contest_mons_turn', 'se_m_encore2', 'se_lavaridge_fall_warp',
  // La llamada que se corta y encender o apagar el POKéNAV.
  'se_pokenav_hang_up', 'se_pokenav_on', 'se_pokenav_off',
  // Pocos PS en combate (HandleLowHpMusicChange) y los cambios de forma del equipo.
  'se_low_health', 'se_m_teleport', 'se_dex_scroll', 'se_win_open',
  // StartRegiBattle (battle_setup.c).
  'mus_vs_regi',
] as const;

/**
 * sound/ -> public/assets/audio: cada canción MIDI (con su línea de midi.cfg) a
 * JSON, los voicegroups que usan, las muestras WAV (con su bucle) y los gritos
 * de las especies exportadas. Lo reproduce un sintetizador al estilo m4a.
 */
export const audioExtractor: Extractor = {
  name: 'audio',
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const warnings: string[] = [];
    const outputs: string[] = [];
    const root = ctx.source.root;
    const outDir = join(ctx.assetsDir, 'audio');

    // sound/song_table.inc: en qué reproductor suena cada canción (MUSIC_PLAYER_BGM, SE1, SE2, SE3).
    const players = new Map([...ctx.source.read('sound/song_table.inc').matchAll(/^\s*song\s+(\w+),\s*MUSIC_PLAYER_(BGM|SE(\d))/gm)].map((m) => [m[1] ?? '', Number(m[3] ?? 0)]));
    const config = parseMidiConfig(ctx.source.read(`${MIDI_DIR}/midi.cfg`));
    // 1) Las canciones: todas las de la tabla (el motor lo trae todo, lo use o no un juego) y las que piden los mapas, los scripts y el
    // motor, que si faltan se avisa.
    const wanted = new Set<string>([...ENGINE_SONGS, ...[...players.keys()].filter((id) => config.has(`${id}.mid`) && existsSync(join(root, MIDI_DIR, `${id}.mid`)))]);
    const mapsDir = join(ctx.dataDir, 'maps');
    for (const f of readdirSync(mapsDir).filter((n) => n.endsWith('.json'))) {
      const music = (JSON.parse(readFileSync(join(mapsDir, f), 'utf8')) as { music: string | null }).music;
      if (music) wanted.add(music.toLowerCase());
    }
    const scriptsFile = join(ctx.dataDir, 'scripts.json');
    if (existsSync(scriptsFile)) {
      const scripts = JSON.parse(readFileSync(scriptsFile, 'utf8')) as { labels: Record<string, { kind: string; commands?: { op: string; args: unknown[] }[] }> };
      for (const label of Object.values(scripts.labels)) {
        for (const c of label.commands ?? []) {
          if (['playbgm', 'playfanfare', 'playse'].includes(c.op) && typeof c.args[0] === 'string') wanted.add(c.args[0].toLowerCase());
        }
      }
    }

    // La voz del bardo (easy_chat.json).
    const chatFile = join(ctx.dataDir, 'easy_chat.json');
    if (existsSync(chatFile)) for (const id of (JSON.parse(readFileSync(chatFile, 'utf8')) as { bard?: { songs: string[] } }).bard?.songs ?? []) wanted.add(id);

    // Música de los entrenadores exportados (acercamiento, combate y victoria).
    // Música y sonidos que pone el motor según la configuración del juego.
    const configFile = join(ctx.dataDir, 'game_config.json');
    if (existsSync(configFile)) {
      const config = JSON.parse(readFileSync(configFile, 'utf8')) as { gameCorner?: { sounds: Record<string, string> } | null; audio: Record<string, string>; field?: { surfMusic?: string; pushSound?: string; flashSound?: string }; specials: { metatileTables: Record<string, { sound: string | null }>; demoBattles?: unknown } };
      for (const id of Object.values(config.audio)) if (typeof id === 'string' && id) wanted.add(id);
      for (const id of Object.values(config.gameCorner?.sounds ?? {})) if (id) wanted.add(id);
      for (const id of [config.field?.surfMusic, config.field?.pushSound, config.field?.flashSound]) if (id) wanted.add(id);
      for (const t of Object.values(config.specials.metatileTables)) if (t.sound) wanted.add(t.sound);
      // Bases secretas: Poder Secreto y lo que suena al usar los adornos (cualquier se_/mus_ de su configuración).
      const collect = (value: unknown): void => {
        if (typeof value === 'string') {
          if (/^(se|mus)_/.test(value)) wanted.add(value);
        } else if (value && typeof value === 'object') for (const v of Object.values(value)) collect(v);
      };
      collect((config as { secretBases?: unknown }).secretBases);
      collect(config.specials.demoBattles);
      collect((config as { bagCases?: unknown }).bagCases);
      collect((config as { lessons?: unknown }).lessons);
      collect((config as { help?: { sounds?: unknown } }).help?.sounds);
      // La música de los combates legendarios, la del Salón y lo demás del campo (teletransporte…).
      for (const key of ['audio', 'field', 'gameClear', 'breeding']) collect((config as unknown as Record<string, unknown>)[key]);
      collect((config as { rotatingGates?: unknown }).rotatingGates);
      collect((config as { elevator?: unknown }).elevator);
      // Músicas partidas (MUS_ROUTE118): no son canciones, suenan sus dos mitades.
      const split = (config as { field?: { splitMusic?: Record<string, { west: string; east: string }>; locationMusic?: { music: string }[] } }).field;
      for (const [id, s] of Object.entries(split?.splitMusic ?? {})) {
        wanted.delete(id);
        wanted.add(s.west);
        wanted.add(s.east);
      }
      for (const m of split?.locationMusic ?? []) wanted.add(m.music);
    }
    // Música y sonidos del comienzo (título, presentación de Birch, camión).
    const introFile = join(ctx.dataDir, 'intro.json');
    if (existsSync(introFile)) {
      const intro = JSON.parse(readFileSync(introFile, 'utf8')) as {
        title: { music: string }; birch: { music: string }; truck: { sounds: Record<string, string> };
        movie?: { music: Record<string, string>; sounds: Record<string, string> };
        expansionIntro?: { sounds: Record<string, string> };
      };
      for (const id of [intro.title.music, intro.birch.music, ...Object.values(intro.truck.sounds), ...Object.values(intro.movie?.music ?? {}), ...Object.values(intro.movie?.sounds ?? {}), ...Object.values(intro.expansionIntro?.sounds ?? {})]) if (id) wanted.add(id);
    }
    // Efectos de sonido de las animaciones de los movimientos.
    const animsFile = join(ctx.assetsDir, 'battle_anims/engine.json');
    if (existsSync(animsFile)) for (const id of (JSON.parse(readFileSync(animsFile, 'utf8')) as { sounds: string[] }).sounds) wanted.add(id);
    // Las pantallas compiladas y la presentación de Rojo Fuego.
    const screensFile = join(ctx.assetsDir, 'screens/engine.json');
    const screens = existsSync(screensFile) ? (JSON.parse(readFileSync(screensFile, 'utf8')) as { sounds: string[]; cries: string[] }) : { sounds: [], cries: [] };
    for (const id of screens.sounds) wanted.add(id);
    const fireRedFile = join(ctx.dataDir, 'firered.json');
    if (existsSync(fireRedFile)) for (const id of Object.values((JSON.parse(readFileSync(fireRedFile, 'utf8')) as { oak: { music: Record<string, string> } }).oak.music)) wanted.add(id);
    const trainersFile = join(ctx.dataDir, 'trainers.json');
    if (existsSync(trainersFile)) {
      const trainers = JSON.parse(readFileSync(trainersFile, 'utf8')) as { encounterMusic: string | null; battleMusic: string; victoryMusic?: string }[];
      for (const t of trainers) {
        if (t.encounterMusic) wanted.add(t.encounterMusic);
        wanted.add(t.battleMusic);
      }
      for (const t of trainers) if (t.victoryMusic) wanted.add(t.victoryMusic);
      if (trainers.length > 0) wanted.add('mus_victory_trainer');
    }

    const songs: SongData[] = [];
    // MUS_NONE: sin música.
    wanted.delete('mus_none');
    for (const id of [...wanted].sort()) {
      const file = `${MIDI_DIR}/${id}.mid`;
      const cfg = config.get(`${id}.mid`);
      if (!existsSync(join(root, file)) || !cfg) {
        warnings.push(`Sin MIDI o sin línea en midi.cfg: ${id}`);
        continue;
      }
      try {
        const song = parseMidi(id, readBinary(root, file), cfg);
        const player = players.get(id) ?? 0;
        songs.push({ ...song, ...(player ? { player } : {}), ...(cfg.reverb !== undefined ? { reverb: cfg.reverb } : {}) });
      } catch (e) {
        warnings.push(`${id}: ${(e as Error).message}`);
      }
    }

    // 2) Voicegroups (con sus subgrupos de keysplit y baterías) y muestras.
    const groupSources = indexVoicegroups(root);
    const keysplits = parseKeysplits(ctx.source.read('sound/keysplit_tables.inc'));
    const samplePaths = parseIncbins(ctx.source.read('sound/direct_sound_data.inc'));
    const wavePaths = parseIncbins(ctx.source.read('sound/programmable_wave_data.inc'));
    const voicegroups: Record<string, VoicegroupData> = {};
    const usedSamples = new Set<string>();
    const pending = songs.map((s) => s.voicegroup);
    while (pending.length > 0) {
      const name = pending.pop() ?? '';
      if (voicegroups[name]) continue;
      const source = groupSources.get(name);
      if (!source) {
        warnings.push(`Voicegroup desconocido: ${name}`);
        voicegroups[name] = { offset: 0, voices: [] };
        continue;
      }
      const voices = source.lines.map((line) => parseVoice(line, keysplits, wavePaths, root, warnings));
      for (const v of voices) {
        if (v.type === 'split' || v.type === 'drums') pending.push(v.group);
        if (v.type === 'sample') usedSamples.add(v.sample);
      }
      voicegroups[name] = { offset: source.offset, voices };
    }

    const samples: Record<string, SampleData> = {};
    for (const label of [...usedSamples].sort()) {
      const bin = samplePaths.get(label);
      const wav = bin?.replace(/\.bin$/, '.wav');
      if (!wav || !existsSync(join(root, wav))) {
        warnings.push(`Muestra sin WAV: ${label}`);
        continue;
      }
      const bytes = readBinary(root, wav);
      samples[label] = parseWavInfo(bytes);
      const out = join(outDir, 'samples', `${label}.wav`);
      writeBinary(out, bytes);
    }

    // 3) Gritos de las especies exportadas (por su cryId: las formas suelen usar el de su base).
    let cries: string[] = [];
    let cryAliases: Record<string, string> = {};
    for (const species of [...new Set([...ctx.state.exportedSpecies, ...(ctx.state.exportedSpecies.size > 0 ? screens.cries : [])])].sort()) {
      const candidates = [ctx.state.speciesCries.get(species), species].filter((c): c is string => !!c);
      const cry = candidates.find((c) => existsSync(join(root, `sound/direct_sound_samples/cries/${c}.wav`)));
      if (!cry) {
        warnings.push(`${species}: sin grito`);
        continue;
      }
      if (!cries.includes(cry)) {
        writeBinary(join(outDir, 'cries', `${cry}.wav`), readBinary(root, `sound/direct_sound_samples/cries/${cry}.wav`));
        cries.push(cry);
      }
      if (cry !== species) cryAliases[species] = cry;
    }
    cries.sort();

    for (const song of songs) {
      const out = join(outDir, 'songs', `${song.id}.json`);
      writeJson(out, song);
    }
    // Con `--only=audio` no se sabe qué especies hay: se quedan los gritos que ya estaban.
    const previous = join(outDir, 'bank.json');
    if (cries.length === 0 && existsSync(previous)) {
      const before = JSON.parse(readFileSync(previous, 'utf8')) as AudioBank;
      cries = [...before.cries];
      cryAliases = { ...before.cryAliases };
    }
    const bank: AudioBank = { voicegroups, samples, songs: songs.map((s) => s.id), cries, cryAliases };
    const bankFile = join(outDir, 'bank.json');
    writeJson(bankFile, bank);
    outputs.push(bankFile);
    ctx.log(`audio: ${songs.length} canciones, ${Object.keys(voicegroups).length} voicegroups, ${Object.keys(samples).length} muestras, ${cries.length} gritos`);
    return { name: 'audio', outputs, count: songs.length, warnings };
  },
};

// ---------------------------------------------------------------- midi.cfg

interface MidiConfig {
  readonly voicegroup: string;
  readonly volume: number;
  readonly priority: number;
  readonly reverb?: number;
}

/** Los ajustes de cada canción (midi.cfg). */
const parseMidiConfig = (text: string): Map<string, MidiConfig> => {
  const out = new Map<string, MidiConfig>();
  for (const line of text.split('\n')) {
    // A alguna le falta el .mid (mus_rg_encounter_gym_leader).
    const m = /^(\w+)(?:\.mid)?:\s*(.*)$/.exec(line.trim());
    if (!m?.[1]) continue;
    const flags = m[2] ?? '';
    out.set(`${m[1]}.mid`, {
      voicegroup: /-G_?(\w+)/.exec(flags)?.[1] ?? 'dummy',
      volume: Number(/-V(\d+)/.exec(flags)?.[1] ?? 127),
      priority: Number(/-P(\d+)/.exec(flags)?.[1] ?? 0),
      ...(/-R(\d+)/.test(flags) ? { reverb: Number(/-R(\d+)/.exec(flags)?.[1]) } : {}),
    });
  }
  return out;
};

// -------------------------------------------------------------------- MIDI

/** Pasa un MIDI a los eventos que toca el motor, con los ajustes de mid2agb. */
const parseMidi = (id: string, data: Buffer, cfg: MidiConfig): SongData => {
  if (data.toString('latin1', 0, 4) !== 'MThd') throw new Error('No es un fichero MIDI');
  const ppq = data.readUInt16BE(12);
  let offset = 8 + data.readUInt32BE(4);
  const tempos: [number, number][] = [];
  const tracks: SongEvent[][] = [];
  let loopStart: number | null = null;
  let loopEnd: number | null = null;
  let endTick = 0;

  while (offset + 8 <= data.length) {
    const chunk = data.toString('latin1', offset, offset + 4);
    const size = data.readUInt32BE(offset + 4);
    const start = offset + 8;
    offset = start + size;
    if (chunk !== 'MTrk') continue;
    const events: SongEvent[] = [];
    const open = new Map<number, { tick: number; velocity: number }>();
    let pos = start;
    let tick = 0;
    let status = 0;
    const vlq = (): number => {
      let value = 0;
      for (;;) {
        const b = data[pos++] ?? 0;
        value = (value << 7) | (b & 0x7f);
        if (b < 0x80) return value;
      }
    };
    const noteOff = (key: number) => {
      const on = open.get(key);
      if (!on) return;
      open.delete(key);
      events.push([on.tick, SONG_EVENT.note, key, on.velocity, Math.max(1, tick - on.tick)]);
    };
    while (pos < offset) {
      tick += vlq();
      let byte = data[pos] ?? 0;
      if (byte & 0x80) {
        pos++;
        if (byte < 0xf0) status = byte;
      } else {
        byte = status;
      }
      if (byte === 0xff) {
        const type = data[pos++] ?? 0;
        const length = vlq();
        const body = data.subarray(pos, pos + length);
        pos += length;
        if (type === 0x51) tempos.push([tick, body.readUIntBE(0, 3)]);
        if (type === 0x06 || type === 0x01) {
          const text = body.toString('latin1');
          if (text === '[') loopStart = tick;
          if (text === ']') loopEnd = tick;
        }
        continue;
      }
      if (byte === 0xf0 || byte === 0xf7) {
        pos += vlq();
        continue;
      }
      const kind = byte & 0xf0;
      const a = data[pos++] ?? 0;
      if (kind === 0xc0) {
        events.push([tick, SONG_EVENT.program, a]);
        continue;
      }
      if (kind === 0xd0) continue;
      const b = data[pos++] ?? 0;
      if (kind === 0x90 && b > 0) {
        noteOff(a);
        open.set(a, { tick, velocity: b });
      } else if (kind === 0x80 || kind === 0x90) {
        noteOff(a);
      } else if (kind === 0xe0) {
        events.push([tick, SONG_EVENT.bend, ((b << 7) | a) - 8192]);
      } else if (kind === 0xb0) {
        if (a === 7) events.push([tick, SONG_EVENT.volume, b]);
        else if (a === 10) events.push([tick, SONG_EVENT.pan, b]);
        else if (a === 1) events.push([tick, SONG_EVENT.mod, b]);
        else if (a === 20) events.push([tick, SONG_EVENT.bendRange, b]);
        else if (a === 21) events.push([tick, SONG_EVENT.lfoSpeed, b]);
      }
    }
    for (const key of [...open.keys()]) noteOff(key);
    endTick = Math.max(endTick, tick);
    events.sort((x, y) => x[0] - y[0]);
    if (events.length > 0) tracks.push(events);
  }
  if (tempos.length === 0) tempos.push([0, 500_000]);
  return {
    id, voicegroup: cfg.voicegroup, volume: cfg.volume, priority: cfg.priority, ppq, tempos,
    loopStart: loopStart !== null && loopEnd !== null ? loopStart : null,
    loopEnd: loopStart !== null && loopEnd !== null ? loopEnd : null,
    endTick, tracks,
  };
};

// -------------------------------------------------------------- voicegroups

interface VoicegroupSource {
  readonly offset: number;
  readonly lines: readonly string[];
}

/** voice_group <nombre>[, primera_nota] seguido de sus voice_* (en sound/voicegroups/**). */
const indexVoicegroups = (root: string): Map<string, VoicegroupSource> => {
  const out = new Map<string, VoicegroupSource>();
  const walk = (dir: string): void => {
    for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
      const rel = `${dir}/${entry.name}`;
      if (entry.isDirectory()) walk(rel);
      else if (entry.name.endsWith('.inc')) {
        let current: { name: string; offset: number; lines: string[] } | null = null;
        for (const raw of readFileSync(join(root, rel), 'utf8').split('\n')) {
          const line = raw.replace(/@.*$/, '').trim();
          const header = /^voice_group\s+(\w+)(?:\s*,\s*(\d+))?/.exec(line);
          if (header?.[1]) {
            current = { name: header[1], offset: Number(header[2] ?? 0), lines: [] };
            out.set(current.name, current);
          } else if (current && line.startsWith('voice_')) {
            current.lines.push(line);
          }
        }
      }
    }
  };
  walk(VOICEGROUP_DIR);
  return out;
};

/** keysplit <nombre>, <primera nota> + split <índice>, <hasta nota> -> tabla de 128 entradas. */
const parseKeysplits = (text: string): Map<string, number[]> => {
  const out = new Map<string, number[]>();
  let table: number[] | null = null;
  let from = 0;
  for (const raw of text.split('\n')) {
    const line = raw.replace(/@.*$/, '').trim();
    const header = /^keysplit\s+(\w+)\s*,\s*(\d+)/.exec(line);
    if (header?.[1]) {
      table = new Array<number>(128).fill(0);
      from = 0;
      out.set(header[1], table);
      continue;
    }
    const split = /^split\s+(\d+)\s*,\s*(\d+)/.exec(line);
    if (split && table) {
      const index = Number(split[1]);
      const to = Math.min(127, Number(split[2]));
      for (let k = from; k <= to; k++) table[k] = index;
      for (let k = to + 1; k < 128; k++) table[k] = index;
      from = to + 1;
    }
  }
  return out;
};

/** El fichero de cada símbolo incluido. */
const parseIncbins = (text: string): Map<string, string> => {
  const out = new Map<string, string>();
  for (const m of text.matchAll(/^(\w+)::[^\n]*\n\s*\.incbin\s+"([^"]+)"/gm)) {
    if (m[1] && m[2]) out.set(m[1], m[2]);
  }
  return out;
};

/** La forma de una nota: ataque, caída, sostenido y final. */
const envelope = (a: string | undefined, d: string | undefined, s: string | undefined, r: string | undefined): EnvelopeData => ({
  attack: Number(a ?? 0), decay: Number(d ?? 0), sustain: Number(s ?? 0), release: Number(r ?? 0),
});

/** Lee un instrumento de un `voicegroup`. */
const parseVoice = (line: string, keysplits: Map<string, number[]>, wavePaths: Map<string, string>, root: string, warnings: string[]): VoiceData => {
  const m = /^(\w+)\s*(.*)$/.exec(line);
  const macro = m?.[1] ?? '';
  const args = (m?.[2] ?? '').split(',').map((x) => x.trim());
  const n = (i: number) => Number(args[i] ?? 0);
  switch (macro) {
    case 'voice_directsound':
    case 'voice_directsound_no_resample':
    case 'voice_directsound_alt':
      return {
        type: 'sample', key: n(0), pan: n(1), sample: args[2] ?? '',
        fixed: macro === 'voice_directsound_no_resample', reverse: macro === 'voice_directsound_alt',
        env: envelope(args[3], args[4], args[5], args[6]),
      };
    case 'voice_square_1':
    case 'voice_square_1_alt':
      return { type: 'square', key: n(0), pan: n(1), duty: n(3) & 3, env: envelope(args[4], args[5], args[6], args[7]) };
    case 'voice_square_2':
    case 'voice_square_2_alt':
      return { type: 'square', key: n(0), pan: n(1), duty: n(2) & 3, env: envelope(args[3], args[4], args[5], args[6]) };
    case 'voice_programmable_wave':
    case 'voice_programmable_wave_alt': {
      const file = wavePaths.get(args[2] ?? '');
      const bytes = file && existsSync(join(root, file)) ? readBinary(root, file) : Buffer.alloc(16, 0x88);
      const wave = [...bytes.subarray(0, 16)].flatMap((b) => [b >> 4, b & 0x0f]);
      return { type: 'wave', key: n(0), pan: n(1), wave, env: envelope(args[3], args[4], args[5], args[6]) };
    }
    case 'voice_noise':
    case 'voice_noise_alt':
      return { type: 'noise', key: n(0), pan: n(1), period: n(2), env: envelope(args[3], args[4], args[5], args[6]) };
    case 'voice_keysplit': {
      const table = keysplits.get((args[1] ?? '').replace(/^keysplit_/, ''));
      if (!table) warnings.push(`Keysplit desconocido: ${args[1] ?? '?'}`);
      return { type: 'split', group: (args[0] ?? '').replace(/^voicegroup_/, ''), table: table ?? new Array<number>(128).fill(0) };
    }
    case 'voice_keysplit_all':
      return { type: 'drums', group: (args[0] ?? '').replace(/^voicegroup_/, '') };
    default:
      return { type: 'none' };
  }
};

// --------------------------------------------------------------------- WAV

/** Frecuencia, nota base y bucle (chunk "smpl") de una muestra. */
const parseWavInfo = (data: Buffer): SampleData => {
  let rate = 13379;
  let baseKey = 60;
  let loopStart: number | null = null;
  let loopEnd = 0;
  let bytesPerSample = 1;
  let dataSize = 0;
  let pos = 12;
  while (pos + 8 <= data.length) {
    const id = data.toString('latin1', pos, pos + 4);
    const size = data.readUInt32LE(pos + 4);
    const body = pos + 8;
    if (id === 'fmt ') {
      rate = data.readUInt32LE(body + 4);
      bytesPerSample = Math.max(1, data.readUInt16LE(body + 14) / 8) * data.readUInt16LE(body + 2);
    } else if (id === 'smpl' && size >= 36) {
      baseKey = data.readUInt32LE(body + 12);
      if (data.readUInt32LE(body + 28) > 0 && size >= 60) {
        loopStart = data.readUInt32LE(body + 44);
        loopEnd = data.readUInt32LE(body + 48);
      }
    } else if (id === 'data') {
      dataSize = size;
    }
    pos = body + size + (size & 1);
  }
  const length = Math.floor(dataSize / bytesPerSample);
  return { rate, baseKey, loopStart, loopEnd: loopStart !== null && loopEnd > loopStart ? loopEnd : length };
};
