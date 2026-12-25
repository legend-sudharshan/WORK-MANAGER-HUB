import React from 'react';
import { X } from 'lucide-react';
import { useApp } from '../../contexts/AppContext';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  destructive?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  title,
  message,
  confirmLabel,
  destructive = false,
  busy = false,
  onConfirm,
  onCancel,
}) => {
  const { t } = useApp();
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
    >
      <div className="w-full max-w-sm bg-white border border-[#E2E6EC] rounded-xl p-6">
        <div className="flex items-start justify-between gap-3">
          <h2 id="confirm-dialog-title" className="font-display text-lg font-semibold text-[#182026]">
            {title}
          </h2>
          <button
            type="button"
            aria-label={t('close')}
            onClick={onCancel}
            disabled={busy}
            className="min-h-[40px] min-w-[40px] -m-2 flex items-center justify-center rounded-lg text-[#52606D] hover:text-[#182026]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <p className="mt-2 text-sm text-[#52606D] leading-relaxed">{message}</p>
        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="min-h-[42px] px-4 py-2 rounded-lg border border-[#E2E6EC] bg-white text-sm font-medium text-[#182026] hover:bg-[#F4F6F8] transition-colors"
          >
            {t('cancel')}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className={`min-h-[42px] px-4 py-2 rounded-lg text-sm font-medium text-white transition-colors disabled:opacity-50 ${
              destructive ? 'bg-[#B91C1C] hover:bg-[#991B1B]' : 'bg-[#1E4E79] hover:bg-[#163B5C]'
            }`}
          >
            {busy ? t('loading') : confirmLabel || t('confirm')}
          </button>
        </div>
      </div>
    </div>
  );
};
