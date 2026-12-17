import Redis from 'ioredis';

let redisClient = null;
let redisReady = false;
let errorLogged = false;

export function getRedisClient() {
  const redisUrl = (process.env.REDIS_URL || '').trim();
  if (!redisUrl) return null;

  if (!redisClient) {
    redisClient = new Redis(redisUrl, {
      maxRetriesPerRequest: 1,
      enableReadyCheck: true,
      retryStrategy(times) {
        if (times > 5) return null;
        return Math.min(times * 500, 3000);
      },
    });

    redisClient.on('ready', () => {
      redisReady = true;
      errorLogged = false;
      console.log('Redis connected & ready');
    });

    redisClient.on('close', () => {
      redisReady = false;
    });

    redisClient.on('error', (err) => {
      redisReady = false;
      if (!errorLogged) {
        errorLogged = true;
        console.warn(`Redis unavailable (using fallback): ${err.message}`);
      }
    });
  }

  return redisClient;
}

export function isRedisReady() {
  return Boolean(redisClient && redisReady);
}

export async function getCache(key) {
  if (!isRedisReady()) return null;
  try {
    const raw = await redisClient.get(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export async function setCache(key, value, ttlSeconds = 60) {
  if (!isRedisReady()) return;
  try {
    await redisClient.set(key, JSON.stringify(value), 'EX', ttlSeconds);
  } catch {
    // Ignore cache write errors
  }
}

export async function delCache(...keys) {
  if (!isRedisReady() || keys.length === 0) return;
  try {
    await redisClient.del(...keys);
  } catch {
    // Ignore cache invalidation errors
  }
}

export async function closeRedis() {
  if (!redisClient) return;
  try {
    await redisClient.quit();
  } catch {
    try {
      redisClient.disconnect();
    } catch {
      // Ignore disconnect error
    }
  } finally {
    redisReady = false;
    redisClient = null;
  }
}
