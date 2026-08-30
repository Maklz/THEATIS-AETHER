import React, { useEffect, useState } from 'react';
import { Cookie } from 'lucide-react';
import { safeStorage } from '../utils/storage';

const KEY = 'theatis_cookie_consent';

/**
 * GDPR-style cookie consent. Shows a banner on first visit; the choice is stored
 * in localStorage and reflected in a real cookie so the server can read it. A
 * small floating button lets the user revisit the choice at any time.
 */
export const CookieConsent: React.FC = () => {
  const [show, setShow] = useState(false);

  useEffect(() => {
    const stored = safeStorage.getItem(KEY);
    if (!stored) setShow(true);
  }, []);

  const decide = (value: 'accepted' | 'necessary') => {
    safeStorage.setItem(KEY, value);
    document.cookie = `theatis_cookie_consent=${value}; path=/; max-age=31536000; samesite=lax`;
    setShow(false);
  };

  const reset = () => {
    safeStorage.removeItem(KEY);
    setShow(true);
  };

  if (!show) {
    return (
      <button
        onClick={reset}
        title="Настройки файлов cookie"
        className="fixed bottom-3 left-3 z-[60] glass-btn w-10 h-10 rounded-full flex items-center justify-center text-foreground/80 hover:text-foreground"
      >
        <Cookie className="w-4 h-4" />
      </button>
    );
  }

  return (
    <div className="fixed inset-x-0 bottom-0 z-[60] p-3 sm:p-4 flex justify-center pointer-events-none">
      <div className="glass-floating border border-border rounded-2xl p-4 sm:p-5 w-full max-w-2xl flex flex-col sm:flex-row gap-3 sm:items-center pointer-events-auto shadow-[0_8px_32px_rgba(40,50,100,0.18)]">
        <div className="flex items-start gap-3 flex-1">
          <Cookie className="w-5 h-5 text-foreground/80 shrink-0 mt-0.5" />
          <p className="text-[12px] leading-relaxed text-foreground/90">
            Мы используем файлы cookie для работы приложения, безопасности и аналитики.{' '}
            <span className="text-muted-foreground">Продолжая, вы соглашаетесь на их использование. Выбор можно изменить в любой момент.</span>
          </p>
        </div>
        <div className="flex gap-2 shrink-0">
          <button
            onClick={() => decide('necessary')}
            className="glass-btn px-3 py-2 rounded-lg text-[12px] font-medium text-foreground/80 hover:text-foreground"
          >
            Только необходимые
          </button>
          <button
            onClick={() => decide('accepted')}
            className="px-4 py-2 rounded-lg text-[12px] font-semibold bg-foreground text-background hover:bg-foreground/85 transition-colors"
          >
            Принять все
          </button>
        </div>
      </div>
    </div>
  );
};
