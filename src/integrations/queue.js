// libs
import { Queue } from "bullmq";
// others
import { createRedis } from "./redis.js";
import {
  EMAIL_JOB_CLEANUP,
  EMAIL_QUEUE,
  REDIS_COMMAND_TIMEOUT_MS,
} from "../constants/index.js";

let producer;
let emailQueue;

export const getQueueRedisUrl = () =>
  process.env.QUEUE_REDIS_URL?.trim() || null;

export const getEmailQueue = () => {
  const url = getQueueRedisUrl();

  if (!url) return null;

  producer ??= createRedis(url, {
    name: "queue",
    disableOfflineQueue: true,
    commandOptions: { timeout: REDIS_COMMAND_TIMEOUT_MS },
  });

  if (!producer.isReady) return null;

  if (!emailQueue) {
    emailQueue = new Queue(EMAIL_QUEUE, {
      connection: producer,
      defaultJobOptions: EMAIL_JOB_CLEANUP,
    });

    emailQueue.on("error", (error) => {
      if (!producer.isReady) return;

      console.error(`[queue] ${error.code || error.message}`);
    });
  }

  return emailQueue;
};
