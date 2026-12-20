import Redis from 'ioredis';
import { logger } from './logger.js';
import { config } from '../config/env.js';

const client = new Redis(config.redisUrl, {
  lazyConnect: true,
  maxRetriesPerRequest: 1,
  retryStrategy: () => null,
});
let connecting;

client.on('error', (error) => {
  logger.error('Redis connection error.', error);
});

export async function incrementRateLimit(key, windowMs) {
  if (client.status !== 'ready') {
    if (!connecting) connecting = client.connect().finally(() => { connecting = undefined; });
    await connecting;
  }
  const [count, ttl] = await client.eval(
    `local count = redis.call('INCR', KEYS[1])
     if count == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
     return { count, redis.call('PTTL', KEYS[1]) }`,
    1,
    key,
    String(windowMs),
  );
  return { count: Number(count), ttl: Number(ttl) };
}

export async function decrementRateLimit(key) {
  if (client.status !== 'ready') {
    if (!connecting) connecting = client.connect().finally(() => { connecting = undefined; });
    await connecting;
  }
  return Number(await client.eval(
    `local count = tonumber(redis.call('GET', KEYS[1]) or '0')
     if count > 0 then return redis.call('DECR', KEYS[1]) end
     return 0`,
    1,
    key,
  ));
}

export async function rememberConsumedRefreshToken(tokenHash, { userId, session }, ttlMs) {
  if (client.status !== 'ready') {
    if (!connecting) connecting = client.connect().finally(() => { connecting = undefined; });
    await connecting;
  }
  await client.set(
    `refresh-reuse:${tokenHash}`,
    JSON.stringify({ userId, session }),
    'PX',
    Math.max(1, ttlMs),
  );
}

export async function findConsumedRefreshToken(tokenHash) {
  if (client.status !== 'ready') {
    if (!connecting) connecting = client.connect().finally(() => { connecting = undefined; });
    await connecting;
  }
  const consumed = await client.get(`refresh-reuse:${tokenHash}`);
  return consumed ? JSON.parse(consumed) : null;
}

export async function closeRedis() {
  if (client.status === 'ready') await client.quit();
}
