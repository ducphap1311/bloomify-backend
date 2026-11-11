import { describe, expect, it } from "vitest";
import { checkoutSessionBody } from "../../../src/validations/billing.validation.js";

describe("checkoutSessionBody", () => {
  it.each(["monthly", "yearly"])("accepts the %s cycle", (cycle) => {
    expect(checkoutSessionBody.parse({ cycle })).toEqual({ cycle });
  });

  it.each(["weekly", "", undefined])("rejects the cycle %j", (cycle) => {
    expect(
      checkoutSessionBody.safeParse({ cycle }).error.issues[0].message,
    ).toBe("cycle must be either monthly or yearly");
  });
});
