import { registerSW } from 'virtual:pwa-register';

const CHECK_INTERVAL_MS = 15 * 60 * 1000;
const VISIBILITY_THROTTLE_MS = 30 * 1000;

let initialized = false;
let reloading = false;
let swRegistration: ServiceWorkerRegistration | undefined;
let lastCheckAt = 0;

function triggerReloadOnce(): void {
  if (reloading) return;
  reloading = true;
  window.location.reload();
}

function runThrottledCheck(): void {
  if (!swRegistration) return;
  const now = Date.now();
  if (now - lastCheckAt < VISIBILITY_THROTTLE_MS) return;
  lastCheckAt = now;
  void swRegistration.update().catch(() => undefined);
}

/**
 * Registers the PWA Service Worker with automatic reload on update and
 * checks for updates when returning to foreground.
 */
export function initPwaAutoUpdate(): void {
  if (initialized || typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return;
  }
  initialized = true;

  let currentControllerUrl = navigator.serviceWorker.controller?.scriptURL ?? null;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    const nextUrl = navigator.serviceWorker.controller?.scriptURL ?? null;
    if (!currentControllerUrl) {
      // First-time Service Worker claim on a brand new install; no reload needed
      currentControllerUrl = nextUrl;
      return;
    }
    triggerReloadOnce();
  });

  registerSW({
    immediate: true,
    onNeedReload() {
      triggerReloadOnce();
    },
    onRegisteredSW(_swUrl, registration) {
      swRegistration = registration;
      if (!registration) return;

      lastCheckAt = Date.now();
      window.setInterval(() => {
        lastCheckAt = Date.now();
        void registration.update().catch(() => undefined);
      }, CHECK_INTERVAL_MS);

      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          runThrottledCheck();
        }
      });
    },
  });
}

function waitForWorkerActivation(
  worker: ServiceWorker,
  timeoutMs = 5000
): Promise<'activated' | 'failed' | 'timeout'> {
  return new Promise((resolve) => {
    if (worker.state === 'activated') {
      resolve('activated');
      return;
    }
    if (worker.state === 'redundant') {
      resolve('failed');
      return;
    }
    if (worker.state === 'installed') {
      worker.postMessage({ type: 'SKIP_WAITING' });
    }
    const timer = window.setTimeout(() => {
      worker.removeEventListener('statechange', onState);
      resolve('timeout');
    }, timeoutMs);
    const onState = () => {
      if (worker.state === 'installed') {
        worker.postMessage({ type: 'SKIP_WAITING' });
      } else if (worker.state === 'activated') {
        window.clearTimeout(timer);
        worker.removeEventListener('statechange', onState);
        resolve('activated');
      } else if (worker.state === 'redundant') {
        window.clearTimeout(timer);
        worker.removeEventListener('statechange', onState);
        resolve('failed');
      }
    };
    worker.addEventListener('statechange', onState);
  });
}

/**
 * Triggers an immediate Service Worker update check and reloads when a newer version is found.
 */
export async function checkForPwaUpdate(): Promise<
  'updated' | 'up-to-date' | 'unsupported'
> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return 'unsupported';
  }

  const registration =
    swRegistration ?? (await navigator.serviceWorker.getRegistration());
  if (!registration) {
    return 'unsupported';
  }

  swRegistration = registration;
  lastCheckAt = Date.now();

  const hadControllerBefore = Boolean(navigator.serviceWorker.controller);
  const prevScriptUrl = registration.active?.scriptURL;
  let updateDiscovered = false;
  let discoveredWorker: ServiceWorker | null = null;
  const onUpdateFound = () => {
    updateDiscovered = true;
    discoveredWorker = registration.installing;
  };
  registration.addEventListener('updatefound', onUpdateFound);

  try {
    await registration.update();
  } finally {
    registration.removeEventListener('updatefound', onUpdateFound);
  }

  if (registration.waiting) {
    const waitingWorker = registration.waiting;
    waitingWorker.postMessage({ type: 'SKIP_WAITING' });
    const status = await waitForWorkerActivation(waitingWorker);
    if (status === 'activated') {
      triggerReloadOnce();
      return 'updated';
    }
    if (status === 'timeout') {
      return 'updated';
    }
    return 'up-to-date';
  }

  const pendingWorker = registration.installing ?? discoveredWorker;
  if (pendingWorker && (hadControllerBefore || updateDiscovered)) {
    const status = await waitForWorkerActivation(pendingWorker);
    if (status === 'activated') {
      triggerReloadOnce();
      return 'updated';
    }
    if (status === 'timeout') {
      return 'updated';
    }
    return 'up-to-date';
  }

  if (
    updateDiscovered ||
    (prevScriptUrl &&
      registration.active?.scriptURL &&
      registration.active.scriptURL !== prevScriptUrl)
  ) {
    triggerReloadOnce();
    return 'updated';
  }

  return 'up-to-date';
}
