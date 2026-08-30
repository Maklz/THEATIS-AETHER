import React, { useState, useEffect } from 'react';
import { safeStorage } from '../utils/storage';
import { authFetch, storeToken, clearToken } from '../utils/api';
import {
  User, Mail, Lock, Shield, Calendar, Sparkles, Server,
  Trash2, Radio, ShieldAlert, EyeOff, Inbox
} from 'lucide-react';
import { SystemStatus } from '../types';

interface CabinetTabProps {
  user: { email: string; channels: string[]; registeredAt: string; isPremium?: boolean; emailVerified?: boolean } | null;
  setUser: (user: { email: string; channels: string[]; registeredAt: string; isPremium?: boolean; emailVerified?: boolean } | null) => void;
  isPremium: boolean;
  status: SystemStatus | null;
}

export const CabinetTab: React.FC<CabinetTabProps> = ({ user, setUser, isPremium, status }) => {
  const [isSubscribing, setIsSubscribing] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  const [subError, setSubError] = useState<string | null>(null);

  const handleSubscribe = async () => {
    setIsSubscribing(true);
    setSubError(null);
    try {
      const res = await authFetch('/api/v2/payments/create-subscription', {
        method: 'POST',
        body: JSON.stringify({ gateway: 'TBANK', planTier: 'ANALYST_PRO', amount: 2990, currency: 'RUB', returnUrl: window.location.href }),
      });
      const result = await res.json();
      if (result.success && result.paymentUrl) {
        // Hands off to the gateway's own hosted checkout — the app never touches card
        // details or completes the charge itself.
        window.location.href = result.paymentUrl;
        return;
      }
      // demoMode / failure: show the gateway's own explanation rather than a fabricated
      // "activated" state. The backend already writes an honest Russian message here.
      setSubError(result.error || 'Не удалось инициировать оплату.');
    } catch (err: any) {
      setSubError(err?.message || 'Ошибка соединения с платёжным сервисом.');
    } finally {
      setIsSubscribing(false);
    }
  };

  const handleCancel = async () => {
    setIsCancelling(true);
    try {
      const res = await authFetch('/api/v2/payments/cancel-subscription', { method: 'POST' });
      if (res.ok && user) {
        setUser({ ...user, isPremium: false });
        safeStorage.setItem('aetherflow_user', JSON.stringify({ ...user, isPremium: false }));
      }
    } finally {
      setIsCancelling(false);
    }
  };
  const [activeAuthTab, setActiveAuthTab] = useState<'register' | 'login'>('register');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [channelInput, setChannelInput] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Live per-user forwarding status (queue length, premium flag, 50-channel ceiling).
  const [forwardStatus, setForwardStatus] = useState<{
    isPremium: boolean;
    channels: number;
    maxChannels: number;
    queued: number;
    lastSentAt: number;
    intervalMinutes: number;
  } | null>(null);

  useEffect(() => {
    if (!user) {
      setForwardStatus(null);
      return;
    }
    let alive = true;
    const load = async () => {
      try {
        const res = await authFetch('/api/forwarding/status');
        if (res.ok) {
          const data = await res.json();
          if (alive) setForwardStatus(data);
        }
      } catch {
        /* status is non-critical; the poll loop retries */
      }
    };
    load();
    const t = setInterval(load, 20000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [user]);

  // Diagnostics states
  const [diagFeedback, setDiagFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [diagLoading, setDiagLoading] = useState<string | null>(null);

  const triggerDiagnostic = async (endpoint: string, actionName: string) => {
    setDiagLoading(actionName);
    setDiagFeedback(null);
    try {
      const res = await fetch(endpoint, { method: 'POST' });
      const data = await res.json();
      if (res.ok) {
        setDiagFeedback({ type: 'ok', text: data.message || 'УСПЕШНО ОТПРАВЛЕНО И ОБРАБОТАНО' });
      } else {
        throw new Error(data.error || 'Ошибка при обработке запроса');
      }
    } catch (err: any) {
      setDiagFeedback({ type: 'err', text: err.message });
    } finally {
      setDiagLoading(null);
    }
  };

  const handleRegister = async () => {
    if (!email || !password) {
      setFeedback({ type: 'err', text: 'Укажите почту и пароль' });
      return;
    }
    setIsSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (res.ok) {
        setFeedback({ type: 'ok', text: 'УСПЕШНАЯ РЕГИСТРАЦИЯ ОПЕРАТОРА' });
        setUser(data.user);
        safeStorage.setItem('aetherflow_user', JSON.stringify(data.user));
        if (data.token) storeToken(data.token);
        // Dispatch custom storage event to sync other panels
        window.dispatchEvent(new Event('storage'));
      } else {
        throw new Error(data.error || 'Ошибка при регистрации');
      }
    } catch (err: any) {
      setFeedback({ type: 'err', text: err.message });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleLogin = async () => {
    if (!email || !password) {
      setFeedback({ type: 'err', text: 'Укажите почту и пароль' });
      return;
    }
    setIsSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (res.ok) {
        setFeedback({ type: 'ok', text: 'ДОСТУП РАЗРЕШЕН // СЕССИЯ АКТИВИРОВАНА' });
        setUser(data.user);
        safeStorage.setItem('aetherflow_user', JSON.stringify(data.user));
        if (data.token) storeToken(data.token);
        window.dispatchEvent(new Event('storage'));
      } else {
        throw new Error(data.error || 'Неверный логин или пароль');
      }
    } catch (err: any) {
      setFeedback({ type: 'err', text: err.message });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleLogout = () => {
    setUser(null);
    safeStorage.removeItem('aetherflow_user');
    clearToken();
    window.dispatchEvent(new Event('storage'));
    setFeedback({ type: 'ok', text: 'СЕССИЯ ЗАКРЫТА ОПЕРАТОРОМ' });
  };

  const handleAddChannel = async () => {
    if (!channelInput.trim() || !user) return;
    const clean = channelInput.replace('https://t.me/', '').replace('@', '').trim().toLowerCase();
    if (!clean) return;

    if (user.channels.includes(clean)) {
      setFeedback({ type: 'err', text: 'Канал уже отслеживается' });
      return;
    }

    setIsSubmitting(true);
    try {
      const updatedChannels = [...user.channels, clean];
      const res = await authFetch('/api/auth/update-channels', {
        method: 'POST',
        body: JSON.stringify({ channels: updatedChannels }),
      });
      const data = await res.json();
      if (res.ok) {
        const updatedUser = { ...user, channels: data.channels };
        setUser(updatedUser);
        safeStorage.setItem('aetherflow_user', JSON.stringify(updatedUser));
        window.dispatchEvent(new Event('storage'));
        setChannelInput('');
        setFeedback({ type: 'ok', text: 'Канал успешно подключен к системе' });
      }
    } catch (err) {
      setFeedback({ type: 'err', text: 'Не удалось обновить подписки' });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRemoveChannel = async (idx: number) => {
    if (!user) return;
    const updatedChannels = user.channels.filter((_, i) => i !== idx);

    setIsSubmitting(true);
    try {
      const res = await authFetch('/api/auth/update-channels', {
        method: 'POST',
        body: JSON.stringify({ channels: updatedChannels }),
      });
      const data = await res.json();
      if (res.ok) {
        const updatedUser = { ...user, channels: data.channels };
        setUser(updatedUser);
        safeStorage.setItem('aetherflow_user', JSON.stringify(updatedUser));
        window.dispatchEvent(new Event('storage'));
        setFeedback({ type: 'ok', text: 'Канал отключен' });
      }
    } catch (err) {
      setFeedback({ type: 'err', text: 'Не удалось удалить подписку' });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col lg:flex-row gap-8 max-w-7xl mx-auto p-6 sm:p-8 font-sans text-foreground select-none">
      
      {/* LEFT GOLDEN COLUMN (61.8% Width Ratio) */}
      <div className="w-full lg:w-[61.8%] flex flex-col gap-6">
        
        {/* Title & Status */}
        <div className="border-b border-border pb-5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <User className="w-5 h-5 text-foreground" />
            <h1 className="font-sans text-xs md:text-sm font-black tracking-widest uppercase text-foreground">
              Личный кабинет оператора
            </h1>
          </div>
          <span className={`font-sans text-[9px] px-2 py-0.5 rounded font-black border-2 ${
            user 
              ? 'text-foreground bg-primary/10 border-border animate-pulse'
              : 'text-foreground bg-primary/10 border-primary/30'
          }`}>
            {user ? 'СЕССИЯ: АКТИВНА' : 'ТРЕБУЕТСЯ АВТОРИЗАЦИЯ'}
          </span>
        </div>

        {user ? (
          /* Profile & Subscriptions (Logged In View) - STYLED PRECISELY LIKE NEWS CARD */
          <div className="bg-card border border-border rounded-xl p-6 sm:p-8 flex flex-col gap-6 relative shadow-none">
            <div className="flex flex-col gap-2">
              <div className="font-sans text-[10px] text-foreground uppercase tracking-widest font-black flex items-center gap-1.5">
                <Shield className="w-4 h-4 text-foreground" />
                Зарегистрированный профиль Aether Flow Intel
              </div>
              <h2 className="text-sm md:text-base font-black tracking-wider text-foreground truncate mt-1">
                {user.email}
              </h2>
              <div className="flex items-center gap-4 text-[10px] font-sans text-muted-foreground mt-1">
                <span className="flex items-center gap-1 font-bold">
                  <Calendar className="w-3.5 h-3.5 text-foreground" />
                  Регистрация: {new Date(user.registeredAt).toLocaleDateString()}
                </span>
                <span>•</span>
                <span className="font-bold">ID: OP-4412</span>
              </div>
            </div>

            {/* Email dispatch config */}
            <div className="border-t border-border pt-5 flex flex-col gap-4">
              <h3 className="font-sans text-[10px] font-black uppercase tracking-widest text-foreground flex items-center gap-2">
                <Radio className="w-4 h-4 text-foreground" />
                Пересылка Telegram → E-mail
              </h3>
              <p className="text-[11px] text-muted-foreground leading-relaxed font-sans">
                Укажите до {forwardStatus?.maxChannels ?? 50} Telegram-каналов — посты из них приходят
                на вашу почту <span className="text-foreground font-bold">{user.email}</span> индивидуально,
                по одному раз в {forwardStatus?.intervalMinutes ?? 8} минут. Каналы приватны:
                они не попадают в общую ленту платформы.
              </p>

              {/* Forwarding status banner */}
              <div className={`flex items-start gap-2.5 rounded-lg border p-3 text-[10px] font-sans leading-relaxed ${
                isPremium
                  ? 'border-status-ok/40 bg-status-ok/10 text-status-ok'
                  : 'border-accent-gold/40 bg-accent-gold/10 text-accent-gold'
              }`}>
                <Inbox className="w-4 h-4 mt-0.5 shrink-0" />
                <span>
                  {isPremium ? (
                    <>Пересылка активна. Режим: 1 письмо / {forwardStatus?.intervalMinutes ?? 8} мин.
                    {forwardStatus?.queued ? ` В очереди ${forwardStatus.queued} ${forwardStatus.queued === 1 ? 'сообщение' : 'сообщений'}.` : ' Очередь пуста — новые посты появятся автоматически.'}</>
                  ) : (
                    <>Пересылка на почту доступна с платной подписки. Оплатите тариф, чтобы получать
                    посты из ваших каналов на e-mail по одному каждые {forwardStatus?.intervalMinutes ?? 8} минут.</>
                  )}
                </span>
              </div>

              {/* Add Input */}
              <div className="flex gap-2.5 max-w-md mt-1">
                <div className="relative flex-1">
                  <input
                    type="text"
                    value={channelInput}
                    onChange={(e) => setChannelInput(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleAddChannel()}
                    placeholder="milinfolive или rybar"
                    disabled={(user.channels.length >= (forwardStatus?.maxChannels ?? 50))}
                    className="w-full bg-panel border border-border text-foreground font-sans text-xs pl-8 pr-3 py-2 rounded outline-none focus:border-primary/40 transition-all disabled:opacity-40"
                  />
                  <span className="absolute left-2.5 top-2.5 font-sans text-xs text-muted-foreground">@</span>
                </div>
                <button
                  onClick={handleAddChannel}
                  disabled={isSubmitting || (user.channels.length >= (forwardStatus?.maxChannels ?? 50))}
                  className="bg-primary/10 hover:bg-panel hover:text-foreground text-foreground border border-border px-4 rounded font-black font-sans text-xs tracking-widest uppercase transition-all cursor-pointer disabled:opacity-40"
                >
                  ДОБАВИТЬ
                </button>
              </div>
              {(user.channels.length >= (forwardStatus?.maxChannels ?? 50)) && (
                <div className="text-[9px] font-sans text-accent-gold uppercase tracking-widest font-bold">
                  Достигнут лимит: {forwardStatus?.maxChannels ?? 50} каналов. Удалите канал, чтобы добавить новый.
                </div>
              )}

              {/* Monitored Channels tags */}
              <div className="flex flex-col gap-2 mt-2">
                <div className="text-[9px] font-sans text-muted-foreground uppercase tracking-widest font-bold">
                  Подключенные каналы ({user.channels.length}/{forwardStatus?.maxChannels ?? 50}):
                </div>
                {user.channels.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {user.channels.map((ch, idx) => (
                      <div 
                        key={ch} 
                        className="font-sans text-xs px-3 py-1 bg-primary/10 border border-border text-foreground flex items-center gap-2 rounded-lg"
                      >
                        <span className="font-bold">@{ch}</span>
                        <button
                          onClick={() => handleRemoveChannel(idx)}
                          disabled={isSubmitting}
                          className="text-foreground hover:text-foreground font-black cursor-pointer transition-colors"
                          title="Удалить подписку"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-left font-sans text-[10px] text-muted-foreground py-3.5 uppercase italic border border-dashed border-border rounded-lg px-4">
                    Нет подключенных каналов. Добавьте первый канал — его посты будут приходить вам на почту.
                  </div>
                )}
              </div>
            </div>

            {/* Logout */}
            <div className="border-t border-border pt-5 mt-2">
              <button
                onClick={handleLogout}
                className="bg-transparent border border-border hover:border-primary hover:text-foreground text-muted-foreground font-sans text-xs font-black tracking-widest uppercase px-6 py-2.5 rounded-lg transition-all cursor-pointer"
              >
                ЗАВЕРШИТЬ СЕССИЮ ОПЕРАТОРА
              </button>
            </div>

          </div>
        ) : (
          /* Authentication Forms Card (Not Logged In) - STYLED PRECISELY LIKE NEWS CARD */
          <div className="bg-card border border-border rounded-xl p-6 sm:p-8 flex flex-col gap-6 relative shadow-none transition-all duration-200">
            {/* Form tab selector */}
            <div className="flex border border-border rounded-lg overflow-hidden max-w-sm bg-panel">
              <button
                onClick={() => {
                  setActiveAuthTab('register');
                  setFeedback(null);
                }}
                className={`flex-1 py-2 text-center font-sans text-[10px] tracking-widest uppercase transition-all cursor-pointer ${
                  activeAuthTab === 'register'
                    ? 'bg-primary text-foreground font-black'
                    : 'bg-transparent text-muted-foreground hover:text-foreground'
                }`}
              >
                РЕГИСТРАЦИЯ
              </button>
              <button
                onClick={() => {
                  setActiveAuthTab('login');
                  setFeedback(null);
                }}
                className={`flex-1 py-2 text-center font-sans text-[10px] tracking-widest uppercase transition-all cursor-pointer ${
                  activeAuthTab === 'login'
                    ? 'bg-primary text-foreground font-black'
                    : 'bg-transparent text-muted-foreground hover:text-foreground'
                }`}
              >
                ВХОД В ПРОФИЛЬ
              </button>
            </div>

            <p className="text-xs text-muted-foreground leading-relaxed font-sans">
              {activeAuthTab === 'register' 
                ? 'Создайте зашифрованный профиль для сохранения индивидуальных Telegram-подписок, настройки SMTP e-mail оповещений и доступа к аналитическим данным.' 
                : 'Введите ранее зарегистрированные реквизиты доступа для восстановления сессии и настроек.'}
            </p>

            {/* Fields Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-2xl">
              <div className="flex flex-col gap-1.5">
                <label className="font-sans text-[9px] text-muted-foreground tracking-wider uppercase font-black">
                  Электронная почта
                </label>
                <div className="relative">
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="operator@aether-flow.org"
                    className="w-full bg-panel border border-border text-foreground font-sans text-xs pl-8 pr-3 py-2.5 rounded-lg outline-none focus:border-primary/40 transition-colors"
                  />
                  <Mail className="w-4 h-4 text-muted-foreground absolute left-2.5 top-3.5" />
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="font-sans text-[9px] text-muted-foreground tracking-wider uppercase font-black">
                  Пароль оператора
                </label>
                <div className="relative">
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full bg-panel border border-border text-foreground font-sans text-xs pl-8 pr-3 py-2.5 rounded-lg outline-none focus:border-primary/40 transition-colors"
                  />
                  <Lock className="w-4 h-4 text-muted-foreground absolute left-2.5 top-3.5" />
                </div>
              </div>
            </div>

            {/* Submit button */}
            <div>
              <button
                onClick={activeAuthTab === 'register' ? handleRegister : handleLogin}
                disabled={isSubmitting}
                className="bg-primary hover:bg-primary text-foreground font-sans text-xs font-black tracking-widest uppercase px-8 py-3 rounded-lg shadow-none transition-all cursor-pointer disabled:opacity-40"
              >
                {isSubmitting 
                  ? 'ВЫПОЛНЯЕТСЯ ОБРАБОТКА...' 
                  : activeAuthTab === 'register' 
                    ? 'СОЗДАТЬ ПРОФИЛЬ ОПЕРАТОРА' 
                    : 'ВХОД В КАБИНЕТ'}
              </button>
            </div>

          </div>
        )}

        {/* Display feedback if active */}
        {feedback && (
          <div className={`font-sans text-[10px] tracking-widest p-4 rounded-lg border-2 uppercase font-bold ${
            feedback.type === 'ok'
              ? 'bg-status-ok/10 border-status-ok/40 text-status-ok'
              : 'bg-status-error/10 border-status-error/40 text-status-error'
          }`}>
            {feedback.type === 'ok' ? '✓ STATUS SUCCESS: ' : '✗ ERROR REPORT: '}
            {feedback.text}
          </div>
        )}

      </div>

      {/* RIGHT GOLDEN CONJUGATE COLUMN (38.2% Width Ratio) */}
      <div className="w-full lg:w-[38.2%] flex flex-col gap-6">

        {/* SYSTEM INTEGRATION DIAGNOSTICS CARD */}
        <div className="bg-card border border-border rounded-xl p-6 sm:p-8 flex flex-col gap-5 relative shadow-none">
          
          <div className="flex items-center gap-2">
            <Server className="w-4 h-4 text-foreground" />
            <h2 className="font-sans text-[10px] font-black uppercase tracking-widest text-foreground">
              Интеграционная диагностика
            </h2>
          </div>

          <p className="font-sans text-[10px] text-muted-foreground leading-relaxed font-bold">
            Мониторинг соединения с Telegram Bot API и SMTP сервером в режиме реального времени.
          </p>

          <div className="flex flex-col gap-3 font-sans text-[10px]">
            {/* Telegram Gateway Status */}
            <div className="p-3 bg-panel/60 border border-border rounded-lg flex flex-col gap-1.5">
              <div className="flex justify-between items-center">
                <span className="text-[8px] text-muted-foreground font-bold">ШЛЮЗ TELEGRAM BOT:</span>
                <span className={`px-1.5 py-0.2 rounded font-black text-[8px] border-2 ${
                  status?.telegram?.status === 'wait'
                    ? 'text-foreground bg-primary/10 border-border animate-pulse'
                    : 'text-foreground bg-primary/10 border-primary/30'
                }`}>
                  {status?.telegram?.text || 'OFFLINE'}
                </span>
              </div>
              <span className="text-foreground text-[9px] leading-relaxed font-bold">
                {status?.telegram?.details || 'Токен не задан. Настройте TELEGRAM_BOT_TOKEN в файле .env.'}
              </span>
            </div>

            {/* SMTP Server Status */}
            <div className="p-3 bg-panel/60 border border-border rounded-lg flex flex-col gap-1.5">
              <div className="flex justify-between items-center">
                <span className="text-[8px] text-muted-foreground font-bold">ПОЧТОВЫЙ СЕРВЕР SMTP:</span>
                <span className={`px-1.5 py-0.2 rounded font-black text-[8px] border-2 ${
                  status?.email?.status === 'wait'
                    ? 'text-foreground bg-primary/10 border-border animate-pulse'
                    : 'text-foreground bg-primary/10 border-primary/30'
                }`}>
                  {status?.email?.text || 'OFFLINE'}
                </span>
              </div>
              <span className="text-foreground text-[9px] leading-relaxed font-bold">
                {status?.email?.details || 'Почтовый сервер не настроен. Задайте SMTP_USER и SMTP_PASS в файле .env.'}
              </span>
              <button
                onClick={() => triggerDiagnostic('/api/debug/trigger-email-dispatch', 'email_dispatch')}
                disabled={!!diagLoading}
                className="mt-1 self-start px-2.5 py-1 bg-panel hover:bg-primary/10 hover:text-foreground text-muted-foreground rounded border border-border font-black tracking-widest uppercase transition-all disabled:opacity-40 cursor-pointer"
              >
                {diagLoading === 'email_dispatch' ? 'ВЫПОЛНЕНИЕ...' : 'ЗАПУСТИТЬ РАССЫЛКУ ВРУЧНУЮ'}
              </button>
            </div>
          </div>

          {diagFeedback && (
            <div className={`font-sans text-[9px] tracking-widest p-3 rounded-lg border-2 uppercase font-bold ${
              diagFeedback.type === 'ok'
                ? 'bg-status-ok/10 border-status-ok/40 text-status-ok'
                : 'bg-status-error/10 border-status-error/40 text-status-error'
            }`}>
              {diagFeedback.type === 'ok' ? '✓ УСПЕШНО: ' : '✗ ОШИБКА ДИАГНОСТИКИ: '}
              {diagFeedback.text}
            </div>
          )}
        </div>
        
        {/* PERSONAL DATA SECURITY SHIELD CARD */}
        <div className="bg-card border border-border rounded-xl p-6 flex flex-col gap-5 relative shadow-none">
          
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-foreground" />
            <h2 className="font-sans text-[10px] font-black uppercase tracking-widest text-foreground">
              ЗАЩИТА ЛИЧНЫХ ДАННЫХ
            </h2>
          </div>

          <p className="font-sans text-[10px] text-muted-foreground leading-relaxed font-bold">
            Локальный кэш сессии хранится в браузере. Здесь можно стереть его вручную.
          </p>

          <div className="flex flex-col gap-3 font-sans text-[10px]">
            {/* Clears local session cache — a real action, unlike the toggles this card
                used to show (2FA / E2EE / "stealth telemetry"): none of them called any
                backend or changed any real behavior, just local UI state and a toast. */}
            <button
              onClick={() => {
                if (confirm('Локальный кэш сессии и настройки в этом браузере будут удалены. Продолжить?')) {
                  safeStorage.clear();
                  setUser(null);
                  window.location.reload();
                }
              }}
              className="w-full py-2 bg-panel hover:bg-primary text-foreground hover:text-foreground border-2 border-border hover:border-transparent rounded-lg font-sans text-[10px] font-black uppercase transition-all duration-150 cursor-pointer text-center flex items-center justify-center gap-2"
            >
              <EyeOff className="w-3.5 h-3.5" />
              ОЧИСТИТЬ ЛОКАЛЬНЫЙ КЭШ
            </button>
          </div>
        </div>

        {/* Premium Upgrade & Enterprise Pricing */}
        <div className="bg-card border border-border rounded-xl p-6 sm:p-8 flex flex-col gap-5 relative shadow-none">
          
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-foreground animate-pulse" />
              <h2 className="font-sans text-[10px] font-semibold uppercase tracking-wider text-foreground">
                AETHER FLOW SATELLITE™ PREMIUM
              </h2>
            </div>
            {isPremium ? (
              <span className="font-sans text-[8px] bg-primary/10 border border-border text-foreground px-1.5 py-0.5 rounded font-black uppercase">
                ACTIVE
              </span>
            ) : (
              <span className="font-sans text-[8px] bg-primary/10 border border-border text-foreground px-1.5 py-0.5 rounded font-black uppercase">
                INACTIVE
              </span>
            )}
          </div>

          <p className="text-xs text-muted-foreground leading-relaxed font-sans">
            Платная подписка на платформу Aether Flow.
          </p>

          <div className="bg-panel/60 border border-border rounded-lg p-4 flex flex-col gap-2 font-sans text-xs font-bold">
            <div className="flex justify-between">
              <span className="text-muted-foreground">ТАРИФ оператора:</span>
              <span className="text-foreground font-semibold tabular-nums">$199 / МЕСЯЦ</span>
            </div>
          </div>

          {subError && (
            <div className="text-[11px] text-status-error bg-status-error/10 border border-status-error/30 rounded-lg px-3 py-2 font-sans">
              {subError}
            </div>
          )}

          {isPremium ? (
            <div className="flex flex-col gap-2">
              <button
                onClick={handleCancel}
                disabled={isCancelling}
                className="w-full bg-panel-alt border-2 border-border hover:border-primary text-foreground font-black font-sans text-xs tracking-widest uppercase py-2.5 rounded-lg transition-all cursor-pointer text-center disabled:opacity-50"
              >
                {isCancelling ? 'ОТМЕНА...' : 'ОТМЕНИТЬ ПОДПИСКУ'}
              </button>
            </div>
          ) : (
            <button
              onClick={handleSubscribe}
              disabled={isSubscribing}
              className="w-full bg-primary/10 hover:bg-panel-alt hover:text-foreground text-foreground font-black font-sans text-xs tracking-widest uppercase py-2.5 rounded-lg border-2 border-border transition-all cursor-pointer disabled:opacity-50"
            >
              {isSubscribing ? 'ПЕРЕХОД К ОПЛАТЕ...' : 'АКТИВИРОВАТЬ ПОДПИСКУ'}
            </button>
          )}
        </div>

      </div>

    </div>
  );
};
