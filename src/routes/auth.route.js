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
// validations
import {
  forgotPasswordBody,
  googleSignInBody,
  resetPasswordBody,
  signInBody,
  signUpBody,
  verifyResetOtpBody,
} from "../validations/auth.validation.js";

const authRouter = Router();
const resetLimiter = createRateLimiter({
  msg: "Too many reset requests, please try again in 15 minutes",
});
const googleLimiter = createRateLimiter({
  limit: 20,
  msg: "Too many sign-in attempts, please try again in 15 minutes",
});

authRouter.route("/sign-up").post(validate({ body: signUpBody }), signUp);
authRouter.route("/sign-in").post(validate({ body: signInBody }), signIn);
authRouter
  .route("/google")
  .post(googleLimiter, validate({ body: googleSignInBody }), signInWithGoogle);
authRouter.route("/refresh").post(refresh);
authRouter.route("/sign-out").post(signOut);
authRouter
  .route("/forgot-password")
  .post(resetLimiter, validate({ body: forgotPasswordBody }), forgotPassword);
authRouter
  .route("/verify-reset-otp")
  .post(resetLimiter, validate({ body: verifyResetOtpBody }), verifyResetOtp);
authRouter
  .route("/reset-password")
  .post(validate({ body: resetPasswordBody }), resetPassword);

export default authRouter;
