// libs
import { Worker } from "bullmq";
// services
import { sendEmailNow } from "../services/email.service.js";
// others
import { createRedis } from "../integrations/redis.js";
import { getQueueRedisUrl } from "../integrations/queue.js";
import { EMAIL_QUEUE, EMAIL_WORKER_CONCURRENCY } from "../constants/index.js";

let worker;

export const processEmailJob = (job) => sendEmailNow(job.name, job.data);

export const startEmailWorker = () => {
  if (worker) return worker;

  const url = getQueueRedisUrl();

  if (!url) return null;

  const connection = createRedis(url, { name: "queue-worker" });

  worker = new Worker(EMAIL_QUEUE, processEmailJob, {
    connection,
    concurrency: EMAIL_WORKER_CONCURRENCY,
  });

  worker.on("failed", (job, error) => {
    console.error(
      `[email-worker] ${job?.name} job ${job?.id} failed on attempt ${job?.attemptsMade}: ${error.message}`,
    );
  });

  worker.on("error", (error) => {
    if (!connection.isReady) return;

    console.error(`[email-worker] ${error.code || error.message}`);
  });

  return worker;
};

export const stopEmailWorker = async () => {
  if (!worker) return;

  await worker.close();
  worker = null;
};
