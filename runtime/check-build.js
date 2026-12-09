// Usage: node xray/runtime/check-build.js <build dir>. Exits 1 if any X-ray string reached the production build.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const NEEDLES = ['data-xray', '__xray'];
// Source maps are left out: they quote the dev-only source by design.
const TEXT = /\.([mc]?js|css|html|json)$/;

export function findLeaks(dir) {
  const leaks = [];
  let scanned = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true, recursive: true })) {
    if (!entry.isFile() || !TEXT.test(entry.name)) continue;
    scanned++;
    const file = path.join(entry.parentPath, entry.name);
    const text = fs.readFileSync(file, 'utf8');
    for (const needle of NEEDLES) if (text.includes(needle)) leaks.push(`${path.relative(dir, file)}: ${needle}`);
  }
  // An empty or unbuilt folder would otherwise pass as clean.
  if (!scanned) throw new Error(`no .js, .css, .html or .json files in ${dir}: build first`);
  return leaks;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = process.argv[2];
  if (!dir || !fs.existsSync(dir)) {
    console.error('usage: node check-build.js <build dir>');
    process.exit(1);
  }
  let leaks;
  try {
    leaks = findLeaks(dir);
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
  for (const l of leaks) console.error(`X-ray leaked into the build: ${l}`);
  process.exit(leaks.length ? 1 : 0);
}
