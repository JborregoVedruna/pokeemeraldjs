import type { SaveSlotSummary } from '@pokejs/core';
import type { VirtualPad } from '@pokejs/adapters-phaser';
import { BUTTON_PRIMARY, BUTTON_SOFT, formatDate, formatMapName, formatPlayTime, h } from './dom';

export type TitleChoice = { readonly kind: 'continue'; readonly slot: string } | { readonly kind: 'new' };

/** Pantalla de inicio sobre el canvas: continuar una partida guardada o empezar otra. */
export const showTitleScreen = (saves: readonly SaveSlotSummary[], lastSlot: string | null, pad?: VirtualPad): Promise<TitleChoice> => {
  const overlay = document.querySelector<HTMLElement>('[data-title-screen]');
  const options = overlay?.querySelector<HTMLElement>('[data-title-options]');
  const status = overlay?.querySelector<HTMLElement>('[data-title-status]');
  if (!overlay || !options) return Promise.resolve({ kind: 'new' });
  overlay.classList.remove('hidden');
  const sorted = [...saves].sort((a, b) => (a.slot === lastSlot ? -1 : b.slot === lastSlot ? 1 : b.savedAt.localeCompare(a.savedAt)));
  if (status) status.textContent = saves.length > 0 ? 'Elige una partida' : 'Pulsa para empezar';

  return new Promise((resolve) => {
    let selected = 0;
    const pick = (choice: TitleChoice) => {
      overlay.classList.add('hidden');
      document.removeEventListener('keydown', onKey);
      stopPad?.();
      resolve(choice);
    };
    const buttons = [
      ...sorted.map((s, i) =>
        h('button', { class: `${i === 0 ? BUTTON_PRIMARY : BUTTON_SOFT} py-2 text-left`, onClick: () => pick({ kind: 'continue', slot: s.slot }) },
          h('span', { class: 'block text-sm' }, `${i === 0 ? 'Continuar' : 'Cargar'} · ${s.slot.replace('ranura-', 'Ranura ')}`),
          h('span', { class: 'block text-[11px] opacity-70' }, `${s.playerName} · ${formatMapName(s.mapId)} · ⏱ ${formatPlayTime(s.playTimeMs)} · ${formatDate(s.savedAt)}`),
        ),
      ),
      h('button', { class: `${sorted.length === 0 ? BUTTON_PRIMARY : BUTTON_SOFT} py-2`, onClick: () => pick({ kind: 'new' }) }, 'Nueva partida'),
    ];
    options.replaceChildren(...buttons);
    const focus = (i: number) => {
      selected = (i + buttons.length) % buttons.length;
      buttons[selected]?.focus();
    };
    focus(0);
    // Flechas para elegir; Intro/Z (o A/Start en el mando táctil) para confirmar.
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowDown') focus(selected + 1);
      else if (e.key === 'ArrowUp') focus(selected - 1);
      else if (e.key.toLowerCase() === 'z') buttons[selected]?.click();
    };
    document.addEventListener('keydown', onKey);
    const stopPad = pad?.onPress((b) => {
      if (b === 'down') focus(selected + 1);
      else if (b === 'up') focus(selected - 1);
      else if (b === 'a' || b === 'start') buttons[selected]?.click();
    });
  });
};

export interface NewGameProfile {
  readonly gender: 'male' | 'female';
  readonly name: string;
}

/** Longitud máxima del nombre del jugador (PLAYER_NAME_LENGTH). */
const PLAYER_NAME_LENGTH = 7;

/** Antes de una partida nueva: ¿chico o chica? y el nombre (como en la presentación del profesor Birch). */
export const askNewGameProfile = (pad?: VirtualPad): Promise<NewGameProfile> => {
  const overlay = document.querySelector<HTMLElement>('[data-title-screen]');
  const options = overlay?.querySelector<HTMLElement>('[data-title-options]');
  const status = overlay?.querySelector<HTMLElement>('[data-title-status]');
  if (!overlay || !options) return Promise.resolve({ gender: 'male', name: 'BRENDAN' });
  overlay.classList.remove('hidden');
  if (status) status.textContent = '¿Eres chico o chica?';

  return new Promise((resolve) => {
    let gender: NewGameProfile['gender'] = 'male';
    const input = h('input', {
      class: 'rounded-lg bg-white/10 px-3 py-2 text-sm text-white outline-none ring-1 ring-white/20 focus:ring-white/60',
      ariaLabel: 'Tu nombre',
    });
    input.maxLength = PLAYER_NAME_LENGTH;
    const defaultName = () => (gender === 'male' ? 'BRENDAN' : 'MAY');
    const genderButtons = (['male', 'female'] as const).map((g) =>
      h('button', { class: `${BUTTON_SOFT} flex-1 py-2`, onClick: () => choose(g) }, g === 'male' ? 'Chico' : 'Chica'),
    );
    const render = () => {
      genderButtons.forEach((b, i) => {
        const active = (i === 0 ? 'male' : 'female') === gender;
        b.className = `${active ? BUTTON_PRIMARY : BUTTON_SOFT} flex-1 py-2`;
        b.setAttribute('aria-pressed', String(active));
      });
      input.placeholder = defaultName();
    };
    const choose = (g: NewGameProfile['gender']) => {
      gender = g;
      render();
    };
    const done = () => {
      const name = input.value.trim().slice(0, PLAYER_NAME_LENGTH) || defaultName();
      overlay.classList.add('hidden');
      document.removeEventListener('keydown', onKey);
      stopPad?.();
      resolve({ gender, name });
    };
    const start = h('button', { class: `${BUTTON_PRIMARY} py-2`, onClick: done }, 'Empezar');
    options.replaceChildren(h('div', { class: 'flex gap-2' }, ...genderButtons), input, start);
    render();
    genderButtons[0]?.focus();
    // Izquierda/derecha cambian de género fuera del campo de texto; Intro empieza.
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter') done();
      else if (document.activeElement !== input && e.key === 'ArrowLeft') choose('male');
      else if (document.activeElement !== input && e.key === 'ArrowRight') choose('female');
    };
    document.addEventListener('keydown', onKey);
    const stopPad = pad?.onPress((b) => {
      if (b === 'left') choose('male');
      else if (b === 'right') choose('female');
      else if (b === 'a' || b === 'start') done();
    });
  });
};
