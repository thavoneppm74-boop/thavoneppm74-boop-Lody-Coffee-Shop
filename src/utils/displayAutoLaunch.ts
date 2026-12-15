export type AutoLaunchDisplayPreset =
  | 'customer_display'
  | 'kds_kitchen'
  | 'kds_bar'
  | 'kds_dessert'
  | 'kds_all'
  | 'tables_display';

export interface DisplayAutoLaunchConfig {
  enabled: boolean;
  preset: AutoLaunchDisplayPreset;
  branchId: string;
  screenIdx: number;
}

export const AUTO_LAUNCH_DISPLAY_STORAGE_KEY = 'sabaidee_auto_launch_screen2';

export function buildExternalDisplayPath(
  preset: AutoLaunchDisplayPreset,
  branchId: string,
  kdsDisplayOnly = false
): string {
  const bParam = branchId ? `&branch=${encodeURIComponent(branchId)}` : '';
  if (preset === 'customer_display') {
    return `/?view=customer_display${bParam}`;
  }
  if (preset === 'tables_display') {
    return `/?view=tables_display${bParam}`;
  }
  const station =
    preset === 'kds_kitchen'
      ? 'kitchen'
      : preset === 'kds_bar'
      ? 'bar'
      : preset === 'kds_dessert'
      ? 'dessert'
      : 'all';
  return `/?view=kds&kiosk=1&station=${station}${kdsDisplayOnly ? '&displayOnly=1' : ''}${bParam}`;
}

export function getAutoLaunchDisplayConfig(defaultBranchId = 'main'): DisplayAutoLaunchConfig {
  const fallback: DisplayAutoLaunchConfig = {
    enabled: false,
    preset: 'customer_display',
    branchId: defaultBranchId,
    screenIdx: 1,
  };
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(AUTO_LAUNCH_DISPLAY_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<DisplayAutoLaunchConfig>;
    return {
      enabled: Boolean(parsed.enabled),
      preset: parsed.preset || 'customer_display',
      branchId: typeof parsed.branchId === 'string' && parsed.branchId ? parsed.branchId : defaultBranchId,
      screenIdx: Number.isFinite(Number(parsed.screenIdx)) ? Math.max(0, Number(parsed.screenIdx)) : 1,
    };
  } catch {
    return fallback;
  }
}

export function saveAutoLaunchDisplayConfig(config: DisplayAutoLaunchConfig): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(AUTO_LAUNCH_DISPLAY_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // ignore storage errors
  }
}

export interface LocalDisplayAutostartStatus {
  supported: boolean;
  enabled: boolean;
  preset: AutoLaunchDisplayPreset;
  branchId: string;
  screen2Running: boolean;
}

export async function fetchLocalDisplayAutostartStatus(): Promise<LocalDisplayAutostartStatus> {
  const empty: LocalDisplayAutostartStatus = {
    supported: false,
    enabled: false,
    preset: 'customer_display',
    branchId: 'main',
    screen2Running: false,
  };
  if (typeof window === 'undefined') return empty;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 1600);
  try {
    const res = await fetch('/api/local-display-autostart', {
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!res.ok) return empty;
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('application/json')) return empty;
    const data = (await res.json()) as Partial<LocalDisplayAutostartStatus>;
    if (!data || !data.supported) return empty;
    return {
      supported: true,
      enabled: Boolean(data.enabled),
      preset: (data.preset as AutoLaunchDisplayPreset) || 'customer_display',
      branchId: typeof data.branchId === 'string' ? data.branchId : 'main',
      screen2Running: Boolean(data.screen2Running),
    };
  } catch {
    return empty;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function syncLocalDisplayAutostart(
  config: Pick<DisplayAutoLaunchConfig, 'enabled' | 'preset' | 'branchId'>
): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 1800);
  try {
    const res = await fetch('/api/local-display-autostart', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(config),
      signal: controller.signal,
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    window.clearTimeout(timer);
  }
}

export interface ScreenDetailLike {
  availLeft: number;
  availTop: number;
  availWidth: number;
  availHeight: number;
  isPrimary?: boolean;
  label?: string;
}

export async function detectExtendedMonitors(): Promise<{
  screens: ScreenDetailLike[];
  hasSecondScreen: boolean;
}> {
  if (typeof window === 'undefined') return { screens: [], hasSecondScreen: false };
  const screenEx = window.screen as Screen & {
    isExtended?: boolean;
  };
  try {
    const winWithScreens = window as unknown as {
      getScreenDetails?: () => Promise<{ screens?: ScreenDetailLike[] }>;
    };
    if (typeof winWithScreens.getScreenDetails === 'function') {
      const details = await winWithScreens.getScreenDetails();
      const screens = Array.isArray(details?.screens) ? details.screens : [];
      if (screens.length > 0) {
        return {
          screens,
          hasSecondScreen: screens.length > 1 || Boolean(screenEx.isExtended),
        };
      }
    }
  } catch {
    // Permission not granted yet or unsupported
  }
  return {
    screens: [],
    hasSecondScreen: Boolean(screenEx.isExtended),
  };
}

export async function openExternalDisplayWindow(options: {
  url: string;
  windowName?: string;
  preferredScreenIdx?: number;
  knownScreens?: ScreenDetailLike[];
  requireSecondScreen?: boolean;
}): Promise<{
  status: 'opened' | 'blocked' | 'no_second_screen';
  foundSecondMonitor: boolean;
  popup?: Window;
}> {
  const {
    url,
    windowName = 'lody_screen_customer_display',
    preferredScreenIdx = 1,
    knownScreens,
    requireSecondScreen = false,
  } = options;

  const screenEx = window.screen as Screen & {
    availLeft?: number;
    availTop?: number;
    isExtended?: boolean;
  };

  let screens = knownScreens && knownScreens.length > 0 ? knownScreens : [];
  let hasSecondScreen = Boolean(screenEx.isExtended) || screens.length > 1;
  if (screens.length === 0) {
    const detected = await detectExtendedMonitors();
    screens = detected.screens;
    hasSecondScreen = detected.hasSecondScreen;
  }

  if (requireSecondScreen && !hasSecondScreen) {
    return { status: 'no_second_screen', foundSecondMonitor: false };
  }

  let left = Math.max(0, (screenEx.availLeft || 0) + (screenEx.availWidth || 1280));
  let top = screenEx.availTop || 0;
  let width = Math.max(1024, screenEx.availWidth || 1280);
  let height = Math.max(720, screenEx.availHeight || 720);
  let foundSecondMonitor = false;

  if (screens.length > 0) {
    const targetScreen =
      screens[preferredScreenIdx] || screens.find((s) => !s.isPrimary) || screens[1] || screens[0];
    if (targetScreen && (!targetScreen.isPrimary || screens.length > 1)) {
      foundSecondMonitor = true;
      left = targetScreen.availLeft;
      top = targetScreen.availTop;
      width = targetScreen.availWidth;
      height = targetScreen.availHeight;
    }
  }

  if (!foundSecondMonitor && !screenEx.isExtended) {
    left = Math.max(40, (screenEx.availLeft || 0) + 60);
    top = Math.max(40, (screenEx.availTop || 0) + 40);
    width = Math.min(1280, screenEx.availWidth || 1200);
    height = Math.min(800, screenEx.availHeight || 760);
  }

  const features = [
    'popup=yes',
    'menubar=no',
    'toolbar=no',
    'location=no',
    'status=no',
    'resizable=yes',
    'scrollbars=yes',
    `left=${Math.round(left)}`,
    `top=${Math.round(top)}`,
    `width=${Math.round(width)}`,
    `height=${Math.round(height)}`,
  ].join(',');

  const popup = window.open(url, windowName, features);
  if (!popup) {
    return { status: 'blocked', foundSecondMonitor: foundSecondMonitor || Boolean(screenEx.isExtended) };
  }

  try {
    popup.moveTo(Math.round(left), Math.round(top));
    popup.resizeTo(Math.round(width), Math.round(height));
    popup.focus();
  } catch {
    // Ignore cross-origin or browser-restricted moveTo
  }

  return {
    status: 'opened',
    foundSecondMonitor: foundSecondMonitor || Boolean(screenEx.isExtended),
    popup,
  };
}
