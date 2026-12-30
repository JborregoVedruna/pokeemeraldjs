import type { GameConfig } from '../../domain/config/GameConfig';
import { adjustFriendship, type FriendshipContext } from '../../domain/pokemon/Friendship';
import type { PokemonData } from '../../domain/pokemon/PokemonInstance';
import type { Species } from '../../domain/pokemon/Species';
import { setDossierLook, unlockDossierNote } from '../../domain/player/Dossier';
import { CARD_PHOTO_EGG } from '../../domain/player/TrainerCard';
import { markSeen, pokedexSummary } from '../../domain/pokedex/Pokedex';
import type { GameSession } from '../session/GameSession';
import type { IRandomPort } from '../ports/driven/IRandomPort';

/** Lo que necesita del intérprete de scripts. */
export interface SideServicesHost {
  config(): Promise<GameConfig>;
  species(): Promise<readonly Species[]>;
  /** Dónde se está y los objetos que aumentan la amistad. */
  friendship(): Promise<FriendshipContext>;
  moveName(id: string): Promise<string>;
  /** Número de un objeto o de un movimiento en los scripts (ITEM_*, MOVE_*). */
  number(prefix: 'ITEM_' | 'MOVE_', id: string): Promise<number>;
}

/** Lo que cambia en el script: variables y textos (STR_VAR_n). */
export interface SideResult {
  readonly temps?: Readonly<Record<string, number>>;
  readonly strVars?: Readonly<Record<number, string>>;
}

/** Los servicios pequeños que solo usan los personajes de algunos juegos: comprobar el equipo, encargos, masajes, tutores… */
export class SideServices {
  constructor(private readonly session: GameSession, private readonly random: IRandomPort, private readonly host: SideServicesHost) {}

  /** `result`: la variable donde va la respuesta; `value`: lo que valen las del script. */
  async run(action: string, value: (name: string) => number, result: string): Promise<SideResult | null> {
    const config = await this.host.config();
    const player = this.session.requirePlayer();
    const answer = (n: number | boolean, more: Readonly<Record<string, number>> = {}, strVars?: Readonly<Record<number, string>>): SideResult => ({ temps: { ...more, [result]: Number(n) }, ...(strVars ? { strVars } : {}) });
    const lead = player.data.party.find((m) => !m.isEgg);
    switch (action) {
      case 'pokedex.mark_seen': {
        const id = await this.speciesOf(value('VAR_0x8004'));
        if (id) this.session.player = markSeen(player, [id]);
        return null;
      }
      case 'dossier.unlock_note':
      case 'dossier.set_look': {
        // De quién es (VAR_0x8004) y qué nota o cómo se la ve ahora (VAR_0x8005).
        const change = action === 'dossier.unlock_note' ? unlockDossierNote : setDossierLook;
        if (config.dossier) this.session.player = change(player, config.dossier, value('VAR_0x8004'), value('VAR_0x8005'));
        return null;
      }
      case 'pokedex.is_national':
        return answer(!!config.pokedex.nationalFlag && player.hasFlag(config.pokedex.nationalFlag));
      case 'party.has_species':
      case 'party.has_own_species': {
        // DoesPlayerPartyContainSpecies (los huevos no cuentan) y PlayerPartyContainsSpeciesWithPlayerID.
        const id = await this.speciesOf(value('VAR_0x8004'));
        const mine = (m: PokemonData): boolean => action === 'party.has_species' || (m.originalTrainer?.id ?? player.data.trainerId) === player.data.trainerId;
        return answer(player.data.party.some((m) => !m.isEgg && String(m.speciesId) === id && mine(m)));
      }
      case 'trainer_card.photo': {
        // UpdateTrainerCardPhotoIcons: la foto del equipo, con el tono de VAR_0x8004.
        const photos = config.trainerCard.photos;
        if (!photos) return null;
        const species = await this.host.species();
        let next = player.setVar(photos.tintVar, value('VAR_0x8004'));
        photos.vars.forEach((name, i) => {
          const mon = player.data.party[i];
          next = next.setVar(name, !mon ? 0 : mon.isEgg ? CARD_PHOTO_EGG : species.find((s) => s.id === mon.speciesId)?.nationalDex ?? 0);
        });
        this.session.player = next;
        return null;
      }
      case 'mon.massage': {
        // DaisyMassageServices.
        const chosen = value('VAR_0x8004');
        const where = await this.host.friendship();
        const party = player.data.party.map((m, i) => (i === chosen ? adjustFriendship(m, 'massage', where) : m));
        this.session.player = player.with({ party });
        const steps = config.sideServices?.massageVar;
        if (steps) this.session.player = this.session.player.setVar(steps, 0);
        return null;
      }
      case 'request.sample': {
        // SampleResortGorgeousMonAndReward: un Pokémon ya visto y lo que da por enseñárselo.
        const request = config.sideServices?.request;
        if (!request) return null;
        const species = await this.host.species();
        let asked = player.getVar(request.speciesVar);
        if (asked === 0 || asked === 0xffff) {
          const seen = player.data.pokedex.seen as readonly string[];
          const known = species.filter((s) => !s.baseSpecies && s.nationalDex > 0 && seen.includes(String(s.id)));
          asked = known.length > 0 ? known[this.random.nextInt(known.length)]!.nationalDex : 1;
          const reward = this.random.nextInt(100) >= 30 ? request.reward : request.deluxeRewards[this.random.nextInt(request.deluxeRewards.length)] ?? request.reward;
          this.session.player = player.setVar(request.speciesVar, asked).setVar(request.rewardVar, await this.host.number('ITEM_', reward)).setVar(request.stepVar, 0);
        }
        return { strVars: { 0: species.find((s) => !s.baseSpecies && s.nationalDex === asked)?.name ?? '' } };
      }
      case 'trophies.update': {
        // UpdateLoreleiDollCollection: un muñeco más por cada tantas veces en el Salón de la Fama.
        const wins = player.stat('entered_hof');
        let next = player;
        for (const t of config.sideServices?.trophies ?? []) if (wins >= t.wins) next = next.clearFlag(t.flag);
        this.session.player = next;
        return null;
      }
      case 'starter_move.offer': {
        // CapeBrinkGetMoveToTeachLeadPokemon: el primero, con la amistad al máximo y si aún no se le ha enseñado.
        const offer = lead && config.sideServices?.starterMoves?.find((m) => m.species === String(lead.speciesId));
        if (!lead || !offer || lead.friendship !== 255 || player.hasFlag(offer.flag)) return answer(false, {}, offer && lead?.friendship === 255 ? { 1: await this.host.moveName(offer.move) } : undefined);
        const more = { VAR_0x8005: await this.host.number('MOVE_', offer.move), VAR_0x8006: lead.moves.length, VAR_0x8007: player.data.party.indexOf(lead) };
        return answer(true, more, { 1: await this.host.moveName(offer.move) });
      }
      case 'starter_move.learned': {
        const moves = config.sideServices?.starterMoves ?? [];
        let next = player;
        for (const m of moves) if ((await this.host.number('MOVE_', m.move)) === value('VAR_0x8005')) next = next.setFlag(m.flag);
        this.session.player = next;
        return answer(moves.length > 0 && moves.every((m) => next.hasFlag(m.flag)));
      }
      case 'slots.random_machine': {
        // GetRandomSlotMachineId.
        const machines = config.sideServices?.slotMachines ?? [0];
        return answer(machines[this.random.nextInt(machines.length)] ?? 0);
      }
      case 'starter.species': {
        const id = (config.starters[player.getVar(config.vars.starterMon)] ?? '').replace(/^SPECIES_/, '').toLowerCase();
        return answer((await this.host.species()).find((s) => String(s.id) === id)?.nationalDex ?? 0);
      }
      case 'trainer_card.brags': {
        // StickerManGetBragFlags: veces en el Salón de la Fama, huevos y victorias por cable.
        const counts = [player.stat('entered_hof'), Math.min(0xffff, player.stat('hatched_eggs')), player.stat('link_battle_wins')] as const;
        return answer(counts.reduce((bits, n, i) => bits | (n > 0 ? 1 << i : 0), 0), { VAR_0x8004: counts[0], VAR_0x8005: counts[1], VAR_0x8006: counts[2] });
      }
      case 'pokedex.count': {
        // GetFrlgPokedexCount.
        const dex = pokedexSummary(player, await this.host.species(), config.regionalDexSize);
        const which = value('VAR_0x8004') === 0 ? dex.regional : dex.national;
        return answer(!!config.pokedex.nationalFlag && player.hasFlag(config.pokedex.nationalFlag), { VAR_0x8005: which.seen, VAR_0x8006: which.caught });
      }
      default:
        return null;
    }
  }

  /** La especie (en su forma base) de un número de la Pokédex Nacional, o `null`. */
  async speciesOf(number: number): Promise<string | null> {
    return String((await this.host.species()).find((s) => !s.baseSpecies && s.nationalDex === number)?.id ?? '') || null;
  }
}
