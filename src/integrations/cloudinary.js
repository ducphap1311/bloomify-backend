// libs
import { v2 as cloudinary } from "cloudinary";
// errors
import { ServiceUnavailable } from "../errors/index.js";

const CLOUDINARY_KEYS = [
  "CLOUDINARY_CLOUD_NAME",
  "CLOUDINARY_API_KEY",
  "CLOUDINARY_API_SECRET",
];

let configured = false;

const ensureConfigured = () => {
  if (configured) return;

  if (CLOUDINARY_KEYS.some((key) => !process.env[key])) {
    throw new ServiceUnavailable(
      "Avatar upload is not configured on the server",
    );
  }

  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
  });

  configured = true;
};

export const uploadAvatar = (buffer, userId) =>
  new Promise((resolve, reject) => {
    ensureConfigured();

    const stream = cloudinary.uploader.upload_stream(
      {
        folder: "bloomify/avatars",
        public_id: String(userId),
        overwrite: true,
        invalidate: true,
        resource_type: "image",
        transformation: [
          { width: 256, height: 256, crop: "fill", gravity: "face" },
          { quality: "auto", fetch_format: "auto" },
        ],
      },
      (error, result) => (error ? reject(error) : resolve(result.secure_url)),
    );

    stream.end(buffer);
  });
