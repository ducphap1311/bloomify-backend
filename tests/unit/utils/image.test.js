import { describe, expect, it } from "vitest";
import {
  IMAGE_SIGNATURE_BYTES,
  isImageBuffer,
} from "../../../src/utils/image.js";

const withHeader = (bytes) => {
  const buffer = Buffer.alloc(IMAGE_SIGNATURE_BYTES);
  Buffer.from(bytes).copy(buffer);
  return buffer;
};

const riff = (format) => {
  const buffer = Buffer.alloc(IMAGE_SIGNATURE_BYTES);
  buffer.write("RIFF", 0, "ascii");
  buffer.write(format, 8, "ascii");
  return buffer;
};

describe("isImageBuffer", () => {
  it.each([
    ["PNG", [0x89, 0x50, 0x4e, 0x47]],
    ["JPEG", [0xff, 0xd8, 0xff]],
    ["GIF", [0x47, 0x49, 0x46, 0x38]],
  ])("detects %s by its magic bytes", (_name, bytes) => {
    expect(isImageBuffer(withHeader(bytes))).toBe(true);
  });

  it("detects WebP (RIFF....WEBP)", () => {
    expect(isImageBuffer(riff("WEBP"))).toBe(true);
  });

  it("rejects RIFF files that are not WebP", () => {
    expect(isImageBuffer(riff("WAVE"))).toBe(false);
  });

  it("rejects buffers shorter than the signature length even with a valid header", () => {
    expect(isImageBuffer(Buffer.from([0x89, 0x50, 0x4e, 0x47]))).toBe(false);
  });

  it.each([null, undefined])("returns false for %s", (value) => {
    expect(isImageBuffer(value)).toBe(false);
  });

  it("rejects text content disguised as an image", () => {
    expect(isImageBuffer(Buffer.from("<?php echo 'hi'; ?>"))).toBe(false);
  });
});
