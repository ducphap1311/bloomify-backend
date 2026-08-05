// libs
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";

const { Schema } = mongoose;

const validateEmail = (email) => {
  let emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
  return emailRegex.test(email);
};

const isValidPassword = (password) => {
  const passwordRegex =
    /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/;
  return passwordRegex.test(password);
};

const userSchema = new Schema({
  username: {
    type: String,
    required: [true, "User name is required"],
  },
  email: {
    type: String,
    required: [true, "Email is required"],
    trim: true,
    lowercase: true,
    unique: [true, "Email is unique"],
    validate: [validateEmail, "Email address is invalid"],
  },
  password: {
    type: String,
    trim: true,
    minLength: [8, "Password must be at least 8 characters"],
    validate: {
      validator: isValidPassword,
      message:
        "Password contains at least 8 characters, including 1 number, 1 uppercase, 1 lowercase,  1 special character",
    },
  },
});

userSchema.pre("save", async function () {
  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
});

userSchema.methods.comparePassword = async function (password) {
  const isPasswordCorrect = await bcrypt.compare(password, this.password);
  return isPasswordCorrect;
};

userSchema.methods.createJWT = function () {
  const token = jwt.sign(
    { sub: this._id, email: this.email },
    process.env.JWT_SECRET,
    {
      expiresIn: "30m",
    },
  );

  return token;
};

const User = mongoose.model("User", userSchema);

export default User;
