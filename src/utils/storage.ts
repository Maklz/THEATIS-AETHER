// Safe localStorage wrapper to prevent crashes in sandboxed iframes or browsers blocking storage
const inMemoryStore: Record<string, string> = {};

export const safeStorage = {
  getItem: (key: string): string | null => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        return window.localStorage.getItem(key);
      }
    } catch (e) {
      console.warn(`localStorage.getItem failed for key "${key}". Using in-memory fallback.`, e);
    }
    return inMemoryStore[key] !== undefined ? inMemoryStore[key] : null;
  },

  setItem: (key: string, value: string): void => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(key, value);
        return;
      }
    } catch (e) {
      console.warn(`localStorage.setItem failed for key "${key}". Using in-memory fallback.`, e);
    }
    inMemoryStore[key] = value;
  },

  removeItem: (key: string): void => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.removeItem(key);
        return;
      }
    } catch (e) {
      console.warn(`localStorage.removeItem failed for key "${key}". Using in-memory fallback.`, e);
    }
    delete inMemoryStore[key];
  },

  clear: (): void => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.clear();
        return;
      }
    } catch (e) {
      console.warn('localStorage.clear failed. Clearing in-memory fallback.', e);
    }
    for (const key in inMemoryStore) {
      delete inMemoryStore[key];
    }
  }
};
