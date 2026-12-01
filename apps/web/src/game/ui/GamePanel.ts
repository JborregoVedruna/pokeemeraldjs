import { fieldMovesOf, type RegionMapData, type BattleCatalog, type GameApplication, type GameCommand, type GameConfig, type InventoryData, type PlayerStateData, type PokemonData, type PokenavView, type SaveSlotSummary } from '@pokejs/core';
import { BUTTON_DANGER, BUTTON_PRIMARY, BUTTON_SOFT, formatDate, formatMapName, formatPlayTime, h } from './dom';
import { PokedexView } from './PokedexView';
import { SummaryView } from './SummaryView';
import { TrainerCardView } from './TrainerCardView';

type Tab = 'party' | 'bag' | 'pokedex' | 'card' | 'save' | 'pokenav';
export const SAVE_SLOTS = ['ranura-1', 'ranura-2', 'ranura-3'] as const;
const LAST_SLOT_KEY = 'pokejs.lastSlot';
/** Medallas de Hoenn por orden (FLAG_BADGE01_GET…). */
const BADGE_NAMES = ['Piedra', 'Puño', 'Dinamo', 'Calor', 'Equilibrio', 'Pluma', 'Mente', 'Lluvia'] as const;

const STATUS: Record<string, { label: string; cls: string }> = {
  sleep: { label: 'DOR', cls: 'bg-neutral-500' },
  poison: { label: 'ENV', cls: 'bg-purple-600' },
  toxic: { label: 'ENV', cls: 'bg-purple-800' },
  burn: { label: 'QUE', cls: 'bg-orange-600' },
  freeze: { label: 'CON', cls: 'bg-sky-500' },
  frostbite: { label: 'HEL', cls: 'bg-sky-500' },
  paralysis: { label: 'PAR', cls: 'bg-yellow-500 text-black' },
};

export const getLastSlot = (): string | null => {
  try {
    return localStorage.getItem(LAST_SLOT_KEY);
  } catch {
    return null;
  }
};
export const setLastSlot = (slot: string): void => {
  try {
    localStorage.setItem(LAST_SLOT_KEY, slot);
  } catch {
    /* navegación privada: sin preferencia persistente */
  }
};

/**
 * Panel lateral / cajón de la web. Se alimenta solo de eventos de dominio
 * (party.changed, inventory.changed, game.loaded…) y envía comandos al bus.
 */
export class GamePanel {
  private player: PlayerStateData | null = null;
  private party: readonly PokemonData[] = [];
  private inventory: InventoryData | null = null;
  private saves: readonly SaveSlotSummary[] = [];
  private open = false;
  private choosingItemTarget: string | null = null;
  /** MT/MO elegida para un Pokémon con 4 movimientos: falta decir cuál olvida. */
  private forgetting: { itemId: string; uid: string } | null = null;
  private playTimer: number | undefined;
  /** Llamada en curso del MATCH CALL: contacto y páginas que faltan. */
  private call: { name: string; pages: readonly string[]; page: number } | null = null;
  /** Resolución pendiente de un POKéNAV abierto por un script (tutorial). */
  private pokenavClosed: (() => void) | null = null;
  /** Para los movimientos de campo del equipo (Corte, Vuelo, Destello…). */
  private config: GameConfig | null = null;
  private regionMapData: RegionMapData | null = null;
  /** Pokémon del equipo cuya ficha (DATOS) se está viendo. */
  private summaryUid: string | null = null;
  private readonly pokedex: PokedexView;
  private readonly card: TrainerCardView;
  private readonly summary: SummaryView;

  private readonly root: HTMLElement;
  private readonly backdrop: HTMLElement | null;
  private readonly status: HTMLElement | null;
  private readonly sections: Record<Tab, HTMLElement>;

  constructor(
    private readonly app: GameApplication,
    private readonly catalog: BattleCatalog,
    private readonly assetsBase: string,
    private readonly onNewGame: () => void,
  ) {
    const root = document.querySelector<HTMLElement>('[data-panel]');
    if (!root) throw new Error('Falta el panel en la página');
    this.root = root;
    this.backdrop = document.querySelector('[data-panel-backdrop]');
    this.status = root.querySelector('[data-status]');
    const section = (t: Tab) => root.querySelector<HTMLElement>(`[data-tab-panel="${t}"]`)!;
    this.sections = { party: section('party'), bag: section('bag'), pokedex: section('pokedex'), card: section('card'), save: section('save'), pokenav: section('pokenav') };
    this.pokedex = new PokedexView(this.sections.pokedex, catalog, assetsBase);
    this.card = new TrainerCardView(this.sections.card, catalog, BADGE_NAMES);
    this.summary = new SummaryView(app, catalog, assetsBase);

    root.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((b) => b.addEventListener('click', () => this.showTab(b.dataset['tab'] as Tab)));
    root.querySelector('[data-panel-close]')?.addEventListener('click', () => this.setOpen(false));
    this.backdrop?.addEventListener('click', () => this.setOpen(false));
    document.querySelector('[data-panel-open]')?.addEventListener('click', () => this.setOpen(true, 'party'));

    this.subscribe();
    this.render();
    void Promise.all([app.queries.gameConfig(), app.queries.regionMap()]).then(([config, map]) => {
      this.config = config;
      this.regionMapData = map;
      this.render();
    });
  }

  // ------------------------------------------------------------- estado

  private subscribe(): void {
    const { events } = this.app;
    const setPlayer = (p: PlayerStateData) => {
      this.player = p;
      this.party = p.party;
      this.inventory = p.inventory;
      this.render();
    };
    events.subscribe('game.new_game', (e) => setPlayer(e.player));
    events.subscribe('player.updated', (e) => {
      this.player = e.player;
      this.inventory = e.player.inventory;
      this.renderTrainer();
      this.renderBag();
      void this.renderPokenav();
    });
    events.subscribe('game.loaded', (e) => {
      setPlayer(e.player);
      this.say(`Partida cargada (${e.slot.replace('ranura-', 'ranura ')}).`);
    });
    events.subscribe('party.changed', (e) => {
      this.party = e.party;
      this.renderParty();
      this.renderBag();
    });
    events.subscribe('inventory.changed', (e) => {
      this.inventory = e.inventory;
      this.renderBag();
    });
    events.subscribe('map.changed', () => {
      this.renderSave();
      void this.renderPokenav();
    });
    events.subscribe('game.saved', (e) => {
      setLastSlot(e.slot);
      this.say(`Partida guardada · ${formatDate(e.savedAt)}`);
      void this.refreshSaves();
    });
    events.subscribe('save.deleted', () => void this.refreshSaves());
    events.subscribe('game.error', (e) => this.say(e.message));
    // Start/Select desde el mando abren el panel; si ya está abierto (lo abrió el propio panel) no se cambia de pestaña.
    events.subscribe('menu.opened', (e) => {
      if (this.open) return;
      if (e.menu === 'start') this.setOpen(true, 'save', false);
      if (e.menu === 'party') this.setOpen(true, 'party', false);
    });
    events.subscribe('battle.started', () => this.renderParty());
    void this.refreshSaves();
  }

  async refreshSaves(): Promise<void> {
    this.saves = await this.app.queries.listSaves();
    this.renderSave();
  }

  // ------------------------------------------------------- abrir / cerrar

  /** En móvil es un cajón; mientras está abierto el jugador no se mueve. */
  setOpen(open: boolean, tab?: Tab, notify = true): void {
    if (tab) this.showTab(tab);
    if (this.open === open) return;
    this.open = open;
    this.root.classList.toggle('translate-y-full', !open);
    this.backdrop?.classList.toggle('opacity-0', !open);
    this.backdrop?.classList.toggle('pointer-events-none', !open);
    if (open) {
      if (notify) void this.dispatch({ type: 'ui.open_menu', menu: 'party' });
      this.playTimer = window.setInterval(() => this.renderPlayTime(), 15_000);
    } else {
      if (this.pokenavClosed) this.closePokenav();
      window.clearInterval(this.playTimer);
      void this.dispatch({ type: 'ui.close_menu', menu: 'party' });
    }
  }

  private showTab(tab: Tab): void {
    this.choosingItemTarget = null;
    this.root.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset['tab'] === tab)));
    (Object.keys(this.sections) as Tab[]).forEach((t) => {
      this.sections[t].classList.toggle('hidden', t !== tab);
      this.sections[t].classList.toggle('flex', t === tab);
    });
    this.render();
  }

  // -------------------------------------------------------------- render

  private render(): void {
    this.renderTrainer();
    this.renderParty();
    this.renderBag();
    this.renderPokedex();
    this.card.render(this.player, this.config, this.app.queries.playTimeMs());
    this.renderSave();
    void this.renderPokenav();
  }

  private renderPokedex(): void {
    const flag = this.config?.flags.pokedex;
    const has = !!this.player && !!flag && this.player.flags.includes(flag);
    const tab = this.root.querySelector<HTMLButtonElement>('[data-tab="pokedex"]');
    if (tab) tab.hidden = !has;
    if (has) this.pokedex.render(this.player, this.config, this.regionMapData);
    else this.sections.pokedex.replaceChildren(h('p', { class: 'text-sm text-white/50' }, 'Todavía no tienes la POKéDEX.'));
  }

  /** Abre el POKéNAV desde un script y espera a que el jugador lo cierre. */
  openPokenav(): Promise<void> {
    this.pokenavClosed?.();
    this.setOpen(true, 'pokenav', false);
    return new Promise((resolve) => {
      this.pokenavClosed = resolve;
      void this.renderPokenav();
    });
  }

  private closePokenav(): void {
    const resolve = this.pokenavClosed;
    this.pokenavClosed = null;
    this.call = null;
    resolve?.();
    void this.renderPokenav();
  }

  /** POKéNAV: mapa de Hoenn con la posición del jugador y lista del MATCH CALL. */
  private async renderPokenav(): Promise<void> {
    const el = this.sections.pokenav;
    const view = this.player ? await this.app.pokenav.view() : null;
    const tab = this.root.querySelector<HTMLButtonElement>('[data-tab="pokenav"]');
    if (tab) tab.hidden = !view;
    if (!view) {
      el.replaceChildren(h('p', { class: 'text-sm text-white/50' }, 'Todavía no tienes el POKéNAV.'));
      return;
    }
    el.replaceChildren(
      ...(this.pokenavClosed ? [h('button', { class: BUTTON_PRIMARY, onClick: () => this.closePokenav() }, 'Cerrar POKéNAV')] : []),
      this.regionMap(view),
      h('h3', { class: 'pt-1 text-xs font-semibold tracking-wide text-white/70' }, 'MATCH CALL'),
      ...(this.call ? [this.callBox(this.call)] : []),
      ...view.contacts.map((c) =>
        h('div', { class: 'flex items-center justify-between gap-2 rounded-xl bg-panel-soft p-2' },
          h('div', { class: 'min-w-0' },
            h('div', { class: 'truncate text-sm font-semibold' }, c.name),
            h('div', { class: 'text-[11px] text-white/50' }, [c.desc, c.location].filter(Boolean).join(' · ')),
          ),
          h('button', { class: BUTTON_SOFT, disabled: !!this.call || this.app.session.mode !== 'overworld', onClick: () => void this.startCall(c.id, c.name) }, 'Llamar'),
        ),
      ),
    );
  }

  private regionMap(view: PokenavView): HTMLElement {
    const { data, position, gender } = view.map;
    const box = h('div', { class: 'relative w-full overflow-hidden rounded-xl ring-1 ring-white/10', style: 'aspect-ratio:240/160;image-rendering:pixelated' },
      h('img', { class: 'absolute inset-0 h-full w-full', style: 'image-rendering:pixelated' }),
    );
    const img = box.querySelector('img');
    if (img) {
      img.src = `${this.assetsBase}/${data.image}`;
      img.alt = 'Mapa de Hoenn';
    }
    if (position) {
      const x = ((data.origin.x + position.cellX) * data.cellSize) / 240;
      const y = ((data.origin.y + position.cellY) * data.cellSize) / 160;
      const icon = h('img', { class: 'absolute', style: `left:${(x * 100).toFixed(2)}%;top:${(y * 100).toFixed(2)}%;width:${(16 / 240) * 100}%;transform:translate(-25%,-25%);image-rendering:pixelated` });
      icon.src = `${this.assetsBase}/${data.playerIcons[gender]}`;
      icon.alt = '';
      box.append(icon, h('div', { class: 'absolute bottom-1 left-2 rounded bg-black/60 px-1.5 text-[11px]' }, position.section.name));
    }
    return box;
  }

  private callBox(call: { name: string; pages: readonly string[]; page: number }): HTMLElement {
    const last = call.page >= call.pages.length - 1;
    return h('div', { class: 'rounded-xl bg-white/90 p-3 text-sm text-neutral-900' },
      h('div', { class: 'mb-1 text-[11px] font-semibold text-neutral-500' }, `Llamando a ${call.name}…`),
      h('p', { class: 'whitespace-pre-line' }, call.pages[call.page] ?? ''),
      h('div', { class: 'mt-2 flex justify-end' },
        h('button', {
          class: BUTTON_PRIMARY,
          onClick: () => {
            this.call = last ? null : { ...call, page: call.page + 1 };
            void this.renderPokenav();
          },
        }, last ? 'Colgar' : 'Siguiente'),
      ),
    );
  }

  private async startCall(contactId: string, name: string): Promise<void> {
    const pages = await this.app.pokenav.call(contactId);
    this.call = { name, pages: pages.length > 0 ? pages : ['…'], page: 0 };
    await this.renderPokenav();
  }

  /** Línea de resumen: nombre, dinero y medallas. */
  private renderTrainer(): void {
    const el = this.root.querySelector<HTMLElement>('[data-trainer]');
    const p = this.player;
    if (!el) return;
    if (!p) {
      el.textContent = '';
      return;
    }
    const badges = p.badges
      .map((b) => BADGE_NAMES[Number(b.replace('badge', '')) - 1])
      .filter((b): b is (typeof BADGE_NAMES)[number] => Boolean(b));
    el.textContent = `${p.name} · ${p.money.toLocaleString('es-ES')} ₽ · ${badges.length > 0 ? `Medallas: ${badges.join(', ')}` : 'Sin medallas'}`;
  }

  private renderParty(): void {
    const el = this.sections.party;
    if (this.party.length === 0) {
      el.replaceChildren(h('p', { class: 'text-sm text-white/50' }, 'Sin partida cargada.'));
      return;
    }
    const inBattle = this.app.session.mode === 'battle';
    const viewing = this.party.find((p) => p.uid === this.summaryUid);
    if (viewing) {
      el.replaceChildren(this.summary.render(viewing, this.regionMapData, () => { this.summaryUid = null; this.renderParty(); }, () => this.renderParty()));
      return;
    }
    el.replaceChildren(
      ...this.party.map((p, i) =>
        h(
          'div',
          { class: `flex items-center gap-3 rounded-xl p-2 ${i === 0 ? 'bg-shell/40 ring-1 ring-shell-light/50' : 'bg-panel-soft'}` },
          this.icon(p, i === 0),
          h('div', { class: 'min-w-0 flex-1' },
            h('div', { class: 'flex items-baseline justify-between gap-2' },
              h('button', { class: 'truncate text-left text-sm font-semibold hover:underline', title: 'Ver datos', onClick: () => { this.summaryUid = p.uid; this.renderParty(); } }, this.speciesName(p)),
              h('span', { class: 'shrink-0 text-xs text-white/60' }, `Nv ${p.level}`),
            ),
            this.hpBar(p),
            h('div', { class: 'mt-0.5 flex items-center justify-between text-[11px] text-white/50' },
              h('span', {}, `${p.currentHp}/${p.stats.hp} PS`),
              this.statusTag(p),
            ),
          ),
          this.fieldMoveButtons(p, i, inBattle),
          h('div', { class: 'flex flex-col gap-1' },
            h('button', { class: BUTTON_SOFT, title: 'Subir', ariaLabel: 'Subir', disabled: i === 0 || inBattle, onClick: () => this.reorder(i, i - 1) }, '▲'),
            h('button', { class: BUTTON_SOFT, title: 'Bajar', ariaLabel: 'Bajar', disabled: i === this.party.length - 1 || inBattle, onClick: () => this.reorder(i, i + 1) }, '▼'),
          ),
        ),
      ),
      h('p', { class: 'pt-1 text-[11px] text-white/40' }, 'El primero del equipo es el que sale a combatir.'),
    );
  }

  /** Botones de los movimientos de campo que conoce (fuera de combate). */
  private fieldMoveButtons(p: PokemonData, index: number, inBattle: boolean): HTMLElement | null {
    const config = this.config;
    if (!config || inBattle || this.app.session.mode !== 'overworld') return null;
    const moves = fieldMovesOf(p, config);
    if (moves.length === 0) return null;
    return h('div', { class: 'flex max-w-[7rem] flex-wrap justify-end gap-1' },
      ...moves.map((key) => {
        const move = config.fieldMoves[key]?.move ?? '';
        return h('button', { class: BUTTON_SOFT, onClick: () => void this.useFieldMove(index, key) }, this.catalog.moves.get(move as never)?.name ?? move);
      }),
    );
  }

  private async useFieldMove(partyIndex: number, fieldMove: string): Promise<void> {
    this.setOpen(false);
    await this.dispatch({ type: 'party.field_move', partyIndex, fieldMove });
  }

  private renderBag(): void {
    const el = this.sections.bag;
    const inv = this.inventory;
    const stacks = inv ? [...inv.items, ...inv.poke_balls, ...inv.tm_hm, ...inv.berries, ...inv.key_items] : [];
    if (stacks.length === 0) {
      el.replaceChildren(h('p', { class: 'text-sm text-white/50' }, inv ? 'La mochila está vacía.' : 'Sin partida cargada.'));
      return;
    }
    el.replaceChildren(
      ...stacks.map((stack) => {
        const item = this.catalog.items.get(stack.itemId);
        const usable = !!item && (item.usage === 'field' || item.usage === 'both');
        // Repelente, Cuerda Huida, cañas y bicis se usan sin elegir Pokémon.
        const needsTarget = !!item && !['repel', 'escape', 'fishing', 'bike'].includes(item.effect.kind);
        // Objetos clave que se pueden registrar para SELECT (bicis, cañas…).
        const registrable = stack.itemId !== undefined && item?.pocket === 'key_items' && usable;
        const registered = this.app.session.player?.data.registeredItem === stack.itemId;
        const choosing = this.choosingItemTarget === stack.itemId;
        const teach = item?.effect.kind === 'teach_move' ? item.effect.moveId : null;
        const forgetting = this.forgetting?.itemId === stack.itemId ? this.party.find((p) => p.uid === this.forgetting?.uid) : undefined;
        return h(
          'div',
          { class: 'rounded-xl bg-panel-soft p-3' },
          h('div', { class: 'flex items-center justify-between gap-2' },
            h('span', { class: 'text-sm font-semibold' }, item?.name ?? stack.itemId),
            h('span', { class: 'text-xs text-white/60' }, `x${stack.quantity}`),
          ),
          item ? h('p', { class: 'mt-1 text-[11px] leading-snug text-white/50' }, item.description) : null,
          usable
            ? h('div', { class: 'mt-2 flex flex-wrap gap-1.5' },
                ...(forgetting
                  ? [
                      h('span', { class: 'w-full text-[11px] text-white/60' }, `${this.speciesName(forgetting)} ya conoce 4 movimientos. ¿Cuál olvida?`),
                      ...forgetting.moves.map((m, i) =>
                        h('button', { class: BUTTON_PRIMARY, onClick: () => this.useItem(stack.itemId, forgetting.uid, i) }, this.catalog.moves.get(m.moveId)?.name ?? m.moveId),
                      ),
                      h('button', { class: BUTTON_SOFT, onClick: () => { this.forgetting = null; this.renderBag(); } }, 'Cancelar'),
                    ]
                  : choosing
                  ? [
                      ...this.party.map((p) => {
                        // MT/MO: solo los compatibles que aún no conocen el movimiento.
                        const knows = teach !== null && p.moves.some((m) => m.moveId === teach);
                        const compatible = teach === null || (this.catalog.species.get(p.speciesId)?.teachableMoves?.includes(teach as never) ?? false);
                        return h('button', {
                          class: BUTTON_PRIMARY,
                          disabled: !compatible || knows,
                          title: knows ? 'Ya lo conoce' : compatible ? '' : 'No puede aprenderlo',
                          onClick: () => {
                            if (teach !== null && p.moves.length >= 4) {
                              this.choosingItemTarget = null;
                              this.forgetting = { itemId: stack.itemId, uid: p.uid };
                              return this.renderBag();
                            }
                            void this.useItem(stack.itemId, p.uid);
                          },
                        }, this.speciesName(p));
                      }),
                      h('button', { class: BUTTON_SOFT, onClick: () => { this.choosingItemTarget = null; this.renderBag(); } }, 'Cancelar'),
                    ]
                  : [
                      h('button', {
                        class: BUTTON_SOFT,
                        onClick: () => {
                          if (!needsTarget) return void this.useItem(stack.itemId, null);
                          this.choosingItemTarget = stack.itemId;
                          this.renderBag();
                        },
                      }, teach ? 'Enseñar' : 'Usar'),
                      ...(registrable
                        ? [h('button', {
                            class: registered ? BUTTON_PRIMARY : BUTTON_SOFT,
                            title: 'Se usa con SELECT',
                            onClick: async () => {
                              await this.dispatch({ type: 'item.register', itemId: stack.itemId as never });
                              this.renderBag();
                            },
                          }, registered ? 'Registrado (SELECT)' : 'Registrar')]
                        : []),
                    ]),
              )
            : null,
        );
      }),
    );
  }

  private renderSave(): void {
    const el = this.sections.save;
    const p = this.player;
    const bySlot = new Map(this.saves.map((s) => [s.slot, s]));
    const inBattle = this.app.session.mode === 'battle';
    const summary = p
        ? h('div', { class: 'rounded-xl bg-panel-soft p-3 text-sm' },
            h('div', { class: 'flex justify-between' }, h('span', { class: 'font-semibold' }, p.name), h('span', { class: 'text-white/60', dataset: { playtime: '' } }, `⏱ ${formatPlayTime(this.app.queries.playTimeMs())}`)),
            h('div', { class: 'mt-1 text-xs text-white/50' }, formatMapName(this.app.queries.player()?.location.mapId ?? p.location.mapId)),
          )
        : null;
    el.replaceChildren(
      ...(summary ? [summary] : []),
      ...SAVE_SLOTS.map((slot, i) => {
        const save = bySlot.get(slot);
        return h(
          'div',
          { class: 'rounded-xl bg-panel-soft p-3' },
          h('div', { class: 'flex items-center justify-between' },
            h('span', { class: 'text-sm font-semibold' }, `Ranura ${i + 1}`),
            save ? h('span', { class: 'text-[11px] text-white/50' }, formatDate(save.savedAt)) : h('span', { class: 'text-[11px] text-white/30' }, 'Vacía'),
          ),
          save
            ? h('p', { class: 'mt-1 text-xs text-white/60' }, `${save.playerName} · ${formatMapName(save.mapId)} · ⏱ ${formatPlayTime(save.playTimeMs)}`)
            : null,
          h('div', { class: 'mt-2 flex flex-wrap gap-1.5' },
            h('button', { class: BUTTON_PRIMARY, disabled: !p || inBattle, onClick: () => this.save(slot, !!save) }, 'Guardar aquí'),
            h('button', { class: BUTTON_SOFT, disabled: !save || inBattle, onClick: () => this.load(slot) }, 'Cargar'),
            h('button', { class: BUTTON_DANGER, disabled: !save, onClick: () => this.remove(slot) }, 'Borrar'),
          ),
        );
      }),
      h('button', { class: `${BUTTON_SOFT} mt-1 py-2`, disabled: inBattle, onClick: () => this.newGame() }, 'Nueva partida'),
    );
  }

  private renderPlayTime(): void {
    const el = this.sections.save.querySelector<HTMLElement>('[data-playtime]');
    if (el) el.textContent = `⏱ ${formatPlayTime(this.app.queries.playTimeMs())}`;
  }

  // ------------------------------------------------------------ acciones

  private async reorder(from: number, to: number): Promise<void> {
    await this.dispatch({ type: 'party.reorder', from, to });
  }

  private async useItem(itemId: string, targetUid: string | null, forgetMoveIndex: number | null = null): Promise<void> {
    this.choosingItemTarget = null;
    this.forgetting = null;
    const ok = await this.dispatch({ type: 'item.use', itemId: itemId as never, targetUid: targetUid as never, forgetMoveIndex });
    const item = this.catalog.items.get(itemId);
    if (ok && item?.effect.kind === 'teach_move') {
      const mon = this.party.find((p) => p.uid === targetUid);
      this.say(`${mon ? this.speciesName(mon) : 'Tu POKéMON'} ha aprendido ${this.catalog.moves.get(item.effect.moveId as never)?.name ?? item.effect.moveId}.`);
    } else if (ok) this.say(`Has usado ${item?.name ?? itemId}.`);
    this.renderBag();
  }

  private async save(slot: string, overwrite: boolean): Promise<void> {
    if (overwrite && !confirm('¿Sobrescribir la partida guardada en esta ranura?')) return;
    await this.dispatch({ type: 'game.save', slot });
  }

  private async load(slot: string): Promise<void> {
    if (this.player && !confirm('¿Cargar esta partida? Se perderá lo que no hayas guardado.')) return;
    if (await this.dispatch({ type: 'game.load', slot })) {
      setLastSlot(slot);
      this.setOpen(false);
    }
  }

  private async remove(slot: string): Promise<void> {
    if (!confirm('¿Borrar esta partida? No se puede deshacer.')) return;
    await this.dispatch({ type: 'game.delete_save', slot });
    this.say('Partida borrada.');
  }

  private newGame(): void {
    if (this.player && !confirm('¿Empezar una partida nueva? Se perderá lo que no hayas guardado.')) return;
    this.setOpen(false);
    this.onNewGame();
  }

  private async dispatch(command: GameCommand): Promise<boolean> {
    const result = await this.app.commands.dispatch(command);
    if (!result.ok && result.error.code !== 'command.unhandled') this.say(result.error.message);
    return result.ok;
  }

  // ---------------------------------------------------------- utilidades

  private say(message: string): void {
    if (this.status) this.status.textContent = message;
  }

  private speciesName(p: PokemonData): string {
    return p.nickname ?? this.catalog.species.get(p.speciesId)?.name ?? p.speciesId;
  }

  private icon(p: PokemonData, bouncing: boolean): HTMLElement {
    const sprite = this.catalog.species.get(p.speciesId)?.sprites.icon;
    return h('div', {
      class: `pkmn-icon shrink-0 ${bouncing ? 'is-bouncing' : ''} ${p.currentHp === 0 ? 'opacity-40 grayscale' : ''}`,
      style: sprite ? `background-image:url("${this.assetsBase}/${sprite}")` : '',
    });
  }

  private hpBar(p: PokemonData): HTMLElement {
    const ratio = p.stats.hp > 0 ? p.currentHp / p.stats.hp : 0;
    const color = ratio > 0.5 ? 'bg-emerald-400' : ratio > 0.2 ? 'bg-amber-400' : 'bg-red-500';
    return h('div', { class: 'mt-1 h-1.5 w-full overflow-hidden rounded-full bg-black/50' },
      h('div', { class: `h-full ${color} transition-[width] duration-500`, style: `width:${Math.round(ratio * 100)}%` }),
    );
  }

  private statusTag(p: PokemonData): HTMLElement | null {
    if (p.currentHp === 0) return h('span', { class: 'rounded bg-neutral-700 px-1 text-[10px] font-bold' }, 'DEB');
    const s = STATUS[p.status.kind];
    return s ? h('span', { class: `rounded px-1 text-[10px] font-bold ${s.cls}` }, s.label) : null;
  }
}
