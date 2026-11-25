import { describe, expect, it, vi } from "vitest";
import { readCache, writeCache } from "../../../src/utils/cache.js";
import { getRedis } from "../../../src/integrations/redis.js";

vi.mock("../../../src/integrations/redis.js", () => ({
  getRedis: vi.fn(),
}));

const fakeRedis = (overrides) => ({
  isReady: true,
  get: vi.fn().mockResolvedValue(null),
  set: vi.fn().mockResolvedValue("OK"),
  ...overrides,
});

describe("readCache", () => {
  it("returns null when Redis is not configured", async () => {
    getRedis.mockReturnValue(null);

    expect(await readCache("key")).toBeNull();
  });

  it("returns null without asking Redis when it is not ready", async () => {
    const redis = fakeRedis({ isReady: false });
    getRedis.mockReturnValue(redis);

    expect(await readCache("key")).toBeNull();
    expect(redis.get).not.toHaveBeenCalled();
  });

  it("returns null on a cache miss", async () => {
    getRedis.mockReturnValue(fakeRedis());

    expect(await readCache("key")).toBeNull();
  });

  it("parses the cached JSON on a hit", async () => {
    const redis = fakeRedis({
      get: vi.fn().mockResolvedValue('[{"videoId":"v1"}]'),
    });
    getRedis.mockReturnValue(redis);

    expect(await readCache("key")).toEqual([{ videoId: "v1" }]);
    expect(redis.get).toHaveBeenCalledWith("key");
  });

  it("returns null and warns when Redis fails", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    getRedis.mockReturnValue(
      fakeRedis({ get: vi.fn().mockRejectedValue(new Error("timeout")) }),
    );

    expect(await readCache("key")).toBeNull();
    expect(warn).toHaveBeenCalledWith("[cache] read key failed: timeout");
  });
});

describe("writeCache", () => {
  it("stores the value as JSON with an expiry in seconds", async () => {
    const redis = fakeRedis();
    getRedis.mockReturnValue(redis);

    await writeCache("key", [{ videoId: "v1" }], 60);

    expect(redis.set).toHaveBeenCalledWith("key", '[{"videoId":"v1"}]', {
      expiration: { type: "EX", value: 60 },
    });
  });

  it("does nothing when Redis is not ready", async () => {
    const redis = fakeRedis({ isReady: false });
    getRedis.mockReturnValue(redis);

    await writeCache("key", [], 60);

    expect(redis.set).not.toHaveBeenCalled();
  });

  it("warns instead of throwing when Redis fails", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    getRedis.mockReturnValue(
      fakeRedis({ set: vi.fn().mockRejectedValue(new Error("timeout")) }),
    );

    await expect(writeCache("key", [], 60)).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledWith("[cache] write key failed: timeout");
  });
});
