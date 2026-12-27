import * as zlib from 'node:zlib';
import { nativeImage, NativeImage } from 'electron';

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makePngChunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([length, typeBuf, data, crcBuf]);
}

/**
 * RGBA 픽셀 배열로부터 표준 PNG 바이너리 생성 (외부 의존성 없음)
 */
export function encodeRgbaToPng(width: number, height: number, rgba: Uint8Array): Buffer {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type: RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter type: None
    const srcOffset = y * stride;
    const dstOffset = y * (stride + 1) + 1;
    raw.set(rgba.subarray(srcOffset, srcOffset + stride), dstOffset);
  }

  const compressed = zlib.deflateSync(raw);
  return Buffer.concat([
    signature,
    makePngChunk('IHDR', ihdr),
    makePngChunk('IDAT', compressed),
    makePngChunk('IEND', Buffer.alloc(0)),
  ]);
}

/**
 * 헥스테크 골드 & 시안 다이아몬드 32x32 PNG 아이콘 버퍼 생성
 */
export function buildHextechIconPng(size = 32): Buffer {
  const rgba = new Uint8Array(size * size * 4);
  const half = (size - 1) / 2;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = Math.abs(x - half) / half;
      const dy = Math.abs(y - half) / half;
      const manhattan = dx + dy;
      const radial = Math.hypot(dx, dy);

      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;

      // 외곽 헥스테크 다이아몬드 배지
      if (manhattan <= 0.98) {
        if (manhattan >= 0.82) {
          // TFT 골드 테두리 (#C8AA6E ~ #F0E6D2)
          r = 212;
          g = 178;
          b = 114;
          a = 255;
        } else if (manhattan >= 0.56 && manhattan <= 0.67) {
          // 시안 헥스테크 링 (#0AC8B9)
          r = 10;
          g = 200;
          b = 185;
          a = 255;
        } else if (radial <= 0.24) {
          // 중앙 밝은 골드 코어 (#F0E6D2)
          r = 240;
          g = 230;
          b = 210;
          a = 255;
        } else {
          // 딥 네이비 배경 (#0B162C)
          r = 11;
          g = 22;
          b = 44;
          a = 255;
        }
      }

      const idx = (y * size + x) * 4;
      rgba[idx] = r;
      rgba[idx + 1] = g;
      rgba[idx + 2] = b;
      rgba[idx + 3] = a;
    }
  }

  return encodeRgbaToPng(size, size, rgba);
}

/**
 * Windows 트레이 및 작업 표시줄용 네이티브 PNG 아이콘 생성
 */
export function createTrayIcon(): NativeImage {
  const pngBuffer = buildHextechIconPng(32);
  return nativeImage.createFromBuffer(pngBuffer);
}
