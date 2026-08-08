const { createClient } = require('redis');

export const redis = createClient({ url: process.env.REDIS_URL });

// Without this, a connection drop emits an unhandled 'error' and crashes the process.
redis.on('error', (err: unknown) => {
  console.error('Redis client error:', err);
});

export async function init(): Promise<void> {
  await redis.connect();
  const reply = await redis.ping();
  console.log(`Redis PING -> ${reply}`);
}
