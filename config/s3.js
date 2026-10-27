// libs
import { S3Client } from "@aws-sdk/client-s3";
// errors
import { ServiceUnavailable } from "../errors/index.js";

const S3_KEYS = ["AWS_REGION", "S3_BUCKET", "S3_PUBLIC_URL"];

let client;

const assertConfigured = () => {
  if (S3_KEYS.some((key) => !process.env[key])) {
    throw new ServiceUnavailable("File upload is not configured on the server");
  }
};

export const getS3 = () => {
  if (client) return client;

  assertConfigured();

  client = new S3Client({ region: process.env.AWS_REGION });

  return client;
};

export const getBucket = () => {
  assertConfigured();

  return process.env.S3_BUCKET;
};

export const getPublicUrl = (key) => {
  assertConfigured();

  return `${process.env.S3_PUBLIC_URL.replace(/\/$/, "")}/${key}`;
};
