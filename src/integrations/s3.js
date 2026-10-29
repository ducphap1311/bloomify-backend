// libs
import {
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { createPresignedPost } from "@aws-sdk/s3-presigned-post";
// errors
import { Conflict, ServiceUnavailable } from "../errors/index.js";
// others
import { PRESIGNED_UPLOAD_TTL_SECONDS } from "../constants/index.js";

const S3_KEYS = ["AWS_REGION", "S3_BUCKET", "S3_PUBLIC_URL"];

let client;

const assertConfigured = () => {
  if (S3_KEYS.some((key) => !process.env[key])) {
    throw new ServiceUnavailable("File upload is not configured on the server");
  }
};

const getS3 = () => {
  if (client) return client;

  assertConfigured();

  client = new S3Client({ region: process.env.AWS_REGION });

  return client;
};

const getBucket = () => {
  assertConfigured();

  return process.env.S3_BUCKET;
};

export const getPublicUrl = (key) => {
  assertConfigured();

  return `${process.env.S3_PUBLIC_URL.replace(/\/$/, "")}/${key}`;
};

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
