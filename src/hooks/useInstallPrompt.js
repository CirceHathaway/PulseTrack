import { useCallback, useEffect, useState } from 'react';

function checkIsStandalone() {
  return (
    window.matchMedia?.('(display-mode: standalone)')?.matches ||
    window.navigator.standalone === true
  );
}

function checkIsIos() {
  return /iphone|ipad|ipod/i.test(window.navigator.userAgent || '');
}

export function useInstallPrompt() {
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [isInstalled, setIsInstalled] = useState(checkIsStandalone);
  const [isIos] = useState(checkIsIos);

  useEffect(() => {
    const onBeforeInstall = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };

    const onInstalled = () => {
      setDeferredPrompt(null);
      setIsInstalled(true);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const promptInstall = useCallback(async () => {
    if (!deferredPrompt) return { outcome: 'unavailable' };
    deferredPrompt.prompt();
    const result = await deferredPrompt.userChoice;
    if (result?.outcome === 'accepted') {
      setDeferredPrompt(null);
      setIsInstalled(true);
    }
    return result;
  }, [deferredPrompt]);

  const canShowInstall = !isInstalled && (Boolean(deferredPrompt) || isIos);

  return {
    canShowInstall,
    canPromptNative: Boolean(deferredPrompt),
    isIos,
    isInstalled,
    promptInstall,
  };
}
