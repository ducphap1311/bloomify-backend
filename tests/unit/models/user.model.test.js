import { describe, expect, it } from "vitest";
import User, {
  isValidPassword,
  PASSWORD_RULE_MESSAGE,
} from "../../../src/models/user.model.js";
import { PLANS, USER_ROLES } from "../../../src/constants/index.js";

const VALID_USER = {
  username: "tester",
  email: "tester@example.com",
  password: "Passw0rd!",
};

const errorsOf = (data) =>
  new User(data).validate().then(
    () => ({}),
    (error) => error.errors,
  );

describe("isValidPassword", () => {
  it.each(["Passw0rd!", "Abcdef1@", "xY9#xY9#"])("accepts %s", (value) => {
    expect(isValidPassword(value)).toBe(true);
  });

  it.each([
    ["passw0rd!", "no uppercase letter"],
    ["PASSW0RD!", "no lowercase letter"],
    ["Password!", "no digit"],
    ["Passw0rd", "no special character"],
    ["Pa0!", "shorter than 8 characters"],
    ["", "empty string"],
  ])("rejects %s (%s)", (value) => {
    expect(isValidPassword(value)).toBe(false);
  });
});

describe("User schema", () => {
  it("passes validation and applies default plan and role", async () => {
    const user = new User(VALID_USER);

    await user.validate();

    expect(user.plan).toBe(PLANS.FREE);
    expect(user.role).toBe(USER_ROLES.USER);
  });

  it("trims and lowercases the email", () => {
    const user = new User({ ...VALID_USER, email: "  Tester@Example.COM " });

    expect(user.email).toBe("tester@example.com");
  });

  it("rejects a malformed email", async () => {
    const errors = await errorsOf({ ...VALID_USER, email: "not-an-email" });

    expect(errors.email.message).toBe("Email address is invalid");
  });

  it("requires a username", async () => {
    const errors = await errorsOf({ ...VALID_USER, username: undefined });

    expect(errors.username.message).toBe("User name is required");
  });

  it("limits the username to 50 characters", async () => {
    const errors = await errorsOf({ ...VALID_USER, username: "a".repeat(51) });

    expect(errors.username.message).toBe(
      "Username must be at most 50 characters",
    );
  });

  it("requires a password for regular accounts", async () => {
    const errors = await errorsOf({ ...VALID_USER, password: undefined });

    expect(errors.password.message).toBe("Password is required");
  });

  it("does not require a password for Google accounts", async () => {
    const errors = await errorsOf({
      ...VALID_USER,
      password: undefined,
      googleId: "google-sub",
    });

    expect(errors.password).toBeUndefined();
  });

  it("rejects a weak password with the password rule message", async () => {
    const errors = await errorsOf({ ...VALID_USER, password: "weakpass" });

    expect(errors.password.message).toBe(PASSWORD_RULE_MESSAGE);
  });

  it("rejects plan and role values outside the allowed enums", async () => {
    const errors = await errorsOf({
      ...VALID_USER,
      plan: "gold",
      role: "root",
    });

    expect(errors.plan).toBeDefined();
    expect(errors.role).toBeDefined();
  });
});
