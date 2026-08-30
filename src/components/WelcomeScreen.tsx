import React from 'react';

/**
 * First-run welcome / onboarding screen. Shown once (gated by localStorage in
 * App.tsx). Uses the project's existing emblem (aether-satellite-mark.png) and
 * THEATIS wordmark — no external image asset required.
 */
export const WelcomeScreen: React.FC<{ lang: 'RU' | 'EN'; onEnter: () => void }> = ({ lang, onEnter }) => {
  const RU = lang === 'RU';
  return (
    <div className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-background text-foreground px-6 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] text-center overflow-hidden">
      {/* ambient brand glow */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{ background: 'radial-gradient(circle at 50% 38%, rgba(168,85,247,0.18) 0, transparent 55%)' }}
      />
      <div className="relative flex flex-col items-center gap-10 max-w-xl rounded-[28px] border border-border bg-card/85 px-8 sm:px-12 py-10 sm:py-12 shadow-[0_30px_80px_-24px_rgba(0,0,0,0.55)] backdrop-blur-md">
        <img
          src="/aether-satellite-mark.png"
          alt="THEATIS"
          className="w-28 h-28 sm:w-36 sm:h-36 object-contain drop-shadow-[0_0_60px_rgba(168,85,247,0.5)]"
        />

        <div>
          <h1 className="font-serif text-6xl sm:text-7xl font-semibold tracking-[0.22em]">THEATIS</h1>
          <div className="mt-2 text-sm font-sans font-semibold uppercase tracking-[0.3em] text-foreground/80">
            Intelligence System
          </div>
          <div className="mt-3 text-sm font-mono uppercase tracking-[0.32em] text-muted-foreground">
            {RU ? 'Суверенная разведывательная станция' : 'Sovereign Intelligence Workstation'}
          </div>
        </div>

        <p className="text-lg text-muted-foreground leading-relaxed">
          {RU
            ? 'Наблюдай, связывай, анализируй, оценивай и предвидь. Непрерывный поток разведданных — от сигнала к решению.'
            : 'Observe, connect, analyze, assess, and predict. A continuous intelligence flow from signal to decision.'}
        </p>

        <button
          onClick={onEnter}
          className="mt-2 px-16 py-5 rounded-xl bg-foreground text-background text-base font-medium uppercase tracking-[0.22em] hover:bg-foreground/85 transition-all cursor-pointer"
        >
          {RU ? 'Войти в систему' : 'Enter System'}
        </button>

        <div className="text-xs font-mono uppercase tracking-[0.2em] text-muted-foreground/60">
          {RU ? 'ЗАЩИЩЁННЫЙ КОНТУР AETHER FLOW' : 'SECURE ENCLAVE · AETHER FLOW'}
        </div>
      </div>
    </div>
  );
};
