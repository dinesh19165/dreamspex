import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowUpRight, Download, Sparkles } from 'lucide-react';
import {
  androidAppUpdateService,
  getAndroidLaunchVersionCode,
  shouldShowAndroidUpdate,
  type AndroidAppVersion,
  type AndroidUpdateDismissal,
} from '../../services/androidAppUpdateService';

const REMINDER_STORAGE_KEY = 'dreamspex.android-update-dismissal';

function readDismissal(): AndroidUpdateDismissal | null {
  try {
    const stored = window.localStorage.getItem(REMINDER_STORAGE_KEY);
    if (!stored) return null;
    const value: unknown = JSON.parse(stored);
    if (!value || typeof value !== 'object') return null;
    const dismissal = value as Record<string, unknown>;
    if (
      !Number.isSafeInteger(dismissal.latestVersionCode)
      || !Number.isFinite(dismissal.dismissedAt)
    ) return null;
    return {
      latestVersionCode: dismissal.latestVersionCode as number,
      dismissedAt: dismissal.dismissedAt as number,
    };
  } catch (error) {
    console.warn('Unable to read the Android update reminder preference.', error);
    return null;
  }
}

export default function AndroidAppUpdate() {
  const downloadRequested = useRef(false);
  const [downloadRequestedUi, setDownloadRequestedUi] = useState(false);
  const [update, setUpdate] = useState<{
    installedVersionCode: number;
    latest: AndroidAppVersion;
  } | null>(null);

  useEffect(() => {
    const installedVersionCode = getAndroidLaunchVersionCode(window.location.search);
    if (installedVersionCode === null) return;

    const controller = new AbortController();
    androidAppUpdateService.getLatestVersion(controller.signal)
      .then((latest) => {
        if (controller.signal.aborted) return;
        const dismissal = latest.forceUpdate || installedVersionCode < latest.minimumVersionCode
          ? null
          : readDismissal();
        if (shouldShowAndroidUpdate(installedVersionCode, latest, dismissal)) {
          setUpdate({ installedVersionCode, latest });
        }
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          console.warn('Unable to check for Android app updates.', error);
        }
      });

    return () => controller.abort();
  }, []);

  if (!update) return null;

  const mandatory = update.latest.forceUpdate
    || update.installedVersionCode < update.latest.minimumVersionCode;

  const requestDownload = (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (downloadRequested.current) {
      event.preventDefault();
      return;
    }

    downloadRequested.current = true;
    window.setTimeout(() => {
      if (mandatory) {
        setDownloadRequestedUi(true);
      } else {
        setUpdate(null);
      }
    }, 0);
  };

  const remindLater = () => {
    try {
      window.localStorage.setItem(REMINDER_STORAGE_KEY, JSON.stringify({
        latestVersionCode: update.latest.latestVersionCode,
        dismissedAt: Date.now(),
      }));
    } catch (error) {
      console.warn('Unable to save the Android update reminder preference.', error);
    }
    setUpdate(null);
  };

  return (
    <div className="fixed inset-0 z-[1000] grid place-items-center overflow-y-auto bg-[#07150e]/75 px-4 py-8 backdrop-blur-sm">
      <motion.section
        role="dialog"
        aria-modal="true"
        aria-labelledby="android-update-title"
        aria-describedby="android-update-message"
        initial={{ opacity: 0, y: 24, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.24, ease: 'easeOut' }}
        className="my-auto w-full max-w-md overflow-hidden rounded-[2rem] bg-white shadow-2xl shadow-black/30"
      >
        <div className="relative overflow-hidden bg-[#173223] px-7 pb-8 pt-9 text-white sm:px-9">
          <div aria-hidden="true" className="absolute -right-10 -top-16 h-48 w-48 rounded-full border-[28px] border-white/5" />
          <div className="relative grid h-14 w-14 place-items-center rounded-2xl bg-white/10 ring-1 ring-white/15">
            <Sparkles className="h-7 w-7 text-[#c7e7a3]" />
          </div>
          <p className="relative mt-6 text-xs font-semibold uppercase tracking-[0.2em] text-[#c7e7a3]">
            A better view awaits
          </p>
          <h2 id="android-update-title" className="relative mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
            {update.latest.title}
          </h2>
        </div>

        <div className="px-7 pb-7 pt-6 sm:px-9 sm:pb-9">
          <p id="android-update-message" className="text-sm leading-6 text-[#5c665f]">
            {update.latest.message}
          </p>
          <div className="mt-5 flex items-center justify-between rounded-2xl bg-[#f3f5f0] px-4 py-3">
            <span className="text-sm font-medium text-[#5c665f]">Latest version</span>
            <span className="rounded-full bg-white px-3 py-1 text-sm font-semibold text-[#173223] shadow-sm">
              {update.latest.latestVersion}
            </span>
          </div>

          {mandatory ? (
            <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-5 text-amber-950">
              This update is required to continue using DreamSpex. Install it, then reopen the app.
            </p>
          ) : null}

          {downloadRequestedUi ? (
            <div
              role="status"
              className="mt-6 flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[#173223] px-5 py-3 text-sm font-semibold text-white"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Download requested
            </div>
          ) : (
            <a
              href={update.latest.downloadUrl}
              onClick={requestDownload}
              className="mt-6 flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[#173223] px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-[#173223]/15 transition-colors hover:bg-[#244631] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#173223]"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Update Now
              <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
            </a>
          )}

          {!mandatory ? (
            <button
              type="button"
              onClick={remindLater}
              className="mt-3 min-h-11 w-full rounded-full px-5 py-2 text-sm font-semibold text-[#355e45] transition-colors hover:bg-[#f3f5f0]"
            >
              Remind Me Later
            </button>
          ) : null}
        </div>
      </motion.section>
    </div>
  );
}
