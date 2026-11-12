import bcrypt from "bcryptjs";
import { describe, expect, it, vi } from "vitest";
import {
  requestPasswordReset,
  resetPassword,
  verifyOtp,
} from "../../../src/services/password-reset.service.js";
import {
  issueRefreshToken,
  signInUser,
} from "../../../src/services/auth.service.js";
import PasswordReset from "../../../src/models/password-reset.model.js";
import RefreshToken from "../../../src/models/refresh-token.model.js";
import { sendOtpEmail } from "../../../src/integrations/mailer.js";
import { hashToken } from "../../../src/utils/token.js";
import {
  OTP_MAX_ATTEMPTS,
  OTP_TTL_MS,
  RESET_TOKEN_TTL_MS,
} from "../../../src/constants/index.js";
import { PASSWORD, backdate, createUser } from "../../helpers/factories.js";

vi.mock("../../../src/integrations/mailer.js", () => ({
  sendOtpEmail: vi.fn(),
  sendPaymentFailedEmail: vi.fn(),
}));

const NEW_PASSWORD = "N3w-Passw0rd!";

const OTP_ERROR = { statusCode: 401, message: "Invalid or expired OTP" };

const RESET_ERROR = {
  statusCode: 401,
  message: "Invalid or expired reset token",
};

const sentOtp = (call = 0) => sendOtpEmail.mock.calls[call][1];

const wrongOtpFor = (otp) => (otp === "000000" ? "111111" : "000000");

const latestRecord = (userId) =>
  PasswordReset.findOne({ userId }).sort({ createdAt: -1 }).lean();

const startReset = async () => {
  const user = await createUser();
  await requestPasswordReset(user.email);

  return { user, otp: sentOtp() };
};

describe("requestPasswordReset", () => {
  it("requires an email", async () => {
    await expect(requestPasswordReset("")).rejects.toMatchObject({
      statusCode: 400,
      message: "Email is required",
    });
  });

  it("does nothing for an unknown email", async () => {
    await expect(
      requestPasswordReset("nobody@test.com"),
    ).resolves.toBeUndefined();

    expect(sendOtpEmail).not.toHaveBeenCalled();
    expect(await PasswordReset.countDocuments()).toBe(0);
  });

  it("emails a 6-digit OTP and stores only its hash", async () => {
    const user = await createUser();
    const before = Date.now();

    await requestPasswordReset(`  ${user.email.toUpperCase()} `);

    const otp = sentOtp();
    const record = await latestRecord(user._id);

    expect(sendOtpEmail).toHaveBeenCalledWith(user.email, otp);
    expect(otp).toMatch(/^\d{6}$/);
    expect(record.otpHash).not.toBe(otp);
    expect(await bcrypt.compare(otp, record.otpHash)).toBe(true);
    expect(record.expiresAt.getTime()).toBeGreaterThanOrEqual(
      before + OTP_TTL_MS,
    );
    expect(record.expiresAt.getTime()).toBeLessThan(before + OTP_TTL_MS + 5000);
  });

  it("does not send a second email within the cooldown", async () => {
    const user = await createUser();

    await requestPasswordReset(user.email);
    await requestPasswordReset(user.email);

    expect(sendOtpEmail).toHaveBeenCalledTimes(1);
    expect(await PasswordReset.countDocuments({ userId: user._id })).toBe(1);
  });

  it("consumes the previous OTP when a new one is requested", async () => {
    const user = await createUser();
    await requestPasswordReset(user.email);
    const first = await latestRecord(user._id);
    await backdate(PasswordReset, first._id, {
      createdAt: new Date(Date.now() - 2 * 60 * 1000),
    });

    await requestPasswordReset(user.email);

    expect(sendOtpEmail).toHaveBeenCalledTimes(2);
    expect(
      (await PasswordReset.findById(first._id).lean()).consumedAt,
    ).not.toBeNull();
    expect(
      await PasswordReset.countDocuments({
        userId: user._id,
        consumedAt: null,
      }),
    ).toBe(1);
  });

  it("removes the record and rethrows when the email cannot be sent", async () => {
    const user = await createUser();
    sendOtpEmail.mockRejectedValueOnce(new Error("SMTP down"));

    await expect(requestPasswordReset(user.email)).rejects.toThrow("SMTP down");
    expect(await PasswordReset.countDocuments()).toBe(0);
  });
});

describe("verifyOtp", () => {
  it.each([
    ["the email is missing", "", "123456"],
    ["the otp is missing", "a@test.com", ""],
  ])("requires both fields when %s", async (_case, email, otp) => {
    await expect(verifyOtp(email, otp)).rejects.toMatchObject({
      statusCode: 400,
      message: "Email and OTP are required",
    });
  });

  it("rejects an unknown email", async () => {
    await expect(verifyOtp("nobody@test.com", "123456")).rejects.toMatchObject(
      OTP_ERROR,
    );
  });

  it("rejects a user who never requested a reset", async () => {
    const user = await createUser();

    await expect(verifyOtp(user.email, "123456")).rejects.toMatchObject(
      OTP_ERROR,
    );
  });

  it("returns a reset token for the right OTP", async () => {
    const { user, otp } = await startReset();
    const before = Date.now();

    const resetToken = await verifyOtp(user.email.toUpperCase(), otp);

    const record = await latestRecord(user._id);

    expect(resetToken).toMatch(/^[0-9a-f]{80}$/);
    expect(record.verifiedAt).not.toBeNull();
    expect(record.resetTokenHash).toBe(hashToken(resetToken));
    expect(record.resetTokenExpiresAt.getTime()).toBeGreaterThanOrEqual(
      before + RESET_TOKEN_TTL_MS,
    );
  });

  it("counts a wrong OTP as a failed attempt", async () => {
    const { user, otp } = await startReset();

    await expect(verifyOtp(user.email, wrongOtpFor(otp))).rejects.toMatchObject(
      OTP_ERROR,
    );

    expect((await latestRecord(user._id)).attempts).toBe(1);
  });

  it("locks the OTP after too many wrong attempts", async () => {
    const { user, otp } = await startReset();

    for (let i = 0; i < OTP_MAX_ATTEMPTS; i += 1) {
      await expect(verifyOtp(user.email, wrongOtpFor(otp))).rejects.toThrow();
    }

    await expect(verifyOtp(user.email, otp)).rejects.toMatchObject({
      statusCode: 401,
      message: "Too many attempts, please request a new OTP",
    });
    expect((await latestRecord(user._id)).consumedAt).not.toBeNull();
    await expect(verifyOtp(user.email, otp)).rejects.toMatchObject(OTP_ERROR);
  });

  it("rejects an expired OTP", async () => {
    const { user, otp } = await startReset();
    await backdate(PasswordReset, (await latestRecord(user._id))._id, {
      expiresAt: new Date(Date.now() - 1000),
    });

    await expect(verifyOtp(user.email, otp)).rejects.toMatchObject(OTP_ERROR);
  });
});

describe("resetPassword", () => {
  const verifiedReset = async () => {
    const { user, otp } = await startReset();

    return { user, resetToken: await verifyOtp(user.email, otp) };
  };

  it.each([
    ["the token is missing", "", NEW_PASSWORD],
    ["the password is missing", "token", ""],
  ])("requires both fields when %s", async (_case, token, password) => {
    await expect(resetPassword(token, password)).rejects.toMatchObject({
      statusCode: 400,
      message: "Reset token and new password are required",
    });
  });

  it("replaces the old password with the new one", async () => {
    const { user, resetToken } = await verifiedReset();

    await resetPassword(resetToken, NEW_PASSWORD);

    await expect(
      signInUser({ email: user.email, password: NEW_PASSWORD }),
    ).resolves.toHaveProperty("accessToken");
    await expect(
      signInUser({ email: user.email, password: PASSWORD }),
    ).rejects.toMatchObject({ statusCode: 401 });
    expect((await latestRecord(user._id)).consumedAt).not.toBeNull();
  });

  it("revokes all refresh tokens issued before the reset", async () => {
    const { user, resetToken } = await verifiedReset();
    await issueRefreshToken(user._id);
    await issueRefreshToken(user._id);

    await resetPassword(resetToken, NEW_PASSWORD);

    expect(
      await RefreshToken.countDocuments({ userId: user._id, revokedAt: null }),
    ).toBe(0);
  });

  it("does not accept the same reset token twice", async () => {
    const { resetToken } = await verifiedReset();
    await resetPassword(resetToken, NEW_PASSWORD);

    await expect(
      resetPassword(resetToken, "An0ther-pass!"),
    ).rejects.toMatchObject(RESET_ERROR);
  });

  it("rejects an expired reset token", async () => {
    const { user, resetToken } = await verifiedReset();
    await backdate(PasswordReset, (await latestRecord(user._id))._id, {
      resetTokenExpiresAt: new Date(Date.now() - 1000),
    });

    await expect(resetPassword(resetToken, NEW_PASSWORD)).rejects.toMatchObject(
      RESET_ERROR,
    );
  });

  it("rejects an unknown reset token", async () => {
    await expect(resetPassword("unknown", NEW_PASSWORD)).rejects.toMatchObject(
      RESET_ERROR,
    );
  });

  it("keeps the reset token usable when the new password is too weak", async () => {
    const { resetToken } = await verifiedReset();

    await expect(resetPassword(resetToken, "weak")).rejects.toMatchObject({
      name: "ValidationError",
    });
    await expect(
      resetPassword(resetToken, NEW_PASSWORD),
    ).resolves.toBeUndefined();
  });
});
