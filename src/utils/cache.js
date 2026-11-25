// others
import { getReadyRedis } from "../integrations/redis.js";

export const readCache = async (key) => {
  const redis = getReadyRedis();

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
  const redis = getReadyRedis();

  if (!redis) return;

  try {
    await redis.set(key, JSON.stringify(value), {
      expiration: { type: "EX", value: ttlSeconds },
    });
  } catch (error) {
    console.warn(`[cache] write ${key} failed: ${error.message}`);
  }
};
