import { Redis } from 'ioredis';
import { NewsItem } from '../state';

// Initialize Redis client if REDIS_URL exists, or mock client for fallback
let redisClient: Redis | null = null;

if (process.env.REDIS_URL) {
  try {
    redisClient = new Redis(process.env.REDIS_URL, {
      maxRetriesPerRequest: 3,
      retryStrategy(times) {
        if (times > 3) return null;
        return Math.min(times * 100, 3000);
      }
    });
    redisClient.on('error', (err) => {
      console.warn('[Redis] Connection error, falling back to local memory store:', err.message);
    });
  } catch (err) {
    console.warn('[Redis] Failed to initialize Redis instance, using in-memory store fallback.');
  }
}

// In-Memory fallback store
const inMemoryCache = new Map<string, { value: any; expiresAt: number }>();
const timeSeriesEvents: Array<{ id: string; timestamp: string; region: string; severity: number; details: any }> = [];

export const dbStorage = {
  async getCache<T>(key: string): Promise<T | null> {
    if (redisClient) {
      try {
        const val = await redisClient.get(key);
        return val ? JSON.parse(val) : null;
      } catch {
        // Fallback
      }
    }
    const item = inMemoryCache.get(key);
    if (!item) return null;
    if (Date.now() > item.expiresAt) {
      inMemoryCache.delete(key);
      return null;
    }
    return item.value as T;
  },

  async setCache(key: string, value: any, ttlSeconds: number = 3600): Promise<void> {
    if (redisClient) {
      try {
        await redisClient.set(key, JSON.stringify(value), 'EX', ttlSeconds);
        return;
      } catch {
        // Fallback
      }
    }
    inMemoryCache.set(key, {
      value,
      expiresAt: Date.now() + ttlSeconds * 1000
    });
  },

  async recordTimeSeriesEvent(event: { id?: string; region: string; severity: number; details: any }): Promise<void> {
    const record = {
      id: event.id || `evt_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      timestamp: new Date().toISOString(),
      region: event.region,
      severity: event.severity,
      details: event.details
    };

    timeSeriesEvents.push(record);
    if (timeSeriesEvents.length > 500) {
      timeSeriesEvents.shift();
    }

    if (redisClient) {
      try {
        await redisClient.lpush('theatis:timeseries', JSON.stringify(record));
        await redisClient.ltrim('theatis:timeseries', 0, 499);
      } catch {
        // Fallback
      }
    }
  },

  async getTimeSeriesEvents(limit: number = 50): Promise<any[]> {
    if (redisClient) {
      try {
        const list = await redisClient.lrange('theatis:timeseries', 0, limit - 1);
        if (list && list.length > 0) {
          return list.map(item => JSON.parse(item));
        }
      } catch {
        // Fallback
      }
    }
    return timeSeriesEvents.slice(-limit).reverse();
  },

  isRedisConnected(): boolean {
    return redisClient !== null && redisClient.status === 'ready';
  }
};
