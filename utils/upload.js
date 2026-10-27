// libs
import { v2 as cloudinary } from "cloudinary";
import {
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
} from "@aws-sdk/client-s3";
import { createPresignedPost } from "@aws-sdk/s3-presigned-post";
// errors
import { Conflict, ServiceUnavailable } from "../errors/index.js";
// config
import { getBucket, getS3 } from "../config/s3.js";
// others
import { PRESIGNED_UPLOAD_TTL_SECONDS } from "../constants/index.js";

const CLOUDINARY_KEYS = [
  "CLOUDINARY_CLOUD_NAME",
  "CLOUDINARY_API_KEY",
  "CLOUDINARY_API_SECRET",
];

const missingKeys = CLOUDINARY_KEYS.filter((key) => !process.env[key]);

if (missingKeys.length) {
  console.warn(
    `[upload] Cloudinary not config, missing: ${missingKeys.join(", ")}. ` +
      `Endpoint POST /users/me/avatar return 503.`,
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

export const IMAGE_SIGNATURE_BYTES = 12;

export const isImageBuffer = (buffer) => {
  if (!buffer || buffer.length < IMAGE_SIGNATURE_BYTES) return false;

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

export const createUploadUrl = (key, contentType, maxBytes) =>
  createPresignedPost(getS3(), {
    Bucket: getBucket(),
    Key: key,
    Conditions: [
      ["content-length-range", 1, maxBytes],
      ["eq", "$Content-Type", contentType],
    ],
    Fields: { "Content-Type": contentType },
    Expires: PRESIGNED_UPLOAD_TTL_SECONDS,
  });

export const headFile = async (key) => {
  try {
    return await getS3().send(
      new HeadObjectCommand({ Bucket: getBucket(), Key: key }),
    );
  } catch (error) {
    if (error.$metadata?.httpStatusCode === 404) return null;

    throw error;
  }
};

const sendIfUnchanged = async (command) => {
  try {
    return await getS3().send(command);
  } catch (error) {
    if (error.$metadata?.httpStatusCode === 412) {
      throw new Conflict(
        "File was changed during processing, please upload again",
      );
    }

    throw error;
  }
};

export const readFirstBytes = async (key, length, etag) => {
  const { Body } = await sendIfUnchanged(
    new GetObjectCommand({
      Bucket: getBucket(),
      Key: key,
      Range: `bytes=0-${length - 1}`,
      IfMatch: etag,
    }),
  );

  return Buffer.from(await Body.transformToByteArray());
};

export const deleteFile = (key) =>
  getS3().send(new DeleteObjectCommand({ Bucket: getBucket(), Key: key }));

export const promoteFile = async (fromKey, toKey, etag, metadata) => {
  const bucket = getBucket();

  await sendIfUnchanged(
    new CopyObjectCommand({
      Bucket: bucket,
      CopySource: `${bucket}/${fromKey}`,
      CopySourceIfMatch: etag,
      Key: toKey,
      MetadataDirective: "REPLACE",
      ...metadata,
    }),
  );

  await deleteFile(fromKey);
};
