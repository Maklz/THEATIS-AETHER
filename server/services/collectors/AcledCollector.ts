import { NewsItem } from '../../state';
import { proxyManager } from '../proxyManager';

export class AcledCollector {
  private apiKey: string;
  private email: string;

  constructor() {
    // Accept both ACLED_API_KEY and the ACLED_KEY name documented in .env.example.
    this.apiKey = process.env.ACLED_API_KEY || process.env.ACLED_KEY || 'DEMO_KEY';
    this.email = process.env.ACLED_EMAIL || 'analyst@theatis.int';
  }

  /**
   * REMOVED: getFallbackData().
   * It invented an armed-conflict report ("артиллерийские системы и БПЛА-камикадзе")
   * and published it under the name of ACLED — a real conflict-research
   * organisation — at tier S with threatScore 7.9, whenever no key was set
   * (the default) or the request failed. Fabricated casualty-adjacent conflict
   * reporting is not something to fall back to. The collector now returns
   * nothing when it has nothing.
   */
  public async fetchConflictEvents(): Promise<NewsItem[]> {
    if (!this.apiKey || this.apiKey === 'DEMO_KEY') {
      console.warn('[ACLED] ACLED_API_KEY not set — skipping (no data emitted).');
      return [];
    }

    const url = `https://api.acleddata.com/acled/read?key=${this.apiKey}&email=${this.email}&limit=10`;

    try {
      const response = await proxyManager.fetchWithFallback(url);
      if (!response.ok) {
        console.warn(`[ACLED] HTTP ${response.status} — skipping.`);
        return [];
      }
      const data = await response.json();

      if (!data || !data.data || !Array.isArray(data.data)) {
        console.warn('[ACLED] unexpected payload — skipping.');
        return [];
      }

      return data.data.slice(0, 5).map((evt: any, idx: number) => {
        const actor = evt.actor1 || 'Неизвестная группа';
        const location = evt.location || evt.country || 'Ближний Восток';
        const fatalities = evt.fatalities ? `Потери: ${evt.fatalities}` : 'Без жертв';

        return {
          key: `acled_${evt.data_id || Date.now()}_${idx}`,
          title: `[ACLED CONFLICT] Инцидент безопасности: ${location} (${evt.event_type || 'Вооруженное столкновение'})`,
          summary: `Столкновение с участием ${actor}. Район: ${location}. Сведения: ${evt.notes || 'Подробности уточняются.'} (${fatalities}).`,
          source: 'ACLED Conflict Location & Event Data',
          sourceUrl: 'https://acleddata.com/',
          tier: 'S',
          publishedAt: new Date().toISOString(),
          isTelegram: false,
          region: evt.country?.includes('Ukraine') || evt.country?.includes('Russia') ? 'RU' : 'ME',
          threatScore: Number(evt.fatalities) > 0 ? 8.0 : 6.5
        };
      });
    } catch (err: any) {
      console.warn('[ACLED] fetch failed — skipping:', err?.message || err);
      return [];
    }
  }
}

export const acledCollector = new AcledCollector();
