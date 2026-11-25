import { EventEmitter } from "node:events";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { REDIS_COMMAND_TIMEOUT_MS } from "../../../src/constants/index.js";

const { createClient } = vi.hoisted(() => ({ createClient: vi.fn() }));

vi.mock("redis", () => ({ createClient }));

const fakeClient = () =>
  Object.assign(new EventEmitter(), {
    isReady: false,
    connect: vi.fn().mockResolvedValue(),
  });

const loadGetRedis = async () =>
  (await import("../../../src/integrations/redis.js")).getRedis;

const loadGetReadyRedis = async () =>
  (await import("../../../src/integrations/redis.js")).getReadyRedis;

beforeEach(() => {
  vi.resetModules();
});

describe("getRedis", () => {
  it.each([undefined, "", "  "])(
    "returns null when REDIS_URL is %j",
    async (url) => {
      vi.stubEnv("REDIS_URL", url);
      const getRedis = await loadGetRedis();

      expect(getRedis()).toBeNull();
      expect(createClient).not.toHaveBeenCalled();
    },
  );

  it("creates one client with a command timeout, connects it and reuses it", async () => {
    vi.stubEnv("REDIS_URL", "redis://localhost:6379");
    const client = fakeClient();
    createClient.mockReturnValue(client);
    const getRedis = await loadGetRedis();

    expect(getRedis()).toBe(client);
    expect(getRedis()).toBe(client);
    expect(createClient).toHaveBeenCalledOnce();
    expect(createClient).toHaveBeenCalledWith({
      url: "redis://localhost:6379",
      commandOptions: { timeout: REDIS_COMMAND_TIMEOUT_MS },
    });
    expect(client.connect).toHaveBeenCalledOnce();
  });

  it("does not crash when the first connection fails", async () => {
    vi.stubEnv("REDIS_URL", "redis://localhost:6379");
    const client = fakeClient();
    client.connect.mockRejectedValue(new Error("ECONNREFUSED"));
    createClient.mockReturnValue(client);
    const getRedis = await loadGetRedis();

    expect(() => getRedis()).not.toThrow();
  });

  it("logs an outage once until Redis is ready again", async () => {
    vi.stubEnv("REDIS_URL", "redis://localhost:6379");
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "log").mockImplementation(() => {});
    const client = fakeClient();
    createClient.mockReturnValue(client);
    const getRedis = await loadGetRedis();
    const refused = Object.assign(new AggregateError([]), {
      code: "ECONNREFUSED",
    });

    getRedis();

    client.emit("error", refused);
    client.emit("error", refused);
    expect(error).toHaveBeenCalledOnce();
    expect(error).toHaveBeenCalledWith("[redis] ECONNREFUSED, retrying");

    client.emit("ready");

    client.emit("error", new Error("Socket closed unexpectedly"));
    expect(error).toHaveBeenCalledTimes(2);
    expect(error).toHaveBeenLastCalledWith(
      "[redis] Socket closed unexpectedly, retrying",
    );
  });
});

describe("getReadyRedis", () => {
  it("returns null when REDIS_URL is not set", async () => {
    vi.stubEnv("REDIS_URL", "");
    const getReadyRedis = await loadGetReadyRedis();

    expect(getReadyRedis()).toBeNull();
  });

  it("returns null until the client is ready, then the client", async () => {
    vi.stubEnv("REDIS_URL", "redis://localhost:6379");
    const client = fakeClient();
    createClient.mockReturnValue(client);
    const getReadyRedis = await loadGetReadyRedis();

    expect(getReadyRedis()).toBeNull();

    client.isReady = true;

    expect(getReadyRedis()).toBe(client);
  });
});
