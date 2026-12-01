import { describe, expect, it } from "vitest";
import {
  changePasswordBody,
  updateProfileBody,
} from "../../../src/validations/user.validation.js";

const messageOf = (schema, data) =>
  schema.safeParse(data).error?.issues[0]?.message;

describe("changePasswordBody", () => {
  it.each([
    ["currentPassword is missing", { newPassword: "Passw0rd!" }],
    ["newPassword is empty", { currentPassword: "Passw0rd!", newPassword: "" }],
  ])("reports an error when %s", (_case, data) => {
    expect(messageOf(changePasswordBody, data)).toBe(
      "Current password and new password are required",
    );
  });
});

describe("updateProfileBody", () => {
  it("reports an error when the username is empty", () => {
    expect(messageOf(updateProfileBody, { username: "" })).toBe(
      "Username is required",
    );
  });
});
