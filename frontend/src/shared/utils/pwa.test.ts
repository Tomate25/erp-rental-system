import { describe, expect, it } from 'vitest';
import { detectPwaEnvironment } from './pwa';

describe('detectPwaEnvironment', () => {
  it('detecta iPhone con Safari y habilita la guía de instalación iOS', () => {
    const env = detectPwaEnvironment({
      userAgent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1',
      maxTouchPoints: 5,
      navigatorStandalone: false,
      isStandaloneMedia: false,
    });

    expect(env).toEqual({
      isIos: true,
      isIosSafari: true,
      isIosNonSafari: false,
      isStandalone: false,
      canShowIosGuide: true,
    });
  });

  it('detecta iPhone con Chrome (CriOS) como navegador iOS no-Safari', () => {
    const env = detectPwaEnvironment({
      userAgent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.0.0 Mobile/15E148 Safari/604.1',
      maxTouchPoints: 5,
      navigatorStandalone: false,
      isStandaloneMedia: false,
    });

    expect(env).toEqual({
      isIos: true,
      isIosSafari: false,
      isIosNonSafari: true,
      isStandalone: false,
      canShowIosGuide: true,
    });
  });

  it('detecta iPadOS en modo escritorio (Macintosh + maxTouchPoints > 1)', () => {
    const env = detectPwaEnvironment({
      userAgent:
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15',
      maxTouchPoints: 5,
      navigatorStandalone: false,
      isStandaloneMedia: false,
    });

    expect(env.isIos).toBe(true);
    expect(env.isIosSafari).toBe(true);
    expect(env.canShowIosGuide).toBe(true);
  });

  it('oculta la guía iOS cuando la app ya está instalada (navigator.standalone o display-mode)', () => {
    const byNavigator = detectPwaEnvironment({
      userAgent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1',
      navigatorStandalone: true,
      isStandaloneMedia: false,
    });
    expect(byNavigator.isStandalone).toBe(true);
    expect(byNavigator.canShowIosGuide).toBe(false);

    const byMedia = detectPwaEnvironment({
      userAgent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1',
      navigatorStandalone: false,
      isStandaloneMedia: true,
    });
    expect(byMedia.isStandalone).toBe(true);
    expect(byMedia.canShowIosGuide).toBe(false);
  });

  it('no marca Android Chrome ni Windows Desktop como iOS', () => {
    const android = detectPwaEnvironment({
      userAgent:
        'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
      maxTouchPoints: 5,
    });
    expect(android.isIos).toBe(false);
    expect(android.canShowIosGuide).toBe(false);

    const desktop = detectPwaEnvironment({
      userAgent:
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      maxTouchPoints: 0,
    });
    expect(desktop.isIos).toBe(false);
    expect(desktop.canShowIosGuide).toBe(false);
  });
});
