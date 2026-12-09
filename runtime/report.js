// Usage: node xray/runtime/report.js [xray dir]
// Prints failed, unchecked and stale items per role, and writes <dir>/stale.json for the overlay.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { parseChecklist } from './checklist.js';

// A result is stale when a file that names its item id changed since the result's commit.
export function findStale(results, changedSince, fileHasId) {
  const stale = [];
  for (const [id, byPerson] of Object.entries(results)) {
    for (const [person, r] of Object.entries(byPerson)) {
      if (!r.commit) continue;
      const files = changedSince(r.commit); // null: the commit is gone (rebased away), so the result is stale
      if (files === null || files.some((f) => fileHasId(f, id))) stale.push(`${id}|${person}`);
    }
  }
  return stale;
}

export function summarize(items, results, roles, stale) {
  const out = {};
  for (const role of roles) {
    const row = (out[role] = { fail: [], unchecked: [], stale: [] });
    for (const { id } of items) {
      const mine = Object.entries(results[id] ?? {}).filter(([, r]) => r.role === role);
      if (mine.some(([, r]) => r.status === 'fail')) row.fail.push(id);
      else if (!mine.some(([, r]) => r.status === 'pass')) row.unchecked.push(id);
      if (mine.some(([person]) => stale.includes(`${id}|${person}`))) row.stale.push(id);
    }
  }
  return out;
}

const git = (cwd, args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();

async function main(dir) {
  dir = fs.realpathSync(dir); // git prints real paths (macOS /tmp is /private/tmp)
  const read = (name, fallback) => (fs.existsSync(path.join(dir, name)) ? fs.readFileSync(path.join(dir, name), 'utf8') : fallback);
  const { items, errors } = parseChecklist(read('checklist.md', ''));
  const results = JSON.parse(read('results.json', '{}'));
  const adapterFile = ['adapter.js', 'adapter.ts'].map((f) => path.join(dir, f)).find((f) => fs.existsSync(f));
  if (!adapterFile) throw new Error(`no adapter.js or adapter.ts in ${dir}`);
  const { roles } = await import(pathToFileURL(adapterFile).href);

  const top = git(dir, ['rev-parse', '--show-toplevel']);
  const diffs = new Map();
  const changedSince = (commit) => {
    if (!diffs.has(commit)) {
      let files = null;
      try {
        files = git(top, ['diff', '--name-only', commit]).split('\n').filter(Boolean).map((f) => path.join(top, f));
      } catch {}
      diffs.set(commit, files);
    }
    return diffs.get(commit);
  };
  const fileHasId = (file, id) => {
    // Results files name every id and change on every check; they never make a result stale.
    if (!fs.existsSync(file) || ['results.json', 'stale.json'].map((f) => path.join(dir, f)).includes(file)) return false;
    const text = fs.readFileSync(file, 'utf8');
    return [`'${id}'`, `"${id}"`, `[${id}]`].some((s) => text.includes(s));
  };
  const stale = findStale(results, changedSince, fileHasId);
  fs.writeFileSync(path.join(dir, 'stale.json'), `${JSON.stringify(stale, null, 2)}\n`);

  for (const e of errors) console.log(`checklist: ${e}`);
  const summary = summarize(items, results, roles, stale);
  for (const [role, row] of Object.entries(summary)) {
    console.log(`\n${role}: ${row.fail.length} failed, ${row.unchecked.length} unchecked, ${row.stale.length} stale`);
    for (const key of ['fail', 'stale', 'unchecked']) for (const id of row[key]) console.log(`  ${key.padEnd(9)} ${id}`);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(path.resolve(process.argv[2] ?? 'xray')).catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
