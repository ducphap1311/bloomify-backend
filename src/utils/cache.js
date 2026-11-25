// others
import { getRedis } from "../integrations/redis.js";

const readyRedis = () => {
  const redis = getRedis();

  return redis?.isReady ? redis : null;
};

export const readCache = async (key) => {
  const redis = readyRedis();

  if (!redis) return null;

  try {
    const value = await redis.get(key);

    return value === null ? null : JSON.parse(value);
  } catch (error) {
    console.warn(`[cache] read ${key} failed: ${error.message}`);
    return null;
  }
};

export const writeCache = async (key, value, ttlSeconds) => {
  const redis = readyRedis();

  if (!redis) return;

  try {
    await redis.set(key, JSON.stringify(value), {
      expiration: { type: "EX", value: ttlSeconds },
    });
  } catch (error) {
    console.warn(`[cache] write ${key} failed: ${error.message}`);
  }
};
