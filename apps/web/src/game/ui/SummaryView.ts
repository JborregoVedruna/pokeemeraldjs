import { expForLevel, type BattleCatalog, type GameApplication, type PokemonData, type RegionMapData } from '@pokejs/core';
import { BUTTON_SOFT, h } from './dom';

const STAT_LABELS: readonly [keyof PokemonData['stats'], string][] = [
  ['hp', 'PS'], ['attack', 'ATAQUE'], ['defense', 'DEFENSA'], ['spAttack', 'AT. ESP.'], ['spDefense', 'DEF. ESP.'], ['speed', 'VELOCIDAD'],
];
const NATURE_ES: Readonly<Record<string, string>> = {
  hardy: 'FUERTE', lonely: 'HURAÑA', brave: 'AUDAZ', adamant: 'FIRME', naughty: 'PÍCARA', bold: 'OSADA', docile: 'DÓCIL',
  relaxed: 'PLÁCIDA', impish: 'AGITADA', lax: 'FLOJA', timid: 'MIEDOSA', hasty: 'ACTIVA', serious: 'SERIA', jolly: 'ALEGRE',
  naive: 'INGENUA', modest: 'MODESTA', mild: 'AFABLE', quiet: 'MANSA', bashful: 'TÍMIDA', rash: 'ALOCADA', calm: 'SERENA',
  gentle: 'AMABLE', sassy: 'GROSERA', careful: 'CAUTA', quirky: 'RARA',
};

/**
 * Datos de un Pokémon del equipo (pokemon_summary_screen.c): información y nota del
 * entrenador, estadísticas y experiencia, y movimientos.
 */
export class SummaryView {
  private page: 'info' | 'stats' | 'moves' = 'info';
  private abilityText = new Map<string, string>();

  constructor(
    private readonly app: GameApplication,
    private readonly catalog: BattleCatalog,
    private readonly assetsBase: string,
  ) {}

  render(mon: PokemonData, regionMap: RegionMapData | null, onBack: () => void, onChange: () => void): HTMLElement {
    const species = this.catalog.species.get(mon.speciesId);
    const name = mon.nickname ?? species?.name ?? mon.speciesId;
    if (!this.abilityText.has(mon.abilityId)) {
      void this.app.queries.ability(mon.abilityId).then((a) => {
        this.abilityText.set(mon.abilityId, a ? `${a.name.toUpperCase()}: ${a.description}` : String(mon.abilityId));
        onChange();
      });
    }
    const tabs = (['info', 'stats', 'moves'] as const).map((p) =>
      h('button', { class: `${BUTTON_SOFT} ${this.page === p ? 'ring-1 ring-white/60' : ''}`, onClick: () => { this.page = p; onChange(); } },
        p === 'info' ? 'Info' : p === 'stats' ? 'Estadísticas' : 'Movimientos'),
    );
    const row = (label: string, value: string) =>
      h('div', { class: 'flex justify-between gap-2 text-xs' }, h('span', { class: 'text-white/60' }, label), h('span', { class: 'text-right' }, value));
    let body: HTMLElement;
    if (this.page === 'info') {
      const place = mon.met?.mapSection ? regionMap?.sections[regionMap.aliases[mon.met.mapSection] ?? mon.met.mapSection]?.name ?? mon.met.mapSection : null;
      const memo = [
        `Naturaleza ${NATURE_ES[mon.nature] ?? mon.nature.toUpperCase()}.`,
        mon.met ? `Conocido al Nv. ${mon.met.level}${place ? ` en ${place}` : ''}.` : '',
      ].filter(Boolean).join(' ');
      body = h('div', { class: 'flex flex-col gap-1' },
        row('Nº', String(species?.nationalDex ?? '?').padStart(3, '0')),
        row('Tipo', (species?.types ?? []).map((t) => t.toUpperCase()).join(' / ')),
        row('Entrenador original', mon.originalTrainer ? `${mon.originalTrainer.name} (ID ${String(mon.originalTrainer.id % 65536).padStart(5, '0')})` : '—'),
        row('Objeto', mon.heldItemId ? this.catalog.items.get(mon.heldItemId)?.name ?? mon.heldItemId : 'Ninguno'),
        row('Habilidad', ''),
        h('p', { class: 'text-[11px] text-white/80' }, this.abilityText.get(mon.abilityId) ?? '…'),
        h('p', { class: 'rounded-lg bg-black/20 p-2 text-[11px] text-white/80' }, memo),
      );
    } else if (this.page === 'stats') {
      const rate = species?.growthRate;
      const next = rate && mon.level < 100 ? Math.max(0, expForLevel(rate, mon.level + 1) - mon.experience) : 0;
      body = h('div', { class: 'flex flex-col gap-1' },
        ...STAT_LABELS.map(([k, label]) => row(label, k === 'hp' ? `${mon.currentHp}/${mon.stats.hp}` : String(mon.stats[k]))),
        row('Puntos EXP.', String(mon.experience)),
        row('Para el siguiente nivel', String(next)),
      );
    } else {
      body = h('div', { class: 'flex flex-col gap-1' },
        ...mon.moves.map((slot) => {
          const move = this.catalog.moves.get(slot.moveId);
          return h('div', { class: 'rounded-lg bg-black/20 p-2 text-xs' },
            h('div', { class: 'flex justify-between' },
              h('span', { class: 'font-semibold' }, move?.name ?? slot.moveId),
              h('span', { class: 'text-white/60' }, `PP ${slot.pp}/${move ? Math.floor((move.pp * (5 + slot.ppUps)) / 5) : '?'}`),
            ),
            move
              ? h('div', { class: 'text-[11px] text-white/60' },
                  `${move.type.toUpperCase()} · Potencia ${move.power || '—'} · Precisión ${move.accuracy || '—'}`)
              : null,
          );
        }),
      );
    }
    return h('div', { class: 'flex flex-col gap-2' },
      h('button', { class: `${BUTTON_SOFT} self-start`, onClick: onBack }, '← Equipo'),
      h('div', { class: 'flex items-center gap-3 rounded-xl bg-panel-soft p-2' },
        species
          ? h('div', {
              class: 'h-20 w-20 shrink-0 rounded-lg bg-white/90 bg-no-repeat',
              style: `background-image:url(${this.assetsBase}/${mon.shiny ? species.sprites.frontShiny : species.sprites.front});background-size:80px auto;image-rendering:pixelated`,
            })
          : null,
        h('div', { class: 'min-w-0' },
          h('div', { class: 'truncate text-sm font-semibold' }, `${name} ${mon.gender === 'male' ? '♂' : mon.gender === 'female' ? '♀' : ''}`),
          h('div', { class: 'text-xs text-white/60' }, `Nv. ${mon.level}${mon.nickname && species ? ` · ${species.name.toUpperCase()}` : ''}`),
        ),
      ),
      h('div', { class: 'flex gap-1' }, ...tabs),
      body,
    );
  }
}
