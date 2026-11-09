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
import { validate } from "../middlewares/validate.js";
// others
import {
  forgotPasswordBody,
  googleSignInBody,
  resetPasswordBody,
  signInBody,
  signUpBody,
  verifyResetOtpBody,
} from "../validations/auth.validation.js";

const authRouter = Router();
const signUpLimiter = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  msg: "Too many sign-up attempts, please try again in 1 hour",
});
const signInLimiter = createRateLimiter({
  skipSuccessfulRequests: true,
  msg: "Too many failed sign-in attempts, please try again in 15 minutes",
});
const googleLimiter = createRateLimiter({
  limit: 20,
  skipSuccessfulRequests: true,
  msg: "Too many sign-in attempts, please try again in 15 minutes",
});
const forgotLimiter = createRateLimiter({
  msg: "Too many reset requests, please try again in 15 minutes",
});
const otpLimiter = createRateLimiter({
  msg: "Too many OTP attempts, please try again in 15 minutes",
});

authRouter
  .route("/sign-up")
  .post(signUpLimiter, validate({ body: signUpBody }), signUp);
authRouter
  .route("/sign-in")
  .post(signInLimiter, validate({ body: signInBody }), signIn);
authRouter
  .route("/google")
  .post(googleLimiter, validate({ body: googleSignInBody }), signInWithGoogle);
authRouter.route("/refresh").post(refresh);
authRouter.route("/sign-out").post(signOut);
authRouter
  .route("/forgot-password")
  .post(forgotLimiter, validate({ body: forgotPasswordBody }), forgotPassword);
authRouter
  .route("/verify-reset-otp")
  .post(otpLimiter, validate({ body: verifyResetOtpBody }), verifyResetOtp);
authRouter
  .route("/reset-password")
  .post(validate({ body: resetPasswordBody }), resetPassword);

export default authRouter;
