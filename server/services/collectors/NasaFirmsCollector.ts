import { NewsItem } from '../../state';
import { proxyManager } from '../proxyManager';

export class NasaFirmsCollector {
  private apiKey: string;

  constructor() {
    this.apiKey = process.env.NASA_FIRMS_MAP_KEY || 'DEMO_KEY';
  }

  /**
   * REMOVED: getFallbackData().
   * It returned a hand-written "thermal anomaly (362K) near a border facility",
   * attributed to NASA's real VIIRS instrument, at tier S+ with threatScore 7.8 —
   * and it fired whenever the key was missing (which it is by default) or the
   * request failed. Those items were enqueued into the live corpus, scored by
   * the threat engine, and were eligible for the Telegram channel and the email
   * digest. A fabricated satellite detection dressed as NASA data is the single
   * most damaging thing this project could emit, so the collector now returns
   * nothing when it has nothing. An empty result is a truthful result.
   */
  public async fetchThermalAnomalies(): Promise<NewsItem[]> {
    if (!this.apiKey || this.apiKey === 'DEMO_KEY') {
      console.warn('[NASA FIRMS] NASA_FIRMS_MAP_KEY not set — skipping (no data emitted).');
      return [];
    }

    const url = `https://firms.modaps.eosdis.nasa.gov/api/country/csv/${this.apiKey}/VIIRS_SNPP_NRT/RUS/1`;

    try {
      const response = await proxyManager.fetchWithFallback(url);
      if (!response.ok) {
        console.warn(`[NASA FIRMS] HTTP ${response.status} — skipping.`);
        return [];
      }

      const text = await response.text();
      const lines = text.split('\n').filter(Boolean).slice(1, 10); // Take top anomalies
      if (lines.length === 0) return [];

      return lines.map((line, idx) => {
        const parts = line.split(',');
        const lat = parts[0] || '55.75';
        const lon = parts[1] || '37.61';
        const bright = parts[2] || '320';
        const acqDate = parts[5] || new Date().toISOString().split('T')[0];

        return {
          key: `firms_${acqDate}_${idx}_${lat}_${lon}`,
          title: `[NASA FIRMS] Спутниковая термоаномалия (${bright}K) - Гео: ${lat}, ${lon}`,
          summary: `Обнаружена тепловая аномалия спутниками VIIRS SNPP. Температура излучения: ${bright} Kelvin. Координаты: ${lat}, ${lon}.`,
          source: 'NASA FIRMS Satellite',
          sourceUrl: 'https://firms.modaps.eosdis.nasa.gov/',
          tier: 'S+',
          publishedAt: new Date().toISOString(),
          isTelegram: false,
          region: 'RU',
          threatScore: Number(bright) > 350 ? 8.5 : 6.0
        };
      });
    } catch (err: any) {
      console.warn('[NASA FIRMS] fetch failed — skipping:', err?.message || err);
      return [];
    }
  }
}

export const nasaFirmsCollector = new NasaFirmsCollector();
