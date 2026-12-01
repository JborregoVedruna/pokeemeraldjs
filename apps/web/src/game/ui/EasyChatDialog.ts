import { EC_EMPTY_WORD, type EasyChatRequest } from '@pokejs/core';
import { BUTTON_PRIMARY, BUTTON_SOFT, h } from './dom';

/**
 * Pantalla del sistema de frases (Easy Chat) en la web: huecos de la frase arriba,
 * grupos de palabras y la lista del grupo elegido. Devuelve la frase o null si se cancela.
 */
export const composeEasyChat = (request: EasyChatRequest): Promise<readonly number[] | null> =>
  new Promise((resolve) => {
    const words = [...request.words];
    let slot = Math.max(0, words.indexOf(EC_EMPTY_WORD));
    let group = request.groups[0]?.id ?? -1;
    const textOf = new Map(request.groups.flatMap((g) => g.words.map((w) => [w.word, w.text] as const)));

    const overlay = h('div', { class: 'fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3' });
    const panel = h('div', { class: 'flex max-h-[90dvh] w-full max-w-md flex-col gap-2 rounded-2xl bg-panel p-3 text-white shadow-2xl ring-1 ring-white/10' });
    overlay.append(panel);

    const close = (result: readonly number[] | null) => {
      overlay.remove();
      document.removeEventListener('keydown', onKey, true);
      resolve(result);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        close(null);
      }
    };
    document.addEventListener('keydown', onKey, true);

    const render = () => {
      const slots = h('div', { class: 'grid gap-1', style: `grid-template-columns:repeat(${request.columns},minmax(0,1fr))` },
        ...words.map((w, i) =>
          h('button', {
            class: `min-h-9 rounded-lg px-2 py-1 text-left text-xs font-semibold ${i === slot ? 'bg-shell ring-2 ring-white/70' : 'bg-panel-soft hover:bg-white/10'}`,
            onClick: () => { slot = i; render(); },
          }, w === EC_EMPTY_WORD ? '—' : textOf.get(w) ?? '?'),
        ),
      );
      const tabs = h('div', { class: 'flex flex-wrap gap-1' },
        ...request.groups.map((g) =>
          h('button', { class: `${BUTTON_SOFT} ${g.id === group ? 'ring-1 ring-white/70' : ''}`, onClick: () => { group = g.id; render(); } }, g.name),
        ),
      );
      const current = request.groups.find((g) => g.id === group);
      const list = h('div', { class: 'grid min-h-0 flex-1 grid-cols-2 gap-1 overflow-y-auto' },
        ...[...(current?.words ?? [])].sort((a, b) => a.text.localeCompare(b.text)).map((w) =>
          h('button', {
            class: 'rounded-md bg-white/5 px-2 py-1 text-left text-[11px] hover:bg-white/15',
            onClick: () => {
              words[slot] = w.word;
              slot = Math.min(words.length - 1, slot + 1);
              render();
            },
          }, w.text),
        ),
      );
      panel.replaceChildren(
        h('h3', { class: 'text-sm font-semibold tracking-wide' }, request.title || 'Frase'),
        slots,
        tabs,
        list,
        h('div', { class: 'flex justify-between gap-2 pt-1' },
          h('button', { class: BUTTON_SOFT, onClick: () => { words[slot] = EC_EMPTY_WORD; render(); } }, 'Borrar'),
          h('div', { class: 'flex gap-2' },
            h('button', { class: BUTTON_SOFT, onClick: () => close(null) }, 'Salir'),
            h('button', { class: BUTTON_PRIMARY, disabled: words.every((w) => w === EC_EMPTY_WORD), onClick: () => close([...words]) }, 'Aceptar'),
          ),
        ),
      );
    };
    render();
    document.body.append(overlay);
  });
