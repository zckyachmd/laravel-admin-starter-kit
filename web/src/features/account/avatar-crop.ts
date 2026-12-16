export type AvatarCrop = { zoom: number; x: number; y: number };

export const centeredCrop: AvatarCrop = { zoom: 1, x: 50, y: 50 };

export async function decodeAvatar(file: File): Promise<ImageBitmap> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) throw new Error('Invalid avatar');
  const bitmap = await createImageBitmap(file);
  if (!bitmap.width || !bitmap.height || bitmap.width * bitmap.height > 50_000_000) {
    bitmap.close();
    throw new Error('Invalid avatar dimensions');
  }
  return bitmap;
}

export function drawAvatar(canvas: HTMLCanvasElement, bitmap: ImageBitmap, crop: AvatarCrop) {
  canvas.width = 256;
  canvas.height = 256;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas unavailable');
  const side = Math.min(bitmap.width, bitmap.height) / crop.zoom;
  context.drawImage(bitmap, (bitmap.width - side) * crop.x / 100, (bitmap.height - side) * crop.y / 100, side, side, 0, 0, 256, 256);
}

export function encodeAvatar(bitmap: ImageBitmap, crop: AvatarCrop): Promise<Blob> {
  const canvas = document.createElement('canvas');
  drawAvatar(canvas, bitmap, crop);
  return new Promise((resolve, reject) => canvas.toBlob((blob) => {
    if (blob && blob.size <= 768 * 1024) resolve(blob);
    else reject(new Error('Avatar encoding failed'));
  }, 'image/png'));
}
