import { describe, expect, it, vi } from "vitest";
import { readCache, writeCache } from "../../../src/utils/cache.js";
import { getReadyRedis } from "../../../src/integrations/redis.js";

vi.mock("../../../src/integrations/redis.js", () => ({
  getReadyRedis: vi.fn(),
}));

const fakeRedis = (overrides) => ({
  get: vi.fn().mockResolvedValue(null),
  set: vi.fn().mockResolvedValue("OK"),
  ...overrides,
});

describe("readCache", () => {
  it("returns null when Redis is unavailable", async () => {
    getReadyRedis.mockReturnValue(null);

    expect(await readCache("key")).toBeNull();
  });

  it("returns null on a cache miss", async () => {
    getReadyRedis.mockReturnValue(fakeRedis());

    expect(await readCache("key")).toBeNull();
  });

  it("parses the cached JSON on a hit", async () => {
    const redis = fakeRedis({
      get: vi.fn().mockResolvedValue('[{"videoId":"v1"}]'),
    });
    getReadyRedis.mockReturnValue(redis);

    expect(await readCache("key")).toEqual([{ videoId: "v1" }]);
    expect(redis.get).toHaveBeenCalledWith("key");
  });

  it("returns null and warns when Redis fails", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    getReadyRedis.mockReturnValue(
      fakeRedis({ get: vi.fn().mockRejectedValue(new Error("timeout")) }),
    );

    expect(await readCache("key")).toBeNull();
    expect(warn).toHaveBeenCalledWith("[cache] read key failed: timeout");
  });
});

describe("writeCache", () => {
  it("stores the value as JSON with an expiry in seconds", async () => {
    const redis = fakeRedis();
    getReadyRedis.mockReturnValue(redis);

    await writeCache("key", [{ videoId: "v1" }], 60);

    expect(redis.set).toHaveBeenCalledWith("key", '[{"videoId":"v1"}]', {
      expiration: { type: "EX", value: 60 },
    });
  });

  it("does nothing when Redis is unavailable", async () => {
    getReadyRedis.mockReturnValue(null);

    await expect(writeCache("key", [], 60)).resolves.toBeUndefined();
  });

  it("warns instead of throwing when Redis fails", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    getReadyRedis.mockReturnValue(
      fakeRedis({ set: vi.fn().mockRejectedValue(new Error("timeout")) }),
    );

    await expect(writeCache("key", [], 60)).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledWith("[cache] write key failed: timeout");
  });
});
