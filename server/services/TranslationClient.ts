import fetch from 'node-fetch';
import { proxyAgent, NLLB_API_URL, NLLB_API_KEY, NLLB_SRC_LANG, NLLB_TGT_LANG, TRANSLATION_SERVICE_URL } from '../config';

export interface BatchItem {
  text: string;
}

export class TranslationClient {
  private serviceUrl: string;

  constructor(serviceUrl?: string) {
    // Default to the service URL specified in env or our configuration
    this.serviceUrl = serviceUrl || TRANSLATION_SERVICE_URL;
  }

  private getAgent(): any {
    if (proxyAgent && this.serviceUrl.startsWith('https://')) {
      return proxyAgent;
    }
    return undefined;
  }

  /**
   * Checks the health of the translation service
   */
  async health(): Promise<any> {
    try {
      const res = await fetch(`${this.serviceUrl}/health`, {
        timeout: 4000,
        agent: this.getAgent(),
      } as any);
      if (res.ok) {
        return await res.json();
      }
    } catch (e: any) {
      // Unreachable
    }
    return { status: 'unreachable' };
  }

  /**
   * Translates a single text
   */
  async translate(text: string, source: string = 'en', target: string = 'ru'): Promise<any> {
    const res = await fetch(`${this.serviceUrl}/translate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, source, target }),
      agent: this.getAgent(),
    } as any);
    if (!res.ok) {
      throw new Error(`Translation service error ${res.status}`);
    }
    return await res.json();
  }

  /**
   * Translates a batch of texts
   */
  async batch(texts: BatchItem[], source: string = 'en', target: string = 'ru'): Promise<any> {
    const res = await fetch(`${this.serviceUrl}/translate/batch?source=${source}&target=${target}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(texts),
      agent: this.getAgent(),
    } as any);
    if (!res.ok) {
      throw new Error(`Translation service batch error ${res.status}`);
    }
    return await res.json();
  }

  /**
   * Detects language of a text
   */
  async detect(text: string): Promise<any> {
    const res = await fetch(`${this.serviceUrl}/detect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
      agent: this.getAgent(),
    } as any);
    if (!res.ok) {
      throw new Error(`Translation service detect error ${res.status}`);
    }
    return await res.json();
  }

  /**
   * Returns supported languages
   */
  async languages(): Promise<any> {
    const res = await fetch(`${this.serviceUrl}/languages`, {
      agent: this.getAgent(),
    } as any);
    if (!res.ok) {
      throw new Error(`Translation service languages error ${res.status}`);
    }
    return await res.json();
  }
}
