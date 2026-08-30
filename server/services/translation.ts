import { translationGateway } from './translationGateway';

export async function translateBatch(texts: string[], srcLang: string = 'auto', tgtLang: string = 'ru'): Promise<string[]> {
  try {
    return await translationGateway.translateBatch(texts, srcLang, tgtLang);
  } catch (err: any) {
    console.warn('[Translation] Fallback pass-through activated:', err?.message || err);
    return texts;
  }
}

