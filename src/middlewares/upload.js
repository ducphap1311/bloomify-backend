// libs
import multer from "multer";
// errors
import { BadRequest } from "../errors/index.js";
// others
import { AVATAR_MAX_BYTES } from "../constants/index.js";

export const uploadAvatarFile = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: AVATAR_MAX_BYTES, files: 1 },
  fileFilter: (req, file, cb) => {
    if (!file.mimetype.startsWith("image/")) {
      return cb(new BadRequest("File must be an image"));
    }

    cb(null, true);
  },
}).single("avatar");
