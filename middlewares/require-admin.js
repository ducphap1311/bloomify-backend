// models
import User from "../models/user.model.js";
// errors
import { Forbidden } from "../errors/index.js";
// others
import { USER_ROLES } from "../constants/index.js";

export const requireAdmin = async (req, res, next) => {
  const user = await User.findById(req.user.sub).select("role").lean();

  if (user?.role !== USER_ROLES.ADMIN) throw new Forbidden("Admin only");

  next();
};
