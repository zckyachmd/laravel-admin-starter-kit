import { csrfHeaders } from '@/lib/api/csrf';
import { ApiHttpError } from '@/lib/api/errors';

const avatarPath = '/api/v1/account/avatar';

export async function fetchAvatar(accountId: number, signal: AbortSignal) {
  const response = await fetch(avatarPath, {
    signal, credentials: 'same-origin', cache: 'no-store',
    headers: { Accept: 'image/png', 'X-Expected-Account': String(accountId) },
  });
  if (response.status === 404) return;
  if (!response.ok || response.headers.get('Content-Type')?.split(';')[0] !== 'image/png') throw new ApiHttpError(response.status);
  return await response.blob();
}

export async function writeAvatar(accountId: number, avatar?: Blob, signal?: AbortSignal) {
  const headers = { Accept: 'application/json', 'X-Expected-Account': String(accountId), ...await csrfHeaders(signal) };
  const body = avatar ? new FormData() : undefined;
  if (avatar) body?.append('avatar', avatar, 'avatar.png');
  const response = await fetch(avatarPath, { method: avatar ? 'POST' : 'DELETE', headers, body, signal, credentials: 'same-origin' });
  if (response.status !== 204) throw new ApiHttpError(response.status);
}

export async function prepareAvatar(file: File): Promise<Blob> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 20 * 1024 * 1024) throw new Error('Invalid avatar');
  const bitmap = await createImageBitmap(file);
  try {
    const source = Math.min(bitmap.width, bitmap.height);
    if (!source || bitmap.width * bitmap.height > 50_000_000) throw new Error('Invalid avatar dimensions');
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas unavailable');
    context.drawImage(bitmap, (bitmap.width - source) / 2, (bitmap.height - source) / 2, source, source, 0, 0, 256, 256);
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => {
      if (blob && blob.size <= 768 * 1024) resolve(blob);
      else reject(new Error('Avatar encoding failed'));
    }, 'image/png'));
  } finally {
    bitmap.close();
  }
}
