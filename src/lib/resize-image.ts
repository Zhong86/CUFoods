// Browser-only: shrink a photo before upload so phones don't send multi-MB files.

/** File-picker filter: by type, and by extension for systems that don't map .jpeg to image/jpeg. */
export const IMAGE_ACCEPT = "image/*,.jpg,.jpeg,.png,.webp";

/** An image to upload. Some phones and file managers send .jpeg files with an empty type. */
export function isImageFile(file: File): boolean {
  return file.type.startsWith("image/") || /\.(jpe?g|png|webp)$/i.test(file.name);
}

export async function resizeImage(file: File, maxSide = 1200, quality = 0.82): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  const encode = (type: string) =>
    new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
  // Safari can't encode WebP and silently returns PNG, so fall back to JPEG there.
  const webp = await encode("image/webp");
  if (webp?.type === "image/webp") return webp;
  const jpeg = await encode("image/jpeg");
  if (!jpeg) throw new Error("Could not process image");
  return jpeg;
}
