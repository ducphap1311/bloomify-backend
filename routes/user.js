// libs
import { Router } from "express";
// controllers
import { signIn, signUp } from "../controllers/user.js";

const userRouter = Router();

userRouter.route("/sign-up").post(signUp);
userRouter.route("/sign-in").post(signIn);

export default userRouter;
