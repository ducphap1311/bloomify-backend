// libs
import { Router } from "express";
// controllers
import { refresh, signIn, signUp } from "../controllers/user.controller.js";

const userRouter = Router();

userRouter.route("/sign-up").post(signUp);
userRouter.route("/sign-in").post(signIn);
userRouter.route("/refresh").post(refresh);

export default userRouter;
