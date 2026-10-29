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
