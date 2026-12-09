// Dev-server only: GET /__xray/state, POST /__xray/results, DELETE /__xray/results (a new run). Nothing runs at build time.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { parseChecklist } from './checklist.js';

const STATUSES = new Set(['pass', 'fail', 'unchecked']);
const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const LOCAL_NAMES = new Set(['localhost', '127.0.0.1', '[::1]']);
const parse = (url) => { try { return new URL(url); } catch { return null; } };
const MAX_BODY = 1_000_000;

export function xrayPlugin({ dir = 'xray' } = {}) {
  return {
    name: 'x-ray',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__xray', handler(path.resolve(server.config.root, dir)));
    },
  };
}

const readJson = (file, fallback) => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : fallback);

function writeAtomic(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, text);
  fs.renameSync(tmp, file);
}

function gitSha(cwd) {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return null;
  }
}

export function validate(body, items) {
  if (!body || typeof body !== 'object') return 'body must be a JSON object';
  if (!items.some((i) => i.id === body.id)) return `unknown item id "${body.id}"`;
  if (!STATUSES.has(body.status)) return 'status must be pass, fail, or unchecked';
  if (!['string', 'number'].includes(typeof body.person) || String(body.person) === '') return 'person is required';
  if (typeof body.role !== 'string' || !/^[a-z0-9_]+$/.test(body.role)) return 'role must be a lowercase key';
  if (body.note != null && (typeof body.note !== 'string' || body.note.length > 2000)) return 'note must be text under 2000 characters';
  return null;
}

export const handler = (root) => (req, res) => {
  const send = (code, body) => {
    res.statusCode = code;
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify(body));
  };
  // The dev server may listen on a shared network (--host); results stay a local-machine feature.
  if (!LOOPBACK.has(req.socket.remoteAddress)) return send(403, { error: 'X-ray answers localhost only' });
  // DNS rebinding: a site whose name now points at 127.0.0.1 passes the address check, but not this one.
  if (!LOCAL_NAMES.has(parse(`http://${req.headers.host}`)?.hostname)) return send(403, { error: 'X-ray answers localhost only' });
  // Vite allows any origin by default; stop another site in the same browser from writing results.
  if (req.headers.origin && parse(req.headers.origin)?.host !== req.headers.host) return send(403, { error: 'cross-origin request' });

  const file = (name) => path.join(root, name);
  let items, errors, results, stale;
  try {
    const md = fs.existsSync(file('checklist.md')) ? fs.readFileSync(file('checklist.md'), 'utf8') : '';
    ({ items, errors } = parseChecklist(md));
    results = readJson(file('results.json'), {});
    stale = readJson(file('stale.json'), []);
  } catch (e) {
    // A broken results.json is reported, never overwritten.
    return send(500, { error: `cannot read ${root}: ${e.message}` });
  }

  if (req.method === 'GET' && req.url === '/state') return send(200, { items, errors, results, stale });
  if (req.method === 'DELETE' && req.url === '/results') {
    // A new run starts from nothing.
    try {
      writeAtomic(file('results.json'), '{}\n');
      writeAtomic(file('stale.json'), '[]\n');
    } catch (e) {
      return send(500, { error: `cannot clear results: ${e.message}` });
    }
    return send(200, {});
  }
  if (req.method !== 'POST' || req.url !== '/results') return send(404, { error: 'not found' });

  const chunks = [];
  let size = 0;
  req.on('data', (chunk) => {
    size += chunk.length;
    if (size > MAX_BODY) {
      send(413, { error: 'body too large' });
      req.destroy();
    } else chunks.push(chunk);
  });
  req.on('end', () => {
    if (res.writableEnded) return;
    let body;
    try {
      body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch {
      return send(400, { error: 'body must be JSON' });
    }
    const problem = validate(body, items);
    if (problem) return send(400, { error: problem });
    const entry = {
      role: body.role,
      status: body.status,
      note: body.note ?? '',
      checked_at: new Date().toISOString(),
      commit: gitSha(root),
    };
    try {
      // Read again now: another save may have landed while this body was arriving.
      results = readJson(file('results.json'), {});
      (results[body.id] ??= {})[String(body.person)] = entry;
      writeAtomic(file('results.json'), `${JSON.stringify(results, null, 2)}\n`);
    } catch (e) {
      return send(500, { error: `cannot write results: ${e.message}` });
    }
    send(200, entry);
  });
};
