// libs
import jwt from "jsonwebtoken";
// errors
import { Unauthenticated } from "../errors/index.js";

export const checkAuth = (req, res, next) => {
  const authHeader = req.headers["authorization"];
  const token = authHeader && authHeader.split(" ")[1];

  if (!token) {
    throw new Unauthenticated("Invalid credentials");
  }

  jwt.verify(token, process.env.JWT_SECRET, function (err, decoded) {
    if (err) {
      throw new Unauthenticated("Invalid credentials");
    }

    req.user = decoded;
    next();
  });
};
