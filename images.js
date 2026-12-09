import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const MAX_BASE64_CHARS = 4 * Math.ceil(MAX_IMAGE_BYTES / 3);
const MAX_SIDE = 1200;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const MIME = 'image/webp';
// Extra space for JSON and its associated catalog identifiers.
export const MAX_IMAGE_REQUEST = MAX_BASE64_CHARS + 4096;

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

const tag = (bytes, offset) => bytes.toString('latin1', offset, offset + 4);
const validSize = ([width, height]) => width > 0 && width <= MAX_SIDE && height > 0 && height <= MAX_SIDE;

// Accept only still images in the chunk layouts produced by canvas encoders.
// This checks the RIFF container and size headers; the browser decodes pixels.
function webpOkay(bytes) {
  if (bytes.length < 20 || bytes.length > MAX_IMAGE_BYTES || tag(bytes, 0) !== 'RIFF' ||
      tag(bytes, 8) !== 'WEBP' || bytes.readUInt32LE(4) !== bytes.length - 8) return false;
  let canvas, raster, alpha = false, wantsAlpha = false;
  let cursor = 12;
  while (cursor < bytes.length) {
    if (cursor + 8 > bytes.length || raster) return false;
    const type = tag(bytes, cursor), length = bytes.readUInt32LE(cursor + 4);
    const start = cursor + 8, end = start + length, after = end + (length % 2);
    if (after > bytes.length || (length % 2 && bytes[end] !== 0)) return false;
    if (type === 'VP8X') {
      if (cursor !== 12 || length !== 10 || (bytes[start] & ~0x10) ||
          bytes.readUIntLE(start + 1, 3) !== 0) return false;
      wantsAlpha = Boolean(bytes[start] & 0x10);
      canvas = [1 + bytes.readUIntLE(start + 4, 3), 1 + bytes.readUIntLE(start + 7, 3)];
      if (!validSize(canvas)) return false;
    } else if (type === 'ALPH') {
      if (!canvas || !wantsAlpha || alpha || length < 2) return false;
      alpha = true;
    } else if (type === 'VP8 ') {
      if (length <= 10 || (bytes[start] & 1) || bytes[start + 3] !== 0x9d ||
          bytes[start + 4] !== 1 || bytes[start + 5] !== 0x2a || wantsAlpha !== alpha) return false;
      raster = [bytes.readUInt16LE(start + 6) & 0x3fff, bytes.readUInt16LE(start + 8) & 0x3fff];
    } else if (type === 'VP8L') {
      if (alpha || length <= 5 || bytes[start] !== 0x2f) return false;
      const bits = bytes.readUInt32LE(start + 1);
      if (bits >>> 29 || (canvas && Boolean(bits & 0x10000000) !== wantsAlpha)) return false;
      raster = [1 + (bits & 0x3fff), 1 + ((bits >>> 14) & 0x3fff)];
    } else {
      return false;
    }
    cursor = after;
  }
  return Boolean(raster && validSize(raster) && (!canvas || raster.every((n, i) => n === canvas[i])));
}

export function createImageStore(directory) {
  const root = resolve(directory);
  const pathFor = id => typeof id === 'string' && id.length === 36 && UUID.test(id) ? resolve(root, id + '.webp') : null;
  return {
    write(base64) {
      if (typeof base64 !== 'string' || !base64) fail(400, 'Choose an image before uploading.');
      if (base64.length > MAX_BASE64_CHARS) fail(413, 'Images must be no larger than 2 MB.');
      const bytes = Buffer.from(base64, 'base64');
      if (bytes.length > MAX_IMAGE_BYTES) fail(413, 'Images must be no larger than 2 MB.');
      if (bytes.toString('base64') !== base64 || !webpOkay(bytes)) {
        fail(400, 'Use a valid still WebP image no larger than 1200 × 1200 pixels.');
      }
      mkdirSync(root, { recursive: true, mode: 0o700 });
      const id = randomUUID();
      writeFileSync(pathFor(id), bytes, { flag: 'wx', mode: 0o600 });
      return { id };
    },
    read(id) {
      const path = pathFor(id);
      if (!path) return null;
      try {
        const bytes = readFileSync(path);
        return webpOkay(bytes) ? { bytes, mime: MIME } : null;
      } catch (err) {
        if (err.code === 'ENOENT') return null;
        throw err;
      }
    },
    remove(id) {
      const path = pathFor(id);
      if (path) rmSync(path, { force: true });
    }
  };
}
