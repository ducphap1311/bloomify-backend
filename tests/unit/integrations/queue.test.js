import { EventEmitter } from "node:events";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  EMAIL_JOB_CLEANUP,
  EMAIL_QUEUE,
  REDIS_COMMAND_TIMEOUT_MS,
} from "../../../src/constants/index.js";

const { Queue, createRedis } = vi.hoisted(() => ({
  Queue: vi.fn(),
  createRedis: vi.fn(),
}));

vi.mock("bullmq", () => ({ Queue }));

vi.mock("../../../src/integrations/redis.js", () => ({ createRedis }));

const queueReturns = (queue) =>
  Queue.mockImplementation(function () {
    return queue;
  });

const loadQueueModule = () => import("../../../src/integrations/queue.js");

beforeEach(() => {
  vi.resetModules();
});

describe("getQueueRedisUrl", () => {
  it.each([undefined, "", "  "])(
    "returns null when QUEUE_REDIS_URL is %j",
    async (url) => {
      vi.stubEnv("QUEUE_REDIS_URL", url);
      const { getQueueRedisUrl } = await loadQueueModule();

      expect(getQueueRedisUrl()).toBeNull();
    },
  );

  it("returns the trimmed url", async () => {
    vi.stubEnv("QUEUE_REDIS_URL", " redis://localhost:6380 ");
    const { getQueueRedisUrl } = await loadQueueModule();

    expect(getQueueRedisUrl()).toBe("redis://localhost:6380");
  });
});

describe("getEmailQueue", () => {
  it("returns null without connecting when QUEUE_REDIS_URL is not set", async () => {
    vi.stubEnv("QUEUE_REDIS_URL", "");
    const { getEmailQueue } = await loadQueueModule();

    expect(getEmailQueue()).toBeNull();
    expect(createRedis).not.toHaveBeenCalled();
  });

  it("creates a fail-fast producer and returns null until it is ready", async () => {
    vi.stubEnv("QUEUE_REDIS_URL", "redis://localhost:6380");
    createRedis.mockReturnValue({ isReady: false });
    const { getEmailQueue } = await loadQueueModule();

    expect(getEmailQueue()).toBeNull();
    expect(createRedis).toHaveBeenCalledWith("redis://localhost:6380", {
      name: "queue",
      disableOfflineQueue: true,
      commandOptions: { timeout: REDIS_COMMAND_TIMEOUT_MS },
    });
    expect(Queue).not.toHaveBeenCalled();
  });

  it("creates the queue once the producer is ready and reuses it", async () => {
    vi.stubEnv("QUEUE_REDIS_URL", "redis://localhost:6380");
    const producer = { isReady: false };
    const queue = new EventEmitter();
    createRedis.mockReturnValue(producer);
    queueReturns(queue);
    const { getEmailQueue } = await loadQueueModule();

    expect(getEmailQueue()).toBeNull();

    producer.isReady = true;

    expect(getEmailQueue()).toBe(queue);
    expect(getEmailQueue()).toBe(queue);
    expect(createRedis).toHaveBeenCalledOnce();
    expect(Queue).toHaveBeenCalledOnce();
    expect(Queue).toHaveBeenCalledWith(EMAIL_QUEUE, {
      connection: producer,
      defaultJobOptions: EMAIL_JOB_CLEANUP,
    });
  });

  it("logs queue errors only while the producer is connected", async () => {
    vi.stubEnv("QUEUE_REDIS_URL", "redis://localhost:6380");
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const producer = { isReady: true };
    const queue = new EventEmitter();
    createRedis.mockReturnValue(producer);
    queueReturns(queue);
    const { getEmailQueue } = await loadQueueModule();

    getEmailQueue();
    queue.emit("error", new Error("Command timeout"));

    producer.isReady = false;

    expect(() =>
      queue.emit("error", new Error("Socket closed unexpectedly")),
    ).not.toThrow();
    expect(error).toHaveBeenCalledOnce();
    expect(error).toHaveBeenCalledWith("[queue] Command timeout");
  });
});
