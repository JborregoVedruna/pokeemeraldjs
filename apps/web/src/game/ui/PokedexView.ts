import { PlayerState, pokedexSummary, type BattleCatalog, type GameConfig, type PlayerStateData, type RegionMapData, type Species } from '@pokejs/core';
import { BUTTON_SOFT, h } from './dom';

type DexMode = 'regional' | 'national';

const pad3 = (n: number): string => String(n).padStart(3, '0');
const typeLabel = (t: string): string => t.toUpperCase();

/**
 * Pokédex (pokedex.c): lista por número con vistos y capturados, regional o nacional
 * (si está activada), y la ficha de cada especie con su descripción y sus áreas.
 */
export class PokedexView {
  private mode: DexMode = 'regional';
  private selected: string | null = null;

  constructor(
    private readonly el: HTMLElement,
    private readonly catalog: BattleCatalog,
    private readonly assetsBase: string,
  ) {}

  private last: [PlayerStateData | null, GameConfig | null, RegionMapData | null] | null = null;

  render(player: PlayerStateData | null, config: GameConfig | null, regionMap: RegionMapData | null): void {
    this.last = [player, config, regionMap];
    if (!player || !config) {
      this.el.replaceChildren(h('p', { class: 'text-sm text-white/50' }, 'Sin partida cargada.'));
      return;
    }
    const species = [...this.catalog.species.values()];
    const state = PlayerState.fromJSON(player);
    const summary = pokedexSummary(state, species, config.regionalDexSize);
    const seen = new Set(player.pokedex.seen as readonly string[]);
    const caught = new Set(player.pokedex.caught as readonly string[]);
    const national = !!config.pokedex.nationalFlag && state.hasFlag(config.pokedex.nationalFlag);
    if (!national) this.mode = 'regional';

    const selected = this.selected ? this.catalog.species.get(this.selected) : undefined;
    if (selected && seen.has(selected.id)) {
      this.el.replaceChildren(this.detail(selected, caught.has(selected.id), regionMap));
      return;
    }

    const numberOf = (s: Species): number | undefined => (this.mode === 'regional' ? s.regionalDex : s.nationalDex);
    const byNumber = new Map<number, Species>();
    for (const s of species) {
      const n = numberOf(s);
      if (n !== undefined && n > 0) byNumber.set(n, s);
    }
    // Como en el original, la lista llega hasta el último número visto.
    const last = Math.max(0, ...[...byNumber].filter(([, s]) => seen.has(s.id)).map(([n]) => n));
    const counts = this.mode === 'regional' ? summary.regional : summary.national;
    const title = this.mode === 'regional' ? `POKéDEX de ${config.pokedex.regionalName}` : 'POKéDEX NACIONAL';

    this.el.replaceChildren(
      h('div', { class: 'flex items-center justify-between gap-2' },
        h('h3', { class: 'text-xs font-semibold tracking-wide text-white/80' }, title),
        national
          ? h('button', { class: BUTTON_SOFT, onClick: () => { this.mode = this.mode === 'regional' ? 'national' : 'regional'; this.render(player, config, regionMap); } },
              this.mode === 'regional' ? 'Nacional' : config.pokedex.regionalName)
          : null,
      ),
      h('p', { class: 'text-[11px] text-white/60' }, `Vistos: ${counts.seen} · Capturados: ${counts.caught}`),
      last === 0
        ? h('p', { class: 'text-sm text-white/50' }, 'Todavía no has visto ningún POKéMON.')
        : h('ol', { class: 'flex flex-col gap-0.5' },
            ...Array.from({ length: last }, (_, i) => {
              const n = i + 1;
              const s = byNumber.get(n);
              const known = s && seen.has(s.id);
              return h('li', {},
                h('button', {
                  class: `flex w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-xs ${known ? 'bg-panel-soft hover:bg-white/10' : 'text-white/30'}`,
                  disabled: !known,
                  onClick: () => { if (s) { this.selected = s.id; this.render(player, config, regionMap); } },
                },
                  h('span', { class: 'w-8 font-mono text-white/50' }, pad3(n)),
                  known && s ? this.icon(s) : h('span', { class: 'inline-block h-6 w-6' }),
                  h('span', { class: 'flex-1 truncate' }, known && s ? s.name.toUpperCase() : '----------'),
                  known && s && caught.has(s.id) ? h('span', { class: 'text-[10px] text-amber-300', title: 'Capturado' }, '●') : null,
                ),
              );
            }),
          ),
    );
  }

  private icon(s: Species): HTMLElement {
    return h('span', {
      class: 'inline-block h-6 w-6 shrink-0 bg-no-repeat',
      style: `background-image:url(${this.assetsBase}/${s.sprites.icon});background-size:24px 48px;image-rendering:pixelated`,
    });
  }

  private detail(s: Species, caught: boolean, regionMap: RegionMapData | null): HTMLElement {
    const number = this.mode === 'regional' ? s.regionalDex ?? 0 : s.nationalDex;
    return h('div', { class: 'flex flex-col gap-2' },
      h('button', { class: `${BUTTON_SOFT} self-start`, onClick: () => { this.selected = null; this.rerender(); } }, '← Lista'),
      h('div', { class: 'flex items-center gap-3 rounded-xl bg-panel-soft p-2' },
        h('div', {
          class: 'h-24 w-24 shrink-0 rounded-lg bg-white/90 bg-no-repeat',
          style: `background-image:url(${this.assetsBase}/${s.sprites.front});background-size:96px auto;background-position:0 0;image-rendering:pixelated`,
        }),
        h('div', { class: 'min-w-0 text-xs' },
          h('div', { class: 'text-sm font-semibold' }, `Nº ${pad3(number)} ${s.name.toUpperCase()}`),
          h('div', { class: 'text-white/60' }, s.category ? `POKéMON ${s.category.toUpperCase()}` : ''),
          caught
            ? h('div', { class: 'mt-1 flex flex-col gap-0.5' },
                h('span', {}, `Tipo: ${s.types.map(typeLabel).join(' / ')}`),
                h('span', {}, `Altura: ${(s.heightDm / 10).toLocaleString('es-ES')} m`),
                h('span', {}, `Peso: ${(s.weightHg / 10).toLocaleString('es-ES')} kg`),
              )
            : h('span', { class: 'mt-1 block text-white/50' }, 'Altura ?? m · Peso ?? kg'),
        ),
      ),
      // La descripción solo aparece al capturarlo (como en el original).
      h('p', { class: 'whitespace-pre-line rounded-xl bg-panel-soft p-2 text-xs text-white/80' }, caught && s.description ? s.description : '…'),
      h('h4', { class: 'text-xs font-semibold text-white/70' }, 'Área'),
      this.areas(s, regionMap),
    );
  }

  /** Zonas del mapa de la región donde aparece (AREA de la Pokédex). */
  private areas(s: Species, map: RegionMapData | null): HTMLElement {
    const areas = s.areas ?? [];
    if (!map) return h('p', { class: 'text-xs text-white/50' }, areas.length > 0 ? areas.join(', ') : 'Área desconocida.');
    const sections = areas.map((a) => map.sections[map.aliases[a] ?? a]).filter((x): x is NonNullable<typeof x> => !!x);
    const box = h('div', { class: 'relative w-full overflow-hidden rounded-lg', style: 'aspect-ratio:3/2' });
    box.append(h('img', { class: 'absolute inset-0 h-full w-full', style: 'image-rendering:pixelated' }));
    (box.firstChild as HTMLImageElement).src = `${this.assetsBase}/${map.image}`;
    for (const sec of sections) {
      const x = ((map.origin.x + sec.x) * map.cellSize * 100) / 240;
      const y = ((map.origin.y + sec.y) * map.cellSize * 100) / 160;
      const w = (sec.width * map.cellSize * 100) / 240;
      const hgt = (sec.height * map.cellSize * 100) / 160;
      box.append(h('span', {
        class: 'absolute animate-pulse rounded-sm bg-red-500/70 ring-1 ring-white',
        title: sec.name,
        style: `left:${x}%;top:${y}%;width:${w}%;height:${hgt}%`,
      }));
    }
    const names = [...new Set(sections.map((sec) => sec.name))];
    return h('div', { class: 'flex flex-col gap-1' },
      box,
      h('p', { class: 'text-[11px] text-white/60' }, names.length > 0 ? names.join(' · ') : 'Área desconocida.'),
    );
  }

  /** Muestra la ficha de una especie (desde otras pantallas). */
  open(speciesId: string): void {
    this.selected = speciesId;
    this.rerender();
  }

  private rerender(): void {
    if (this.last) this.render(...this.last);
  }
}
