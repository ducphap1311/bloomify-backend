// libs
import { Router } from "express";
// controllers
import {
  refresh,
  signIn,
  signOut,
  signUp,
} from "../controllers/auth.controller.js";

const authRouter = Router();

authRouter.route("/sign-up").post(signUp);
authRouter.route("/sign-in").post(signIn);
authRouter.route("/refresh").post(refresh);
authRouter.route("/sign-out").post(signOut);

export default authRouter;
