import { readdir, readFile, stat } from 'node:fs/promises';
import { join, resolve, extname } from 'node:path';
const root = process.cwd();
async function walk(dir) {
  const result = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) result.push(...await walk(p));
    else result.push(p);
  }
  return result;
}
const code = (await Promise.all(['lib', 'components', 'app'].map(d => walk(join(root, d))))).flat();
const refs = new Set();
for (const f of code.filter(p => /\.(ts|tsx)$/.test(p))) {
  const source = await readFile(f, 'utf8');
  for (const match of source.matchAll(/['"`](\/(?:models|images|audio|textures|assets)\/[^'"`\s$]+)['"`]/g)) refs.add(match[1]);
}
const failures = [];
for (const ref of refs) {
  const file = resolve(root, 'public' + ref);
  try {
    const info = await stat(file);
    if (!info.isFile() || info.size === 0) throw Error('empty or not a file');
    if (extname(file) === '.glb') {
      const bytes = await readFile(file);
      if (bytes.length < 20 || bytes.toString('ascii', 0, 4) !== 'glTF' || bytes.readUInt32LE(4) !== 2 || bytes.readUInt32LE(8) !== bytes.length) throw Error('invalid GLB header or unresolved LFS pointer');
      const length = bytes.readUInt32LE(12);
      if (bytes.toString('ascii',16,20) !== 'JSON' || 20 + length > bytes.length) throw Error('invalid GLB JSON chunk');
      JSON.parse(bytes.toString('utf8',20,20+length));
    }
  } catch (e) { failures.push(ref + ': ' + e.message); }
}
console.log('Checked ' + refs.size + ' literal runtime asset references');
if (failures.length) { console.error(failures.join('\n')); process.exitCode = 1; }
