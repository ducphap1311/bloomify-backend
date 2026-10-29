// services
import { getUserRole } from "../services/user.service.js";
// errors
import { Forbidden } from "../errors/index.js";
// others
import { USER_ROLES } from "../constants/index.js";

export const requireAdmin = async (req, res, next) => {
  const role = await getUserRole(req.user.sub);

  if (role !== USER_ROLES.ADMIN) throw new Forbidden("Admin only");

  next();
};
