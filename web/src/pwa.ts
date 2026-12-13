import { useSyncExternalStore } from 'react';

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

type InstallState = {
  canInstall: boolean;
  installed: boolean;
};

let deferredPrompt: BeforeInstallPromptEvent | null = null;
let installed = isStandalone();
let snapshot: InstallState = { canInstall: false, installed };
const listeners = new Set<() => void>();

function isStandalone(): boolean {
  const navigatorWithStandalone = navigator as Navigator & { standalone?: boolean };
  return window.matchMedia('(display-mode: standalone)').matches || navigatorWithStandalone.standalone === true;
}

function publish() {
  snapshot = { canInstall: deferredPrompt !== null, installed };
  listeners.forEach((listener) => listener());
}

window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  deferredPrompt = event as BeforeInstallPromptEvent;
  publish();
});

window.addEventListener('appinstalled', () => {
  deferredPrompt = null;
  installed = true;
  publish();
});

const displayMode = window.matchMedia('(display-mode: standalone)');
displayMode.addEventListener('change', (event) => {
  installed = event.matches;
  publish();
});

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useInstallState(): InstallState {
  return useSyncExternalStore(subscribe, () => snapshot, () => snapshot);
}

export async function promptToInstall(): Promise<void> {
  if (!deferredPrompt) return;
  const prompt = deferredPrompt;
  deferredPrompt = null;
  publish();
  await prompt.prompt();
  await prompt.userChoice;
}

export function isAndroid(): boolean {
  return /Android/i.test(navigator.userAgent);
}

export function isIos(): boolean {
  return /iPad|iPhone|iPod/i.test(navigator.userAgent);
}

export function openInChrome(): void {
  const current = new URL(window.location.href);
  const scheme = current.protocol.replace(':', '');
  const fallback = encodeURIComponent(current.href);
  window.location.assign(
    `intent://${current.host}${current.pathname}${current.search}#Intent;scheme=${scheme};package=com.android.chrome;S.browser_fallback_url=${fallback};end`,
  );
}
