export interface PreparedImage {
  blob: Blob;
  width: number;
  height: number;
  contentType: string;
  ext: string;
}

export const MAX_IMAGE_EDGE = 1600;
export const MAX_GIF_BYTES = 8 * 1024 * 1024;
export const MAX_INPUT_BYTES = 40 * 1024 * 1024;

export function isHeic(file: File): boolean {
  const t = file.type.toLowerCase();
  return t === 'image/heic' || t === 'image/heif' || /\.(heic|heif)$/i.test(file.name);
}

/** Target size keeping the aspect ratio, never upscaling. */
export function fitWithin(width: number, height: number, max = MAX_IMAGE_EDGE): { width: number; height: number } {
  if (width <= 0 || height <= 0) throw new Error('Invalid image size');
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

async function decode(blob: Blob): Promise<{ source: CanvasImageSource; width: number; height: number; close: () => void }> {
  if ('createImageBitmap' in window) {
    try {
      const bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' } as ImageBitmapOptions);
      return { source: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() };
    } catch {
      // fall back to <img>, which some browsers decode more formats with (TIFF on Safari)
    }
  }
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => URL.revokeObjectURL(url) };
  } catch {
    URL.revokeObjectURL(url);
    throw new Error('This image format cannot be opened on this device');
  }
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/**
 * Accepts any image the device can read (JPEG, PNG, WebP, AVIF, HEIC, GIF, BMP, TIFF, SVG...)
 * and returns a compressed WebP or JPEG no larger than MAX_IMAGE_EDGE. Small GIFs stay animated.
 */
export async function prepareImage(file: File): Promise<PreparedImage> {
  if (file.size > MAX_INPUT_BYTES) throw new Error('This image is too large (max 40 MB)');
  let input: Blob = file;

  if (file.type === 'image/gif' && file.size <= MAX_GIF_BYTES) {
    const d = await decode(file);
    const out = { blob: file, width: d.width, height: d.height, contentType: 'image/gif', ext: 'gif' };
    d.close();
    return out;
  }

  let decoded: Awaited<ReturnType<typeof decode>>;
  try {
    decoded = await decode(input);
  } catch (err) {
    if (!isHeic(file)) throw err;
    const { default: heic2any } = await import('heic2any');
    const converted = await heic2any({ blob: file, toType: 'image/jpeg', quality: 0.9 });
    input = Array.isArray(converted) ? converted[0] : converted;
    decoded = await decode(input);
  }

  const size = fitWithin(decoded.width, decoded.height);
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    decoded.close();
    throw new Error('Could not process the image');
  }
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size.width, size.height);
  ctx.drawImage(decoded.source, 0, 0, size.width, size.height);
  decoded.close();

  const webp = await toBlob(canvas, 'image/webp', 0.82);
  if (webp && webp.type === 'image/webp') {
    return { blob: webp, ...size, contentType: 'image/webp', ext: 'webp' };
  }
  const jpeg = await toBlob(canvas, 'image/jpeg', 0.85);
  if (!jpeg) throw new Error('Could not process the image');
  return { blob: jpeg, ...size, contentType: 'image/jpeg', ext: 'jpg' };
}

/** Square avatar, 512 px, center crop. */
export async function prepareAvatar(file: File): Promise<PreparedImage> {
  const img = await prepareImage(file);
  const d = await decode(img.blob);
  const side = Math.min(d.width, d.height);
  const out = Math.min(512, side);
  const canvas = document.createElement('canvas');
  canvas.width = out;
  canvas.height = out;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    d.close();
    throw new Error('Could not process the image');
  }
  ctx.drawImage(d.source, (d.width - side) / 2, (d.height - side) / 2, side, side, 0, 0, out, out);
  d.close();
  const webp = await toBlob(canvas, 'image/webp', 0.85);
  if (webp && webp.type === 'image/webp') return { blob: webp, width: out, height: out, contentType: 'image/webp', ext: 'webp' };
  const jpeg = await toBlob(canvas, 'image/jpeg', 0.88);
  if (!jpeg) throw new Error('Could not process the image');
  return { blob: jpeg, width: out, height: out, contentType: 'image/jpeg', ext: 'jpg' };
}

export function randomName(ext: string): string {
  const rand = crypto.getRandomValues(new Uint32Array(2));
  return `${Date.now()}_${rand[0].toString(36)}${rand[1].toString(36)}.${ext}`;
}
