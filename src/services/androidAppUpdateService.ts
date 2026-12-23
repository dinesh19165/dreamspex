import { apiBaseUrl } from '../config/api';
import { apiFetch } from './apiClient';

export const ANDROID_UPDATE_REMINDER_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000;

export type AndroidAppVersion = {
  latestVersion: string;
  latestVersionCode: number;
  minimumVersionCode: number;
  forceUpdate: boolean;
  downloadUrl: string;
  title: string;
  message: string;
};

export type AndroidUpdateDismissal = {
  latestVersionCode: number;
  dismissedAt: number;
};

export function getAndroidLaunchVersionCode(search: string): number | null {
  const params = new URLSearchParams(search);
  if (params.get('nativeApp') !== 'true') return null;
  const value = params.get('nativeVersionCode');
  if (!value || !/^[1-9]\d*$/.test(value)) return null;
  const versionCode = Number(value);
  return Number.isSafeInteger(versionCode) ? versionCode : null;
}

export function shouldShowAndroidUpdate(
  installedVersionCode: number,
  latest: AndroidAppVersion,
  dismissal: AndroidUpdateDismissal | null,
  now = Date.now(),
): boolean {
  if (installedVersionCode >= latest.latestVersionCode) return false;

  const mandatory = latest.forceUpdate || installedVersionCode < latest.minimumVersionCode;
  if (mandatory) return true;
  if (!dismissal || dismissal.latestVersionCode !== latest.latestVersionCode) return true;
  return now - dismissal.dismissedAt >= ANDROID_UPDATE_REMINDER_INTERVAL_MS;
}

function isAndroidAppVersion(value: unknown): value is AndroidAppVersion {
  if (!value || typeof value !== 'object') return false;
  const version = value as Record<string, unknown>;
  const latestVersionCode = version.latestVersionCode;
  const minimumVersionCode = version.minimumVersionCode;
  if (
    typeof version.latestVersion !== 'string' || !version.latestVersion.trim()
    || typeof latestVersionCode !== 'number' || !Number.isSafeInteger(latestVersionCode) || latestVersionCode < 1
    || typeof minimumVersionCode !== 'number' || !Number.isSafeInteger(minimumVersionCode) || minimumVersionCode < 1
    || minimumVersionCode > latestVersionCode
    || typeof version.forceUpdate !== 'boolean'
    || typeof version.title !== 'string' || !version.title.trim()
    || typeof version.message !== 'string' || !version.message.trim()
    || typeof version.downloadUrl !== 'string'
  ) return false;

  try {
    const url = new URL(version.downloadUrl);
    return url.protocol === 'https:'
      && (url.hostname === 'dreamspex.in' || url.hostname.endsWith('.dreamspex.in'))
      && !url.username && !url.password;
  } catch {
    return false;
  }
}

export const androidAppUpdateService = {
  async getLatestVersion(signal?: AbortSignal): Promise<AndroidAppVersion> {
    const response = await apiFetch(`${apiBaseUrl}/api/v1/app-version/android`, {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal,
    });
    if (!response.ok) throw new Error(`Android version check failed (${response.status})`);

    const payload: unknown = await response.json();
    if (!isAndroidAppVersion(payload)) {
      throw new Error('Android version check returned invalid update settings');
    }
    return payload;
  },
};
