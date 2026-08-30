import { NewsItem, DailyReport } from '../../src/types';
import { globalNews, dailyReports } from '../state';
import { computeThreatMetrics, forecastTrajectory } from './scoring';
import { generateExecutiveSummary } from './aiAnalysis';

function escapeHtml(text: string): string {
  if (!text) return '';
  return text
    .replace(/&/g, '&')
    .replace(/</g, '<')
    .replace(/>/g, '>')
    .replace(/"/g, '"')
    .replace(/'/g, '&#039;');
}

// Региональные ключевые слова
export const REGION_KEYWORDS: Record<string, string[]> = {
  'Россия': ['россия', 'рф', 'кремль', 'путин', 'russia', 'kremlin', 'putin', 'москва', 'moscow'],
  'Европа': ['europe', 'eu', 'nato', 'ukraine', 'kiev', 'brussels', 'paris', 'berlin', 'london', 'warsaw', 'брюссель', 'париж', 'берлин', 'варшава', 'киев', 'ес', 'евросоюз'],
  'Азия': ['china', 'beijing', 'taiwan', 'japan', 'korea', 'india', 'delhi', 'asean', 'tokyo', 'seoul', 'китай', 'пекин', 'тайвань', 'япония', 'индия', 'корея', 'токио', 'сеул'],
  'Ближний Восток': ['iran', 'israel', 'hamas', 'hezbollah', 'palestin', 'gaza', 'west bank', 'syria', 'iraq', 'saudi', 'arabia', 'yemen', 'lebanon', 'иран', 'израиль', 'палестин', 'газа', 'сирия', 'ирак', 'саудов', 'йемен', 'ливан'],
  'Африка': ['africa', 'sudan', 'ethiopia', 'nigeria', 'sahel', 'somalia', 'ливия', 'африка', 'судан', 'эфиопия', 'нигерия', 'сомали'],
  'Северная Америка': ['united states', 'usa', 'washington', 'pentagon', 'white house', 'canada', 'mexico', 'сша', 'вашингтон', 'канада', 'мексика'],
  'Южная Америка': ['brazil', 'argentina', 'venezuela', 'colombia', 'бразилия', 'аргентина', 'венесуэла', 'колумбия'],
  'Океания': ['australia', 'new zealand', 'pacific', 'австралия', 'новая зеландия', 'океания'],
};

export function classifyRegion(text: string): string {
  const lower = text.toLowerCase();
  for (const [region, keywords] of Object.entries(REGION_KEYWORDS)) {
    if (keywords.some(kw => lower.includes(kw))) return region;
  }
  return 'Глобально';
}

// Критерии анализа
export const ANALYSIS_CRITERIA: Record<string, string[]> = {
  'Военные действия': ['войска', 'наступление', 'бои', 'обстрел', 'удар', 'фронт', 'армия', 'батальон', 'бригада', 'missile', 'strike', 'attack', 'offensive', 'troops'],
  'Экономика': ['экономика', 'ввп', 'инфляция', 'банк', 'кризис', 'санкци', 'торговля', 'экспорт', 'импорт', 'economy', 'sanction', 'trade', 'gdp', 'inflation'],
  'Дипломатия': ['переговоры', 'саммит', 'встреча', 'соглашение', 'договор', 'посол', 'министр', 'дипломат', 'summit', 'meeting', 'treaty', 'diplomat'],
  'Кибербезопасность': ['кибер', 'хакер', 'взлом', 'утечка', 'разведка', 'данные', 'шпион', 'cyber', 'hack', 'intelligence', 'espionage'],
  'Энергетика': ['нефть', 'газ', 'энерг', 'опек', 'трубопровод', 'oil', 'gas', 'pipeline', 'energy', 'opec'],
};

export function classifyCriteria(text: string): string[] {
  const lower = text.toLowerCase();
  const matched: string[] = [];
  for (const [criterion, keywords] of Object.entries(ANALYSIS_CRITERIA)) {
    if (keywords.some(kw => lower.includes(kw))) matched.push(criterion);
  }
  return matched.length ? matched : ['Общее'];
}

export interface RegionStats {
  activityIndex: 'Низкий' | 'Средний' | 'Высокий';
  dominantVector: string;
  riskStatus: '⚪️ Мониторинг' | '⚠️ Внимание' | '✅ Стабилизация';
  mood: 'негативная' | 'позитивная' | 'нейтральная';
  criteriaCount: Record<string, number>;
  itemsCount: number;
}

export function analyzeRegion(items: NewsItem[]): RegionStats {
  const criteriaCount: Record<string, number> = {};
  for (const item of items) {
    const crits = item.criteria || classifyCriteria(item.title + ' ' + item.summary);
    for (const c of crits) {
      criteriaCount[c] = (criteriaCount[c] || 0) + 1;
    }
  }

  let activityIndex: 'Низкий' | 'Средний' | 'Высокий' = 'Низкий';
  if (items.length >= 10) activityIndex = 'Высокий';
  else if (items.length >= 5) activityIndex = 'Средний';

  let dominantVector = 'Общее';
  let maxCount = 0;
  for (const [criterion, count] of Object.entries(criteriaCount)) {
    if (count > maxCount) {
      maxCount = count;
      dominantVector = criterion;
    }
  }

  const allText = items.map(i => i.title + ' ' + i.summary).join(' ').toLowerCase();
  const words = allText.match(/\b[а-яёa-z]{4,}\b/gi) || [];
  let pos = 0, neg = 0;
  const positive = ['мир', 'соглашение', 'прогресс', 'сотрудничество', 'рост', 'развитие', 'успех', 'диалог'];
  const negative = ['конфликт', 'напряжённость', 'кризис', 'санкции', 'война', 'угроза', 'обострение', 'риск'];

  words.forEach(w => {
    if (positive.includes(w)) pos++;
    if (negative.includes(w)) neg++;
  });

  const mood = neg > pos ? 'негативная' : (pos > neg ? 'позитивная' : 'нейтральная');

  let riskStatus: '⚪️ Мониторинг' | '⚠️ Внимание' | '✅ Стабилизация' = '⚪️ Мониторинг';
  if (activityIndex === 'Высокий' || mood === 'негативная') riskStatus = '⚠️ Внимание';
  if (mood === 'позитивная' && activityIndex !== 'Высокий') riskStatus = '✅ Стабилизация';

  return { activityIndex, dominantVector, riskStatus, mood, criteriaCount, itemsCount: items.length };
}

export function getTopKeywords(items: NewsItem[]): string[] {
  const allText = items.map(i => i.title + ' ' + i.summary).join(' ').toLowerCase();
  const words = allText.match(/\b[а-яёa-z]{4,}\b/gi) || [];
  const freq: Record<string, number> = {};
  words.forEach(w => {
    freq[w] = (freq[w] || 0) + 1;
  });

  return Object.entries(freq)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(e => e[0]);
}

export function buildIntelligenceBriefing(news: NewsItem[]): string {
  const today = new Date().toISOString().slice(0, 10);
  const regionNews: Record<string, NewsItem[]> = {};

  for (const item of news) {
    const region = item.region || 'Глобально';
    if (!regionNews[region]) regionNews[region] = [];
    regionNews[region].push(item);
  }

  const regionStats: Record<string, RegionStats> = {};
  for (const [region, items] of Object.entries(regionNews)) {
    regionStats[region] = analyzeRegion(items);
  }

  let html = `<h2 style="color:var(--accent);margin-bottom:20px;">THEATIS: Интеллектуальный дайджест (${today})</h2>`;
  html += `<p style="color:var(--muted);font-size:12px;margin-bottom:25px;">Оперативная аналитика угроз и геополитических рисков</p>`;
  html += `<p style="margin-bottom:20px;">Мы преобразовали шум информационного потока в инструмент принятия решений. Ниже — срез ключевых событий, которые напрямую влияют на стабильность рынков и кибербезопасность.</p>`;

  // Таблица
  html += `<table style="width:100%;border-collapse:collapse;margin-bottom:30px;">
    <thead>
      <tr style="background:var(--surface);color:var(--accent);text-align:left;">
        <th style="padding:10px;border-bottom:1px solid var(--border2);">Регион</th>
        <th style="padding:10px;border-bottom:1px solid var(--border2);text-align:center;">Индекс активности</th>
        <th style="padding:10px;border-bottom:1px solid var(--border2);text-align:center;">Доминирующий вектор</th>
        <th style="padding:10px;border-bottom:1px solid var(--border2);text-align:center;">Статус риска</th>
      </tr>
    </thead>
    <tbody>`;

for (const [region, stats] of Object.entries(regionStats)) {
      html += `<tr style="border-bottom:1px solid var(--border);">
        <td style="padding:10px;font-weight:500;">${escapeHtml(region)}</td>
        <td style="padding:10px;text-align:center;">${stats.activityIndex} (${stats.itemsCount} соб.)</td>
        <td style="padding:10px;text-align:center;">${escapeHtml(stats.dominantVector)}</td>
        <td style="padding:10px;text-align:center;">${escapeHtml(stats.riskStatus)}</td>
      </tr>`;
    }
  html += `</tbody></table>`;

  const detailedRegions = Object.entries(regionStats)
    .filter(([_, s]) => s.itemsCount >= 3)
    .sort((a, b) => b[1].itemsCount - a[1].itemsCount);

  if (detailedRegions.length > 0) {
    html += `<h3 style="color:var(--accent);margin-top:30px;margin-bottom:15px;font-family:var(--font-mono);text-transform:uppercase;font-size:14px;letter-spacing:1px;">🔍 Глубокий анализ секторов</h3>`;
    for (const [region, stats] of detailedRegions) {
      const topKeywords = getTopKeywords(regionNews[region]);
      html += `<div style="margin-bottom:25px;padding-bottom:15px;border-bottom:1px dashed var(--border2);">
        <h4 style="color:#8A6410;margin-bottom:8px;font-size:14px;">${escapeHtml(region)}</h4>
        <p style="margin-bottom:6px;line-height:1.6;"><strong>Тренды:</strong> ${escapeHtml(stats.dominantVector)} (${stats.criteriaCount[stats.dominantVector]} событий). `;
      if (stats.mood === 'негативная') {
        html += `Негативный фон усиливает риски.`;
      } else if (stats.mood === 'позитивная') {
        html += `Позитивная динамика снижает напряжённость.`;
      } else {
        html += `Нейтральная тональность сохраняет неопределённость.`;
      }
      html += `</p>`;
      html += `<p style="color:var(--text);opacity:0.8;font-size:12px;"><strong>Ключевые слова:</strong> ${topKeywords.map(escapeHtml).join(', ') || 'не выделены'}</p>
      </div>`;
    }
  }

  html += `<div style="margin-top:30px;padding:20px;background:var(--surface);border-left:3px solid var(--accent);">
    <h4 style="color:var(--accent);margin-bottom:10px;font-size:13px;text-transform:uppercase;letter-spacing:0.5px;">💎 Почему это ценно для вашего бизнеса?</h4>
    <p style="margin-bottom:10px;">Данный отчёт — это не новостная лента. Это продукт, который позволяет:</p>
    <ul style="margin-left:20px;line-height:1.7;">
      <li><strong>Экономить время:</strong> Мы фильтруем 99% информационного мусора.</li>
      <li><strong>Предотвращать потери:</strong> Наши прогнозы базируются на выявленных закономерностях.</li>
      <li><strong>Принимать обоснованные решения:</strong> Вы получаете аналитическую базу для изменения стратегий.</li>
    </ul>
  </div>`;

  return html;
}

export async function generateDailyAnalysis(): Promise<void> {
  const today = new Date().toISOString().slice(0, 10);
  if (dailyReports.find(r => r.date === today)) return;

  // Base deterministic briefing (region stats, keyword table)
  let reportHtml = buildIntelligenceBriefing(globalNews);

  // Append trajectory forecast
  if (globalNews.length > 0) {
    const fc = forecastTrajectory(globalNews, 'RU');
    const topItems = [...globalNews]
      .map(i => ({ i, sig: computeThreatMetrics(i, globalNews).significance }))
      .sort((a, b) => b.sig - a.sig)
      .slice(0, 5);

    reportHtml += `<h3 style="color:var(--accent);margin-top:30px;margin-bottom:12px;font-family:var(--font-mono);text-transform:uppercase;font-size:14px;letter-spacing:1px;">📡 Прогноз траектории (последние 12 ч)</h3>`;
    reportHtml += `<div style="padding:16px;background:var(--surface);border-left:3px solid ${fc.direction === 'escalating' ? '#C2183A' : fc.direction === 'de-escalating' ? '#1F7A4D' : '#A16207'};margin-bottom:20px;">`;
    reportHtml += `<p style="font-weight:700;font-size:13px;color:var(--text);">${fc.horizonText}</p>`;
    reportHtml += `<p style="font-size:11px;color:var(--muted);margin-top:6px;">Анализ основан на ${fc.sampleSize} сигналах за последние 12 часов. Средний балл угрозы: ${fc.recentThreat} (пред. период: ${fc.priorThreat}).</p>`;
    reportHtml += `</div>`;

    if (topItems.length > 0) {
      reportHtml += `<h3 style="color:var(--accent);margin-top:10px;margin-bottom:12px;font-family:var(--font-mono);text-transform:uppercase;font-size:14px;letter-spacing:1px;">🔺 Топ-5 сигналов по значимости</h3><ol style="margin-left:18px;line-height:1.8;">`;
      for (const { i, sig } of topItems) {
        const m = computeThreatMetrics(i, globalNews);
        reportHtml += `<li style="margin-bottom:10px;"><strong>[${escapeHtml(i.tier)}] ${escapeHtml(i.source)}</strong>: ${escapeHtml(i.title)}<br/><span style="font-size:11px;color:var(--muted);">Угроза ${m.threatScore}/99 · Вероятность ${m.probability}/99 · Каскад ${m.cascadeEffect}/99 — ${m.rationale.map(r => escapeHtml(r.label)).join(', ')}</span></li>`;
      }
      reportHtml += `</ol>`;
    }
  }

  // Optional AI executive summary (non-blocking; graceful if no key)
  try {
    const { activeAlerts } = await import('./alerts');
    const aiSummary = await generateExecutiveSummary(globalNews, activeAlerts);
    if (aiSummary) {
      reportHtml += `<h3 style="color:var(--accent);margin-top:30px;margin-bottom:12px;font-family:var(--font-mono);text-transform:uppercase;font-size:14px;letter-spacing:1px;">🤖 AI Executive Summary (Gemini)</h3>`;
      reportHtml += `<div style="padding:16px;background:var(--surface);border-left:3px solid #2A50B8;font-size:13px;line-height:1.7;white-space:pre-wrap;">${escapeHtml(aiSummary)}</div>`;
    }
  } catch (err) {
    console.warn('[Analysis] AI summary skipped:', err);
  }

  dailyReports.push({ date: today, reportHtml });
  console.log(`[Analysis] Дайджест за ${today} сгенерирован (корпус: ${globalNews.length} сигналов).`);
}
