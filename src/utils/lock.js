// libs
import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
// others
import { getReadyRedis } from "../integrations/redis.js";
import { LOCK_PREFIX } from "../constants/index.js";

const RELEASE_SCRIPT = `
if redis.call("GET", KEYS[1]) == ARGV[1] then
  return redis.call("DEL", KEYS[1])
end
return 0
`;

const lockKey = (key) => `${LOCK_PREFIX}${key}`;

export const acquireLock = async (key, ttlSeconds) => {
  const redis = getReadyRedis();

  if (!redis) return null;

  const token = randomUUID();

  try {
    const reply = await redis.set(lockKey(key), token, {
      condition: "NX",
      expiration: { type: "EX", value: ttlSeconds },
    });

    return reply === "OK" ? token : null;
  } catch (error) {
    console.warn(`[lock] acquire ${key} failed: ${error.message}`);
    return null;
  }
};

export const isLocked = async (key) => {
  const redis = getReadyRedis();

  if (!redis) return false;

  try {
    return (await redis.exists(lockKey(key))) === 1;
  } catch (error) {
    console.warn(`[lock] check ${key} failed: ${error.message}`);
    return false;
  }
};

export const waitForUnlock = async (key, { timeoutMs, intervalMs }) => {
  const deadline = Date.now() + timeoutMs;

  while ((await isLocked(key)) && Date.now() < deadline) {
    await sleep(intervalMs);
  }
};

export const releaseLock = async (key, token) => {
  const redis = getReadyRedis();

  if (!redis) return;

  try {
    await redis.eval(RELEASE_SCRIPT, {
      keys: [lockKey(key)],
      arguments: [token],
    });
  } catch (error) {
    console.warn(`[lock] release ${key} failed: ${error.message}`);
  }
};
