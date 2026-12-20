import type { Palette } from './App';

export const MAX_PHOTOS = 20;
export type Photo = { id: string; name: string; src: string; thumb: string; crop: { x: number; y: number; zoom: number }; cloudVersion?: number };
export type Album = { version: 1; app: 'noel'; createdAt: string; photos: Photo[]; settings: { palette: Palette; snow: boolean; rotating: boolean } };
const paletteIds = ['rose', 'ice', 'gold', 'sky', 'mint'];
let writeQueue: Promise<void> = Promise.resolve();

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('noel-photo-album-v1', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('albums');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error('无法打开本地相册，请检查浏览器存储权限。'));
    request.onblocked = () => reject(new Error('相册正在其他页面升级，请关闭其他页面后重试。'));
  });
}

export async function readAlbum(key = 'current'): Promise<Album | undefined> {
  const db = await openDatabase();
  try {
    const value = await new Promise<unknown>((resolve, reject) => {
      const request = db.transaction('albums').objectStore('albums').get(key);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    return value === undefined ? undefined : validateAlbum(value);
  } finally { db.close(); }
}

export function saveAlbum(album: Album, previous?: Album): Promise<void> {
  const operation = writeQueue.catch(() => {}).then(async () => {
    const db = await openDatabase();
    try {
      await new Promise<void>((resolve, reject) => {
        const transaction = db.transaction('albums', 'readwrite');
        if (previous) transaction.objectStore('albums').put(previous, 'before-restore');
        transaction.objectStore('albums').put(album, 'current');
        transaction.oncomplete = () => resolve();
        transaction.onabort = transaction.onerror = () => reject(new Error('本地保存失败，可能是存储空间不足。请先导出备份。'));
      });
    } finally { db.close(); }
  });
  writeQueue = operation;
  return operation;
}

export function validateAlbum(value: unknown): Album {
  if (!value || typeof value !== 'object') throw new Error('这不是有效的圣诞树备份文件。');
  const data = value as Partial<Album>;
  if (data.app !== 'noel' || data.version !== 1 || !Array.isArray(data.photos) || data.photos.length > MAX_PHOTOS) throw new Error(`备份格式不支持，或照片超过 ${MAX_PHOTOS} 张。`);
  if (!data.settings || !paletteIds.includes(data.settings.palette) || typeof data.settings.snow !== 'boolean' || typeof data.settings.rotating !== 'boolean') throw new Error('备份中的配色设置无效。');
  const ids = new Set<string>();
  const raster = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
  for (const photo of data.photos) {
    if (!photo || typeof photo.id !== 'string' || photo.id.length > 100 || ids.has(photo.id) || typeof photo.name !== 'string' || photo.name.length > 200) throw new Error('备份中的照片信息无效。');
    if (typeof photo.src !== 'string' || photo.src.length > 4_000_000 || !raster.test(photo.src) || typeof photo.thumb !== 'string' || photo.thumb.length > 500_000 || !raster.test(photo.thumb)) throw new Error('备份中的图片损坏或过大。');
    if (!photo.crop || !Number.isFinite(photo.crop.x) || photo.crop.x < 0 || photo.crop.x > 100 || !Number.isFinite(photo.crop.y) || photo.crop.y < 0 || photo.crop.y > 100 || !Number.isFinite(photo.crop.zoom) || photo.crop.zoom < 1 || photo.crop.zoom > 3) throw new Error('备份中的裁剪参数无效。');
    ids.add(photo.id);
  }
  return { version: 1, app: 'noel', createdAt: typeof data.createdAt === 'string' ? data.createdAt : new Date().toISOString(), photos: data.photos, settings: data.settings };
}

export async function decodeImage(src: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = src;
  await image.decode().catch(() => { throw new Error('图片无法读取，请选择 JPG、PNG、WebP 或 AVIF 图片。'); });
  return image;
}

export async function cropThumbnail(src: string, crop: Photo['crop']): Promise<string> {
  const image = await decodeImage(src);
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const side = Math.min(image.naturalWidth, image.naturalHeight) / crop.zoom;
  ctx.fillStyle = '#f7edf3'; ctx.fillRect(0, 0, 256, 256);
  ctx.drawImage(image, (image.naturalWidth - side) * crop.x / 100, (image.naturalHeight - side) * crop.y / 100, side, side, 0, 0, 256, 256);
  return canvas.toDataURL('image/jpeg', 0.88);
}

export async function importPhoto(file: File, id: string = crypto.randomUUID()): Promise<Photo> {
  if (!['image/jpeg', 'image/png', 'image/webp', 'image/avif'].includes(file.type)) throw new Error(`${file.name}：请选择 JPG、PNG、WebP 或 AVIF 图片。`);
  if (file.size > 20 * 1024 * 1024) throw new Error(`${file.name}：单张照片请小于 20 MB。`);
  const url = URL.createObjectURL(file);
  try {
    const image = await decodeImage(url);
    const ratio = Math.min(1, 1600 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas'); canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio)); canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
    const ctx = canvas.getContext('2d')!; ctx.fillStyle = '#fff8fa'; ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    const src = canvas.toDataURL('image/jpeg', 0.86);
    const crop = { x: 50, y: 50, zoom: 1 };
    return { id, name: file.name.slice(0, 200), src, thumb: await cropThumbnail(src, crop), crop };
  } finally { URL.revokeObjectURL(url); }
}

export function downloadAlbum(album: Album, prefix = 'noel-照片备份') {
  const url = URL.createObjectURL(new Blob([JSON.stringify(album)], { type: 'application/json' }));
  const link = document.createElement('a'); link.href = url; link.download = `${prefix}-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
