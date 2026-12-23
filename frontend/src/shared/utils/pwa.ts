export interface PwaEnvironmentInput {
  userAgent: string;
  maxTouchPoints?: number;
  navigatorStandalone?: boolean;
  isStandaloneMedia?: boolean;
}

export interface PwaEnvironment {
  isIos: boolean;
  isIosSafari: boolean;
  isIosNonSafari: boolean;
  isStandalone: boolean;
  canShowIosGuide: boolean;
}

const IOS_DEVICE_RE = /iPad|iPhone|iPod/i;
const IOS_ALT_BROWSER_RE = /CriOS|FxiOS|EdgiOS|OPiOS/i;
const MAC_UA_RE = /Macintosh/i;

export function detectPwaEnvironment(input: PwaEnvironmentInput): PwaEnvironment {
  const ua = input.userAgent || '';
  const maxTouchPoints = input.maxTouchPoints ?? 0;

  const isIos =
    IOS_DEVICE_RE.test(ua) || (MAC_UA_RE.test(ua) && maxTouchPoints > 1);
  const isIosNonSafari = isIos && IOS_ALT_BROWSER_RE.test(ua);
  const isIosSafari = isIos && !isIosNonSafari;
  const isStandalone = Boolean(
    input.navigatorStandalone || input.isStandaloneMedia,
  );

  return {
    isIos,
    isIosSafari,
    isIosNonSafari,
    isStandalone,
    canShowIosGuide: isIos && !isStandalone,
  };
}

export function readBrowserPwaEnvironment(): PwaEnvironment {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return detectPwaEnvironment({ userAgent: '' });
  }

  const nav = navigator as Navigator & { standalone?: boolean };
  const isStandaloneMedia =
    typeof window.matchMedia === 'function'
      ? window.matchMedia('(display-mode: standalone)').matches
      : false;

  return detectPwaEnvironment({
    userAgent: nav.userAgent || '',
    maxTouchPoints: nav.maxTouchPoints || 0,
    navigatorStandalone: Boolean(nav.standalone),
    isStandaloneMedia,
  });
}
