// libs
import { createClient } from "redis";
// others
import { REDIS_COMMAND_TIMEOUT_MS } from "../constants/index.js";

let client;
let isDown = false;

const createRedis = (url) => {
  const redis = createClient({
    url,
    commandOptions: { timeout: REDIS_COMMAND_TIMEOUT_MS },
  });

  redis.on("ready", () => {
    isDown = false;
    console.log("[redis] connected");
  });

  redis.on("error", (error) => {
    if (isDown) return;

    isDown = true;
    console.error(`[redis] ${error.code || error.message}, retrying`);
  });

  redis.connect().catch(() => {});

  return redis;
};

export const getRedis = () => {
  if (client) return client;

  const url = process.env.REDIS_URL?.trim();

  if (!url) return null;

  client = createRedis(url);

  return client;
};

export const getReadyRedis = () => {
  const redis = getRedis();

  return redis?.isReady ? redis : null;
};
