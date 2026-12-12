import { mkdir, readFile, writeFile, copyFile, stat } from 'node:fs/promises';
import { inflateRawSync } from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const app = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sources = path.resolve(app, '..', 'models', 'environments');
const dest = path.join(app, 'public', 'models', 'city', 'expansion');
await mkdir(dest, { recursive: true });

const original = path.join(sources, 'generated-nyc-city', 'source', 'Untitled.glb');
const runtime = path.join(app, 'public', 'models', 'city', 'nyc_original.glb');
const originalBytes = await readFile(original);
if (originalBytes.subarray(0, 4).toString() !== 'glTF') throw new Error('Original NYC source is not a GLB');
if (!originalBytes.equals(await readFile(runtime))) throw new Error('Runtime NYC GLB differs from supplied Untitled.glb');

const fbx = path.join(sources, 'city+models+byothers.fbx');
const fbxHead = (await readFile(fbx)).subarray(0, 23).toString();
if (!fbxHead.startsWith('Kaydara FBX Binary')) throw new Error('Invalid modular city FBX');
await copyFile(fbx, path.join(dest, 'district.fbx'));

// Read the standard ZIP central directory; extract only the largest OBJ to a fixed
// output filename. No shell utilities, archive path extraction, or new dependencies.
const archive = await readFile(path.join(sources, 'new-york-city-manhattan', 'source', 'ny_clean_up2.zip'));
let eocd = -1;
for (let i = archive.length - 22; i >= Math.max(0, archive.length - 65557); i--) {
  if (archive.readUInt32LE(i) === 0x06054b50 && i + 22 + archive.readUInt16LE(i + 20) === archive.length) { eocd = i; break; }
}
if (eocd < 0) throw new Error('Manhattan ZIP directory missing');
const entries = archive.readUInt16LE(eocd + 10);
let cursor = archive.readUInt32LE(eocd + 16);
const objects = [];
for (let i = 0; i < entries; i++) {
  if (archive.readUInt32LE(cursor) !== 0x02014b50) throw new Error('Malformed Manhattan ZIP directory');
  const method = archive.readUInt16LE(cursor + 10);
  const flags = archive.readUInt16LE(cursor + 8);
  const compressed = archive.readUInt32LE(cursor + 20);
  const size = archive.readUInt32LE(cursor + 24);
  const nameLength = archive.readUInt16LE(cursor + 28);
  const extraLength = archive.readUInt16LE(cursor + 30);
  const commentLength = archive.readUInt16LE(cursor + 32);
  const offset = archive.readUInt32LE(cursor + 42);
  const name = archive.toString('utf8', cursor + 46, cursor + 46 + nameLength);
  if (/\.obj$/i.test(name) && !name.includes('__MACOSX') && !(flags & 1)) objects.push({ name, method, compressed, size, offset });
  cursor += 46 + nameLength + extraLength + commentLength;
}
const obj = objects.sort((a,b) => b.size - a.size)[0];
if (!obj || obj.size < 1024 || obj.size > 180 * 1024 * 1024 || ![0,8].includes(obj.method)) throw new Error('Unsupported Manhattan OBJ archive');
if (archive.readUInt32LE(obj.offset) !== 0x04034b50) throw new Error('Invalid OBJ local header');
const start = obj.offset + 30 + archive.readUInt16LE(obj.offset + 26) + archive.readUInt16LE(obj.offset + 28);
const raw = archive.subarray(start, start + obj.compressed);
const decoded = obj.method === 8 ? inflateRawSync(raw, { maxOutputLength: obj.size }) : raw;
if (decoded.length !== obj.size || !/(^|\n)v\s/.test(decoded.toString('utf8', 0, Math.min(decoded.length, 100000)))) throw new Error('Invalid Manhattan OBJ geometry');
await writeFile(path.join(dest, 'skyline.obj'), decoded);
const texture = path.join(sources, 'new-york-city-manhattan', 'textures', 'tex.jpg');
const image = await readFile(texture);
if (image[0] !== 255 || image[1] !== 216) throw new Error('Manhattan atlas is not JPEG');
await copyFile(texture, path.join(dest, 'skyline.jpg'));
for (const file of ['district.fbx','skyline.obj','skyline.jpg']) console.log('[city expansion]', file, (await stat(path.join(dest,file))).size, 'bytes');
