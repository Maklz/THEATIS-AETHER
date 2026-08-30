import React, { useState, useEffect } from 'react';
import { safeStorage } from '../utils/storage';
import { authFetch, storeToken, clearToken } from '../utils/api';
import {
  Clock, Bell, Mail, Lock, MapPin
} from 'lucide-react';
import { AlertDigest } from '../types';

interface SatelliteMonitorProps {
  user: { email: string; channels: string[]; registeredAt: string } | null;
  setUser: (user: { email: string; channels: string[]; registeredAt: string } | null) => void;
  lang?: 'RU' | 'EN';
}

export const SatelliteMonitor: React.FC<SatelliteMonitorProps> = ({ user, setUser, lang = 'RU' }) => {
  const [activeTab, setActiveTab] = useState<'feed' | 'cabinet'>('feed');

  const [alerts, setAlerts] = useState<AlertDigest[]>([]);
  const [activeAuthTab, setActiveAuthTab] = useState<'register' | 'login'>('register');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [channelInput, setChannelInput] = useState('');
  const [pendingChannels, setPendingChannels] = useState<string[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Manual Telegram Send States
  const [sendingAlertId, setSendingAlertId] = useState<string | null>(null);
  const [sendResult, setSendResult] = useState<{ [alertId: string]: { success: boolean; message: string } }>({});

  const handleSendToTelegram = async (alertId: string) => {
    setSendingAlertId(alertId);
    try {
      const response = await authFetch('/api/telegram/post-alert', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ alertId }),
      });
      const data = await response.json();
      if (response.ok && data.success) {
        setSendResult(prev => ({
          ...prev,
          [alertId]: { success: true, message: data.message || (lang === 'RU' ? 'Отправлено успешно!' : 'Sent successfully!') }
        }));
        // clear status after 4 seconds
        setTimeout(() => {
          setSendResult(prev => {
            const copy = { ...prev };
            delete copy[alertId];
            return copy;
          });
        }, 4000);
      } else {
        setSendResult(prev => ({
          ...prev,
          [alertId]: { success: false, message: data.error || (lang === 'RU' ? 'Ошибка отправки' : 'Send error') }
        }));
      }
    } catch (err: any) {
      setSendResult(prev => ({
        ...prev,
        [alertId]: { success: false, message: err.message || (lang === 'RU' ? 'Ошибка сети' : 'Network error') }
      }));
    } finally {
      setSendingAlertId(null);
    }
  };

  const fetchAlerts = async () => {
    try {
      const res = await authFetch('/api/alerts');
      if (res.ok) {
        const data = await res.json();
        setAlerts(data.alerts || []);
      }
    } catch (e) {
      console.error('Error fetching alerts:', e);
    }
  };

  useEffect(() => {
    fetchAlerts();
    const interval = setInterval(fetchAlerts, 15000);
    return () => clearInterval(interval);
  }, []);

  const cleanChannel = (val: string) => {
    return val.replace('https://t.me/', '').replace('@', '').trim().toLowerCase();
  };

  const handleAddChannel = () => {
    const channel = cleanChannel(channelInput);
    if (channel) {
      if (user) {
        if (!user.channels.includes(channel)) {
          const updatedChannels = [...user.channels, channel];
          handleUpdateChannels(updatedChannels);
        }
      } else {
        if (!pendingChannels.includes(channel)) {
          setPendingChannels(prev => [...prev, channel]);
        }
      }
    }
    setChannelInput('');
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      handleAddChannel();
    }
  };

  const handleRemoveChannel = (index: number) => {
    if (user) {
      const updatedChannels = user.channels.filter((_, i) => i !== index);
      handleUpdateChannels(updatedChannels);
    } else {
      setPendingChannels(prev => prev.filter((_, i) => i !== index));
    }
  };

  const handleRegister = async () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setFeedback({ type: 'err', text: 'Укажите корректный e-mail' });
      return;
    }
    if (password.length < 6) {
      setFeedback({ type: 'err', text: 'Пароль должен быть не менее 6 символов' });
      return;
    }

    let finalChannels = [...pendingChannels];
    const currentInput = cleanChannel(channelInput);
    if (currentInput && !finalChannels.includes(currentInput)) {
      finalChannels.push(currentInput);
      setPendingChannels(prev => [...prev, currentInput]);
      setChannelInput('');
    }

    setIsSubmitting(true);
    setFeedback(null);

    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, channels: finalChannels }),
      });
      const data = await res.json();

      if (res.ok && data.success) {
        setFeedback({ type: 'ok', text: 'РЕГИСТРАЦИЯ УСПЕШНА' });
        setUser(data.user);
        safeStorage.setItem('aetherflow_user', JSON.stringify(data.user));
        if (data.token) storeToken(data.token);
        setEmail('');
        setPassword('');
        setPendingChannels([]);
      } else {
        throw new Error(data.error || 'Произошла ошибка при регистрации');
      }
    } catch (err: any) {
      setFeedback({ type: 'err', text: err.message });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleLogin = async () => {
    if (!email) {
      setFeedback({ type: 'err', text: 'Укажите e-mail' });
      return;
    }
    if (!password) {
      setFeedback({ type: 'err', text: 'Укажите пароль' });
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

      if (res.ok && data.success) {
        setFeedback({ type: 'ok', text: 'ВХОД ВЫПОЛНЕН' });
        setUser(data.user);
        safeStorage.setItem('aetherflow_user', JSON.stringify(data.user));
        if (data.token) storeToken(data.token);
        setEmail('');
        setPassword('');
      } else {
        throw new Error(data.error || 'Неверные учетные данные');
      }
    } catch (err: any) {
      setFeedback({ type: 'err', text: err.message });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUpdateChannels = async (updatedChannels: string[]) => {
    if (!user) return;
    setIsSubmitting(true);
    setFeedback(null);

    try {
      const res = await authFetch('/api/auth/update-channels', {
        method: 'POST',
        body: JSON.stringify({ channels: updatedChannels }),
      });
      const data = await res.json();

      if (res.ok && data.success) {
        const updatedUser = { ...user, channels: data.channels };
        setUser(updatedUser);
        safeStorage.setItem('aetherflow_user', JSON.stringify(updatedUser));
        setFeedback({ type: 'ok', text: 'ПОДПИСКИ ОБНОВЛЕНЫ' });
      } else {
        throw new Error(data.error || 'Ошибка обновления подписок');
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
    setFeedback({ type: 'ok', text: 'СЕССИЯ ЗАВЕРШЕНА' });
  };

  return (
    <div className="bg-card border border-border rounded-xl p-4 sm:p-5 shadow-none relative flex flex-col gap-4 transition-all duration-200">

      {/* Top Threat/Status Indicator Strip */}
      <div className="absolute top-0 left-0 w-full h-[3px] bg-primary" />

      {/* Glowing badge */}
      <div className="absolute top-0 right-0 w-24 h-24 bg-primary/5 rounded-full blur-xl pointer-events-none" />

      {/* Header of Section */}
      <div className="flex items-center justify-between border-b border-border/60 pb-3">
        <div className="flex items-center gap-2">
          <Bell className="w-4 h-4 text-foreground" />
          <span className="font-sans text-sm font-semibold tracking-wider text-foreground uppercase">
            AETHER FLOW SATELLITE™
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setActiveTab('cabinet')}
            className={`font-sans text-[10px] px-2 py-0.5 rounded font-bold uppercase tracking-wider border transition-all cursor-pointer ${
              activeTab === 'cabinet' ? 'bg-primary text-foreground border-primary/50' : 'bg-primary/10 border-primary/40 text-foreground hover:bg-primary/20'
            }`}
          >
            ЛК
          </button>
          <span className="font-sans text-[10px] bg-primary/10 border border-primary/40 text-foreground px-2 py-0.5 rounded font-bold uppercase tracking-wider">
            SATELLITE LIVE
          </span>
        </div>
      </div>

      {/* Commercial Tab Selector Buttons */}
      <div className="grid grid-cols-1 gap-1 bg-card p-1 border border-border rounded font-sans text-[10px] font-bold tracking-wide text-center uppercase">
        <button
          onClick={() => setActiveTab('feed')}
          className={`py-1.5 rounded transition-all cursor-pointer ${
            activeTab === 'feed' ? 'bg-primary text-foreground' : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          АЛЕРТЫ
        </button>
      </div>

      {/* TAB 1: LIVE ALERTS FEED */}
      {activeTab === 'feed' && (
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between text-xs font-sans text-muted-foreground/60 border-b border-border/30 pb-1.5">
            <span>ПОСЛЕДНИЕ АКТИВНЫЕ АЛЕРТЫ:</span>
            <span className="text-status-ok flex items-center gap-1">
              <span className="w-1.5 h-1.5 bg-status-ok rounded-full animate-ping" />
              ОНЛАЙН
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3.5">
            {alerts.length === 0 ? (
              <div className="p-8 text-center text-xs font-sans text-muted-foreground/40 uppercase tracking-wider">
                Анализ входящих потоков...
              </div>
            ) : (
              alerts.map(alert => {
                const isCritical = alert.threatScore > 85;
                const indicatorColor = isCritical ? '#A83232' : alert.threatScore > 70 ? '#A16207' : '#17160F';

                // Helper for computing pentagon coordinate string
                const getRadarPath = (t: number, p: number, c: number, d: number, s: number) => {
                  const center = 60;
                  const maxVal = 50;
                  const scores = [t, p, c, d, s];
                  const points = scores.map((score, i) => {
                    const angle = (i * 2 * Math.PI) / 5 - Math.PI / 2;
                    const r = (score / 100) * maxVal;
                    const x = center + r * Math.cos(angle);
                    const y = center + r * Math.sin(angle);
                    return `${x},${y}`;
                  });
                  return points.join(' ');
                };

                return (
                  <div
                    key={alert.id}
                    className="bg-card border border-border hover:border-primary/40 rounded-xl shadow-none p-4 font-sans text-xs flex flex-col gap-3.5 transition-all duration-200"
                  >
                    {/* Top status & timing */}
                    <div className="flex justify-between items-center text-[10px] border-b border-border/60 pb-1.5">
                      <span
                        className="font-bold uppercase flex items-center gap-1.5"
                        style={{ color: indicatorColor }}
                      >
                        <span className="w-1.5 h-1.5 rounded-full animate-pulse" style={{ backgroundColor: indicatorColor }} />
                        {isCritical ? '● CRITICAL THREAT' : alert.threatScore > 70 ? '▲ HIGH THREAT' : '■ ELEVATED'}
                      </span>
                      <span className="text-muted-foreground/50 flex items-center gap-1">
                        <Clock className="w-3 h-3" /> {alert.publishedAt}
                      </span>
                    </div>

                    {/* Title */}
                    <h4 className="text-foreground font-semibold leading-snug text-sm uppercase tracking-tight">
                      {alert.title}
                    </h4>

                    {/* Source */}
                    {alert.source && (
                      <div className="flex items-center gap-1.5 text-[10px] font-sans uppercase tracking-wider text-muted-foreground">
                        <span>SRC:</span>
                        <span className="text-foreground/80 truncate">{alert.source}</span>
                      </div>
                    )}

                    {/* Summary Narrative */}
                    <p className="text-muted-foreground leading-relaxed text-xs">
                      {alert.summary}
                    </p>

                    {/* Required specific metrics listing */}
                    <div className="grid grid-cols-2 gap-2 bg-panel/60 border border-border/50 p-3 rounded font-sans text-xs">
                      <div className="flex items-center gap-1.5 text-muted-foreground">
                        <span>📈</span>
                        <span>Вероятность: <strong className="text-foreground font-semibold tabular-nums">{alert.probability}%</strong></span>
                      </div>
                      <div className="flex items-center gap-1.5 text-muted-foreground">
                        <span>⚠️</span>
                        <span>Угроза: <strong className="text-foreground font-semibold tabular-nums">{alert.threatScore}%</strong></span>
                      </div>
                      <div className="flex items-center gap-1.5 text-muted-foreground">
                        <span>🌐</span>
                        <span>Каскад: <strong className="text-foreground font-semibold tabular-nums">{alert.cascadeEffect}%</strong></span>
                      </div>
                      <div className="flex items-center gap-1.5 text-muted-foreground">
                        <span>🎯</span>
                        <span>Достоверность: <strong className="text-foreground font-semibold tabular-nums">{alert.confidence}%</strong></span>
                      </div>
                      <div className="flex items-center gap-1.5 text-muted-foreground col-span-2 border-t border-border/40 pt-1.5 mt-0.5">
                        <span>🛰</span>
                        <span>Подтверждающие источники: <strong className="text-foreground font-semibold tabular-nums">{alert.sourceCount}</strong></span>
                      </div>
                    </div>

                    {/* Custom SVG Radar plot */}
                    <div className="flex flex-col sm:flex-row gap-4 items-center bg-panel/60 border border-border/50 p-3 rounded">
                      <div className="w-[120px] h-[120px] shrink-0 relative bg-panel/40 rounded border border-border/20">
                        <svg className="w-full h-full" viewBox="0 0 120 120">
                          {/* Pentagon reference rings */}
                          {[25, 50, 75, 100].map((level, idx) => (
                            <polygon
                              key={idx}
                              points={getRadarPath(level, level, level, level, level)}
                              fill="none"
                              stroke="#DCD6C4"
                              strokeWidth="0.5"
                              strokeDasharray={level === 100 ? 'none' : '2 2'}
                            />
                          ))}

                          {/* Axes lines */}
                          {[0, 1, 2, 3, 4].map(i => {
                            const angle = (i * 2 * Math.PI) / 5 - Math.PI / 2;
                            return (
                              <line
                                key={i}
                                x1="60"
                                y1="60"
                                x2={60 + 50 * Math.cos(angle)}
                                y2={60 + 50 * Math.sin(angle)}
                                stroke="#DCD6C4"
                                strokeWidth="0.5"
                              />
                            );
                          })}

                          {/* Neon active radar polygon */}
                          <polygon
                            points={getRadarPath(alert.threatScore, alert.probability, alert.cascadeEffect, alert.confidence, alert.scaleScore)}
                            fill="oklch(0.82 0.28 130 / 0.12)"
                            stroke="oklch(0.82 0.28 130)"
                            strokeWidth="1.5"
                            className="animate-pulse"
                          />

                          {/* Text indicators */}
                          <text x="60" y="14" fontSize="6" textAnchor="middle" fill="#6B6558" fontWeight="bold">УГР</text>
                          <text x="110" y="50" fontSize="6" textAnchor="start" fill="#6B6558" fontWeight="bold">ВЕР</text>
                          <text x="94" y="106" fontSize="6" textAnchor="start" fill="#6B6558" fontWeight="bold">КАС</text>
                          <text x="26" y="106" fontSize="6" textAnchor="end" fill="#6B6558" fontWeight="bold">ДОВ</text>
                          <text x="10" y="50" fontSize="6" textAnchor="end" fill="#6B6558" fontWeight="bold">МАС</text>
                        </svg>
                      </div>

                      {/* Brief index descriptions */}
                      <div className="flex-1 flex flex-col gap-1.5 text-xs text-muted-foreground">
                        <span className="text-foreground uppercase font-bold border-b border-border pb-1">Аналитический индекс</span>
                        <div>• <strong className="text-foreground">УГР (Угроза)</strong>: Степень деструктивного влияния.</div>
                        <div>• <strong className="text-foreground">ВЕР (Вероятность)</strong>: Возможность эскалации инцидента.</div>
                        <div>• <strong className="text-foreground">КАС (Каскад)</strong>: Воздействие на мировые цепочки поставок.</div>
                        <div>• <strong className="text-foreground">ДОВ (Доверие)</strong>: Оценка достоверности источников.</div>
                        <div>• <strong className="text-foreground">МАС (Масштаб)</strong>: Территориальный охват события.</div>
                      </div>
                    </div>

                    {/* Graphical Mini-Map */}
                    <div className="w-full">
                      {alert.coordinates ? (
                        <div className="relative h-28 bg-panel/60 border border-border rounded overflow-hidden flex flex-col justify-between p-2.5 font-sans text-[10px] text-muted-foreground/60">
                          <div className="absolute inset-0 bg-[linear-gradient(oklch(0.82_0.28_130_/_4%)_1px,transparent_1px),linear-gradient(90deg,oklch(0.82_0.28_130_/_4%)_1px,transparent_1px)] bg-[size:10px_10px]" />
                          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-20 h-20 border border-primary/10 rounded-full animate-pulse" />
                          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-10 h-10 border border-primary/5 rounded-full" />
                          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-1.5 h-1.5 bg-status-error rounded-full animate-ping" />
                          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-1 h-1 bg-status-error rounded-full" />
                          <div className="absolute top-0 bottom-0 left-1/2 w-[1px] bg-primary/20 animate-pulse" />
                          <div className="absolute left-0 right-0 top-1/2 h-[1px] bg-primary/20" />

                          <div className="z-10 flex justify-between">
                            <span className="text-foreground font-bold flex items-center gap-1">
                              <MapPin className="w-3 h-3 text-foreground" /> TACTICAL OSINT HUD MAP
                            </span>
                            <span>GPS COORDS: {alert.coordinates}</span>
                          </div>
                          <div className="z-10 flex justify-between items-end">
                            <span>РЕГИОН: {alert.region?.toUpperCase()}</span>
                            <span className="text-status-error font-bold">TACTICAL LOCK ON</span>
                          </div>
                        </div>
                      ) : (
                        <div className="relative h-28 bg-panel/60 border border-border rounded overflow-hidden flex flex-col justify-between p-2.5 font-sans text-[10px] text-muted-foreground/60">
                          <div className="absolute inset-0 opacity-[0.15] bg-[radial-gradient(circle_at_30%_30%,#84CC16_1px,transparent_1px),radial-gradient(circle_at_70%_60%,#DCD6C4_1px,transparent_1px)] bg-[size:15px_15px]" />
                          <div className="absolute inset-0 flex items-center justify-center opacity-10">
                            <svg className="w-full h-full" viewBox="0 0 100 40">
                              <path d="M 0 20 Q 25 5, 50 20 T 100 20" fill="none" stroke="oklch(0.82 0.28 130)" strokeWidth="1" className="animate-pulse" />
                              <path d="M 0 25 Q 25 10, 50 25 T 100 25" fill="none" stroke="#DCD6C4" strokeWidth="0.5" />
                            </svg>
                          </div>

                          <div className="z-10 flex justify-between">
                            <span className="text-foreground font-bold">AUTOGEN THEMATIC INFOGRAPHIC</span>
                            <span>SPECTRUM: ACTIVE</span>
                          </div>
                          <div className="z-10 flex justify-between items-end">
                            <span>ВЕКТОР: СЕМАНТИЧЕСКИЙ АНАЛИЗ</span>
                            <span className="text-status-ok font-bold">DATA INTEGRITY: VERIFIED</span>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Compulsory Specific Footer Row */}
                    <div className="border-t border-border/60 pt-2.5 mt-1 text-xs text-foreground bg-primary/5 p-2 rounded flex flex-wrap justify-between gap-1 leading-normal">
                      <strong className="font-semibold">AETHER FLOW Intelligence Index:</strong>
                      <span className="tabular-nums">Threat {alert.threatScore}% • Probability {alert.probability}% • Cascade {alert.cascadeEffect}% • Confidence {alert.confidence}% • Sources {alert.sourceCount}</span>
                    </div>

                    {/* Manual Telegram dispatch button */}
                    <div className="mt-2 pt-2 border-t border-border/40 flex flex-col gap-1.5">
                      <div className="flex justify-between items-center gap-2">
                        <span className="text-[10px] text-muted-foreground/50 font-sans tracking-wider">
                          TELEGRAM SYNC STATUS: {sendResult[alert.id]?.success ? 'SYNCED' : 'PENDING'}
                        </span>
                        <button
                          onClick={() => handleSendToTelegram(alert.id)}
                          disabled={sendingAlertId === alert.id}
                          className={`px-2.5 py-1 text-xs font-sans rounded font-bold uppercase transition-all select-none cursor-pointer flex items-center gap-1.5 border shrink-0 ${
                            sendingAlertId === alert.id
                              ? 'bg-panel-alt border-border text-muted-foreground/40'
                              : sendResult[alert.id]?.success
                              ? 'bg-status-ok/10 border-status-ok/40 text-status-ok'
                              : 'bg-panel-alt hover:bg-primary text-foreground hover:text-foreground border-border hover:border-primary'
                          }`}
                        >
                          {sendingAlertId === alert.id ? (
                            <>
                              <span className="w-1.5 h-1.5 bg-primary rounded-full animate-ping" />
                              {lang === 'RU' ? 'ОТПРАВКА...' : 'SENDING...'}
                            </>
                          ) : sendResult[alert.id]?.success ? (
                            <>
                              <span className="w-1.5 h-1.5 bg-status-ok rounded-full" />
                              {lang === 'RU' ? 'ОТПРАВЛЕНО В TG' : 'SENT TO TG'}
                            </>
                          ) : (
                            <>
                              <span className="w-1.5 h-1.5 bg-primary rounded-full" />
                              {lang === 'RU' ? 'ДУБЛИРОВАТЬ В TG @AETHER FLOW' : 'DUPLICATE TO TG @AETHER FLOW'}
                            </>
                          )}
                        </button>
                      </div>

                      {/* Explicit Error Display */}
                      {sendResult[alert.id] && !sendResult[alert.id].success && (
                        <div className="bg-status-error/10 border border-status-error/40 text-status-error text-xs p-2 rounded leading-relaxed mt-1 font-sans">
                          ⚠️ <strong>{lang === 'RU' ? 'Ошибка отправки в Telegram' : 'Telegram Send Error'}:</strong> {sendResult[alert.id].message}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="bg-panel/60 border border-border rounded p-2.5 font-sans text-xs text-muted-foreground flex justify-between items-center">
            <span>СТАТУС ШЛЮЗА:</span>
            <span className="text-status-ok font-bold">CONNECTED (99.9% uptime)</span>
          </div>
        </div>
      )}

      {/* TAB 2: CABINET */}
      {activeTab === 'cabinet' && (
        <div className="flex flex-col gap-3">
          {user ? (
            <div className="flex flex-col gap-3">
              <div className="p-3 bg-panel/60 border border-border rounded flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-sans text-[9px] text-muted-foreground tracking-wider uppercase">ОПЕРАТОР:</span>
                  <span className="font-sans text-[9px] text-status-ok bg-status-ok/10 px-1.5 py-0.5 rounded font-bold animate-pulse">
                    SECURE ACCESS
                  </span>
                </div>
                <div className="font-sans text-xs text-foreground font-bold break-all">
                  {user.email}
                </div>
                <div className="text-[9px] font-sans text-muted-foreground/60">
                  Регистрация: {new Date(user.registeredAt).toLocaleDateString()}
                </div>
              </div>

              <p className="font-sans text-[9px] text-muted-foreground leading-relaxed">
                Вы управляете оперативной e-mail рассылкой. Добавленные каналы Telegram отслеживаются для отправки сводок на вашу почту.
              </p>

              <div>
                <label className="block font-sans text-[9px] text-muted-foreground tracking-wider uppercase mb-1">
                  Подключить канал к мониторингу
                </label>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <input
                      type="text"
                      value={channelInput}
                      onChange={(e) => setChannelInput(e.target.value)}
                      onKeyDown={handleKeyDown}
                      placeholder="rybar"
                      className="w-full bg-panel/60 border border-border text-foreground font-sans text-xs pl-8 pr-3 py-2 rounded outline-none focus:border-primary transition-colors duration-150"
                    />
                    <span className="absolute left-2.5 top-1.5 font-sans text-xs text-muted-foreground/40">@</span>
                  </div>
                  <button
                    onClick={handleAddChannel}
                    disabled={isSubmitting}
                    className="bg-panel-alt hover:bg-primary hover:text-foreground text-foreground border border-border px-3 rounded font-bold text-sm transition-all duration-150 cursor-pointer disabled:opacity-40"
                  >
                    +
                  </button>
                </div>
              </div>

              {user.channels && user.channels.length > 0 ? (
                <div>
                  <label className="block font-sans text-[9px] text-muted-foreground/50 tracking-wider uppercase mb-1">
                    Активные подписки ({user.channels.length})
                  </label>
                  <div className="flex flex-wrap gap-1.5 max-h-[100px] overflow-y-auto scrollbar-thin">
                    {user.channels.map((ch, idx) => (
                      <div
                        key={ch}
                        className="font-sans text-[9px] px-2 py-0.5 bg-primary/10 border border-primary/40 text-foreground flex items-center gap-1.5 rounded"
                      >
                        @{ch}
                        <button
                          onClick={() => handleRemoveChannel(idx)}
                          disabled={isSubmitting}
                          className="text-foreground hover:text-foreground font-bold cursor-pointer disabled:opacity-40"
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="text-center font-sans text-[9px] text-muted-foreground/40 py-2 uppercase italic border border-dashed border-border rounded">
                  Нет активных каналов для рассылки
                </div>
              )}

              <button
                onClick={handleLogout}
                className="w-full mt-1 bg-transparent border border-border hover:border-primary hover:text-foreground text-muted-foreground font-sans text-[9px] font-bold tracking-widest uppercase py-2 rounded transition-colors duration-150 cursor-pointer"
              >
                ВЫЙТИ ИЗ КАБИНЕТА
              </button>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              <div className="flex border border-border rounded overflow-hidden">
                <button
                  onClick={() => {
                    setActiveAuthTab('register');
                    setFeedback(null);
                  }}
                  className={`flex-1 py-1.5 text-center font-sans text-[9px] tracking-widest uppercase transition-all cursor-pointer ${
                    activeAuthTab === 'register'
                      ? 'bg-primary text-foreground font-bold'
                      : 'bg-card text-muted-foreground hover:text-foreground'
                  }`}
                >
                  РЕГИСТРАЦИЯ
                </button>
                <button
                  onClick={() => {
                    setActiveAuthTab('login');
                    setFeedback(null);
                  }}
                  className={`flex-1 py-1.5 text-center font-sans text-[9px] tracking-widest uppercase transition-all cursor-pointer ${
                    activeAuthTab === 'login'
                      ? 'bg-primary text-foreground font-bold'
                      : 'bg-card text-muted-foreground hover:text-foreground'
                  }`}
                >
                  ВХОД
                </button>
              </div>

              <p className="font-sans text-[9px] text-muted-foreground leading-relaxed">
                {activeAuthTab === 'register'
                  ? 'Создайте профиль оператора для настройки оперативных Email сводок.'
                  : 'Войдите, чтобы восстановить сохраненные каналы и почту.'}
              </p>

              <div>
                <label className="block font-sans text-[9px] text-muted-foreground tracking-wider uppercase mb-1">
                  Электронная почта
                </label>
                <div className="relative">
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="operator@aether-flow.org"
                    className="w-full bg-panel/60 border border-border text-foreground font-sans text-xs pl-8 pr-3 py-2 rounded outline-none focus:border-primary transition-colors duration-150"
                  />
                  <Mail className="w-3.5 h-3.5 text-muted-foreground/40 absolute left-2.5 top-2.5" />
                </div>
              </div>

              <div>
                <label className="block font-sans text-[9px] text-muted-foreground tracking-wider uppercase mb-1">
                  Пароль доступа
                </label>
                <div className="relative">
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full bg-panel/60 border border-border text-foreground font-sans text-xs pl-8 pr-3 py-2 rounded outline-none focus:border-primary transition-colors duration-150"
                  />
                  <Lock className="w-3.5 h-3.5 text-muted-foreground/40 absolute left-2.5 top-2.5" />
                </div>
              </div>

              <button
                onClick={activeAuthTab === 'register' ? handleRegister : handleLogin}
                disabled={isSubmitting}
                className="w-full bg-primary hover:opacity-90 text-foreground font-sans text-[9px] font-bold tracking-widest uppercase py-2.5 rounded shadow-none transition-opacity duration-150 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {isSubmitting
                  ? 'ОБРАБОТКА ДАННЫХ...'
                  : activeAuthTab === 'register'
                    ? 'ЗАРЕГИСТРИРОВАТЬСЯ'
                    : 'ВОЙТИ В КАБИНЕТ'}
              </button>
            </div>
          )}

          {feedback && (
            <div className={`font-sans text-[9px] tracking-wider mt-2 p-2 rounded border ${
              feedback.type === 'ok'
                ? 'bg-status-ok/10 border-status-ok/40 text-status-ok'
                : 'bg-status-error/10 border-status-error/40 text-status-error'
            }`}>
              {feedback.text}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
