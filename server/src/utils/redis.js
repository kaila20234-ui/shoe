import Redis from 'ioredis';
import { config } from '../config/env.js';

const client = new Redis(config.redisUrl, {
  lazyConnect: true,
  maxRetriesPerRequest: 1,
  retryStrategy: () => null,
});
let connecting;

client.on('error', (error) => {
  console.error('Redis connection error:', error.message);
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

export async function closeRedis() {
  if (client.status === 'ready') await client.quit();
}
