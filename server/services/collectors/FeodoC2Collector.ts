import { proxyManager } from '../proxyManager';

/**
 * Real botnet command-and-control infrastructure from abuse.ch Feodo Tracker.
 *
 * This replaces the CyberThreatMap's previous behaviour, which invented an
 * "attack" every 1.5s out of Math.random(): random IPv4 octets, a random port
 * from a fixed list, a random attack type and a random severity. Nothing on
 * that map corresponded to anything that had happened.
 *
 * Feodo Tracker publishes actual tracked C2 servers for banking trojans and
 * loaders (Emotet, Dridex, QakBot, TrickBot, …). It is free and needs no API
 * key. Each record is a real host that was observed serving as C2.
 *
 * Honest limits, stated because the UI must not overclaim:
 *  - These are C2 *servers*, not live attack flows. We know where the
 *    infrastructure sits, not who it is currently hitting. The map therefore
 *    shows infrastructure by country, and must not draw "X is attacking Y"
 *    beams from it.
 *  - `status` distinguishes hosts currently online from historical ones.
 */

const FEODO_URL = 'https://feodotracker.abuse.ch/downloads/ipblocklist.json';
const REFRESH_MS = 15 * 60 * 1000; // upstream updates every few minutes; be polite

export interface C2Host {
  ip: string;
  port: number;
  country: string;
  malware: string;
  asName: string | null;
  status: 'online' | 'offline';
  firstSeen: string | null;
  lastOnline: string | null;
}

class FeodoC2Collector {
  private cache: C2Host[] = [];
  private fetchedAt = 0;
  private lastError: string | null = null;
  private inFlight: Promise<void> | null = null;

  public getStatus() {
    return {
      count: this.cache.length,
      fetchedAt: this.fetchedAt ? new Date(this.fetchedAt).toISOString() : null,
      lastError: this.lastError,
      source: 'abuse.ch Feodo Tracker',
    };
  }

  public async getHosts(): Promise<C2Host[]> {
    const stale = Date.now() - this.fetchedAt > REFRESH_MS;
    if (stale && !this.inFlight) {
      this.inFlight = this.refresh().finally(() => { this.inFlight = null; });
    }
    // On a cold cache wait for the first fetch; afterwards serve cached data
    // immediately and let the refresh land in the background.
    if (this.cache.length === 0 && this.inFlight) await this.inFlight;
    return this.cache;
  }

  private async refresh(): Promise<void> {
    try {
      const res = await proxyManager.fetchWithFallback(FEODO_URL, {
        headers: { 'Accept': 'application/json' },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      const raw: any = await res.json();
      if (!Array.isArray(raw)) throw new Error('unexpected payload shape');

      this.cache = raw
        .filter(r => r && typeof r.ip_address === 'string' && typeof r.country === 'string')
        .map(r => ({
          ip: r.ip_address,
          port: Number(r.port) || 0,
          country: String(r.country).toUpperCase(),
          malware: r.malware || 'Unknown',
          asName: r.as_name || null,
          status: r.status === 'online' ? 'online' : 'offline',
          firstSeen: r.first_seen || null,
          lastOnline: r.last_online || null,
        }));

      this.fetchedAt = Date.now();
      this.lastError = null;
      console.log(`[FeodoC2] ${this.cache.length} tracked C2 hosts loaded from abuse.ch`);
    } catch (err: any) {
      this.lastError = err?.message || String(err);
      console.warn('[FeodoC2] refresh failed:', this.lastError);
      // Deliberately keep whatever we had: stale real data beats invented data.
    }
  }
}

export const feodoC2Collector = new FeodoC2Collector();
