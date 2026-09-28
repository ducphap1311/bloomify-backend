// libs
import { Router } from "express";
// controllers
import {
  forgotPassword,
  refresh,
  resetPassword,
  signIn,
  signInWithGoogle,
  signOut,
  signUp,
  verifyResetOtp,
} from "../controllers/auth.controller.js";
// middlewares
import { createRateLimiter } from "../middlewares/rate-limit.js";

const authRouter = Router();
const resetLimiter = createRateLimiter({
  msg: "Too many reset requests, please try again in 15 minutes",
});
const googleLimiter = createRateLimiter({
  limit: 20,
  msg: "Too many sign-in attempts, please try again in 15 minutes",
});

authRouter.route("/sign-up").post(signUp);
authRouter.route("/sign-in").post(signIn);
authRouter.route("/google").post(googleLimiter, signInWithGoogle);
authRouter.route("/refresh").post(refresh);
authRouter.route("/sign-out").post(signOut);
authRouter.route("/forgot-password").post(resetLimiter, forgotPassword);
authRouter.route("/verify-reset-otp").post(resetLimiter, verifyResetOtp);
authRouter.route("/reset-password").post(resetPassword);

export default authRouter;
