import React, { useMemo, useState } from 'react';
import { Users, Building2, MapPin, Filter } from 'lucide-react';
import { NewsItem } from '../types';

type EType = 'PERSON' | 'ORG' | 'LOCATION';

export interface Entity {
  name: string;
  type: EType;
  count: number;
  items: NewsItem[];
}

// Domain dictionary — used only to anchor extraction in real, verifiable mentions.
// Will be replaced by backend NER in a later phase.
const DICT: Record<EType, string[]> = {
  LOCATION: [
    'Russia', 'Russian', 'Ukraine', 'Ukrainian', 'Donbas', 'Donetsk', 'Luhansk', 'Crimea',
    'Moscow', 'Kyiv', 'Kiev', 'Belarus', 'Poland', 'Warsaw', 'Baltic', 'Kaliningrad',
    'Black Sea', 'Caucasus', 'Syria', 'Damascus', 'Iran', 'Tehran', 'Israel', 'Gaza',
    'West Bank', 'Lebanon', 'Turkey', 'Ankara', 'China', 'Beijing', 'Taiwan', 'Korea',
    'Pyongyang', 'Seoul', 'Japan', 'India', 'Pakistan', 'Afghanistan', 'Middle East',
    'Africa', 'Sahel', 'Somalia', 'Sudan', 'Libya', 'Egypt', 'Saudi', 'Gulf',
    'Latin America', 'Venezuela', 'Cuba', 'Mexico', 'United States', 'Washington',
    'Europe', 'Germany', 'Berlin', 'France', 'Paris', 'Britain', 'London', 'Finland',
    'Sweden', 'Norway', 'Arctic', 'Baltics',
  ],
  ORG: [
    'NATO', 'EU', 'European Union', 'United Nations', 'UN', 'OSCE', 'FSB', 'GRU', 'SVR',
    'CIA', 'FBI', 'MI6', 'Pentagon', 'Kremlin', 'Wagner', 'ISIS', 'ISIL', 'Taliban',
    'Al-Qaeda', 'Hezbollah', 'Hamas', 'Houthi', 'BRICS', 'G7', 'G20', 'WHO',
    'Red Cross', 'ICRC', 'Rosgvardia', 'Rosguard', 'Gazprom', 'Rosneft', 'Sberbank',
    'Lukoil', 'Tinkoff', 'Telegram', 'Meta', 'Google', 'OpenAI', 'Microsoft', 'Palantir',
    'SpaceX', 'Starlink', 'NASA', 'ESA',
  ],
  PERSON: [],
};

const TITLE_RE =
  /(?:President|Prime Minister|Minister|General|Commander|Secretary|Chairman|Chief|Director|Colonel|Admiral)\s+([A-Z][a-zA-Z]+(?:\s[A-Z][a-zA-Z]+)?)/g;
const ORG_RE =
  /([A-Z][a-zA-Z]+(?:\s[A-Z][a-zA-Z]+)*\s(?:Ministry|Department|Army|Navy|Air Force|Forces|Corp|Corporation|Group|Committee|Agency|Command|Council|Union|Bank|Oil|Gas|Airlines|Institute|Foundation|Network|Media))/g;

export function extract(item: NewsItem): { type: EType; name: string }[] {
  const text = [
    item.title,
    item.summary,
    item.region || '',
    Array.isArray(item.aiTags) ? item.aiTags.join(' ') : '',
  ]
    .join(' ')
    .replace(/\s+/g, ' ');
  const lower = text.toLowerCase();
  const found: { type: EType; name: string }[] = [];

  // Dictionary scan
  (['LOCATION', 'ORG'] as EType[]).forEach((type) => {
    for (const term of DICT[type]) {
      if (lower.includes(term.toLowerCase())) found.push({ type, name: term });
    }
  });

  // Region field is always a real LOCATION
  if (item.region) found.push({ type: 'LOCATION', name: item.region });

  // Light ORG pattern
  let m: RegExpExecArray | null;
  ORG_RE.lastIndex = 0;
  while ((m = ORG_RE.exec(text)) !== null) found.push({ type: 'ORG', name: m[1].trim() });

  // Title-led PERSON pattern
  TITLE_RE.lastIndex = 0;
  while ((m = TITLE_RE.exec(text)) !== null) {
    const name = m[1].trim();
    if (!['The', 'This', 'It', 'He', 'She'].includes(name)) found.push({ type: 'PERSON', name });
  }

  return found;
}

const TYPE_META: Record<EType, { icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }>; color: string; label: string; labelRU: string }> = {
  PERSON: { icon: Users, color: '#4ADE80', label: 'PERSON', labelRU: 'ЛИЦО' },
  ORG: { icon: Building2, color: '#A855F7', label: 'ORG', labelRU: 'ОРГ' },
  LOCATION: { icon: MapPin, color: '#FFB347', label: 'LOCATION', labelRU: 'ЛОКАЦИЯ' },
};

export const EntitiesView: React.FC<{ news: NewsItem[]; lang: 'RU' | 'EN' }> = ({ news, lang }) => {
  const [filter, setFilter] = useState<EType | 'ALL'>('ALL');

  const entities = useMemo<Entity[]>(() => {
    const map = new Map<string, Entity>();
    for (const item of news) {
      for (const { type, name } of extract(item)) {
        const key = `${type}:${name.toLowerCase()}`;
        const ex = map.get(key);
        if (ex) {
          ex.count++;
          if (ex.items.length < 8) ex.items.push(item);
        } else {
          map.set(key, { name, type, count: 1, items: [item] });
        }
      }
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [news]);

  const filtered = filter === 'ALL' ? entities : entities.filter((e) => e.type === filter);
  const counts = useMemo(() => {
    const c: Record<EType, number> = { PERSON: 0, ORG: 0, LOCATION: 0 };
    for (const e of entities) c[e.type]++;
    return c;
  }, [entities]);

  return (
    <div className="font-sans text-foreground pb-10">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-4">
        <div className="group tabIndex={0} outline-none">
          <div className="text-[19px] tracking-[0.12em] uppercase font-mono" style={{}}>
            {lang === 'RU' ? 'Извлечено из потока · эвристика' : 'Extracted from stream · heuristic'}
          </div>
          <h1 className="text-2xl font-semibold mt-1">
            {lang === 'RU' ? 'Сущности' : 'Entities'}
          </h1>
          <p className="hidden group-hover:block group-focus:block text-sm text-muted-foreground mt-1.5 max-w-2xl leading-relaxed">
            {lang === 'RU'
              ? 'Автоматически извлечённые из потока лица, организации и локации с частотой упоминаний. Эвристика по словарю и шаблонам — без ручных правок.'
              : 'Persons, organizations and locations auto-extracted from the stream with mention frequency. Dictionary and pattern heuristics — no manual edits.'}
          </p>
        </div>
        <div className="flex items-center gap-1.5 flex-wrap">
          <Filter className="w-3.5 h-3.5 text-muted-foreground" />
          {(['ALL', 'PERSON', 'ORG', 'LOCATION'] as const).map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`px-2.5 py-1 rounded-md text-xs font-mono uppercase tracking-wider border transition-colors ${
                filter === f
                  ? 'border-primary text-primary bg-[rgba(111,175,138,0.10)]'
                  : 'border-border text-muted-foreground hover:text-foreground'
              }`}
            >
              {f === 'ALL' ? (lang === 'RU' ? 'ВСЕ' : 'ALL') : (lang === 'RU' ? TYPE_META[f].labelRU : TYPE_META[f].label)}
              {f !== 'ALL' && <span className="ml-1 opacity-70">{counts[f]}</span>}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-card border border-border rounded-xl p-20 text-center">
          <Users className="w-14 h-14 text-muted-foreground mx-auto mb-3" />
          <div className="text-[19px] font-mono uppercase tracking-wider text-muted-foreground">
            {lang === 'RU' ? 'Сущностей нет' : 'No entities'}
          </div>
          <div className="text-[19px] text-muted-foreground mt-1">
            {lang === 'RU'
              ? 'В текущем потоке не обнаружено сущностей по заданным правилам.'
              : 'No entities matched the rules in the current stream.'}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {filtered.map((e) => {
            const meta = TYPE_META[e.type];
            const Icon = meta.icon;
            return (
              <div key={`${e.type}:${e.name}`} className="bg-card border border-border rounded-xl p-8 flex flex-col gap-4">
                <div className="flex items-center gap-2">
                  <Icon className="w-8 h-8" style={{ color: meta.color }} />
                  <span className="text-[10px] font-mono tracking-[0.12em] uppercase" style={{ color: meta.color }}>
                    {meta.label}
                  </span>
                  <span className="ml-auto text-sm font-mono text-muted-foreground">×{e.count}</span>
                </div>
                <div className="text-lg font-semibold">{e.name}</div>
                <ul className="mt-1 flex flex-col gap-1 border-t border-border pt-2">
                  {e.items.slice(0, 2).map((it) => (
                    <li key={it.key} className="text-sm text-foreground/80 truncate">
                      · {it.title}
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
