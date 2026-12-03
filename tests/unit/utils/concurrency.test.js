import { describe, expect, it } from "vitest";
import { mapWithLimit } from "../../../src/utils/concurrency.js";

const tick = () => new Promise((resolve) => setTimeout(resolve, 1));

describe("mapWithLimit", () => {
  it("returns the results in the order of the items", async () => {
    const results = await mapWithLimit([3, 1, 2], 2, async (item) => {
      for (let i = 0; i < item; i += 1) await tick();

      return item * 10;
    });

    expect(results).toEqual([30, 10, 20]);
  });

  it("never runs more than the limit at the same time", async () => {
    let running = 0;
    let peak = 0;

    await mapWithLimit([1, 2, 3, 4, 5, 6, 7], 3, async () => {
      running += 1;
      peak = Math.max(peak, running);
      await tick();
      running -= 1;
    });

    expect(peak).toBe(3);
  });

  it("returns an empty list for no items", async () => {
    expect(await mapWithLimit([], 5, async () => 1)).toEqual([]);
  });

  it("rejects when a mapper fails", async () => {
    await expect(
      mapWithLimit([1, 2], 2, async () => {
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
  });
});
