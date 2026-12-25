import React, { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { useApp } from '../../contexts/AppContext';

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const { t, language } = useApp();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  const baseCls = compact
    ? 'inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-lg border border-[#E2E6EC] bg-white text-xs font-medium text-[#182026] hover:bg-[#F0F5F9] transition-colors whitespace-nowrap shrink-0'
    : 'inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-lg border border-[#B9CFE1] bg-[#F0F5F9] text-sm font-medium text-[#1E4E79] hover:bg-[#DCE7F0] transition-colors whitespace-nowrap shrink-0';

  if (isInstallable) {
    return (
      <button type="button" onClick={() => void install()} className={baseCls}>
        <Download className="w-4 h-4" aria-hidden="true" />
        <span>{t('installApp')}</span>
      </button>
    );
  }

  return (
    <>
      <button type="button" onClick={() => setShowGuide(true)} className={baseCls}>
        <Download className="w-4 h-4" aria-hidden="true" />
        <span>{t('installApp')}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-guide-title"
        >
          <div className="w-full max-w-sm bg-white border border-[#E2E6EC] rounded-xl p-6">
            <div className="flex items-start justify-between gap-4">
              <h2 id="pwa-guide-title" className="font-display text-lg font-semibold text-[#182026]">
                {language === 'ta' ? 'போனில் ஆப் நிறுவும் முறை' : 'Install on Your Phone'}
              </h2>
              <button
                type="button"
                aria-label={t('close')}
                onClick={() => setShowGuide(false)}
                className="min-h-[40px] min-w-[40px] -m-2 flex items-center justify-center text-[#52606D] hover:text-[#182026] rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {isIOS ? (
              <ol className="mt-4 space-y-2.5 text-sm text-[#52606D] list-decimal list-inside">
                <li>
                  {language === 'ta' ? (
                    <>Safari-இல் <strong className="text-[#182026]">Share</strong> <Share className="inline w-3.5 h-3.5 mx-0.5" /> பொத்தானை அழுத்தவும்.</>
                  ) : (
                    <>Tap the <strong className="text-[#182026]">Share</strong> <Share className="inline w-3.5 h-3.5 mx-0.5" /> button in Safari.</>
                  )}
                </li>
                <li>
                  {language === 'ta'
                    ? 'கீழே சென்று "Add to Home Screen" என்பதைத் தேர்வு செய்யவும்.'
                    : 'Scroll down and tap "Add to Home Screen".'}
                </li>
                <li>
                  {language === 'ta'
                    ? '"Add" என்பதை அழுத்தினால் முகப்பு திரையில் ஆப் தோன்றும்.'
                    : 'Tap "Add" to launch Work Manager like an app.'}
                </li>
              </ol>
            ) : (
              <ol className="mt-4 space-y-2.5 text-sm text-[#52606D] list-decimal list-inside">
                <li>
                  {language === 'ta'
                    ? 'உங்கள் Chrome/Edge உலாவியின் மெனு (⋮) ஐ அழுத்தவும்.'
                    : 'Open your browser menu (⋮) in Chrome or Edge.'}
                </li>
                <li>
                  {language === 'ta'
                    ? '"Install app" அல்லது "Add to Home screen" என்பதைத் தேர்வு செய்யவும்.'
                    : 'Tap "Install app" or "Add to Home screen".'}
                </li>
                <li>
                  {language === 'ta'
                    ? 'ஒரே தட்டில் வருகை மற்றும் பணிகளைத் திறக்கலாம்.'
                    : 'Confirm to pin Work Manager on your home screen.'}
                </li>
              </ol>
            )}
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-5 w-full min-h-[44px] rounded-lg bg-[#1E4E79] text-white text-sm font-medium hover:bg-[#163B5C] transition-colors"
            >
              {t('close')}
            </button>
          </div>
        </div>
      )}
    </>
  );
};
