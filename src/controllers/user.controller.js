// libs
import { StatusCodes } from "http-status-codes";
// services
import * as userService from "../services/user.service.js";
// others
import { REFRESH_COOKIE } from "../constants/index.js";

export const getMe = async (req, res) => {
  const user = await userService.getMe(req.user.sub);

  res.status(StatusCodes.OK).json({ user });
};

export const updateProfile = async (req, res) => {
  const { username } = req.body;

  const { user, accessToken } = await userService.updateProfile(req.user.sub, {
    username,
  });

  res.status(StatusCodes.OK).json({ user, accessToken });
};

export const updateAvatar = async (req, res) => {
  const user = await userService.updateAvatar(req.user.sub, req.file);

  res.status(StatusCodes.OK).json({ user });
};

export const createAvatarUploadUrl = async (req, res) => {
  const upload = await userService.createAvatarUpload(
    req.user.sub,
    req.body?.contentType,
  );

  res.status(StatusCodes.OK).json(upload);
};

export const confirmAvatar = async (req, res) => {
  const user = await userService.confirmAvatar(req.user.sub, req.body?.key);

  res.status(StatusCodes.OK).json({ user });
};

export const setPassword = async (req, res) => {
  await userService.setPassword(req.user.sub, req.body?.newPassword);

  res.sendStatus(StatusCodes.NO_CONTENT);
};

export const changePassword = async (req, res) => {
  const { currentPassword, newPassword } = req.body;

  await userService.changePassword(
    req.user.sub,
    { currentPassword, newPassword },
    req.cookies[REFRESH_COOKIE],
  );

  res.status(StatusCodes.OK).json({ msg: "Password has been changed" });
};
