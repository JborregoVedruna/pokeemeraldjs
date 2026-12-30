import { ARCADE_EVENT } from '../../domain/challenge/Arcade';
import { CASTLE_COUNTERS, HEAL_PRICES, LEVEL_STEP, rankPrice, SCOUT_PRICES, type CastleItem } from '../../domain/challenge/Castle';
import { keptKey, type ChallengeData, type ChallengeFacility, type ChallengeKept, type ChallengeRival } from '../../domain/challenge/Challenge';
import { recordLines, type RecordsView } from '../../domain/challenge/ChallengeRecords';
import { RESULTS_WINDOW } from '../../domain/frontier/FrontierResults';
import { SpeciesId } from '../../domain/pokemon/Species';
import { maxPp } from '../../domain/pokemon/Move';
import type { PokemonData } from '../../domain/pokemon/PokemonInstance';
import { ItemId } from '../../domain/items/Item';
import type { MoveId } from '../../domain/pokemon/Move';
import { text as t } from '../../shared/Texts';
import type { IDataRepositoryPort } from '../ports/driven/IDataRepositoryPort';
import type { IScriptPresenterPort } from '../ports/driven/IScriptPresenterPort';
import type { ChallengeBattle, ChallengeResult, ChallengeService } from './ChallengeService';

/** Lo que las pantallas de los retos necesitan de quien lleva los guiones. */
export interface ChallengeHost {
  /** El número con el que los guiones conocen a una especie, un movimiento o un objeto. */
  numberOf(kind: 'species' | 'move' | 'item', id: string): number;
  /** Guarda la partida. */
  save(): Promise<void>;
  /** El equipo ha cambiado: que lo sepan las pantallas. */
  partyChanged(): void;
  /** El campo vuelve a verse tras una pantalla. */
  uncover(): Promise<void>;
}

/** Lo que se deja en el guion al volver. */
export interface ChallengeOutcome {
  readonly value?: number;
  readonly strVars?: Readonly<Record<number, string>>;
  readonly line?: string;
  readonly battle?: ChallengeBattle;
}

/** Lo que cuesta cada renglón de una tienda del Castillo y lo que hace; `null`, si no se puede. */
interface Deal { readonly label: string; readonly price: number; readonly rank: number; readonly buy: () => Promise<boolean | void> | boolean | void }

/** Las pantallas y tiendas de los retos: lo que `ChallengeService` pide que se vea. */
export class ChallengeFlow {
  constructor(private readonly service: ChallengeService, private readonly repository: IDataRepositoryPort, private readonly presenter: IScriptPresenterPort, private readonly host: ChallengeHost) {}

  /** Hace una función y enseña lo que pida. `silent`: sin pantallas (los guiones que solo preparan el mapa). */
  async run(name: string, args: readonly number[], silent: boolean): Promise<ChallengeOutcome | null> {
    const out = await this.service.call(name, args);
    if (!out) return null;
    if (out.choose && !silent) await this.choose(out.choose);
    if (out.save && !silent) await this.host.save();
    if (out.reset && !silent) await this.presenter.softReset?.();
    if (out.records && !silent) await this.records(out.records.facility, out.records.mode);
    const value = out.screen && !silent ? await this.screen(out.screen) : out.name ? this.host.numberOf(out.name.kind, out.name.id) : out.value;
    this.host.partyChanged();
    return {
      ...(value !== undefined ? { value } : {}), ...(out.strVars ? { strVars: out.strVars } : {}), ...(out.line !== undefined ? { line: out.line } : {}), ...(out.battle ? { battle: out.battle } : {}),
    };
  }

  /** Elegir a los que juegan, con la pantalla de siempre. */
  private async choose({ count, eligible, distinct }: NonNullable<ChallengeResult['choose']>): Promise<void> {
    let slots = await this.presenter.chooseHalfParty(count, { eligible, min: count, distinct });
    // En la Mansión, los dos de una pareja tienen que ser iguales: si no, se vuelve a elegir.
    while (slots && !distinct && !this.service.sameKind(slots)) slots = await this.presenter.chooseHalfParty(count, { eligible, min: count, distinct });
    this.service.chose(slots);
    await this.host.uncover();
  }

  /** Enseña una pantalla y dice lo que ha salido de ella. */
  private async screen(screen: NonNullable<ChallengeResult['screen']>): Promise<number> {
    switch (screen) {
      case 'rentals': {
        // Tres de los seis de alquiler, en el orden en que se eligen.
        const order = await this.presenter.factorySelect?.(await this.service.rentals()) ?? [0, 1, 2];
        await this.service.rented(order);
        await this.host.uncover();
        return 1;
      }
      case 'swap': {
        const picked = await this.presenter.factorySwap?.(this.service.party(), await this.service.beatenRivals()) ?? null;
        if (picked) await this.service.swapped(picked.player, picked.enemy);
        await this.host.uncover();
        return picked ? 1 : 0;
      }
      case 'hall': return this.hall();
      case 'arcade': return this.arcade();
      case 'heal': return this.counter(() => this.healDeals());
      case 'scout': return this.counter(() => this.scoutDeals());
    }
  }

  /** El tablero de la Mansión: la casilla del tipo contra el que se quiere luchar. */
  private async hall(): Promise<number> {
    const { hall, typeNames } = await this.data();
    const names = new Map(typeNames);
    const ranks = this.service.kept().cells ?? [];
    // La última casilla no tiene tipo: sale cualquiera.
    const cells = ranks.map((rank, i) => ({ type: hall.cells[i] ?? null, name: names.get(hall.cells[i] ?? '') ?? '???', rank }));
    const cell = await this.presenter.chooseHallCell?.({ cells, initial: this.service.run?.cell ?? 0, boss: this.service.bossNext, party: this.service.party() }) ?? 0;
    await this.service.chooseCell(cell);
    return cell;
  }

  /** El tablero del salón recreativo: lo que se pare bajo el cursor es lo que toca. */
  private async arcade(): Promise<number> {
    const data = await this.data();
    const panels = await this.service.board();
    const run = this.service.run;
    const delay = data.arcade.delays[run?.speed ?? 0] ?? 1;
    const at = await this.presenter.spinArcadeBoard?.({ panels, delay, random: run?.random ?? false }) ?? 0;
    const event = panels[at] ?? ARCADE_EVENT.nothing;
    await this.service.drawn(event);
    return event;
  }

  /** Los datos de los retos: aquí ya se sabe que los hay. */
  private async data(): Promise<ChallengeData> {
    return (await this.service.load()) as ChallengeData;
  }

  /** Un mostrador del Castillo: se compra hasta que se sale. Contesta los puntos que quedan. */
  private async counter(deals: () => Promise<Deal[]>): Promise<number> {
    for (;;) {
      const points = this.service.kept().points ?? 0;
      const list = await deals();
      const rows = list.map(({ label, price }) => ({ label, value: t('challenge.price', { points: String(price) }) }));
      const at = await this.presenter.chooseFromList({ title: t('challenge.points', { points: String(points) }), rows, cancellable: true });
      const deal = list[at];
      if (!deal) return points;
      // Sin puntos bastantes no se hace nada, y se puede elegir otra cosa.
      if (deal.price > points) await this.say(t('challenge.not_enough'));
      else if (await deal.buy() !== false) this.service.spend(deal.price);
    }
  }

  /** Los récords de una instalación (OpenFrontierRecords). En la Mansión se elige de qué Pokémon, de los que tienen alguno. */
  private async records(facility: ChallengeFacility, mode: number): Promise<void> {
    const kept = (facility === 'factory' ? [0, 1] : [0]).map((level) => this.service.kept(keptKey({ facility, mode, level })));
    if (facility !== 'hall') return this.board({ facility, mode, kept });
    const [hall] = kept as [ChallengeKept];
    const names = await Promise.all(Object.entries(hall.best ?? {}).map(async ([id, record]) => ({
      name: (await this.repository.getSpecies(SpeciesId(id))).name, record, streak: hall.species === id ? hall.streak : 0,
    })));
    const list = names.sort((a, b) => a.name.localeCompare(b.name));
    // Todavía no hay ninguno: los de la modalidad, a cero.
    if (list.length === 0) return this.board({ facility, mode, kept });
    for (;;) {
      const at = await this.presenter.chooseFromList({ title: t('challenge.which'), rows: list.map(({ name, record }) => ({ label: name, value: String(record) })), cancellable: true });
      const species = list[at];
      if (!species) return;
      await this.board({ facility, mode, kept, species });
    }
  }

  /** Enseña una pantalla de récords hasta que se pulsa un botón. */
  private async board(view: RecordsView): Promise<void> {
    await this.presenter.showTextWindow(RESULTS_WINDOW, recordLines(view).map(({ key, vars, x, y, align }) => ({ text: t(key, vars), x, y, align: align ?? 'left' })));
    await this.presenter.waitForButton?.();
    await this.presenter.closeTextWindow();
  }

  /** Dice una frase y espera a que se lea. */
  private async say(line: string): Promise<void> {
    await this.presenter.showMessage([line], { ask: 'none' });
    await this.presenter.closeMessage();
  }

  /** El rango de un mostrador del Castillo. */
  private rank(counter: number): number {
    return this.service.kept().ranks?.[counter] ?? 1;
  }

  /** Los renglones que ese rango permite, más el de subirlo. */
  private withRank(deals: readonly Deal[], counter: number): Deal[] {
    const rank = this.rank(counter);
    const price = rankPrice(counter, rank);
    const names = [t('challenge.rank_heal'), t('challenge.rank_rent'), t('challenge.rank_scout')];
    const up: Deal[] = price === null ? [] : [{
      label: names[counter] as string, price, rank,
      buy: () => this.service.keep({ ranks: [0, 1, 2].map((i) => this.rank(i) + (i === counter ? 1 : 0)) }),
    }];
    return [...deals.filter((deal) => deal.rank <= rank), ...up];
  }

  /** A quién, de los del equipo; `null` si se deja. */
  private async member(): Promise<number | null> {
    const names = await Promise.all(this.service.party().map((mon) => this.nameOf(mon)));
    const at = await this.presenter.choose(t('challenge.which'), names, { cancellable: true });
    return at >= 0 && at < names.length ? at : null;
  }

  /** Cómo se llama un Pokémon. */
  private async nameOf(mon: Pick<PokemonData, 'nickname' | 'speciesId'>): Promise<string> {
    return mon.nickname ?? (await this.repository.getSpecies(mon.speciesId)).name;
  }

  /** El mostrador del equipo propio: curar y alquilar objetos o bayas. */
  private async healDeals(): Promise<Deal[]> {
    const moves = await this.repository.getAllMoves();
    /** Los movimientos con todos sus PP. */
    const rested = (mon: PokemonData): PokemonData['moves'] => mon.moves.map((slot) => ({ ...slot, pp: maxPp(moves.get(slot.moveId) ?? { pp: slot.pp }, slot.ppUps) }));
    /** Le hace algo a uno del equipo, si le hace falta. */
    const care = (fix: (mon: PokemonData) => PokemonData) => async (): Promise<boolean> => {
      const at = await this.member();
      const mon = at === null ? undefined : this.service.party()[at];
      if (!mon) return false;
      const done = fix(mon);
      if (done.currentHp === mon.currentHp && done.moves.every((slot, i) => slot.pp === mon.moves[i]?.pp)) {
        await this.say(t('challenge.no_need'));
        return false;
      }
      this.service.setParty(this.service.party().map((m, i) => (i === at ? done : m)));
      return true;
    };
    const { castleItems, castleBerries } = await this.data();
    const heals: Deal[] = [
      { label: t('challenge.heal_hp'), ...HEAL_PRICES.hp, buy: care((mon) => ({ ...mon, currentHp: mon.stats.hp })) },
      { label: t('challenge.heal_pp'), ...HEAL_PRICES.pp, buy: care((mon) => ({ ...mon, moves: rested(mon) })) },
      { label: t('challenge.heal_all'), ...HEAL_PRICES.all, buy: care((mon) => ({ ...mon, currentHp: mon.stats.hp, moves: rested(mon) })) },
    ];
    // Los objetos van en sus dos listas; el precio lo cobra cada una.
    const rents: Deal[] = [
      { label: t('challenge.rent_berries'), price: 0, rank: 1, buy: () => this.rent(castleBerries) },
      { label: t('challenge.rent_items'), price: 0, rank: 1, buy: () => this.rent(castleItems) },
    ];
    // Cada uno de los dos rangos se sube aparte.
    return [...this.withRank(heals, CASTLE_COUNTERS.heal), ...this.withRank(rents, CASTLE_COUNTERS.rent)];
  }

  /** Una lista de objetos de alquiler: el que se elige se lo lleva uno del equipo. */
  private async rent(stock: readonly CastleItem[]): Promise<void> {
    const open = stock.filter((one) => one.rank <= this.rank(CASTLE_COUNTERS.rent));
    const names = await Promise.all(open.map(async ({ item }) => (await this.repository.getItem(ItemId(item))).name));
    const at = await this.presenter.chooseFromList({ rows: open.map(({ price }, i) => ({ label: names[i] as string, detail: t('challenge.price', { points: String(price) }) })), cancellable: true });
    const picked = open[at];
    if (!picked) return;
    if (picked.price > (this.service.kept().points ?? 0)) return this.say(t('challenge.not_enough'));
    const slot = await this.member();
    if (slot === null) return;
    this.service.setParty(this.service.party().map((mon, i) => (i === slot ? { ...mon, heldItemId: ItemId(picked.item) } : mon)));
    this.service.spend(picked.price);
  }

  /** El mostrador del rival: saber quién viene y cambiarle el nivel. */
  private async scoutDeals(): Promise<Deal[]> {
    const deals: Deal[] = [
      { label: t('challenge.scout_identity'), ...SCOUT_PRICES.identity, buy: () => this.rival(async (_, mon) => this.say(await this.nameOf(mon))) },
      { label: t('challenge.scout_summary'), ...SCOUT_PRICES.summary, buy: () => this.rival((_, mon) => this.say(t('challenge.summary', {
        hp: String(mon.stats.hp), attack: String(mon.stats.attack), defense: String(mon.stats.defense), spAttack: String(mon.stats.spAttack), spDefense: String(mon.stats.spDefense), speed: String(mon.stats.speed),
      }))) },
      { label: t('challenge.scout_moves'), ...SCOUT_PRICES.moves, buy: () => this.rival(async (_, mon) => this.say((await Promise.all(mon.moves.map(async (slot) => (await this.repository.getMove(slot.moveId as MoveId)).name))).join('\n'))) },
      { label: t('challenge.level_up'), ...SCOUT_PRICES.level, buy: () => this.rival((at) => this.shift(at, LEVEL_STEP)) },
      { label: t('challenge.level_down'), ...SCOUT_PRICES.level, buy: () => this.rival((at) => this.shift(at, -LEVEL_STEP)) },
    ];
    return this.withRank(deals, CASTLE_COUNTERS.scout);
  }

  /** Elige uno de los tres rivales (por su puesto: no se sabe quiénes son) y hace algo con él. `false` si se deja. */
  private async rival(then: (at: number, mon: PokemonData) => Promise<boolean | void> | boolean | void): Promise<boolean> {
    const rivals = this.service.run?.rivals ?? [];
    const at = await this.presenter.choose(t('challenge.which'), rivals.map((_, i) => t('challenge.rival', { number: String(i + 1) })), { cancellable: true });
    const rival = rivals[at];
    if (!rival) return false;
    return (await then(at, await this.service.build(rival))) !== false;
  }

  /** Le cambia el nivel a un rival, una sola vez hacia cada lado. */
  private async shift(at: number, by: number): Promise<boolean> {
    const rivals: readonly ChallengeRival[] = this.service.run?.rivals ?? [];
    const now = rivals[at]?.level ?? 0;
    // Solo hay tres niveles: el normal, el de más y el de menos.
    if ((now > 50 && by > 0) || (now < 50 && by < 0)) {
      await this.say(t('challenge.no_need'));
      return false;
    }
    this.service.update({ rivals: rivals.map((rival, i) => (i === at ? { ...rival, level: now + by } : rival)) });
    return true;
  }
}
