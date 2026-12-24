import type { GameConfig } from '../../domain/config/GameConfig';
import type { RandomSource } from '../../domain/services/RandomSource';
import { pickSlot } from '../../domain/services/impl/GridOverworldEngine';
import { isMiragePresent } from '../../domain/world/Mirage';
import { isSurfable } from '../../domain/world/TileBehavior';
import type { WorldMap } from '../../domain/world/WorldMap';
import type { IAudioPort } from '../ports/driven/IAudioPort';
import type { IClockPort } from '../ports/driven/IClockPort';
import type { GameSession } from '../session/GameSession';

const FRAME_MS = 1000 / 60;

/**
 * Gritos de ambiente (UpdateAmbientCry, ChooseAmbientCrySpecies y PlayAmbientCry de overworld.c): al entrar en un mapa
 * se elige un Pokémon salvaje de él (de tierra o de agua; con los dos, 80 % de tierra), el primer grito suena a los
 * 1200-3599 fotogramas y los siguientes cada 1200-2399 (la mitad con Enjambre); los de agua solo con el jugador en el
 * agua, y con volumen y paneo al azar.
 */
export class AmbientCries {
  private species: string | null = null;
  private water = false;
  private nextAt = 0;

  constructor(
    private readonly session: GameSession,
    private readonly audio: IAudioPort | undefined,
    private readonly random: RandomSource,
    private readonly clock: IClockPort | undefined,
  ) {}

  /** La hora, en milisegundos. */
  private now(): number {
    return this.clock?.now() ?? Date.now();
  }

  /** ChooseAmbientCrySpecies + AMB_CRY_FIRST. */
  onMapLoaded(map: WorldMap, config: GameConfig): void {
    this.species = null;
    const cfg = config.field.ambientCries;
    if (!cfg) return;
    const land = map.encounterTable('land', this.session.encounterTime);
    const water = map.encounterTable('water', this.session.encounterTime);
    const rule = cfg.waterOnly.find((r) => r.map === String(map.id));
    const pick = (table: typeof land, isWater: boolean): void => {
      const slot = table ? pickSlot(table, this.random) : null;
      this.species = slot ? String(slot.slot.speciesId) : null;
      this.water = isWater;
    };
    if (rule && !(rule.unlessMirage && isMiragePresent(this.session.requirePlayer(), config.specials.mirage))) pick(water, true);
    else if (land && water) {
      if (this.random.nextInt(100) < 80) pick(land, false);
      else pick(water, true);
    } else if (land) pick(land, false);
    else if (water) pick(water, true);
    if (this.species) this.nextAt = this.now() + (this.random.nextInt(2400) + 1200) * FRAME_MS;
  }

  /** AMB_CRY_WAIT / AMB_CRY_RESET: se llama con el jugador libre en el mapa. */
  tick(config: GameConfig): void {
    if (!this.species || this.now() < this.nextAt) return;
    const species = this.species;
    const player = this.session.requirePlayer();
    // AMB_CRY_RESET: con un Pokémon (no huevo) en el equipo, mira la habilidad del primero (como el original).
    const halve = player.data.party.some((m) => !m.isEgg) && String(player.data.party[0]?.abilityId ?? '') === config.field.ambientCries?.halveAbility;
    this.nextAt = this.now() + Math.floor((this.random.nextInt(1200) + 1200) / (halve ? 2 : 1)) * FRAME_MS;
    const map = this.session.effectiveMap();
    if (this.water && !(map.contains(player.position) && isSurfable(map.tileAt(player.position).behavior))) return;
    // pan = Random() % 88 + 212 en s8 (de -44 a 43); volumen de 50 a 79.
    const pan = (((this.random.nextInt(88) + 212) << 24) >> 24);
    const volume = this.random.nextInt(30) + 50;
    void this.audio?.playCry(species, { pan, volume });
  }
}
