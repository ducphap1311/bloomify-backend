import { EventEmitter } from "node:events";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  EMAIL_QUEUE,
  EMAIL_WORKER_CONCURRENCY,
} from "../../../src/constants/index.js";

const { Worker, createRedis, getQueueRedisUrl, sendEmailNow } = vi.hoisted(
  () => ({
    Worker: vi.fn(),
    createRedis: vi.fn(),
    getQueueRedisUrl: vi.fn(),
    sendEmailNow: vi.fn(),
  }),
);

vi.mock("bullmq", () => ({ Worker }));

vi.mock("../../../src/integrations/redis.js", () => ({ createRedis }));

vi.mock("../../../src/integrations/queue.js", () => ({ getQueueRedisUrl }));

vi.mock("../../../src/services/email.service.js", () => ({ sendEmailNow }));

const fakeWorker = () =>
  Object.assign(new EventEmitter(), {
    close: vi.fn().mockResolvedValue(),
  });

const workerReturns = (worker) =>
  Worker.mockImplementation(function () {
    return worker;
  });

const loadWorkerModule = () => import("../../../src/workers/email.worker.js");

beforeEach(() => {
  vi.resetModules();
});

describe("processEmailJob", () => {
  it("sends the email named by the job", async () => {
    const { processEmailJob } = await loadWorkerModule();
    const data = { to: "user@example.com", otp: "123456" };

    await processEmailJob({ name: "otp", data });

    expect(sendEmailNow).toHaveBeenCalledWith("otp", data);
  });
});

describe("startEmailWorker", () => {
  it("returns null when the queue is not configured", async () => {
    getQueueRedisUrl.mockReturnValueOnce(null);
    const { startEmailWorker } = await loadWorkerModule();

    expect(startEmailWorker()).toBeNull();
    expect(Worker).not.toHaveBeenCalled();
  });

  it("starts one worker on its own connection", async () => {
    const connection = {};
    const worker = fakeWorker();
    getQueueRedisUrl.mockReturnValueOnce("redis://localhost:6380");
    createRedis.mockReturnValueOnce(connection);
    workerReturns(worker);
    const { startEmailWorker, processEmailJob } = await loadWorkerModule();

    expect(startEmailWorker()).toBe(worker);
    expect(startEmailWorker()).toBe(worker);
    expect(Worker).toHaveBeenCalledOnce();
    expect(Worker).toHaveBeenCalledWith(EMAIL_QUEUE, processEmailJob, {
      connection,
      concurrency: EMAIL_WORKER_CONCURRENCY,
    });
    expect(createRedis).toHaveBeenCalledWith("redis://localhost:6380", {
      name: "queue-worker",
    });
  });

  it("logs failed jobs without the recipient", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const worker = fakeWorker();
    getQueueRedisUrl.mockReturnValueOnce("redis://localhost:6380");
    workerReturns(worker);
    const { startEmailWorker } = await loadWorkerModule();

    startEmailWorker();
    worker.emit(
      "failed",
      {
        name: "otp",
        id: "7",
        attemptsMade: 2,
        data: { to: "user@example.com" },
      },
      new Error("SMTP down"),
    );

    expect(error).toHaveBeenCalledWith(
      "[email-worker] otp job 7 failed on attempt 2: SMTP down",
    );
    expect(error.mock.calls[0][0]).not.toContain("user@example.com");
  });

  it("logs worker errors while its connection is up", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const worker = fakeWorker();
    getQueueRedisUrl.mockReturnValueOnce("redis://localhost:6380");
    createRedis.mockReturnValueOnce({ isReady: true });
    workerReturns(worker);
    const { startEmailWorker } = await loadWorkerModule();

    startEmailWorker();
    worker.emit("error", new Error("Missing lock for job 7"));

    expect(error).toHaveBeenCalledWith("[email-worker] Missing lock for job 7");
  });

  it("ignores worker errors while its connection is down", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const worker = fakeWorker();
    getQueueRedisUrl.mockReturnValueOnce("redis://localhost:6380");
    createRedis.mockReturnValueOnce({ isReady: false });
    workerReturns(worker);
    const { startEmailWorker } = await loadWorkerModule();

    startEmailWorker();

    expect(() =>
      worker.emit(
        "error",
        Object.assign(new Error("connect"), { code: "ECONNREFUSED" }),
      ),
    ).not.toThrow();
    expect(error).not.toHaveBeenCalled();
  });
});

describe("stopEmailWorker", () => {
  it("does nothing when the worker never started", async () => {
    const { stopEmailWorker } = await loadWorkerModule();

    await expect(stopEmailWorker()).resolves.toBeUndefined();
  });

  it("closes the running worker so a new one can start", async () => {
    const first = fakeWorker();
    const second = fakeWorker();
    getQueueRedisUrl
      .mockReturnValueOnce("redis://localhost:6380")
      .mockReturnValueOnce("redis://localhost:6380");
    Worker.mockImplementationOnce(function () {
      return first;
    }).mockImplementationOnce(function () {
      return second;
    });
    const { startEmailWorker, stopEmailWorker } = await loadWorkerModule();

    startEmailWorker();
    await stopEmailWorker();

    expect(first.close).toHaveBeenCalledOnce();
    expect(startEmailWorker()).toBe(second);
  });
});
