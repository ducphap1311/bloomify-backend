// libs
import { createClient } from "redis";
// others
import { REDIS_COMMAND_TIMEOUT_MS } from "../constants/index.js";

let client;

export const createRedis = (url, { name = "redis", ...options } = {}) => {
  let isDown = false;

  const redis = createClient({ url, ...options });

  redis.on("ready", () => {
    isDown = false;
    console.log(`[${name}] connected`);
  });

  redis.on("error", (error) => {
    if (isDown) return;

    isDown = true;
    console.error(`[${name}] ${error.code || error.message}, retrying`);
  });

  redis.connect().catch(() => {});

  return redis;
};

export const getRedis = () => {
  if (client) return client;

  const url = process.env.REDIS_URL?.trim();

  if (!url) return null;

  client = createRedis(url, {
    commandOptions: { timeout: REDIS_COMMAND_TIMEOUT_MS },
  });

  return client;
};

export const getReadyRedis = () => {
  const redis = getRedis();

  return redis?.isReady ? redis : null;
};
