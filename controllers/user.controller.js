// libs
import { StatusCodes } from "http-status-codes";
// services
import * as userService from "../services/user.service.js";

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
