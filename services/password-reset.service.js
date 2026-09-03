// libs
import bcrypt from "bcryptjs";
// models
import PasswordReset from "../models/password-reset.model.js";
import RefreshToken from "../models/refresh-token.js";
import User from "../models/user.model.js";
// errors
import { BadRequest, Unauthenticated } from "../errors/index.js";
// utils
import { generateOtp, generateRefreshToken, hashToken } from "../utils/auth.js";
import { sendOtpEmail } from "../utils/mailer.js";
// others
import {
  OTP_MAX_ATTEMPTS,
  OTP_RESEND_COOLDOWN_MS,
  OTP_TTL_MS,
  RESET_TOKEN_TTL_MS,
} from "../constants/index.js";

const requestPasswordReset = async (email) => {
  if (!email) throw new BadRequest("Email is required");

  const user = await User.findOne({ email: email.toLowerCase().trim() });

  if (!user) return;

  const recent = await PasswordReset.findOne({
    userId: user._id,
    createdAt: { $gt: new Date(Date.now() - OTP_RESEND_COOLDOWN_MS) },
  });

  if (recent) return;

  await PasswordReset.updateMany(
    { userId: user._id, consumedAt: null },
    { consumedAt: new Date() },
  );

  const otp = generateOtp();

  const record = await PasswordReset.create({
    userId: user._id,
    otpHash: await bcrypt.hash(otp, 10),
    expiresAt: new Date(Date.now() + OTP_TTL_MS),
  });

  if (process.env.NODE_ENV !== "production") {
    console.log(`[dev] OTP cho ${user.email}: ${otp}`);
  }

  try {
    await sendOtpEmail(user.email, otp);
  } catch (error) {
    await PasswordReset.deleteOne({ _id: record._id });
    throw error;
  }
};

const verifyOtp = async (email, otp) => {
  if (!email || !otp) throw new BadRequest("Email and OTP are required");

  const user = await User.findOne({ email: email.toLowerCase().trim() });

  if (!user) throw new Unauthenticated("Invalid or expired OTP");

  const record = await PasswordReset.findOne({
    userId: user._id,
    consumedAt: null,
  }).sort({ createdAt: -1 });

  if (!record) throw new Unauthenticated("Invalid or expired OTP");

  if (record.expiresAt < new Date()) {
    throw new Unauthenticated("Invalid or expired OTP");
  }

  if (record.attempts >= OTP_MAX_ATTEMPTS) {
    record.consumedAt = new Date();
    await record.save();
    throw new Unauthenticated("Too many attempts, please request a new OTP");
  }

  const isMatch = await bcrypt.compare(otp, record.otpHash);

  if (!isMatch) {
    await PasswordReset.updateOne(
      { _id: record._id },
      { $inc: { attempts: 1 } },
    );
    throw new Unauthenticated("Invalid or expired OTP");
  }

  const { raw: resetToken, hash: resetTokenHash } = generateRefreshToken();

  record.verifiedAt = new Date();
  record.resetTokenHash = resetTokenHash;
  record.resetTokenExpiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS);
  await record.save();

  return resetToken;
};

const resetPassword = async (resetToken, newPassword) => {
  if (!resetToken || !newPassword) {
    throw new BadRequest("Reset token and new password are required");
  }

  const record = await PasswordReset.findOne({
    resetTokenHash: hashToken(resetToken),
    consumedAt: null,
  });

  if (!record) throw new Unauthenticated("Invalid or expired reset token");

  if (record.resetTokenExpiresAt < new Date()) {
    throw new Unauthenticated("Invalid or expired reset token");
  }

  const user = await User.findById(record.userId);

  if (!user) throw new Unauthenticated("Invalid or expired reset token");

  user.password = newPassword;
  await user.save();

  record.consumedAt = new Date();
  await record.save();

  await RefreshToken.updateMany(
    { userId: user._id, revokedAt: null },
    { revokedAt: new Date() },
  );
};

export { requestPasswordReset, verifyOtp, resetPassword };
