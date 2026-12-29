import type { GameConfig } from '../../domain/config/GameConfig';
import type { PokemonData } from '../../domain/pokemon/PokemonInstance';
import type { PlayerState } from '../../domain/player/PlayerState';
import { EMPTY_SEAL_CASE, capsuleSeals, giveRandomSeals, giveSeals, sealCount, sealsFor, uniqueSeals, wearCapsule, withCapsule, withoutCapsule, type PlacedSeal, type SealCase, type SealsConfig } from '../../domain/seals/Seals';
import { text as t } from '../../shared/Texts';
import type { IRandomPort } from '../ports/driven/IRandomPort';
import type { IScriptPresenterPort, SealCaseController } from '../ports/driven/IScriptPresenterPort';
import type { GameSession } from '../session/GameSession';

/** Lo que los sellos necesitan del resto del juego. */
interface SealHost {
  config(): Promise<GameConfig>;
  /** Cambia el equipo y avisa a las pantallas. */
  commit(player: PlayerState): void;
  /** El icono de un Pokémon y su dibujo de frente. */
  spritesOf(mon: PokemonData): Promise<{ readonly icon: string; readonly front: string } | null>;
}

/** Los sellos de las Poké Balls (seal_case.c, ball_capsule_editor.c): los que se consiguen, las cápsulas y quién lleva cada una. */
export class SealService {
  constructor(private readonly session: GameSession, private readonly presenter: IScriptPresenterPort, private readonly random: IRandomPort, private readonly host: SealHost) {}

  /** La caja de sellos del jugador. */
  get box(): SealCase {
    return this.session.requirePlayer().data.sealCase ?? EMPTY_SEAL_CASE;
  }

  /** Cuántos sellos hay de una clase, contando los pegados. */
  count(id: number): number {
    return sealCount(this.box, id);
  }

  /** ¿No tiene ninguno? */
  get empty(): boolean {
    return uniqueSeals(this.box) === 0;
  }

  /** GiveOrTakeSeal: da unos cuantos de una clase. */
  async give(id: number, amount: number): Promise<void> {
    const { seals } = await this.host.config();
    if (seals) this.save(giveSeals(this.box, id, amount, seals.most));
  }

  /** GiveRandomSeal: da hasta tres al azar y dice cuáles; los que no tocan, 0. */
  async giveRandom(): Promise<readonly [number, number, number]> {
    const { seals } = await this.host.config();
    if (!seals) return [0, 0, 0];
    const { box, ids } = giveRandomSeals(this.box, seals, (max) => this.random.nextInt(max));
    this.save(box);
    return [ids[0] ?? 0, ids[1] ?? 0, ids[2] ?? 0];
  }

  /** OpenBallCapsuleEditor: la pantalla de las cápsulas. Al ponerle una a un Pokémon se elige en el equipo y se vuelve a ella. */
  async open(): Promise<void> {
    const { seals } = await this.host.config();
    if (!seals || !this.presenter.openSealCase) return;
    for (let capsule: number | null = 0; capsule !== null;) {
      const picked: { readonly capsule: number } | null = await this.presenter.openSealCase(await this.controller(seals), capsule);
      if (!picked) return;
      capsule = picked.capsule;
      const slot = await this.presenter.choosePartyMon?.() ?? -1;
      // Los huevos no llevan cápsula: no se sacan a luchar.
      const mon = this.session.requirePlayer().data.party[slot];
      if (mon && !mon.isEgg) this.wear(slot, capsule);
    }
  }

  /** Lo que la pantalla puede ver y hacer. */
  private async controller(config: SealsConfig): Promise<SealCaseController> {
    const sprites = new Map(await Promise.all(this.party.map(async (mon) => [mon.uid as string, await this.host.spritesOf(mon)] as const)));
    /** Quién lleva una cápsula. */
    const wearer = (capsule: number): PokemonData | undefined => this.party.find((mon) => mon.capsule?.id === capsule);
    return {
      config,
      capsules: () => Array.from({ length: config.capsules }, (_, i) => {
        const mon = wearer(i);
        return { seals: capsuleSeals(this.box, i), wearer: mon ? { icon: sprites.get(mon.uid as string)?.icon ?? null } : null };
      }),
      seals: (capsule) => {
        const free = sealsFor(this.box, capsule);
        // En la caja salen todas las clases que se tienen, aunque estén todos pegados.
        return Object.entries(this.box.owned).filter(([, count]) => count > 0).map(([id]) => ({ id: Number(id), name: t(`seals.${id}`), count: free[Number(id)] ?? 0 }));
      },
      preview: (capsule) => {
        const mon = wearer(capsule) ?? this.party.find((one) => !one.isEgg);
        const front = mon && sprites.get(mon.uid as string)?.front;
        return front ? { front, ball: String(mon.caughtBall ?? 'poke_ball').replace(/_ball$/, '') } : null;
      },
      save: (capsule, seals) => this.design(capsule, seals),
      shift: (a, b) => this.shift(a, b),
      remove: (capsule) => this.changeParty(this.party.map((mon) => (mon.capsule?.id === capsule ? withoutCapsule(mon) : mon))),
    };
  }

  /** El equipo. */
  private get party(): readonly PokemonData[] {
    return this.session.requirePlayer().data.party;
  }

  /** Cambia los sellos de una cápsula, también en la bola de quien la lleva. */
  private design(capsule: number, seals: readonly PlacedSeal[]): void {
    this.save(withCapsule(this.box, capsule, seals));
    const slot = this.party.findIndex((mon) => mon.capsule?.id === capsule);
    if (slot >= 0) this.wear(slot, capsule);
  }

  /** BallCapsuleEditor_SwitchCapsules: dos cápsulas cambian de sitio, y sus Pokémon con ellas. */
  private shift(a: number, b: number): void {
    const { box } = this;
    this.save(withCapsule(withCapsule(box, a, capsuleSeals(box, b)), b, capsuleSeals(box, a)));
    this.changeParty(this.party.map((mon) => {
      const id = mon.capsule?.id;
      return mon.capsule && (id === a || id === b) ? { ...mon, capsule: { ...mon.capsule, id: id === a ? b : a } } : mon;
    }));
  }

  /** Pone la cápsula en la bola del Pokémon de ese hueco. */
  private wear(slot: number, capsule: number): void {
    this.changeParty(wearCapsule(this.party, slot, { id: capsule, seals: capsuleSeals(this.box, capsule) }));
  }

  /** Guarda la caja. */
  private save(sealCase: SealCase): void {
    this.session.player = this.session.requirePlayer().with({ sealCase });
  }

  /** Guarda el equipo. */
  private changeParty(party: readonly PokemonData[]): void {
    this.host.commit(this.session.requirePlayer().with({ party }));
  }
}
