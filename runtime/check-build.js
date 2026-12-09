// Usage: node xray/runtime/check-build.js <build dir>. Exits 1 if any X-ray string reached the production build.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const NEEDLES = ['data-xray', '__xray'];
const TEXT = /\.(m?js|css|html)$/;

export function findLeaks(dir) {
  const leaks = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true, recursive: true })) {
    if (!entry.isFile() || !TEXT.test(entry.name)) continue;
    const file = path.join(entry.parentPath, entry.name);
    const text = fs.readFileSync(file, 'utf8');
    for (const needle of NEEDLES) if (text.includes(needle)) leaks.push(`${path.relative(dir, file)}: ${needle}`);
  }
  return leaks;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = process.argv[2];
  if (!dir || !fs.existsSync(dir)) {
    console.error('usage: node check-build.js <build dir>');
    process.exit(1);
  }
  const leaks = findLeaks(dir);
  for (const l of leaks) console.error(`X-ray leaked into the build: ${l}`);
  process.exit(leaks.length ? 1 : 0);
}
