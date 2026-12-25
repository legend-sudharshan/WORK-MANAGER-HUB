import React from 'react';
import { WifiOff } from 'lucide-react';
import { useApp } from '../../contexts/AppContext';

export const OfflineBanner: React.FC = () => {
  const { isOnline, t } = useApp();
  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="no-print bg-[#FFF7ED] border-b border-[#FED7AA] px-4 py-2.5 text-[#9A3412]"
    >
      <div className="max-w-7xl mx-auto flex items-start gap-2.5 text-sm">
        <WifiOff className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
        <div>
          <span className="font-semibold">{t('offlineTitle')}.</span>{' '}
          <span className="text-[#C2410C]">{t('offlineDesc')}</span>
        </div>
      </div>
    </div>
  );
};
