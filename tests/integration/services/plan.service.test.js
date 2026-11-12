import { describe, expect, it } from "vitest";
import {
  getLimits,
  planLimitError,
} from "../../../src/services/plan.service.js";
import User from "../../../src/models/user.model.js";
import { FREE_LIMITS, PLAN_LIMIT_CODE } from "../../../src/constants/index.js";
import { createUser } from "../../helpers/factories.js";

describe("getLimits", () => {
  it("returns the free limits for a free user", async () => {
    const user = await createUser();

    await expect(getLimits(user._id)).resolves.toEqual(FREE_LIMITS);
  });

  it("returns no limits for a premium user", async () => {
    const user = await createUser({ plan: "premium" });

    await expect(getLimits(user._id)).resolves.toBeNull();
  });

  it("treats a user without a plan field as free", async () => {
    const user = await createUser();
    await User.collection.updateOne(
      { _id: user._id },
      { $unset: { plan: "" } },
    );

    await expect(getLimits(user._id)).resolves.toEqual(FREE_LIMITS);
  });

  it("reports NotFound for an unknown user", async () => {
    await expect(getLimits(new User()._id)).rejects.toMatchObject({
      statusCode: 404,
      message: "User not found",
    });
  });
});

describe("planLimitError", () => {
  it("builds a Forbidden error with the plan limit code", () => {
    expect(planLimitError("Upgrade")).toMatchObject({
      statusCode: 403,
      code: PLAN_LIMIT_CODE,
      message: "Upgrade",
    });
  });
});
