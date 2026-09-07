// libs
import { v2 as cloudinary } from "cloudinary";
// errors
import { ServiceUnavailable } from "../errors/index.js";

const CLOUDINARY_KEYS = [
  "CLOUDINARY_CLOUD_NAME",
  "CLOUDINARY_API_KEY",
  "CLOUDINARY_API_SECRET",
];

const missingKeys = CLOUDINARY_KEYS.filter((key) => !process.env[key]);

if (missingKeys.length) {
  console.warn(
    `[upload] Cloudinary chua duoc cau hinh, thieu: ${missingKeys.join(", ")}. ` +
      `Endpoint POST /users/me/avatar se tra 503.`,
  );
} else {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
  });
}

const PNG = [0x89, 0x50, 0x4e, 0x47];
const JPEG = [0xff, 0xd8, 0xff];
const GIF = [0x47, 0x49, 0x46, 0x38];

export const isImageBuffer = (buffer) => {
  if (!buffer || buffer.length < 12) return false;

  const isWebp =
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP";

  return (
    isWebp ||
    [PNG, JPEG, GIF].some((signature) =>
      signature.every((byte, index) => buffer[index] === byte),
    )
  );
};

/**
 * public_id co dinh theo userId + overwrite -> moi user chiem dung 1 file,
 * khong bao gio co anh cu mo coi nen khong can luu publicId de xoa.
 * secure_url van doi moi lan upload nho doan version (/v1788749060/) -> cache-bust.
 */
export const uploadAvatar = (buffer, userId) =>
  new Promise((resolve, reject) => {
    if (missingKeys.length) {
      return reject(
        new ServiceUnavailable("Avatar upload is not configured on the server"),
      );
    }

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
