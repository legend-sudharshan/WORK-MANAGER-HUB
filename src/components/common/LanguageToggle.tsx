import React from 'react';
import { useApp } from '../../contexts/AppContext';

export const LanguageToggle: React.FC = () => {
  const { language, setLanguage } = useApp();

  return (
    <div
      role="group"
      aria-label="Language selection"
      className="inline-flex items-center p-0.5 rounded-lg bg-[#E9EEF3] border border-[#E2E6EC] shrink-0"
    >
      <button
        type="button"
        onClick={() => setLanguage('en')}
        aria-pressed={language === 'en'}
        className={`min-h-[34px] px-2.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
          language === 'en'
            ? 'bg-white text-[#182026] shadow-xs'
            : 'text-[#52606D] hover:text-[#182026]'
        }`}
      >
        EN
      </button>
      <button
        type="button"
        onClick={() => setLanguage('ta')}
        aria-pressed={language === 'ta'}
        className={`min-h-[34px] px-2.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
          language === 'ta'
            ? 'bg-white text-[#182026] shadow-xs'
            : 'text-[#52606D] hover:text-[#182026]'
        }`}
      >
        தமிழ்
      </button>
    </div>
  );
};
