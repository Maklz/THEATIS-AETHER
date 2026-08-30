import fetch from 'node-fetch';
import { GoogleGenAI } from '@google/genai';
import { NLLB_API_URL, NLLB_API_KEY, NLLB_SRC_LANG, NLLB_TGT_LANG, TRANSLATION_SERVICE_URL, proxyAgent, GEMINI_MODEL } from '../config';

export interface ITranslationProvider {
  name: string;
  isAvailable(): Promise<boolean>;
  translateBatch(texts: string[], srcLang: string, tgtLang: string): Promise<string[]>;
}

// 1. MarianMT Provider Adapter (Internal microservice)
export class MarianMTProvider implements ITranslationProvider {
  name = 'MarianMT-Service';
  private disabledUntil = 0;

  private getAgent(): any {
    if (proxyAgent && TRANSLATION_SERVICE_URL.startsWith('https://')) {
      return proxyAgent;
    }
    return undefined;
  }

  async isAvailable(): Promise<boolean> {
    if (Date.now() < this.disabledUntil) return false;
    try {
      const res = await fetch(`${TRANSLATION_SERVICE_URL}/health`, {
        timeout: 2500,
        agent: this.getAgent(),
      } as any);
      return res.ok;
    } catch {
      this.disabledUntil = Date.now() + 5 * 60 * 1000;
      return false;
    }
  }

  async translateBatch(texts: string[], srcLang: string, tgtLang: string): Promise<string[]> {
    const batchPayload = texts.map(text => ({ text }));
    const res = await fetch(`${TRANSLATION_SERVICE_URL}/translate/batch?source=${srcLang}&target=${tgtLang}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(batchPayload),
      agent: this.getAgent(),
      timeout: 8000
    } as any);

    if (!res.ok) {
      throw new Error(`MarianMT response status ${res.status}`);
    }

    const data: any = await res.json();
    if (Array.isArray(data)) {
      return data.map((item: any) => typeof item === 'string' ? item : (item.translatedText || item.translated_text || ''));
    }
    throw new Error('MarianMT returned non-array payload');
  }
}

// 2. NLLB-200 Provider Adapter (HuggingFace / Custom NLLB Endpoint)
export class NLLBProvider implements ITranslationProvider {
  name = 'NLLB-200';
  private disabledUntil = 0;

  async isAvailable(): Promise<boolean> {
    if (Date.now() < this.disabledUntil) return false;
    return Boolean(NLLB_API_URL && NLLB_API_URL.trim().length > 0);
  }

  async translateBatch(texts: string[], srcLang: string, tgtLang: string): Promise<string[]> {
    if (!NLLB_API_URL) throw new Error('NLLB API URL is not set');

    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (NLLB_API_KEY) headers['Authorization'] = `Bearer ${NLLB_API_KEY}`;

    const isHuggingFace = NLLB_API_URL.includes('huggingface.co');
    const payload = isHuggingFace ? {
      inputs: texts.length === 1 ? texts[0] : texts,
      parameters: {
        src_lang: NLLB_SRC_LANG || srcLang,
        tgt_lang: NLLB_TGT_LANG || tgtLang,
      }
    } : {
      texts,
      src_lang: srcLang,
      tgt_lang: tgtLang
    };

    try {
      const res = await fetch(NLLB_API_URL, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        agent: proxyAgent,
        timeout: 10000
      } as any);

      if (!res.ok) {
        this.disabledUntil = Date.now() + 15 * 60 * 1000; // Cooldown for 15m on HTTP failure
        throw new Error(`NLLB HTTP error ${res.status}`);
      }

      const data: any = await res.json();
      if (Array.isArray(data)) {
        return data.map((item: any) => item.translation_text || item.translated_text || (typeof item === 'string' ? item : ''));
      } else if (data && typeof data.translation_text === 'string') {
        return [data.translation_text];
      }

      throw new Error('Invalid NLLB response schema');
    } catch (err: any) {
      this.disabledUntil = Date.now() + 15 * 60 * 1000; // Cooldown for 15m on DNS/network failure
      throw err;
    }
  }
}

// 3. LibreTranslate Adapter
export class LibreTranslateProvider implements ITranslationProvider {
  name = 'LibreTranslate';
  private apiUrl: string;
  private disabledUntil = 0;

  constructor(apiUrl: string = process.env.LIBRETRANSLATE_URL || 'https://libretranslate.de') {
    this.apiUrl = apiUrl;
  }

  async isAvailable(): Promise<boolean> {
    if (Date.now() < this.disabledUntil) return false;
    return Boolean(process.env.LIBRETRANSLATE_URL);
  }

  async translateBatch(texts: string[], srcLang: string, tgtLang: string): Promise<string[]> {
    const results: string[] = [];
    try {
      for (const text of texts) {
        const res = await fetch(`${this.apiUrl}/translate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            q: text,
            source: srcLang,
            target: tgtLang,
            format: 'text'
          }),
          timeout: 5000
        } as any);
        if (res.ok) {
          const data: any = await res.json();
          results.push(data.translatedText || text);
        } else {
          results.push(text);
        }
      }
      return results;
    } catch (err) {
      this.disabledUntil = Date.now() + 10 * 60 * 1000;
      throw err;
    }
  }
}

// Lazy Gemini SDK client initialization
let genAIClient: GoogleGenAI | null = null;
function getGenAIClient(): GoogleGenAI | null {
  if (!genAIClient && process.env.GEMINI_API_KEY) {
    try {
      genAIClient = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
    } catch (e) {
      console.warn('[TranslationGateway] Failed to initialize GoogleGenAI client:', e);
    }
  }
  return genAIClient;
}

// 4. Gemini Translation Adapter
export class GeminiTranslationProvider implements ITranslationProvider {
  name = 'Gemini-API';
  private disabledUntil = 0;

  async isAvailable(): Promise<boolean> {
    if (Date.now() < this.disabledUntil) return false;
    return Boolean(process.env.GEMINI_API_KEY);
  }

  async translateBatch(texts: string[], srcLang: string, tgtLang: string): Promise<string[]> {
    if (!process.env.GEMINI_API_KEY) throw new Error('GEMINI_API_KEY missing');

    const ai = getGenAIClient();
    const prompt = `Translate the following array of ${texts.length} texts from ${srcLang} to ${tgtLang}. Return strictly a JSON array of strings in the exact order without codeblocks or commentary. Texts:\n${JSON.stringify(texts)}`;

    try {
      let rawText: string | undefined = undefined;

      if (ai) {
        const response = await ai.models.generateContent({
          model: GEMINI_MODEL,
          contents: prompt,
          config: {
            responseMimeType: 'application/json'
          }
        });
        rawText = response.text;
      } else {
        const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${process.env.GEMINI_API_KEY}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { responseMimeType: 'application/json' }
          }),
          timeout: 10000
        } as any);

        if (!res.ok) throw new Error(`Gemini translation HTTP ${res.status}`);
        const json: any = await res.json();
        rawText = json.candidates?.[0]?.content?.parts?.[0]?.text;
      }

      if (rawText) {
        const cleaned = rawText.replace(/```json\n?|\n?```/g, '').trim();
        const parsed = JSON.parse(cleaned);
        if (Array.isArray(parsed) && parsed.length === texts.length) {
          return parsed;
        }
      }
      throw new Error('Gemini failed to yield valid batch array');
    } catch (err: any) {
      const msg = err?.message || String(err);
      if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
        this.disabledUntil = Date.now() + 5 * 60 * 1000; // 5 min cooldown for quota
      } else if (msg.includes('404') || msg.includes('NOT_FOUND')) {
        this.disabledUntil = Date.now() + 15 * 60 * 1000; // 15 min cooldown for model 404
      } else {
        this.disabledUntil = Date.now() + 3 * 60 * 1000;
      }
      throw err;
    }
  }
}

// 5. Google Translate Public Provider (Server-side Node.js fetch - bypasses browser CORS)
export class GoogleTranslatePublicProvider implements ITranslationProvider {
  name = 'GoogleTranslate-Public';
  private disabledUntil = 0;

  async isAvailable(): Promise<boolean> {
    return Date.now() >= this.disabledUntil;
  }

  async translateBatch(texts: string[], srcLang: string, tgtLang: string): Promise<string[]> {
    const results: string[] = [];
    for (const text of texts) {
      if (!text || text.trim().length === 0) {
        results.push('');
        continue;
      }
      try {
        const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${srcLang || 'auto'}&tl=${tgtLang || 'ru'}&dt=t&q=${encodeURIComponent(text)}`;
        const res = await fetch(url, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          },
          timeout: 6000,
        } as any);

        if (!res.ok) {
          throw new Error(`GoogleTranslate HTTP ${res.status}`);
        }

        const data: any = await res.json();
        if (data && Array.isArray(data[0])) {
          const translated = (data[0] as string[][]).map((x) => x[0] || '').join('');
          results.push(translated || text);
        } else {
          results.push(text);
        }
      } catch (err: any) {
        console.warn('[GoogleTranslatePublicProvider] Error translating segment:', err?.message || err);
        results.push(text);
      }
    }
    return results;
  }
}

// 6. Fallback Pass-Through Provider (Guarantees zero app crash or blank states)
export class PassThroughProvider implements ITranslationProvider {
  name = 'PassThrough-Fallback';

  async isAvailable(): Promise<boolean> {
    return true;
  }

  async translateBatch(texts: string[]): Promise<string[]> {
    return texts;
  }
}

// Evict the oldest half of a Map when it exceeds max size (Maps preserve insertion order).
function capMap<K, V>(map: Map<K, V>, max: number): void {
  if (map.size <= max) return;
  const evict = Math.floor(max / 2);
  let i = 0;
  for (const key of map.keys()) {
    if (i++ >= evict) break;
    map.delete(key);
  }
}

const MAX_TRANSLATION_CACHE = 20000;

// 7. Central Translation Gateway (Manager)
export class TranslationGateway {
  private providers: ITranslationProvider[] = [];
  private cache = new Map<string, string>();

  constructor() {
    this.providers = [
      new GoogleTranslatePublicProvider(),
      new GeminiTranslationProvider(),
      new MarianMTProvider(),
      new NLLBProvider(),
      new LibreTranslateProvider(),
      new PassThroughProvider()
    ];
  }

  public registerProvider(provider: ITranslationProvider) {
    this.providers.unshift(provider);
  }

  public async translateBatch(texts: string[], srcLang: string = 'en', tgtLang: string = 'ru'): Promise<string[]> {
    if (!texts || texts.length === 0) return [];

    const uncachedIndices: number[] = [];
    const results: string[] = new Array(texts.length);

    texts.forEach((txt, idx) => {
      if (!txt || txt.trim().length === 0) {
        results[idx] = txt;
        return;
      }
      const cacheKey = `${srcLang}:${tgtLang}:${txt.trim().substring(0, 300)}`;
      if (this.cache.has(cacheKey)) {
        results[idx] = this.cache.get(cacheKey)!;
      } else {
        uncachedIndices.push(idx);
      }
    });

    if (uncachedIndices.length === 0) {
      return results;
    }

    const textsToTranslate = uncachedIndices.map(i => texts[i]);

    for (const provider of this.providers) {
      try {
        const available = await provider.isAvailable();
        if (!available) continue;

        console.log(`[TranslationGateway] Attempting translation via provider: ${provider.name}`);
        const translatedBatch = await provider.translateBatch(textsToTranslate, srcLang, tgtLang);

        if (translatedBatch && translatedBatch.length === textsToTranslate.length) {
          // The pass-through fallback just echoes the original text back untranslated.
          // Caching that would poison the cache permanently: once written, every future
          // request for that string would keep serving the untranslated original even
          // after a real provider becomes available again. Only genuine translations
          // are worth remembering.
          const isGenuineTranslation = !(provider instanceof PassThroughProvider);

          uncachedIndices.forEach((origIdx, batchIdx) => {
            const translated = translatedBatch[batchIdx] || texts[origIdx];
            results[origIdx] = translated;

            if (isGenuineTranslation) {
              const cacheKey = `${srcLang}:${tgtLang}:${texts[origIdx].trim().substring(0, 300)}`;
              this.cache.set(cacheKey, translated);
            }
          });

          if (isGenuineTranslation) capMap(this.cache, MAX_TRANSLATION_CACHE);
          return results;
        }
      } catch (err: any) {
        console.warn(`[TranslationGateway] Provider ${provider.name} failed:`, err?.message || err);
      }
    }

    // Direct fallback
    uncachedIndices.forEach(i => {
      results[i] = texts[i];
    });
    return results;
  }
}

export const translationGateway = new TranslationGateway();
