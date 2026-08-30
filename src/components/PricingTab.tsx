import React, { useState } from 'react';
import { authFetch } from '../utils/api';
import {
  Shield, Check, Sparkles, Zap, Award, Flame, Globe, Radio, Bell,
  Cpu, Lock, Database, ArrowRight, CornerDownRight, HeartHandshake, TrendingUp, Users
} from 'lucide-react';

interface PricingTabProps {
  lang: 'RU' | 'EN';
  isPremium: boolean;
}

// Maps the marketing plan cards to the server's billing tiers/amounts. The binary
// isPremium flag itself doesn't yet distinguish between tiers (see server.ts
// setPremiumForEmail) — this only decides what's charged and shown to the gateway.
const PLAN_BILLING: Record<string, { planTier: 'ANALYST_PRO' | 'ENTERPRISE' | 'AGENT_PASS'; amount: number }> = {
  basic: { planTier: 'AGENT_PASS', amount: 4990 },
  analyst: { planTier: 'ANALYST_PRO', amount: 19900 },
  elite: { planTier: 'ENTERPRISE', amount: 44900 },
  stealth: { planTier: 'ENTERPRISE', amount: 99900 },
};

export const PricingTab: React.FC<PricingTabProps> = ({ lang, isPremium }) => {
  const [selectedPlan, setSelectedPlan] = useState<string>('analyst');
  const [promoCode, setPromoCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const plans = [
    {
      id: 'basic',
      name: lang === 'RU' ? 'TIER 1 // OSINT OPERATOR' : 'TIER 1 // OSINT OPERATOR',
      price: '$49',
      period: lang === 'RU' ? 'месяц' : 'month',
      colorClass: 'text-foreground border-border bg-card',
      badgeColor: 'bg-panel-alt text-muted-foreground border-border',
      shadowClass: 'shadow-none',
      icon: Radio,
      desc: lang === 'RU' 
        ? 'Базовый доступ к ленте новостей и мониторингу основных открытых OSINT-векторов.' 
        : 'Basic access to news harvester feeds and primary public OSINT vectors.',
      features: lang === 'RU' ? [
        'Сбор данных из 25 базовых RSS-источников',
        'Пересылка до 50 Telegram-каналов на e-mail (1 письмо каждые 8 минут)',
        'Ручной экспорт в JSON',
        'Базовая гео-аналитика (только глобальные риски)',
        'Задержка обновления ленты: до 15 минут'
      ] : [
        'Harvesting from 25 basic RSS feeds',
        'Forward up to 50 Telegram channels to your email (1 message / 8 min)',
        'Manual export to JSON format',
        'Basic geo-analytics (global risks only)',
        'Feed latency delay: up to 15 minutes'
      ]
    },
    {
      id: 'analyst',
      name: lang === 'RU' ? 'TIER 2 // CHIEF ANALYST' : 'TIER 2 // CHIEF ANALYST',
      price: '$199',
      period: lang === 'RU' ? 'месяц' : 'month',
      isPopular: true,
      colorClass: 'text-foreground border-primary bg-card',
      badgeColor: 'bg-primary/10 text-foreground border-primary/40',
      shadowClass: 'shadow-none',
      icon: Shield,
      desc: lang === 'RU' 
        ? 'Полный аналитический комплекс для операторов и аналитиков оборонных секторов.' 
        : 'Full analytical suite for security sector operators and statecraft researchers.',
      features: lang === 'RU' ? [
        'Сбор из всех 90+ источников (S, S+, A, B Tiers)',
        'Пересылка до 50 Telegram-каналов на e-mail (1 письмо каждые 8 минут)',
        'Второй пилот Gemini ИИ для авто-резюме',
        'Экспорт стратегических досье в PDF',
        'Минимальная задержка: реальное время'
      ] : [
        'Harvesting from all 90+ sources (S, S+, A, B Tiers)',
        'Forward up to 50 Telegram channels to email (1 message / 8 min)',
        'Gemini AI Co-pilot for auto-summaries',
        'PDF Strategic Dossier export',
        'Minimal latency: instant real-time sync'
      ]
    },
    {
      id: 'elite',
      name: lang === 'RU' ? 'TIER 3 // ELITE STRATEGIST' : 'TIER 3 // ELITE STRATEGIST',
      price: '$450',
      period: lang === 'RU' ? 'месяц' : 'month',
      colorClass: 'text-foreground border-border bg-card',
      badgeColor: 'bg-panel-alt text-foreground border-border',
      shadowClass: 'shadow-none',
      icon: Award,
      desc: lang === 'RU' 
        ? 'Максимальная оборонная разведка с расширенным ИИ-моделированием.' 
        : 'Premium defensive intelligence with advanced AI-powered tactical simulation.',
      features: lang === 'RU' ? [
        'Все возможности тарифа Chief Analyst',
        'Доступ к панели спутниковой разведки Satellite Tab',
        'Мониторинг закрытых уязвимостей (Stealth Vulnerabilities)',
        'Автоматический ИИ-анализ рисков по шкале AETHER FLOW',
        'Интеграция с корпоративными почтовыми серверами',
        'Приоритет в поддержке и обновлении модулей'
      ] : [
        'All Chief Analyst tier features included',
        'Full access to satellite reconnaissance (Satellite Tab)',
        'Stealth & Zero-Day vulnerability monitoring',
        'Automated AI-powered risk scoring (AETHER FLOW Index)',
        'SMTP/Email corporate dispatch integration',
        'Priority support and system module updates'
      ]
    },
    {
      id: 'stealth',
      name: lang === 'RU' ? 'TIER 4 // STEALTH AGENCY' : 'TIER 4 // STEALTH AGENCY',
      price: '$999',
      period: lang === 'RU' ? 'месяц' : 'month',
      colorClass: 'text-foreground border-border bg-card',
      badgeColor: 'bg-panel-alt text-foreground border-border',
      shadowClass: 'shadow-none',
      icon: Flame,
      desc: lang === 'RU' 
        ? 'Ультимативное агентское решение с изолированным контуром и кастомными шлюзами.' 
        : 'Ultimate custom agency solution with isolated networks, dedicated proxy pipelines and API.',
      features: lang === 'RU' ? [
        'Все возможности тарифа Elite Strategist',
        'Неограниченное число операторских учетных записей',
        'Использование выделенных прокси (AES-256 VPN / WireGuard)',
        'Доступ к закрытому REST API и Webhooks',
        'Собственные промпты для тонкой настройки ИИ-агентов',
        'Выделенный виртуальный контейнер на защищенных серверах'
      ] : [
        'All Elite Strategist tier features included',
        'Unlimited operator accounts and configurations',
        'Dedicated proxy pipelines (AES-256 VPN / WireGuard)',
        'Access to full REST API and outbound Webhooks',
        'Custom prompt injection for AI harvester tuning',
        'Isolated secure cloud execution environment'
      ]
    }
  ];

  const handleSubscribe = async (planId: string) => {
    setLoading(true);
    setSuccessMsg('');
    setErrorMsg('');
    try {
      const billing = PLAN_BILLING[planId] || PLAN_BILLING.analyst;
      const res = await authFetch('/api/v2/payments/create-subscription', {
        method: 'POST',
        body: JSON.stringify({
          gateway: 'TBANK',
          planTier: billing.planTier,
          amount: billing.amount,
          currency: 'RUB',
          returnUrl: window.location.href,
        }),
      });

      if (res.status === 401) {
        setErrorMsg(
          lang === 'RU'
            ? 'Войдите в аккаунт (вкладка «Кабинет»), чтобы оформить подписку.'
            : 'Sign in via the Cabinet tab before activating a subscription.'
        );
        return;
      }

      const result = await res.json();
      if (result.success && result.paymentUrl) {
        window.location.href = result.paymentUrl;
        return;
      }
      setErrorMsg(result.error || (lang === 'RU' ? 'Не удалось инициировать оплату.' : 'Could not start the payment.'));
    } catch (err: any) {
      setErrorMsg(err?.message || (lang === 'RU' ? 'Ошибка соединения с платёжным сервисом.' : 'Payment service connection error.'));
    } finally {
      setLoading(false);
    }
  };

  // There is no server-side promo-code system yet — a hardcoded client-side "secret"
  // code would be visible to anyone reading the JS bundle and could grant free premium
  // to anyone, defeating the payment gate. Until a real backend endpoint exists, be
  // honest about that instead of faking an activation.
  const handleApplyPromo = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(
      lang === 'RU'
        ? 'Промокоды сейчас не поддерживаются автоматически. Напишите нам, и мы применим скидку вручную.'
        : 'Promo codes aren\'t automated yet. Contact us and we\'ll apply your discount manually.'
    );
  };

  return (
    <div id="pricing-view" className="max-w-7xl mx-auto p-4 sm:p-6 lg:p-8 font-sans text-foreground select-none">
      
      {/* Header section with distinct glowing styling */}
      <div className="border-b border-border pb-6 mb-8 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <Sparkles className="w-5 h-5 text-foreground" />
            <span className="font-sans text-[10px] font-black text-foreground tracking-[3px] uppercase">
              {lang === 'RU' ? 'ТАРИФЫ И ЛИЦЕНЗИИ' : 'PRICING & LICENSES'}
            </span>
          </div>
          <h1 className="text-lg sm:text-xl font-semibold tracking-wide text-foreground uppercase">
            {lang === 'RU' ? 'ПРЕДЛОЖЕНИЯ И ТАРИФНЫЕ ПЛАНЫ' : 'AETHER FLOW HARVESTER SUBSCRIPTIONS'}
          </h1>
          <p className="text-[10px] text-muted-foreground mt-1.5 leading-relaxed max-w-2xl font-bold">
            {lang === 'RU'
              ? 'Выберите оптимальный уровень допуска для получения оперативной информации, спутниковых сводок и автоматического ИИ-картографирования.'
              : 'Choose the level of intelligence clearance corresponding to your OSINT volume, monitoring frequency, and secure report requirements.'}
          </p>
        </div>

        {/* Current status indicator card - beautifully crafted green card */}
        <div className={`p-4 rounded-xl border bg-card font-mono text-xs flex flex-col gap-1 shadow-none shrink-0 transition-all duration-200 ${
          isPremium
            ? 'border-primary/40 text-foreground'
            : 'border-primary/30 text-foreground'
        }`}>
          <div className="flex items-center gap-2">
            <div className={`w-2 h-2 rounded-full animate-pulse ${isPremium ? 'bg-primary' : 'bg-primary'}`} />
            <span className="font-black uppercase tracking-widest text-[9px]">
              {lang === 'RU' ? 'ВАШ СТАТУС В СИСТЕМЕ:' : 'CURRENT Clearance STATE:'}
            </span>
          </div>
          <span className="text-foreground font-black text-xs uppercase mt-1">
            {isPremium ? 'PREMIUM // CHIEF ANALYST' : 'BASIC // PUBLIC DISPATCH'}
          </span>
          <span className="text-[9px] text-muted-foreground font-bold">
            {isPremium 
              ? (lang === 'RU' ? 'Допуск по всем векторам (TIER S+)' : 'Clearance level: UNRESTRICTED') 
              : (lang === 'RU' ? 'Доступ ограничен базовой лентой' : 'Clearance level: RESTRICTED')}
          </span>
        </div>
      </div>

      {successMsg && (
        <div className="mb-6 p-4 rounded-lg bg-status-ok/10 border-2 border-status-ok/40 text-status-ok font-sans text-[10px] tracking-widest uppercase font-black flex items-center gap-2.5">
          <Check className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div className="mb-6 p-4 rounded-lg bg-status-error/10 border-2 border-status-error/40 text-status-error font-sans text-[10px] tracking-widest uppercase font-black flex items-center gap-2.5">
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Concept & Philosophy Block - strictly font-sans */}
      <div className="mb-10 bg-card border border-border rounded-xl p-6 sm:p-10 relative overflow-hidden shadow-none">
        <div className="absolute left-0 top-0 bottom-0 w-[4px] bg-primary" />
        <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md border uppercase font-sans text-[10px] text-foreground font-black tracking-[2px] mb-6 bg-primary/10 border-primary/40">
          <Award className="w-3.5 h-3.5" />
          {lang === 'RU' ? 'АНАЛИТИЧЕСКАЯ КОНЦЕПЦИЯ И ФИЛОСОФИЯ СИСТЕМЫ' : 'ANALYTICAL CONCEPT & SYSTEM PHILOSOPHY'}
        </div>
        
        {lang === 'RU' ? (
          <div className="space-y-6 text-muted-foreground text-md leading-relaxed font-normal">
            <p className="font-semibold text-foreground text-md sm:text-lg">
              Мы вступили в эпоху, где информации стало слишком много, а понимания — слишком мало. Поток новостей работает 24/7, но сам по себе он редко дает преимущество. Новости рассказывают, что уже произошло. Киберразведка помогает понять, почему это произошло, какие силы стоят за событиями и какова наиболее вероятная траектория их развития.
            </p>
            <p>
              Сегодня ценность определяется не доступом к информации — она доступна каждому. Настоящее преимущество дает способность отделять сигнал от шума, видеть скрытые взаимосвязи и превращать массив данных в обоснованные прогнозы. Именно поэтому профессионалы, принимающие стратегические решения, все чаще отказываются от бесконечного новостного потока в пользу аналитики, основанной на разведке, вероятностных моделях и проверке фактов.
            </p>
            <p className="border-t border-border pt-6 font-semibold text-foreground italic text-md sm:text-lg">
              Информация сообщает о прошлом. Анализ объясняет настоящее. Киберразведка позволяет оценить будущее. Именно это становится главным преимуществом в мире, где скорость принятия решений важнее скорости получения новостей.
            </p>
          </div>
        ) : (
          <div className="space-y-6 text-muted-foreground text-md leading-relaxed font-normal">
            <p className="font-semibold text-foreground text-md sm:text-lg">
              We have entered an era where there is too much information but too little understanding. The news cycle runs 24/7, but in itself, it rarely provides a strategic edge. News tells us what has already happened. Cyber intelligence helps us understand why it happened, what forces stand behind the events, and what the most likely trajectory of their development is.
            </p>
            <p>
              Today, value is not defined by access to information—it is available to everyone. The true advantage comes from the ability to separate signal from noise, see hidden relationships, and convert arrays of data into well-founded forecasts. This is why professionals making strategic decisions increasingly reject the endless news stream in favor of intelligence-driven analytics, probabilistic models, and fact-checking.
            </p>
            <p className="border-t border-border pt-6 font-semibold text-foreground italic text-md sm:text-lg">
              Information reports on the past. Analysis explains the present. Cyber intelligence evaluates the future. This becomes the chief advantage in a world where the speed of decision-making is more critical than the speed of receiving the news.
            </p>
          </div>
        )}
      </div>

      {/* Core Pillars */}
      <div className="mb-12 max-w-7xl mx-auto">
        <h3 className="text-[10px] font-sans font-black tracking-[3px] text-foreground uppercase text-center mb-8">
          {lang === 'RU' ? 'КЛЮЧЕВЫЕ СТОЛПЫ НАШЕЙ СИСТЕМЫ' : 'THE CORE PILLARS OF AETHER FLOW'}
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
          <div className="p-6 bg-card border border-border rounded-xl shadow-none">
            <div className="w-10 h-10 rounded-xl bg-primary/10 border border-border shadow-none flex items-center justify-center mb-4 text-foreground">
              <TrendingUp className="w-5 h-5" />
            </div>
            <h4 className="text-[10px] font-black text-foreground uppercase tracking-widest mb-2">
              {lang === 'RU' ? 'БЫТЬ В КУРСЕ' : 'Always Informed'}
            </h4>
            <p className="text-[10px] text-muted-foreground font-bold leading-relaxed uppercase">
              {lang === 'RU'
                ? 'Новая веха современности — владение информацией первого уровня. Быть частью комьюнити Aether Flow означает разделять ценности безупречной осведомленности.'
                : 'The absolute vanguard of modernity is holding Level-1 primary insights. Being part of the Aether Flow private ecosystem means sharing values of flawless systemic awareness.'}
            </p>
          </div>

          <div className="p-6 bg-card border border-border rounded-xl shadow-none">
            <div className="w-10 h-10 rounded-xl bg-primary/10 border border-border shadow-none flex items-center justify-center mb-4 text-foreground">
              <Users className="w-5 h-5" />
            </div>
            <h4 className="text-[10px] font-black text-foreground uppercase tracking-widest mb-2">
              {lang === 'RU' ? 'ДЛЯ КЛЮЧЕВЫХ ЛИЦ' : 'For Decision Makers'}
            </h4>
            <p className="text-[10px] text-muted-foreground font-bold leading-relaxed uppercase">
              {lang === 'RU'
                ? 'Наш продукт разработан специально для лиц, принимающих решения, топ-менеджеров и лидеров бизнеса, ценящих свое время и статус.'
                : 'Our systems are meticulously designed for sovereign leaders, high-caliber executives, and decision-makers who refuse to waste cognitive bandwidth on trivial feeds.'}
            </p>
          </div>

          <div className="p-6 bg-card border border-border rounded-xl shadow-none">
            <div className="w-10 h-10 rounded-xl bg-primary/10 border border-border shadow-none flex items-center justify-center mb-4 text-foreground">
              <Cpu className="w-5 h-5" />
            </div>
            <h4 className="text-[10px] font-black text-foreground uppercase tracking-widest mb-2">
              {lang === 'RU' ? 'ТЕХНОЛОГИЧЕСКОЕ ПРЕВОСХОДСТВО' : 'Technological Hegemony'}
            </h4>
            <p className="text-[10px] text-muted-foreground font-bold leading-relaxed uppercase">
              {lang === 'RU'
                ? 'Собственные парсеры, интеграция искусственного интеллекта и спутниковые датчики собирают данные напрямую, опережая информационные агентства.'
                : 'Proprietary scrapers, autonomous AI integration, and satellite telemetry extract data directly, anticipating major announcements before global bureaus.'}
            </p>
          </div>
        </div>
      </div>

      {/* Grid of plans - Each card styled precisely like a digital watch physical button/unit */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6 mb-10">
        {plans.map((p) => {
          const Icon = p.icon;
          const isSelected = selectedPlan === p.id;
          return (
            <div 
              key={p.id}
              onClick={() => setSelectedPlan(p.id)}
              className={`rounded-xl border p-5 flex flex-col justify-between transition-all duration-200 relative shadow-none cursor-pointer ${p.colorClass} ${
                isSelected
                  ? 'border-primary ring-2 ring-primary/50 shadow-none scale-[1.01]'
                  : 'hover:border-primary/40 opacity-90'
              }`}
            >
              <div>
                {/* Header of card */}
                <div className="flex items-center justify-between gap-2 mb-4">
                  <div className="w-10 h-10 rounded-xl bg-primary/10 border border-border shadow-none flex items-center justify-center">
                    <Icon className="w-5 h-5 text-foreground" />
                  </div>
                  {p.isPopular && (
                    <span className="text-[8px] font-sans font-black px-2.5 py-1 rounded-md border uppercase tracking-widest bg-primary text-primary-foreground border-primary">
                      {lang === 'RU' ? 'ПОПУЛЯРНЫЙ' : 'RECOMMENDED'}
                    </span>
                  )}
                  {!p.isPopular && (
                    <span className={`text-[8px] font-sans font-black px-2.5 py-1 rounded-md border uppercase tracking-widest ${p.badgeColor}`}>
                      {p.id.toUpperCase()}
                    </span>
                  )}
                </div>

                <h3 className="font-mono text-[9px] font-black tracking-widest uppercase mb-1 text-foreground">
                  {p.name}
                </h3>

                <div className="flex items-baseline gap-1 mb-3">
                  <span className="text-2xl font-semibold tabular-nums text-foreground font-sans">{p.price}</span>
                  <span className="text-[10px] text-muted-foreground font-bold">/ {p.period}</span>
                </div>

                <p className="text-[11px] text-muted-foreground leading-relaxed mb-4 min-h-[48px] border-b border-border pb-4 font-sans font-bold">
                  {p.desc}
                </p>

                {/* Features list */}
                <ul className="flex flex-col gap-2 mb-6">
                  {p.features.map((feat, i) => (
                    <li key={i} className="text-[11px] text-foreground/90 flex items-start gap-1.5 leading-relaxed font-bold">
                      <Check className="w-3.5 h-3.5 text-foreground shrink-0 mt-0.5" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Action button inside card */}
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  handleSubscribe(p.id);
                }}
                disabled={loading}
                className={`w-full py-2.5 rounded-xl font-sans text-[10px] tracking-widest uppercase font-black transition-all border cursor-pointer ${
                  isSelected
                    ? 'bg-primary/10 text-foreground border-border hover:bg-panel-alt'
                    : 'bg-panel border-border hover:border-primary text-foreground'
                }`}
              >
                {loading ? '...' : (lang === 'RU' ? 'АКТИВИРОВАТЬ ТАРИФ' : 'ACTIVATE TIER')}
              </button>
            </div>
          );
        })}
      </div>

      {/* Promocode & Special Proposals footer block */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 font-sans">
        
        {/* Promocode column (glowing purple card/violet accent) */}
        <div className="lg:col-span-1 p-5 rounded-xl border border-border bg-card flex flex-col justify-between gap-4 shadow-none">
          <div>
            <div className="flex items-center gap-2 mb-2 text-foreground font-black">
              <Zap className="w-4 h-4" />
              <h3 className="font-sans text-[10px] font-black uppercase tracking-widest">
                {lang === 'RU' ? 'ПРОМОКОД ОПЕРАТОРА' : 'OPERATOR KEY / PROMO'}
              </h3>
            </div>
            <p className="text-[10px] text-muted-foreground font-bold leading-relaxed uppercase">
              {lang === 'RU' 
                ? 'Если у вас есть закрытый промокод или операционный ключ доступа, примените его для разблокировки тарифов.' 
                : 'Enter a valid defense affiliate credential or institutional license key to upgrade instantly.'}
            </p>
          </div>

          <form onSubmit={handleApplyPromo} className="flex gap-2">
            <input
              type="text"
              value={promoCode}
              onChange={(e) => setPromoCode(e.target.value)}
              placeholder="AETHER FLOW2026"
              className="flex-1 bg-panel border border-border text-foreground font-sans text-xs px-3 py-2 rounded-lg outline-none focus:border-primary/40 placeholder-muted-foreground transition-colors"
            />
            <button
              type="submit"
              className="bg-panel-alt hover:bg-primary/10 hover:text-foreground text-foreground border-2 border-border px-3 py-2 rounded-lg font-sans text-xs uppercase font-black transition-all cursor-pointer"
            >
              {lang === 'RU' ? 'КЛЮЧ' : 'APPLY'}
            </button>
          </form>
        </div>

        {/* Enterprise/Institutional proposal (glowing Cyan/Teal accent) */}
        <div className="lg:col-span-2 p-5 rounded-xl border border-border bg-card flex flex-col md:flex-row items-start md:items-center justify-between gap-5 shadow-none">
          <div className="flex-1">
            <div className="flex items-center gap-2 mb-2 text-foreground font-black">
              <Globe className="w-4 h-4" />
              <h3 className="font-sans text-[10px] font-black uppercase tracking-widest">
                {lang === 'RU' ? 'ГОСУДАРСТВЕННЫЙ И КОРПОРАТИВНЫЙ ДОСТУП' : 'INSTITUTIONAL & ENTERPRISE CONTRACTS'}
              </h3>
            </div>
            <p className="text-[10px] text-muted-foreground font-bold leading-relaxed uppercase max-w-xl">
              {lang === 'RU' 
                ? 'Развертывание системы Aether Flow в закрытых сетях ведомств, выделенные физические серверы без связи с глобальным облаком, тонкая интеграция с вашими шлюзами данных.' 
                : 'Need on-premise military-grade isolation, physical hardware nodes with zero external cloud outbound links, and bespoke protocol pipelines? We construct air-gapped on-premise clusters.'}
            </p>
          </div>

          <a
            href="mailto:masckeen@gmail.com?subject=AETHER FLOW%20Enterprise%20Clearance"
            className="bg-panel-alt hover:bg-primary/10 hover:text-foreground text-foreground border-2 border-border px-4 py-2.5 rounded-lg font-sans text-xs uppercase font-black flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>{lang === 'RU' ? 'СВЯЗАТЬСЯ С ШТABOM' : 'CONTACT COMMAND'}</span>
            <ArrowRight className="w-3.5 h-3.5 text-inherit" />
          </a>
        </div>

      </div>

    </div>
  );
};

