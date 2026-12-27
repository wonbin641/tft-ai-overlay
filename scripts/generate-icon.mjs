import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const require = createRequire(import.meta.url);

const { buildHextechIconPng } = require('../dist/main/trayIcon.js');

/**
 * PNG 버퍼들을 표준 Windows 멀티 해상도 ICO 파일로 패킹
 */
function buildIcoFromPngs(entries) {
  const count = entries.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type: ICO
  header.writeUInt16LE(count, 4);

  const dirEntries = [];
  let offset = 6 + count * 16;

  for (const { size, png } of entries) {
    const entry = Buffer.alloc(16);
    entry[0] = size >= 256 ? 0 : size;
    entry[1] = size >= 256 ? 0 : size;
    entry[2] = 0; // color palette
    entry[3] = 0; // reserved
    entry.writeUInt16LE(1, 4); // planes
    entry.writeUInt16LE(32, 6); // bpp
    entry.writeUInt32LE(png.length, 8);
    entry.writeUInt32LE(offset, 12);
    dirEntries.push(entry);
    offset += png.length;
  }

  return Buffer.concat([header, ...dirEntries, ...entries.map((e) => e.png)]);
}

const buildDir = path.join(ROOT_DIR, 'build');
fs.mkdirSync(buildDir, { recursive: true });

const png32 = buildHextechIconPng(32);
const png64 = buildHextechIconPng(64);
const png256 = buildHextechIconPng(256);

const ico = buildIcoFromPngs([
  { size: 32, png: png32 },
  { size: 64, png: png64 },
  { size: 256, png: png256 },
]);

fs.writeFileSync(path.join(buildDir, 'icon.ico'), ico);
fs.writeFileSync(path.join(buildDir, 'icon.png'), png256);
console.log(`아이콘 생성 완료: ${path.join(buildDir, 'icon.ico')} (${ico.length} bytes)`);
