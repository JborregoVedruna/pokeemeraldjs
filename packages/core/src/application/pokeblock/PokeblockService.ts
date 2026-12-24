import { EMPTY_CONDITION, feedPokeblock, movePokeblock, pokeblockGain, removePokeblock, type Condition, type ConditionStat, type Pokeblock } from '../../domain/pokeblock/Pokeblock';
import { PokemonInstance } from '../../domain/pokemon/PokemonInstance';
import type { GameSession } from '../session/GameSession';
import type { IEventPublisherPort } from '../ports/driven/IEventPublisherPort';

/**
 * Estuche de Pokécubos (pokeblock.c): lo que la pantalla del estuche cambia en la partida. Va directo a la sesión
 * (como las cartas) porque el estuche también se abre con un script o un combate en marcha.
 */
export class PokeblockService {
  constructor(
    private readonly session: GameSession,
    private readonly events: IEventPublisherPort,
  ) {}

  /** Los Pokécubos del estuche, en su orden. */
  list(): readonly Pokeblock[] {
    return this.session.player?.data.pokeblocks ?? [];
  }

  /** TossPokeblock: se tira y los demás suben. */
  toss(index: number): void {
    this.update((blocks) => removePokeblock(blocks, index));
  }

  /** SELECT: SwapPokeblockMenuItems. */
  move(from: number, to: number): void {
    this.update((blocks) => movePokeblock(blocks, from, to));
  }

  /**
   * Darle un Pokécubo a un Pokémon del equipo (use_pokeblock.c y pokeblock_feed.c): null si no se lo come (brillo al
   * máximo). Si se lo come, sube su condición, se gasta el Pokécubo y dice cómo reaccionó (1 le gusta, -1 no, 0 igual).
   */
  feed(partyIndex: number, blockIndex: number): { readonly before: Condition; readonly after: Condition; readonly enhancements: Readonly<Record<ConditionStat, number>>; readonly reaction: number } | null {
    const player = this.session.requirePlayer();
    const mon = player.data.party[partyIndex];
    const block = (player.data.pokeblocks ?? [])[blockIndex];
    if (!mon || !block || mon.isEgg) return null;
    const before = { ...EMPTY_CONDITION, ...mon.condition };
    const result = feedPokeblock(before, mon.nature, block);
    if (!result) return null;
    const party = player.data.party.map((p, i) => PokemonInstance.create(i === partyIndex ? { ...p, condition: result.condition } : p));
    const updated = player.withParty(party);
    const next = (updated.ok ? updated.value : player).with({ pokeblocks: removePokeblock(player.data.pokeblocks ?? [], blockIndex) });
    this.session.player = next;
    this.events.publish({ type: 'party.changed', party: next.data.party });
    const gain = pokeblockGain(mon.nature, block);
    return { before, after: result.condition, enhancements: result.enhancements, reaction: gain > 0 ? 1 : gain < 0 ? -1 : 0 };
  }

  /** Cambia los Pokécubos del tubo. */
  private update(change: (blocks: readonly Pokeblock[]) => Pokeblock[]): void {
    const player = this.session.requirePlayer();
    this.session.player = player.with({ pokeblocks: change(player.data.pokeblocks ?? []) });
    this.events.publish({ type: 'player.updated', player: this.session.requirePlayer().toJSON() });
  }
}
