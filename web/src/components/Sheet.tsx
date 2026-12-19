import { useCallback, useEffect, type ReactNode } from 'react';
import { registerBackHandler } from '../backNavigation';
import { useConfirm } from './useConfirm';

type Props = {
  title: string;
  onClose: () => void;
  backAction?: () => void;
  dirty?: boolean;
  children: ReactNode;
};

export function Sheet({ title, onClose, backAction, dirty = false, children }: Props) {
  const { confirm, confirmDialog } = useConfirm();

  const requestClose = useCallback(async () => {
    if (
      dirty &&
      !(await confirm({
        title: 'Değişiklikler kaybolacak',
        message: 'Kaydedilmemiş değişiklikleriniz var. Pencereyi kapatmak istediğinize emin misiniz?',
        confirmLabel: 'Kapat',
        danger: true,
      }))
    ) {
      return;
    }
    onClose();
  }, [confirm, dirty, onClose]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') void requestClose();
    }
    const unregisterBackHandler = registerBackHandler(() => {
      if (backAction) backAction();
      else void requestClose();
    });
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      unregisterBackHandler();
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [backAction, requestClose]);

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 sm:items-center"
        onClick={() => void requestClose()}
      >
        <section
          role="dialog"
          aria-modal="true"
          aria-label={title}
          onClick={(event) => event.stopPropagation()}
          className="flex max-h-[90dvh] w-full max-w-xl flex-col rounded-t-2xl bg-white sm:rounded-2xl"
        >
          <header className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
            <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
            <button
              type="button"
              onClick={() => void requestClose()}
              aria-label="Kapat"
              className="rounded-md px-2 py-1 text-xl leading-none text-slate-600 hover:bg-slate-100"
            >
              ×
            </button>
          </header>
          <div className="overflow-y-auto px-4 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">{children}</div>
        </section>
      </div>
      {confirmDialog}
    </>
  );
}
