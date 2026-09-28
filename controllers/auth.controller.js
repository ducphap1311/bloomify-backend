// libs
import { StatusCodes } from "http-status-codes";
// models
import User from "../models/user.model.js";
// errors
import { BadRequest, Unauthenticated } from "../errors/index.js";
// services
import * as authService from "../services/auth.service.js";
import * as passwordResetService from "../services/password-reset.service.js";
// utils
import { clearRefreshCookie, setRefreshCookie } from "../utils/auth.js";
// others
import { REFRESH_COOKIE } from "../constants/index.js";

export const signUp = async (req, res) => {
  const { username, email, password } = req.body;

  const user = await User.create({ username, email, password });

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
    throw new BadRequest("Email and password are required");
  }

  const { accessToken, refreshRaw } = await authService.signInUser({
    email,
    password,
  });

  setRefreshCookie(res, refreshRaw);
  res.status(StatusCodes.ACCEPTED).json({ email, accessToken });
};

export const signInWithGoogle = async (req, res) => {
  const { credential } = req.body ?? {};

  if (typeof credential !== "string" || !credential) {
    throw new BadRequest("credential is required");
  }

  const { user, accessToken, refreshRaw, linked } =
    await authService.signInWithGoogle(credential);

  setRefreshCookie(res, refreshRaw);
  res
    .status(StatusCodes.ACCEPTED)
    .json({ email: user.email, accessToken, linked });
};

export const refresh = async (req, res) => {
  const raw = req.cookies[REFRESH_COOKIE];

  if (!raw) throw new Unauthenticated("Invalid or expired session");

  try {
    const { newRaw, accessToken } = await authService.rotateRefreshToken(raw);

    setRefreshCookie(res, newRaw);
    return res.status(StatusCodes.CREATED).json({ accessToken });
  } catch {
    clearRefreshCookie(res);
    throw new Unauthenticated("Invalid or expired session");
  }
};

export const signOut = async (req, res) => {
  const raw = req.cookies[REFRESH_COOKIE];
  if (!raw) throw new Unauthenticated("Invalid or expired session");

  await authService.revokeRefreshToken(raw);

  clearRefreshCookie(res);
  return res.json({ msg: "Logged out" });
};

export const forgotPassword = async (req, res) => {
  const { email } = req.body;

  await passwordResetService.requestPasswordReset(email);

  res.status(StatusCodes.OK).json({
    msg: "If that email exists, an OTP has been sent",
  });
};

export const verifyResetOtp = async (req, res) => {
  const { email, otp } = req.body;

  const resetToken = await passwordResetService.verifyOtp(email, otp);

  res.status(StatusCodes.OK).json({ resetToken });
};

export const resetPassword = async (req, res) => {
  const { resetToken, password } = req.body;

  await passwordResetService.resetPassword(resetToken, password);

  res.status(StatusCodes.OK).json({ msg: "Password has been reset" });
};
