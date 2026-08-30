import { Redis } from 'ioredis';

let redisClient: Redis | null = null;
if (process.env.REDIS_URL) {
  try {
    redisClient = new Redis(process.env.REDIS_URL);
  } catch {
    // Memory fallback
  }
}

// Memory fallback sliding window
const memoryWindowMap = new Map<string, { count: number; expiresAt: number }>();

export async function rateLimitAgent(apiKey: string, limit: number = 100, windowSec: number = 60): Promise<boolean> {
  const current = Math.floor(Date.now() / 1000);
  const key = `ratelimit:${apiKey}:${Math.floor(current / windowSec)}`;

  if (redisClient && redisClient.status === 'ready') {
    try {
      const multi = redisClient.multi();
      multi.incr(key);
      multi.expire(key, windowSec);
      const results = await multi.exec();
      const count = results?.[0][1] as number;
      return count <= limit;
    } catch {
      // Memory fallback
    }
  }

  // Memory fallback logic
  const now = Date.now();
  const existing = memoryWindowMap.get(key);
  if (!existing || now > existing.expiresAt) {
    memoryWindowMap.set(key, { count: 1, expiresAt: now + windowSec * 1000 });
    return true;
  }

  existing.count += 1;
  return existing.count <= limit;
}
