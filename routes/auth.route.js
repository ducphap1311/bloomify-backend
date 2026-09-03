// libs
import { Router } from "express";
import rateLimit from "express-rate-limit";
// controllers
import {
  forgotPassword,
  refresh,
  resetPassword,
  signIn,
  signOut,
  signUp,
  verifyResetOtp,
} from "../controllers/auth.controller.js";

const authRouter = Router();
const resetLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
});

authRouter.route("/sign-up").post(signUp);
authRouter.route("/sign-in").post(signIn);
authRouter.route("/refresh").post(refresh);
authRouter.route("/sign-out").post(signOut);
authRouter.route("/forgot-password").post(resetLimiter, forgotPassword);
authRouter.route("/verify-reset-otp").post(resetLimiter, verifyResetOtp);
authRouter.route("/reset-password").post(resetPassword);

export default authRouter;
