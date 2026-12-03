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

/** Part of a photo to keep, as fractions (0 to 1) of its width and height. */
export interface Crop {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Visible part of a photo of ratio `imageRatio` inside a frame of ratio `frameRatio`, zoomed and centred on (cx, cy). */
export function cropFor(imageRatio: number, frameRatio: number, zoom: number, cx: number, cy: number): Crop {
  const z = Math.max(1, zoom);
  const w = Math.min(1, frameRatio / imageRatio) / z;
  const h = Math.min(1, imageRatio / frameRatio) / z;
  const x = Math.min(Math.max(cx - w / 2, 0), 1 - w);
  const y = Math.min(Math.max(cy - h / 2, 0), 1 - h);
  return { x, y, w, h };
}


/** Target size keeping the aspect ratio, never upscaling. */
export function fitWithin(width: number, height: number, max = MAX_IMAGE_EDGE): { width: number; height: number } {
  if (width <= 0 || height <= 0) throw new Error('Invalid image size');
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

export type SniffedType = 'heic' | 'tiff' | 'svg' | 'gif' | 'other';

/** Looks at the first bytes of a file, because phones often send HEIC or TIFF with an empty or wrong type. */
export function sniffBytes(head: Uint8Array, name = '', type = ''): SniffedType {
  const ascii = (from: number, to: number) => String.fromCharCode(...head.slice(from, to));
  if (head.length >= 12 && ascii(4, 8) === 'ftyp') {
    const brand = ascii(8, 12);
    if (['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'mif1', 'msf1'].includes(brand)) return 'heic';
  }
  if (head.length >= 4 && ((head[0] === 0x49 && head[1] === 0x49 && head[2] === 0x2a && head[3] === 0) || (head[0] === 0x4d && head[1] === 0x4d && head[2] === 0 && head[3] === 0x2a))) return 'tiff';
  if (head.length >= 6 && ascii(0, 6) === 'GIF89a') return 'gif';
  if (head.length >= 6 && ascii(0, 6) === 'GIF87a') return 'gif';
  const text = ascii(0, Math.min(head.length, 256)).trimStart().toLowerCase();
  if (text.startsWith('<svg') || (text.startsWith('<?xml') && text.includes('<svg'))) return 'svg';
  if (/\.(heic|heif)$/i.test(name) || /image\/hei[cf]/i.test(type)) return 'heic';
  if (/\.(tif|tiff|dng)$/i.test(name) || /image\/tiff/i.test(type)) return 'tiff';
  if (/\.svg$/i.test(name) || type === 'image/svg+xml') return 'svg';
  return 'other';
}

async function sniff(file: Blob & { name?: string }): Promise<SniffedType> {
  const head = new Uint8Array(await file.slice(0, 256).arrayBuffer());
  return sniffBytes(head, file.name ?? '', file.type);
}

interface Decoded {
  source: CanvasImageSource;
  width: number;
  height: number;
  close: () => void;
}

async function decodeWithImg(blob: Blob, fallbackSize = 0): Promise<Decoded> {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    const width = img.naturalWidth || fallbackSize;
    const height = img.naturalHeight || fallbackSize;
    if (!width || !height) throw new Error('empty');
    return { source: img, width, height, close: () => URL.revokeObjectURL(url) };
  } catch {
    URL.revokeObjectURL(url);
    throw new Error('unreadable');
  }
}

async function decodeBlob(blob: Blob): Promise<Decoded> {
  if ('createImageBitmap' in window) {
    try {
      const bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' } as ImageBitmapOptions);
      return { source: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() };
    } catch {
      // A very large camera photo can be too big for the phone's memory: decode it smaller.
      try {
        const bmp = await createImageBitmap(blob, { imageOrientation: 'from-image', resizeWidth: 2400, resizeQuality: 'high' } as ImageBitmapOptions);
        return { source: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() };
      } catch {
        // some browsers read more formats through <img> (TIFF on Safari, SVG everywhere)
      }
    }
  }
  return decodeWithImg(blob);
}

async function decodeHeic(file: Blob): Promise<Decoded> {
  try {
    return await decodeBlob(file); // Safari reads HEIC natively
  } catch {
    const { heicTo } = await import('heic-to');
    const bmp = await heicTo({ blob: file, type: 'bitmap' });
    return { source: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() };
  }
}

async function decodeTiff(file: Blob): Promise<Decoded> {
  try {
    return await decodeBlob(file);
  } catch {
    const UTIF = (await import('utif2')).default;
    const buf = await file.arrayBuffer();
    const ifds = UTIF.decode(buf);
    // pick the largest image (DNG files carry a small preview first)
    const page = ifds.reduce((best, f) => ((Number(f.width) || 0) * (Number(f.height) || 0) > (Number(best.width) || 0) * (Number(best.height) || 0) ? f : best), ifds[0]);
    UTIF.decodeImage(buf, page);
    const rgba = UTIF.toRGBA8(page);
    const width = Number(page.width);
    const height = Number(page.height);
    if (!width || !height) throw new Error('unreadable');
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('unreadable');
    const pixels = new Uint8ClampedArray(width * height * 4);
    pixels.set(rgba.subarray(0, width * height * 4));
    ctx.putImageData(new ImageData(pixels, width, height), 0, 0);
    return { source: canvas, width, height, close: () => undefined };
  }
}

const UNREADABLE = 'This photo format cannot be opened. Try a JPG, PNG, HEIC or screenshot.';

/**
 * Copies picked files into memory straight away. On Android, a file from the picker (Google Photos,
 * Drive, the gallery) can stop being readable a moment later, for example once the input is reset.
 */
export async function snapshotFiles(list: FileList | File[] | null | undefined): Promise<File[]> {
  const files = Array.from(list ?? []);
  return Promise.all(
    files.map(async (f) => {
      try {
        const buf = await f.arrayBuffer();
        return new File([buf], f.name || 'photo', { type: f.type, lastModified: f.lastModified });
      } catch {
        return f;
      }
    }),
  );
}

async function decode(file: Blob & { name?: string }): Promise<Decoded> {
  const kind = await sniff(file);
  try {
    if (kind === 'heic') return await decodeHeic(file);
    if (kind === 'tiff') return await decodeTiff(file);
    if (kind === 'svg') return await decodeWithImg(file.type ? file : new Blob([file], { type: 'image/svg+xml' }), 1200);
    return await decodeBlob(file);
  } catch (err) {
    console.warn('Photo could not be decoded', { name: file.name, type: file.type, size: file.size, kind, err });
    throw new Error(UNREADABLE);
  }
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

async function encode(canvas: HTMLCanvasElement, size: { width: number; height: number }): Promise<PreparedImage> {
  const webp = await toBlob(canvas, 'image/webp', 0.82);
  if (webp && webp.type === 'image/webp') return { blob: webp, ...size, contentType: 'image/webp', ext: 'webp' };
  const jpeg = await toBlob(canvas, 'image/jpeg', 0.85);
  if (!jpeg) throw new Error('Could not process the photo');
  return { blob: jpeg, ...size, contentType: 'image/jpeg', ext: 'jpg' };
}

/**
 * Accepts any photo the phone gives us (JPEG, PNG, WebP, AVIF, HEIC/HEIF, GIF, BMP, TIFF, DNG, SVG...)
 * and returns a compressed WebP or JPEG no larger than MAX_IMAGE_EDGE. Small GIFs stay animated.
 */
export async function prepareImage(file: File | Blob, crop?: Crop | null): Promise<PreparedImage> {
  if (file.size === 0) throw new Error('This photo is empty. Try another one.');
  if (file.size > MAX_INPUT_BYTES) throw new Error('This photo is too large (max 40 MB)');
  const kind = await sniff(file as File);
  const fullCrop = !crop || (crop.w >= 0.999 && crop.h >= 0.999);

  if (kind === 'gif' && file.size <= MAX_GIF_BYTES && fullCrop) {
    const d = await decode(file);
    const out = { blob: file, width: d.width, height: d.height, contentType: 'image/gif', ext: 'gif' };
    d.close();
    return out;
  }

  const decoded = await decode(file);
  const sx = fullCrop ? 0 : Math.round(crop.x * decoded.width);
  const sy = fullCrop ? 0 : Math.round(crop.y * decoded.height);
  const sw = fullCrop ? decoded.width : Math.max(1, Math.min(decoded.width - sx, Math.round(crop.w * decoded.width)));
  const sh = fullCrop ? decoded.height : Math.max(1, Math.min(decoded.height - sy, Math.round(crop.h * decoded.height)));
  const size = fitWithin(sw, sh);
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    decoded.close();
    throw new Error('Could not process the photo');
  }
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size.width, size.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(decoded.source, sx, sy, sw, sh, 0, 0, size.width, size.height);
  decoded.close();
  return encode(canvas, size);
}

/** A light preview any browser can show (HEIC and TIFF included), for the photo editor. */
export async function makePreview(file: File): Promise<{ url: string; width: number; height: number }> {
  if (file.size === 0) throw new Error('This photo is empty. Try another one.');
  if (file.size > MAX_INPUT_BYTES) throw new Error('This photo is too large (max 40 MB)');
  const d = await decode(file);
  const size = fitWithin(d.width, d.height, 1280);
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    d.close();
    throw new Error('Could not process the photo');
  }
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size.width, size.height);
  ctx.drawImage(d.source, 0, 0, size.width, size.height);
  const width = d.width;
  const height = d.height;
  d.close();
  const blob = await toBlob(canvas, 'image/jpeg', 0.8);
  if (!blob) throw new Error('Could not process the photo');
  return { url: URL.createObjectURL(blob), width, height };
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
  return encode(canvas, { width: out, height: out });
}

export function randomName(ext: string): string {
  const rand = crypto.getRandomValues(new Uint32Array(2));
  return `${Date.now()}_${rand[0].toString(36)}${rand[1].toString(36)}.${ext}`;
}

/** File picker filter: every image, plus formats some phones do not label as images. */
export const PHOTO_ACCEPT = 'image/*,.heic,.heif,.avif,.tif,.tiff,.dng,.bmp,.webp,.gif,.svg';
