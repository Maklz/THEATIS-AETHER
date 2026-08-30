import React, { useState } from 'react';
import { Shield, Lock, UserPlus, LogIn, AlertTriangle } from 'lucide-react';
import { safeStorage } from '../utils/storage';
import { storeToken, clearToken } from '../utils/api';

interface LoginGateProps {
  lang: 'RU' | 'EN';
  onAuthed: (user: any) => void;
}

// Full-screen access gate. Shown until a valid operator session exists. Talks to
// the real backend (/api/auth/login + /api/auth/register) — there is no passwordless
// path. On success the token is persisted and onAuthed flips the app into the workspace.
export const LoginGate: React.FC<LoginGateProps> = ({ lang, onAuthed }) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const submit = async () => {
    if (!email || !password) {
      setFeedback({ type: 'err', text: lang === 'RU' ? 'Укажите почту и пароль' : 'Enter email and password' });
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/auth/${mode === 'login' ? 'login' : 'register'}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || (lang === 'RU' ? 'Ошибка авторизации' : 'Auth failed'));
      storeToken(data.token);
      safeStorage.setItem('aetherflow_user', JSON.stringify(data.user));
      window.dispatchEvent(new Event('storage'));
      setFeedback({ type: 'ok', text: lang === 'RU' ? 'ДОСТУП РАЗРЕШЕН' : 'ACCESS GRANTED' });
      onAuthed(data.user);
    } catch (err: any) {
      setFeedback({ type: 'err', text: err.message });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="w-full h-dvh flex items-center justify-center bg-[#070a0f] p-4">
      <div className="w-full max-w-md border border-[rgba(120,140,180,0.25)] rounded-xl bg-[#0b0f16] p-8 flex flex-col gap-6 shadow-2xl">
        <div className="flex items-center gap-3 border-b border-[rgba(120,140,180,0.2)] pb-5">
          <Shield className="w-6 h-6 text-[#5b8cff]" />
          <div className="flex flex-col">
            <span className="font-mono text-xs tracking-[0.25em] text-[#cdd6e6] font-black uppercase">
              AETHER FLOW INTEL
            </span>
            <span className="font-mono text-[10px] tracking-[0.2em] text-[#6b7689] uppercase">
              {lang === 'RU' ? 'ДОСТУП ОПЕРАТОРА' : 'OPERATOR ACCESS'}
            </span>
          </div>
        </div>

        <div className="flex gap-2">
          <button
            onClick={() => { setMode('login'); setFeedback(null); }}
            className={`flex-1 py-2 text-[11px] font-black uppercase tracking-widest rounded border-2 ${
              mode === 'login' ? 'border-[#5b8cff] text-[#cdd6e6] bg-[#5b8cff]/10' : 'border-[rgba(120,140,180,0.2)] text-[#6b7689]'
            }`}
          >
            <LogIn className="w-3.5 h-3.5 inline mr-1" />
            {lang === 'RU' ? 'ВОЙТИ' : 'LOGIN'}
          </button>
          <button
            onClick={() => { setMode('register'); setFeedback(null); }}
            className={`flex-1 py-2 text-[11px] font-black uppercase tracking-widest rounded border-2 ${
              mode === 'register' ? 'border-[#5b8cff] text-[#cdd6e6] bg-[#5b8cff]/10' : 'border-[rgba(120,140,180,0.2)] text-[#6b7689]'
            }`}
          >
            <UserPlus className="w-3.5 h-3.5 inline mr-1" />
            {lang === 'RU' ? 'РЕГИСТРАЦИЯ' : 'REGISTER'}
          </button>
        </div>

        <div className="flex flex-col gap-3">
          <input
            type="email"
            autoComplete="email"
            placeholder={lang === 'RU' ? 'Почта' : 'Email'}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="bg-[#070a0f] border border-[rgba(120,140,180,0.25)] rounded px-3 py-2.5 text-sm text-[#cdd6e6] outline-none focus:border-[#5b8cff]"
          />
          <input
            type="password"
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            placeholder={lang === 'RU' ? 'Пароль' : 'Password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') submit(); }}
            className="bg-[#070a0f] border border-[rgba(120,140,180,0.25)] rounded px-3 py-2.5 text-sm text-[#cdd6e6] outline-none focus:border-[#5b8cff]"
          />
        </div>

        {feedback && (
          <div className={`text-[11px] font-bold px-3 py-2 rounded border ${
            feedback.type === 'ok'
              ? 'border-[#4ADE80]/40 text-[#4ADE80] bg-[#4ADE80]/10'
              : 'border-[#E5484D]/40 text-[#E5484D] bg-[#E5484D]/10'
          }`}>
            {feedback.text}
          </div>
        )}

        <button
          onClick={submit}
          disabled={submitting}
          className="py-3 rounded bg-[#5b8cff] text-[#070a0f] text-xs font-black uppercase tracking-[0.2em] disabled:opacity-50 hover:bg-[#7aa2ff] transition"
        >
          {submitting
            ? (lang === 'RU' ? 'ПРОВЕРКА…' : 'CHECKING…')
            : (mode === 'login'
                ? (lang === 'RU' ? 'ВОЙТИ В СИСТЕМУ' : 'ENTER SYSTEM')
                : (lang === 'RU' ? 'СОЗДАТЬ ОПЕРАТОРА' : 'CREATE OPERATOR'))}
        </button>

        <div className="flex items-start gap-2 text-[10px] text-[#6b7689] leading-relaxed">
          <Lock className="w-3.5 h-3.5 mt-0.5 shrink-0" />
          <span>
            {lang === 'RU'
              ? 'Все данные интеллекта доступны только авторизованным операторам. Пароль хешируется (scrypt).'
              : 'All intelligence data is restricted to authenticated operators. Passwords are hashed with scrypt.'}
          </span>
        </div>
      </div>
    </div>
  );
};
