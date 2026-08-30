import { NewsItem } from '../../state';
import { proxyManager } from '../proxyManager';

export class AdsbCollector {
  /**
   * REMOVED: getFallbackData().
   * It asserted a specific reconnaissance sortie — "RQ-4B Global Hawk (FORTE12)
   * loitering at 16,500m over the Black Sea" — at tier S+ with threatScore 8.5,
   * and returned it whenever OpenSky was unreachable OR simply had no matching
   * callsigns airborne at that moment (the common case). A named military
   * aircraft on a named track is a concrete factual claim; inventing one and
   * feeding it to the corpus, the Telegram channel and the email digest is
   * indefensible. No flights matched now means no items now.
   */
  public async fetchSpecialAviation(): Promise<NewsItem[]> {
    const url = 'https://opensky-network.org/api/states/all';

    try {
      const response = await proxyManager.fetchWithFallback(url);
      if (!response.ok) {
        console.warn(`[ADS-B] OpenSky HTTP ${response.status} — skipping.`);
        return [];
      }
      const data = await response.json();

      const states = data?.states || [];
      // Filter for potential reconnaissance / command aircraft calls
      const specialFlights = states.filter((st: any) => {
        const callsign = (st[1] || '').trim().toUpperCase();
        return callsign.startsWith('FORTE') || callsign.startsWith('HOMER') || callsign.startsWith('LAGR') || callsign.startsWith('RECON') || callsign.startsWith('RCH');
      }).slice(0, 5);

      if (specialFlights.length === 0) return [];

      return specialFlights.map((st: any, idx: number) => {
        const callsign = (st[1] || '').trim();
        const origin = st[2] || 'UNKNOWN';
        const altitude = st[7] ? `${Math.round(st[7])}m` : 'FL300';
        const velocity = st[9] ? `${Math.round(st[9] * 3.6)} km/h` : '650 km/h';

        return {
          key: `adsb_${callsign}_${Date.now()}_${idx}`,
          title: `[ADS-B RADAR] Специальный борт разведки: ${callsign} (${origin})`,
          summary: `Транспондер ADS-B зафиксировал маршрут бортовой радиоэлектронной разведки ${callsign}. Высота: ${altitude}, Скорость: ${velocity}.`,
          source: 'ADS-B Exchange / OpenSky',
          sourceUrl: 'https://opensky-network.org/',
          tier: 'S+',
          publishedAt: new Date().toISOString(),
          isTelegram: false,
          region: 'EU',
          threatScore: 8.2
        };
      });
    } catch (err: any) {
      console.warn('[ADS-B] OpenSky fetch failed — skipping:', err?.message || err);
      return [];
    }
  }
}

export const adsbCollector = new AdsbCollector();
