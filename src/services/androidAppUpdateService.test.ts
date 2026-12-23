import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ANDROID_UPDATE_REMINDER_INTERVAL_MS,
  getAndroidLaunchVersionCode,
  shouldShowAndroidUpdate,
  androidAppUpdateService,
  type AndroidAppVersion,
} from './androidAppUpdateService';

const latest: AndroidAppVersion = {
  latestVersion: '1.3',
  latestVersionCode: 5,
  minimumVersionCode: 4,
  forceUpdate: false,
  downloadUrl: 'https://dreamspex.in/downloads/DreamSpex-v1.3.apk',
  title: 'DreamSpex Update Available',
  message: 'Update DreamSpex to enjoy the latest features.',
};

afterEach(() => vi.unstubAllGlobals());

describe('Android app update launch detection', () => {
  it('requires the native launch marker and a positive safe version code', () => {
    expect(getAndroidLaunchVersionCode('')).toBeNull();
    expect(getAndroidLaunchVersionCode('?nativeVersionCode=4')).toBeNull();
    expect(getAndroidLaunchVersionCode('?nativeApp=true&nativeVersionCode=4')).toBe(4);
    expect(getAndroidLaunchVersionCode('?nativeApp=true&nativeVersionCode=0')).toBeNull();
    expect(getAndroidLaunchVersionCode('?nativeApp=true&nativeVersionCode=9007199254740992')).toBeNull();
  });
});

describe('Android app update eligibility', () => {
  it('shows an optional update only for an older app and repeats after seven days', () => {
    const dismissed = { latestVersionCode: 5, dismissedAt: 1000 };

    expect(shouldShowAndroidUpdate(4, latest, null, 1000)).toBe(true);
    expect(shouldShowAndroidUpdate(4, latest, dismissed, 1000)).toBe(false);
    expect(shouldShowAndroidUpdate(4, latest, dismissed, 1000 + ANDROID_UPDATE_REMINDER_INTERVAL_MS)).toBe(true);
    expect(shouldShowAndroidUpdate(5, latest, null, 1000)).toBe(false);
    expect(shouldShowAndroidUpdate(4, latest, { ...dismissed, latestVersionCode: 6 }, 1000)).toBe(true);
  });

  it('does not honor dismissal for mandatory updates or versions below the minimum', () => {
    expect(shouldShowAndroidUpdate(4, { ...latest, forceUpdate: true }, {
      latestVersionCode: 5,
      dismissedAt: 1000,
    }, 1000)).toBe(true);
    expect(shouldShowAndroidUpdate(3, latest, {
      latestVersionCode: 5,
      dismissedAt: 1000,
    }, 1000)).toBe(true);
    expect(shouldShowAndroidUpdate(5, latest, null, 1000)).toBe(false);
    expect(shouldShowAndroidUpdate(6, latest, null, 1000)).toBe(false);
  });
});

describe('Android app version API', () => {
  it('returns validated update metadata', async () => {
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify(latest), { status: 200 }));
    vi.stubGlobal('fetch', fetch);

    await expect(androidAppUpdateService.getLatestVersion()).resolves.toEqual(latest);
    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining('/api/v1/app-version/android'),
      expect.objectContaining({ cache: 'no-store' }),
    );
  });

  it('rejects server errors and non-official download URLs', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(new Response('', { status: 503 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        ...latest,
        downloadUrl: 'https://example.com/DreamSpex.apk',
      }), { status: 200 })));

    await expect(androidAppUpdateService.getLatestVersion()).rejects.toThrow('failed (503)');
    await expect(androidAppUpdateService.getLatestVersion()).rejects.toThrow('invalid update settings');
  });
});
