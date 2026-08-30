import { authFetch } from './api';

export async function translateText(text: string, targetLang: 'ru' | 'en' = 'ru'): Promise<string> {
  if (!text || text.trim().length === 0) return '';
  try {
    const res = await authFetch('/api/translate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ texts: [text], targetLang })
    });
    if (!res.ok) throw new Error(`Translate API error ${res.status}`);
    const data = await res.json();
    if (data.translations && data.translations[0]) {
      return data.translations[0];
    }
    return text;
  } catch (err) {
    console.error('Client translation error:', err);
    return text;
  }
}

export async function translateBatchClient(texts: string[], targetLang: 'ru' | 'en' = 'ru'): Promise<string[]> {
  if (!texts || texts.length === 0) return [];
  try {
    const res = await authFetch('/api/translate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ texts, targetLang })
    });
    if (!res.ok) throw new Error(`Translate API error ${res.status}`);
    const data = await res.json();
    if (data.translations && Array.isArray(data.translations)) {
      return data.translations;
    }
    return texts;
  } catch (err) {
    console.error('Client batch translation error:', err);
    return texts;
  }
}
