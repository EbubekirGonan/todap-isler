import { useState } from 'react';
import { isAndroid, isIos, openInChrome, promptToInstall, useInstallState } from '../pwa';

export function InstallApp() {
  const { canInstall, installed } = useInstallState();
  const [helpOpen, setHelpOpen] = useState(false);
  const android = isAndroid();
  const ios = isIos();

  if (installed || (!android && !ios && !canInstall)) return null;

  async function handleInstall() {
    if (canInstall) {
      await promptToInstall();
      return;
    }
    if (android) {
      openInChrome();
      return;
    }
    setHelpOpen(true);
  }

  const actionLabel = canInstall
    ? 'Uygulamayı yükle'
    : android
      ? 'Chrome’da aç'
      : 'Nasıl yüklenir?';

  return (
    <aside className="mx-4 my-3 rounded-lg border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-950">
      <p className="font-semibold">Todap’ı telefonuna yükle</p>
      <p className="mt-1 text-teal-900">
        E-posta içindeki tarayıcıda kurulum seçeneği görünmüyorsa uygulamayı doğrudan tarayıcıda açabilirsin.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => void handleInstall()}
          className="rounded-lg bg-teal-700 px-3 py-2 font-semibold text-white"
        >
          {actionLabel}
        </button>
        {!canInstall && (
          <button
            type="button"
            onClick={() => setHelpOpen((open) => !open)}
            className="font-medium text-teal-800 underline"
            aria-expanded={helpOpen}
          >
            Kurulum yardımı
          </button>
        )}
      </div>
      {helpOpen && (
        <p className="mt-3 text-teal-900">
          {android
            ? 'Chrome açılmazsa sağ üstteki menüden “Varsayılan tarayıcıda aç” seçeneğini kullan. Ardından Chrome’da menü > “Ana ekrana ekle” adımlarını izleyin.'
            : 'Safari’de paylaş düğmesine, ardından “Ana ekrana ekle” seçeneğine dokunun. Bu adım yalnızca Safari’de çalışır.'}
        </p>
      )}
    </aside>
  );
}
