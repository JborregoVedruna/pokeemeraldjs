type Child = Node | string | null | undefined | false;

/** Crea un elemento sin innerHTML (los nombres vienen de datos: siempre como texto). */
export const h = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: { class?: string; title?: string; style?: string; dataset?: Record<string, string>; onClick?: (e: Event) => void; disabled?: boolean; ariaLabel?: string } = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] => {
  const el = document.createElement(tag);
  if (props.class) el.className = props.class;
  if (props.title) el.title = props.title;
  if (props.style) el.setAttribute('style', props.style);
  if (props.ariaLabel) el.setAttribute('aria-label', props.ariaLabel);
  if (props.dataset) Object.assign(el.dataset, props.dataset);
  if (props.onClick) el.addEventListener('click', props.onClick);
  if (props.disabled && 'disabled' in el) (el as HTMLButtonElement).disabled = true;
  for (const c of children) if (c !== null && c !== undefined && c !== false) el.append(c);
  return el;
};

export const formatPlayTime = (ms: number): string => {
  const totalMinutes = Math.floor(ms / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${hours}:${String(minutes).padStart(2, '0')}`;
};

export const formatDate = (iso: string): string =>
  new Date(iso).toLocaleString('es-ES', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

/** "LittlerootTown_BrendansHouse_1F" -> "Littleroot Town · Brendans House 1F" */
export const formatMapName = (id: string): string =>
  id.split('_').map((part) => part.replace(/([a-z])([A-Z0-9])/g, '$1 $2')).join(' · ');

export const BUTTON = 'rounded-lg px-3 py-1.5 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-40';
export const BUTTON_PRIMARY = `${BUTTON} bg-shell text-white hover:bg-shell-light`;
export const BUTTON_SOFT = `${BUTTON} bg-white/10 text-white/80 hover:bg-white/20`;
export const BUTTON_DANGER = `${BUTTON} bg-red-500/15 text-red-200 hover:bg-red-500/30`;
