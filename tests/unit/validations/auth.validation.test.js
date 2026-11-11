import { describe, expect, it } from "vitest";
import {
  forgotPasswordBody,
  googleSignInBody,
  resetPasswordBody,
  signInBody,
  signUpBody,
  verifyResetOtpBody,
} from "../../../src/validations/auth.validation.js";

const messageOf = (schema, data) =>
  schema.safeParse(data).error?.issues[0]?.message;

describe("signUpBody", () => {
  it("accepts all three fields as strings", () => {
    const data = { username: "tester", email: "a@b.com", password: "x" };

    expect(signUpBody.parse(data)).toEqual(data);
  });

  it.each([
    ["username", "User name is required"],
    ["email", "Email is required"],
    ["password", "Password is required"],
  ])("reports an error when %s is missing", (field, message) => {
    const data = { username: "tester", email: "a@b.com", password: "x" };
    delete data[field];

    expect(messageOf(signUpBody, data)).toBe(message);
  });
});

describe("signInBody", () => {
  it("trims and lowercases the email but keeps the password as is", () => {
    expect(
      signInBody.parse({ email: "  Foo@Bar.COM ", password: " p@ss " }),
    ).toEqual({ email: "foo@bar.com", password: " p@ss " });
  });

  it.each([
    ["the email is missing", { password: "x" }],
    ["the email is only whitespace", { email: "   ", password: "x" }],
    ["the password is empty", { email: "a@b.com", password: "" }],
  ])("reports the shared error when %s", (_case, data) => {
    expect(messageOf(signInBody, data)).toBe("Email and password are required");
  });
});

describe("googleSignInBody", () => {
  it("requires a credential", () => {
    expect(messageOf(googleSignInBody, { credential: "" })).toBe(
      "credential is required",
    );
  });
});

describe("forgotPasswordBody", () => {
  it("normalizes the email", () => {
    expect(forgotPasswordBody.parse({ email: " A@B.COM " })).toEqual({
      email: "a@b.com",
    });
  });

  it("reports an error when the email is missing", () => {
    expect(messageOf(forgotPasswordBody, {})).toBe("Email is required");
  });
});

describe("verifyResetOtpBody", () => {
  it("reports an error when the otp is missing", () => {
    expect(messageOf(verifyResetOtpBody, { email: "a@b.com" })).toBe(
      "Email and OTP are required",
    );
  });
});

describe("resetPasswordBody", () => {
  it("reports an error when the reset token is missing", () => {
    expect(messageOf(resetPasswordBody, { password: "Passw0rd!" })).toBe(
      "Reset token and new password are required",
    );
  });
});
