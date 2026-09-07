// models
import User from "../models/user.model.js";
// services
import { createJWT } from "./auth.service.js";
// errors
import { BadRequest, NotFound } from "../errors/index.js";
// utils
import { isImageBuffer, uploadAvatar } from "../utils/upload.js";

const toProfile = (user) => ({
  _id: user._id,
  email: user.email,
  username: user.username,
  avatarUrl: user.avatarUrl,
  createdAt: user.createdAt ?? user._id.getTimestamp(),
});

const getMe = async (userId) => {
  const user = await User.findById(userId);

  if (!user) throw new NotFound("User not found");

  return toProfile(user);
};

const updateProfile = async (userId, { username }) => {
  if (typeof username !== "string" || !username.trim()) {
    throw new BadRequest("Username is required");
  }

  const user = await User.findById(userId);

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

  const user = await User.findById(userId);

  if (!user) throw new NotFound("User not found");

  user.avatarUrl = await uploadAvatar(file.buffer, userId);
  await user.save();

  return toProfile(user);
};

export { getMe, updateProfile, updateAvatar };
