// models
import User, {
  isValidPassword,
  PASSWORD_RULE_MESSAGE,
} from "../models/user.model.js";
import RefreshToken from "../models/refresh-token.model.js";
// services
import { comparePassword, createJWT } from "./auth.service.js";
// errors
import {
  BadRequest,
  Conflict,
  NotFound,
  Unauthenticated,
} from "../errors/index.js";
// others
import { uploadAvatar } from "../integrations/cloudinary.js";
import { isImageBuffer } from "../utils/image.js";
import { hashToken } from "../utils/token.js";
import {
  INVALID_PASSWORD_CODE,
  PASSWORD_ALREADY_SET_CODE,
  PASSWORD_NOT_SET_CODE,
  PLANS,
  USER_ROLES,
} from "../constants/index.js";

const toProfile = (user) => ({
  _id: user._id,
  email: user.email,
  username: user.username,
  avatarUrl: user.avatarUrl,
  plan: user.plan ?? PLANS.FREE,
  role: user.role ?? USER_ROLES.USER,
  googleLinked: Boolean(user.googleId),
  hasPassword: Boolean(user.password),
  createdAt: user.createdAt ?? user._id.getTimestamp(),
});

const getMe = async (userId) => {
  const user = await User.findById(userId).select("+password");

  if (!user) throw new NotFound("User not found");

  return toProfile(user);
};

const getUserRole = async (userId) => {
  const user = await User.findById(userId).select("role").lean();

  return user ? (user.role ?? USER_ROLES.USER) : null;
};

const updateProfile = async (userId, { username }) => {
  if (typeof username !== "string" || !username.trim()) {
    throw new BadRequest("Username is required");
  }

  const user = await User.findById(userId).select("+password");

  if (!user) throw new NotFound("User not found");

  user.username = username;
  await user.save();

  return { user: toProfile(user), accessToken: createJWT(user) };
};

const updateAvatar = async (userId, file) => {
  if (!file) throw new BadRequest("avatar file is required");

  if (!isImageBuffer(file.buffer)) {
    throw new BadRequest("File must be a JPEG, PNG, GIF or WebP image");
  }

  const user = await User.findById(userId).select("+password");

  if (!user) throw new NotFound("User not found");

  user.avatarUrl = await uploadAvatar(file.buffer, userId);
  await user.save();

  return toProfile(user);
};

const changePassword = async (
  userId,
  { currentPassword, newPassword },
  keepRefreshRaw,
) => {
  if (!currentPassword || !newPassword) {
    throw new BadRequest("Current password and new password are required");
  }

  if (currentPassword === newPassword) {
    throw new BadRequest(
      "New password must be different from current password",
    );
  }

  const user = await User.findById(userId).select("+password");

  if (!user) throw new NotFound("User not found");

  if (!user.password) {
    throw new BadRequest(
      "This account has no password yet. Set one first",
      PASSWORD_NOT_SET_CODE,
    );
  }

  const isCurrentCorrect = await comparePassword(
    currentPassword,
    user.password,
  );

  if (!isCurrentCorrect) {
    throw new Unauthenticated("Current password is incorrect");
  }

  user.password = newPassword;
  await user.save();

  await RefreshToken.updateMany(
    {
      userId: user._id,
      revokedAt: null,
      ...(keepRefreshRaw && { tokenHash: { $ne: hashToken(keepRefreshRaw) } }),
    },
    { revokedAt: new Date() },
  );
};

const setPassword = async (userId, newPassword) => {
  if (typeof newPassword !== "string" || !isValidPassword(newPassword)) {
    throw new BadRequest(PASSWORD_RULE_MESSAGE, INVALID_PASSWORD_CODE);
  }

  const user = await User.findById(userId).select("+password");

  if (!user) throw new NotFound("User not found");

  if (user.password) {
    throw new Conflict(
      "This account already has a password",
      PASSWORD_ALREADY_SET_CODE,
    );
  }

  user.password = newPassword;
  await user.save();
};

export {
  getMe,
  getUserRole,
  updateProfile,
  updateAvatar,
  changePassword,
  setPassword,
};
