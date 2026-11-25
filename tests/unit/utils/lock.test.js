import { describe, expect, it, vi } from "vitest";
import {
  acquireLock,
  isLocked,
  releaseLock,
  waitForUnlock,
} from "../../../src/utils/lock.js";
import { getReadyRedis } from "../../../src/integrations/redis.js";

vi.mock("../../../src/integrations/redis.js", () => ({
  getReadyRedis: vi.fn(),
}));

const fakeRedis = (overrides) => ({
  set: vi.fn().mockResolvedValue("OK"),
  exists: vi.fn().mockResolvedValue(0),
  eval: vi.fn().mockResolvedValue(1),
  ...overrides,
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

describe("acquireLock", () => {
  it("returns null when Redis is unavailable", async () => {
    getReadyRedis.mockReturnValue(null);

    expect(await acquireLock("key", 10)).toBeNull();
  });

  it("sets the lock only if it is free, with an expiry, and returns the token", async () => {
    const redis = fakeRedis();
    getReadyRedis.mockReturnValue(redis);

    const token = await acquireLock("key", 10);

    expect(token).toMatch(UUID);
    expect(redis.set).toHaveBeenCalledWith("lock:key", token, {
      condition: "NX",
      expiration: { type: "EX", value: 10 },
    });
  });

  it("gives every caller its own token", async () => {
    getReadyRedis.mockReturnValue(fakeRedis());

    const first = await acquireLock("key", 10);
    const second = await acquireLock("key", 10);

    expect(first).not.toBe(second);
  });

  it("returns null when someone else holds the lock", async () => {
    getReadyRedis.mockReturnValue(
      fakeRedis({ set: vi.fn().mockResolvedValue(null) }),
    );

    expect(await acquireLock("key", 10)).toBeNull();
  });

  it("returns null and warns when Redis fails", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    getReadyRedis.mockReturnValue(
      fakeRedis({ set: vi.fn().mockRejectedValue(new Error("timeout")) }),
    );

    expect(await acquireLock("key", 10)).toBeNull();
    expect(warn).toHaveBeenCalledWith("[lock] acquire key failed: timeout");
  });
});

describe("isLocked", () => {
  it.each([
    [true, 1],
    [false, 0],
  ])("returns %s when EXISTS replies %i", async (expected, count) => {
    const redis = fakeRedis({ exists: vi.fn().mockResolvedValue(count) });
    getReadyRedis.mockReturnValue(redis);

    expect(await isLocked("key")).toBe(expected);
    expect(redis.exists).toHaveBeenCalledWith("lock:key");
  });

  it("returns false when Redis is unavailable", async () => {
    getReadyRedis.mockReturnValue(null);

    expect(await isLocked("key")).toBe(false);
  });

  it("returns false and warns when Redis fails", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    getReadyRedis.mockReturnValue(
      fakeRedis({ exists: vi.fn().mockRejectedValue(new Error("timeout")) }),
    );

    expect(await isLocked("key")).toBe(false);
    expect(warn).toHaveBeenCalledWith("[lock] check key failed: timeout");
  });
});

describe("waitForUnlock", () => {
  it("returns at once when the lock is free", async () => {
    const redis = fakeRedis();
    getReadyRedis.mockReturnValue(redis);

    await waitForUnlock("key", { timeoutMs: 1000, intervalMs: 10 });

    expect(redis.exists).toHaveBeenCalledOnce();
  });

  it("returns at once when Redis is unavailable", async () => {
    getReadyRedis.mockReturnValue(null);
    const started = Date.now();

    await waitForUnlock("key", { timeoutMs: 1000, intervalMs: 10 });

    expect(Date.now() - started).toBeLessThan(100);
  });

  it("polls until the lock is released", async () => {
    const exists = vi
      .fn()
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(0);
    getReadyRedis.mockReturnValue(fakeRedis({ exists }));

    await waitForUnlock("key", { timeoutMs: 1000, intervalMs: 5 });

    expect(exists).toHaveBeenCalledTimes(3);
  });

  it("gives up after the timeout while the lock is still held", async () => {
    const exists = vi.fn().mockResolvedValue(1);
    getReadyRedis.mockReturnValue(fakeRedis({ exists }));
    const started = Date.now();

    await waitForUnlock("key", { timeoutMs: 50, intervalMs: 10 });

    expect(Date.now() - started).toBeGreaterThanOrEqual(50);
    expect(exists.mock.calls.length).toBeGreaterThan(1);
  });
});

describe("releaseLock", () => {
  it("deletes the lock only when it still holds the caller's token", async () => {
    const redis = fakeRedis();
    getReadyRedis.mockReturnValue(redis);

    await releaseLock("key", "token-a");

    expect(redis.eval).toHaveBeenCalledWith(
      expect.stringMatching(/GET[\s\S]*== ARGV\[1\][\s\S]*DEL/),
      { keys: ["lock:key"], arguments: ["token-a"] },
    );
  });

  it("does nothing when Redis is unavailable", async () => {
    getReadyRedis.mockReturnValue(null);

    await expect(releaseLock("key", "token-a")).resolves.toBeUndefined();
  });

  it("warns instead of throwing when Redis fails", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    getReadyRedis.mockReturnValue(
      fakeRedis({ eval: vi.fn().mockRejectedValue(new Error("timeout")) }),
    );

    await expect(releaseLock("key", "token-a")).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledWith("[lock] release key failed: timeout");
  });
});
