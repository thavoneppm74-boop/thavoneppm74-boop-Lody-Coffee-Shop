import { AppView } from '../types/cafe';

const IDLE_MINUTES_KEY = 'lody_home_idle_minutes';
const DEFAULT_IDLE_MINUTES = 3;

export interface DraftEntry {
  view: AppView;
  dirty: boolean;
  noteLo?: string;
  noteEn?: string;
  updatedAtMs: number;
}

const draftMap = new Map<AppView, DraftEntry>();
const draftListeners = new Set<() => void>();
const idleListeners = new Set<(mins: number) => void>();

export function loadHomeIdleMinutes(): number {
  try {
    const raw = localStorage.getItem(IDLE_MINUTES_KEY);
    if (raw === null) return DEFAULT_IDLE_MINUTES;
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed >= 0) return parsed;
    return DEFAULT_IDLE_MINUTES;
  } catch {
    return DEFAULT_IDLE_MINUTES;
  }
}

export function saveHomeIdleMinutes(mins: number): void {
  const safe = Number.isFinite(mins) && mins >= 0 ? mins : DEFAULT_IDLE_MINUTES;
  try {
    localStorage.setItem(IDLE_MINUTES_KEY, String(safe));
  } catch {
    // ignore
  }
  idleListeners.forEach((cb) => cb(safe));
}

export function subscribeHomeIdleMinutes(cb: (mins: number) => void): () => void {
  idleListeners.add(cb);
  return () => {
    idleListeners.delete(cb);
  };
}

export function markViewDraft(
  view: AppView,
  dirty: boolean,
  note?: { lo?: string; en?: string }
): void {
  if (view === 'home' || view === 'storefront' || view === 'customer_display' || view === 'tables_display') {
    return;
  }
  const existing = draftMap.get(view);
  if (!dirty) {
    if (!existing) return;
    draftMap.delete(view);
    draftListeners.forEach((cb) => cb());
    return;
  }
  if (
    existing &&
    existing.dirty === true &&
    existing.noteLo === note?.lo &&
    existing.noteEn === note?.en
  ) {
    return;
  }
  draftMap.set(view, {
    view,
    dirty: true,
    noteLo: note?.lo,
    noteEn: note?.en,
    updatedAtMs: Date.now(),
  });
  draftListeners.forEach((cb) => cb());
}

export function clearViewDraft(view: AppView): void {
  if (draftMap.delete(view)) {
    draftListeners.forEach((cb) => cb());
  }
}

export function getAllDirtyDrafts(): DraftEntry[] {
  return Array.from(draftMap.values())
    .filter((d) => d.dirty)
    .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
}

export function subscribeViewDrafts(cb: () => void): () => void {
  draftListeners.add(cb);
  return () => {
    draftListeners.delete(cb);
  };
}

export function inspectContainerHasUnsavedForm(container: HTMLElement | null): boolean {
  if (!container) return false;
  const hasOpenModal = Boolean(
    container.querySelector('[role="dialog"], [data-draggable-modal], .fixed.inset-0')
  );
  if (hasOpenModal) return true;

  const forms = Array.from(container.querySelectorAll('form'));
  for (const form of forms) {
    const fields = Array.from(
      form.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea')
    );
    for (const f of fields) {
      if (f.type === 'search' || f.type === 'hidden' || f.type === 'checkbox' || f.type === 'radio') {
        continue;
      }
      if (f.dataset.ignoreDraft === '1') continue;
      if (f.value.trim().length > 0 && f.value !== f.defaultValue) {
        return true;
      }
    }
  }
  return false;
}
