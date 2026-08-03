// libs
import { StatusCodes } from "http-status-codes";
// models
import { User } from "../models/User.js";
// errors
import { BadRequest, Unauthenticated } from "../errors/index.js";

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

  const user = await User.findOne({ email: email });

  if (!user) {
    throw new Unauthenticated("Invalid credentials");
  }
  const isPasswordCorrect = await user.comparePassword(password);

  if (!isPasswordCorrect) {
    throw new Unauthenticated("Password is incorrect");
  }

  const token = user.createJWT();

  res.status(StatusCodes.ACCEPTED).json({ email: user.email, token });
};
