import React, { useEffect, useState } from 'react';
import { ShieldAlert, Globe2 } from 'lucide-react';
import { authFetch } from '../utils/api';

interface CyberData {
  totalHosts: number;
  onlineHosts: number;
  byCountry: Record<string, { total: number; online: number; malware: Record<string, number> }>;
  byMalware: Record<string, number>;
  sample: { ip: string; port: number; country: string; malware: string; asName: string; status: string; lastOnline: string }[];
}

export const CyberView: React.FC<{ lang: 'RU' | 'EN' }> = ({ lang }) => {
  const [data, setData] = useState<CyberData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    authFetch('/api/cyber-c2').then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d) => alive && setData(d))
      .catch((e) => alive && setError(String(e.message || e)))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, []);
  const t = (ru: string, en: string) => (lang === 'RU' ? ru : en);
  const countries = data ? Object.entries(data.byCountry).sort((a, b) => b[1].total - a[1].total) : [];

  const [tab, setTab] = useState<'c2'>('c2');
  const TABS = [{ key: 'c2' as const, ru: 'C2 / Ботнеты', en: 'C2 / Botnets' }];

  return (
    <div className="font-sans text-foreground pb-10">
      <div className="flex items-center justify-between mb-4">
        <div>
          <div className="text-[11px] tracking-[0.12em] uppercase font-mono text-muted-foreground">abuse.ch · Feodo Tracker</div>
          <h1 className="text-2xl font-semibold mt-1">{t('Кибер', 'Cyber')}</h1>
        </div>
        <ShieldAlert className="w-6 h-6 text-accent-red" />
      </div>

      {/* Tabs — C2 is the first cyber sub-view; more can be slotted in here later */}
      <div className="flex gap-2 mb-4">
        {TABS.map((tb) => (
          <button
            key={tb.key}
            onClick={() => setTab(tb.key)}
            className={`px-3 py-1.5 rounded-md text-xs font-mono uppercase tracking-wider border transition-colors ${
              tab === tb.key
                ? 'border-primary text-primary bg-[rgba(111,175,138,0.10)]'
                : 'border-border text-muted-foreground hover:text-foreground'
            }`}
          >
            {t(tb.ru, tb.en)}
          </button>
        ))}
      </div>

      {/* Plain-language explainer so the data is self-explanatory for the operator */}
      <div className="bg-panel/60 border border-border rounded-lg p-3 mb-4 text-[11px] text-muted-foreground leading-relaxed">
        {t(
          'C2 (Command & Control) — серверы, через которые операторы управляют заражёнными машинами и ботнетами. Здесь — живая инфраструктура атак из Feodo Tracker: какие C2-хосты активны, в каких странах и с каким вредоносным ПО. Это раннее предупреждение: всплеск C2 часто опережает атаки, а сами IP годятся как индикаторы компрометации (IoC).',
          'C2 (Command & Control) are the servers attackers use to control compromised machines and botnets. This is live attacker infrastructure from Feodo Tracker: which C2 hosts are active, in which countries, and with what malware. Early warning — a C2 surge often precedes attacks, and the IPs are usable as indicators of compromise (IoC).'
        )}
      </div>
      {loading && <div className="text-[11px] font-mono text-muted-foreground uppercase">Loading…</div>}
      {error && <div className="text-[12px] font-mono text-accent-red">ERROR: {error}</div>}
      {data && (
        <>
          <div className="grid grid-cols-3 gap-2 mb-4">
            <Kpi label={t('ВСЕГО ХОСТОВ', 'TOTAL HOSTS')} value={data.totalHosts} />
            <Kpi label={t('ОНЛАЙН', 'ONLINE')} value={data.onlineHosts} color="#4ADE80" />
            <Kpi label={t('СТРАНЫ', 'COUNTRIES')} value={countries.length} />
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="bg-card border border-border rounded-xl p-4">
              <h2 className="text-[12px] font-mono uppercase tracking-wider text-foreground mb-2 flex items-center gap-2"><Globe2 className="w-4 h-4 text-accent-blue" /> {t('По странам', 'By Country')}</h2>
              <div className="flex flex-col gap-1.5">
                {countries.slice(0, 12).map(([c, v]) => (
                  <div key={c} className="flex items-center justify-between text-[11px]">
                    <span className="text-foreground truncate">{c}</span>
                    <span className="font-mono text-muted-foreground">{v.total}<span className="text-accent-green ml-1">{v.online}↑</span></span>
                  </div>
                ))}
              </div>
            </div>
            <div className="lg:col-span-2 bg-card border border-border rounded-xl p-4">
              <h2 className="text-[12px] font-mono uppercase tracking-wider text-foreground mb-2">{t('Журнал хостов', 'Host Log')}</h2>
              <div className="flex flex-col gap-1 font-mono text-[11px]">
                {data.sample.slice(0, 40).map((h, i) => (
                  <div key={i} className="flex items-center gap-2 py-1 border-b border-border/50 last:border-0">
                    <span className="text-accent-red w-2 h-2 rounded-full shrink-0" style={{ opacity: h.status === 'online' ? 1 : 0.3 }} />
                    <span className="text-foreground w-32 shrink-0 truncate">{h.ip}:{h.port}</span>
                    <span className="text-muted-foreground w-24 shrink-0 truncate">{h.country}</span>
                    <span className="text-accent-amber truncate flex-1">{h.malware}</span>
                    <span className="text-muted-foreground shrink-0">{h.status}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};

const Kpi: React.FC<{ label: string; value: number; color?: string }> = ({ label, value, color }) => (
  <div className="bg-card border border-border rounded-lg px-3 py-2.5 text-center">
    <div className="text-[9px] font-mono tracking-[0.1em] uppercase text-muted-foreground">{label}</div>
    <div className="text-2xl font-semibold mt-1" style={color ? { color } : undefined}>{value}</div>
  </div>
);
