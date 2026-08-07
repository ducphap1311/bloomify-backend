// libs
import { StatusCodes } from "http-status-codes";
// models
import User from "../models/user.model.js";
// errors
import { BadRequest, Unauthenticated } from "../errors/index.js";
// services
import {
  revokeRefreshToken,
  rotateRefreshToken,
  signInUser,
} from "../services/user.service.js";
// utils
import { clearRefreshCookie, setRefreshCookie } from "../utils/cookie.js";
import { REFRESH_COOKIE } from "../constants/index.js";

export const signUp = async (req, res) => {
  const user = await User.create(req.body);

  res.status(StatusCodes.CREATED).json({
    user: {
      username: user.username,
      email: user.email,
    },
  });
};

export const signIn = async (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    throw new BadRequest("Please provide email and password");
  }

  const { accessToken, refreshRaw } = await signInUser({ email, password });

  setRefreshCookie(res, refreshRaw);
  res.status(StatusCodes.ACCEPTED).json({ email, accessToken });
};

export const refresh = async (req, res) => {
  const raw = req.cookies[REFRESH_COOKIE];

  if (!raw) return res.status(401).json({ msg: "No refresh token" });

  try {
    const { newRaw, accessToken } = await rotateRefreshToken(raw);

    setRefreshCookie(res, newRaw);
    return res.status(StatusCodes.CREATED).json({ accessToken });
  } catch (error) {
    clearRefreshCookie(res);
    console.log(error);
    throw new Unauthenticated("Invalid tokens");
  }
};

export const signOut = async (req, res) => {
  const raw = req.cookies[REFRESH_COOKIE];
  if (!raw) throw new Unauthenticated("No refresh token found!");

  await revokeRefreshToken(raw);
  clearRefreshCookie(res);
  return res.json({ msg: "Logged out" });
};
