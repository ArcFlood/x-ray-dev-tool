import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { execFileSync, spawnSync } from 'node:child_process';
import { parseChecklist, routeMatches } from '../runtime/checklist.js';
import { gateOpen, expectVisible, rolesFor } from '../runtime/gate.js';
import { handler, validate } from '../runtime/vite-plugin.js';
import { findStale, summarize } from '../runtime/report.js';
import { findLeaks } from '../runtime/check-build.js';
import { markerOf } from '../runtime/index.js';

const MD = `# Checklist
## /requests
- [requests.new-button] gate: perm:coordinate_events. Opens New Request.
- [requests.approve] gate: perm:coordinate_events|role:lead. hide: client. Approve.
## /events/:id
- [events.notes] Visible to all signed-in people.
- [Bad Id] gate: nope.
- [events.notes] duplicate
`;

test('checklist parser reads routes, gates, exceptions, and reports errors', () => {
  const { items, errors } = parseChecklist(MD);
  assert.deepEqual(items[0], {
    id: 'requests.new-button', route: '/requests', gate: 'perm:coordinate_events', show: [], hide: [], text: 'gate: perm:coordinate_events. Opens New Request.',
  });
  assert.equal(items[1].gate, 'perm:coordinate_events|role:lead');
  assert.deepEqual(items[1].hide, ['client']);
  assert.equal(items[2].gate, null);
  assert.equal(items[2].route, '/events/:id');
  assert.equal(errors.length, 3);
  assert.match(errors[0], /line 7: id "Bad Id"/);
  assert.match(errors[1], /gate "nope"/);
  assert.match(errors[2], /duplicate id "events.notes"/);
});

test('route patterns', () => {
  assert.ok(routeMatches('/events/:id', '/events/42'));
  assert.ok(routeMatches('/events/:id', '/events/42/'));
  assert.ok(!routeMatches('/events/:id', '/events/42/edit'));
  assert.ok(routeMatches('*', '/anything'));
  assert.ok(!routeMatches('/requests', '/requests-old'));
});

test('gates and expectations', () => {
  const manager = { role: 'manager', perms: ['coordinate_events'] };
  const client = { role: 'client', perms: ['coordinate_events'] };
  assert.ok(gateOpen(null, client));
  assert.ok(gateOpen('perm:coordinate_events', manager));
  assert.ok(gateOpen('perm:x|role:client', client));
  assert.ok(!gateOpen('perm:x', manager));
  assert.ok(!gateOpen('typo:x', manager));
  const item = { gate: 'perm:coordinate_events', hide: ['client'], show: [] };
  assert.ok(expectVisible(item, manager));
  assert.ok(!expectVisible(item, client), 'hide: wins over the gate');
  assert.ok(expectVisible({ gate: 'perm:x', show: ['client'], hide: [] }, client));
  assert.deepEqual(rolesFor('perm:a|role:client', { leadership: ['a'], crew: [], client: [] }), ['leadership', 'client']);
});

test('results validation', () => {
  const items = [{ id: 'a.b' }];
  const ok = { id: 'a.b', person: 3, role: 'crew', status: 'pass', note: 'fine' };
  assert.equal(validate(ok, items), null);
  assert.equal(validate({ ...ok, note: 'auto: shows for lead + crew, should be hidden' }, items), null);
  assert.match(validate({ ...ok, status: 'needs' }, items), /status/); // needs-you rows are never saved
  assert.match(validate({ ...ok, id: 'x.y' }, items), /unknown item/);
  assert.match(validate({ ...ok, status: 'maybe' }, items), /status/);
  assert.match(validate({ ...ok, person: '' }, items), /person/);
  assert.match(validate({ ...ok, role: '../etc' }, items), /role/);
  assert.match(validate({ ...ok, note: 'x'.repeat(2001) }, items), /note/);
  assert.match(validate(null, items), /object/);
});

function call(root, { method = 'GET', url = '/state', body, remote = '127.0.0.1', headers = {} }) {
  return new Promise((resolve) => {
    const req = new EventEmitter();
    Object.assign(req, { method, url, socket: { remoteAddress: remote }, headers: { host: 'localhost:5173', ...headers }, destroy() {} });
    const res = {
      statusCode: 0, writableEnded: false, setHeader() {},
      end(text) { this.writableEnded = true; resolve({ status: this.statusCode, body: JSON.parse(text) }); },
    };
    handler(root)(req, res);
    if (body !== undefined) req.emit('data', Buffer.from(body));
    req.emit('end');
  });
}

test('dev endpoint: state, write, guards', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'xray-'));
  fs.writeFileSync(path.join(root, 'checklist.md'), MD);

  const state = await call(root, {});
  assert.equal(state.status, 200);
  assert.equal(state.body.items.length, 5);
  assert.deepEqual(state.body.results, {});

  const saved = await call(root, { method: 'POST', url: '/results', body: JSON.stringify({ id: 'requests.approve', person: 7, role: 'lead', status: 'fail', note: 'shows for crew' }) });
  assert.equal(saved.status, 200);
  assert.equal(saved.body.status, 'fail');
  const onDisk = JSON.parse(fs.readFileSync(path.join(root, 'results.json'), 'utf8'));
  assert.equal(onDisk['requests.approve']['7'].note, 'shows for crew');
  assert.deepEqual(fs.readdirSync(root).filter((f) => f.endsWith('.tmp')), [], 'temp file renamed away');

  const cleared = await call(root, { method: 'DELETE', url: '/results' });
  assert.equal(cleared.status, 200);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, 'results.json'), 'utf8')), {});
  assert.equal((await call(root, { method: 'DELETE', url: '/results', headers: { origin: 'https://evil.example' } })).status, 403);

  assert.equal((await call(root, { method: 'POST', url: '/results', body: '{bad' })).status, 400);
  assert.equal((await call(root, { method: 'POST', url: '/results', body: JSON.stringify({ id: 'nope.x', person: 1, role: 'crew', status: 'pass' }) })).status, 400);
  assert.equal((await call(root, { remote: '10.6.1.40' })).status, 403);
  assert.equal((await call(root, { headers: { origin: 'https://evil.example' } })).status, 403);
  assert.equal((await call(root, { headers: { origin: 'http://localhost:5173' } })).status, 200);
  assert.equal((await call(root, { url: '/other' })).status, 404);

  fs.writeFileSync(path.join(root, 'results.json'), '{broken');
  assert.equal((await call(root, { method: 'POST', url: '/results', body: JSON.stringify({ id: 'requests.approve', person: 7, role: 'lead', status: 'pass' }) })).status, 500);
  assert.equal(fs.readFileSync(path.join(root, 'results.json'), 'utf8'), '{broken', 'a broken file is never overwritten');
});

test('staleness and per-role summary', () => {
  const results = {
    'a.one': { 1: { role: 'crew', status: 'pass', commit: 'old' }, 2: { role: 'lead', status: 'fail', commit: 'old' } },
    'a.two': { 1: { role: 'crew', status: 'pass', commit: 'gone' } },
  };
  const changed = { old: ['/src/One.tsx'], gone: null };
  const stale = findStale(results, (c) => changed[c], (file, id) => file === '/src/One.tsx' && id === 'a.one');
  assert.deepEqual(stale, ['a.one|1', 'a.one|2', 'a.two|1']);
  const items = [{ id: 'a.one' }, { id: 'a.two' }, { id: 'a.three' }];
  const sum = summarize(items, results, ['crew', 'lead', 'client'], stale);
  assert.deepEqual(sum.crew, { fail: [], unchecked: ['a.three'], stale: ['a.one', 'a.two'] });
  assert.deepEqual(sum.lead, { fail: ['a.one'], unchecked: ['a.two', 'a.three'], stale: ['a.one'] });
  assert.deepEqual(sum.client.unchecked, ['a.one', 'a.two', 'a.three']);
});

test('build check finds leaked strings in text files only', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xray-dist-'));
  fs.mkdirSync(path.join(dir, 'assets'));
  fs.writeFileSync(path.join(dir, 'index.html'), '<div id=root></div>');
  fs.writeFileSync(path.join(dir, 'assets', 'app.js'), 'fetch("/__xray/state")');
  fs.writeFileSync(path.join(dir, 'assets', 'app.js.map'), 'data-xray-id');
  assert.deepEqual(findLeaks(dir), [path.join('assets', 'app.js') + ': __xray']);
});

// Stub elements: just enough of the DOM for markerOf.
const node = (id, kids = []) => {
  const n = { id, kids, parent: null, dataset: id ? { xrayId: id } : {} };
  kids.forEach((k) => (k.parent = n));
  n.hasAttribute = () => !!n.id;
  n.closest = () => { for (let p = n; p; p = p.parent) if (p.id) return p; return null; };
  n.querySelectorAll = () => { const all = (x) => x.kids.flatMap((k) => [k, ...all(k)]); return all(n).filter((k) => !k.kids.length); };
  return n;
};

test('markerOf: own marker, single-element wrapper, and a container that marks several', () => {
  const own = node('a.save');
  const inWrap = node(null);
  node('a.wrap', [inWrap]);
  const [b1, b2] = [node(null), node(null)];
  node('a.nav', [b1, b2]);
  assert.equal(markerOf(own)?.id, 'a.save');
  assert.equal(markerOf(inWrap)?.id, 'a.wrap');
  assert.equal(markerOf(b1), null);
  assert.equal(markerOf(b2), null);
});

test('checklist: Windows line endings and hide/show without a closing period', () => {
  const { items, errors } = parseChecklist('## /x\r\n- [a.b] gate: perm:x. Hi.\r\n- [a.c] hide: Client, crew\r\n- [a.d] show: lead\r\n');
  assert.deepEqual(errors, []);
  assert.equal(items.length, 3);
  assert.equal(items[0].route, '/x');
  assert.equal(items[0].gate, 'perm:x');
  assert.deepEqual(items[1].hide, ['client', 'crew']);
  assert.deepEqual(items[2].show, ['lead']);
});

test('dev endpoint: two saves at once both land', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'xray-'));
  fs.writeFileSync(path.join(root, 'checklist.md'), MD);
  // Both requests arrive before either body ends, as two quick clicks do.
  const start = (id) => {
    const req = new EventEmitter();
    Object.assign(req, { method: 'POST', url: '/results', socket: { remoteAddress: '127.0.0.1' }, headers: { host: 'localhost:5173' }, destroy() {} });
    const done = new Promise((resolve) => handler(root)(req, { statusCode: 0, writableEnded: false, setHeader() {}, end() { this.writableEnded = true; resolve(this.statusCode); } }));
    return { finish: () => { req.emit('data', Buffer.from(JSON.stringify({ id, person: 1, role: 'lead', status: 'pass' }))); req.emit('end'); return done; } };
  };
  const [a, b] = [start('requests.approve'), start('requests.new-button')];
  assert.deepEqual([await a.finish(), await b.finish()], [200, 200]);
  const saved = JSON.parse(fs.readFileSync(path.join(root, 'results.json'), 'utf8'));
  assert.deepEqual(Object.keys(saved).sort(), ['requests.approve', 'requests.new-button']);
});

test('dev endpoint: refuses other host names (DNS rebinding) and a null origin', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'xray-'));
  fs.writeFileSync(path.join(root, 'checklist.md'), MD);
  const rebound = await call(root, { headers: { host: 'evil.example:5173', origin: 'http://evil.example:5173' } });
  assert.equal(rebound.status, 403);
  assert.equal((await call(root, { headers: { origin: 'null' } })).status, 403);
  for (const host of ['localhost:5173', '127.0.0.1:5173', '[::1]:5173']) {
    assert.equal((await call(root, { headers: { host } })).status, 200, host);
  }
});

test('build check CLI: exit codes, an empty build, .cjs and .json', () => {
  const run = (dir) => spawnSync(process.execPath, [path.resolve('runtime/check-build.js'), ...(dir ? [dir] : [])]).status;
  const dist = (files) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xray-dist-'));
    for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), text);
    return dir;
  };
  assert.equal(run(dist({ 'index.html': '<div id=root></div>', 'app.js': 'ok()' })), 0);
  assert.equal(run(dist({ 'app.js': 'fetch("/__xray/state")' })), 1);
  assert.equal(run(dist({ 'server.cjs': 'x("data-xray-id")' })), 1);
  assert.equal(run(dist({ 'manifest.json': '{"a":"__xray"}' })), 1);
  assert.equal(run(dist({})), 1, 'an empty build is not a clean build');
  assert.equal(run(dist({ 'notes.txt': 'hi' })), 1, 'nothing scannable is not a clean build');
  assert.equal(run(path.join(os.tmpdir(), 'xray-no-such-dir')), 1);
  assert.equal(run(), 1);
});

test('gate: hide wins when hide and show both name the role', () => {
  const item = { gate: null, hide: ['client'], show: ['client'] };
  assert.equal(expectVisible(item, { role: 'client', perms: [] }), false);
});

test('report: a code change naming an id makes its result stale; results.json changes never do', () => {
  const top = fs.mkdtempSync(path.join(os.tmpdir(), 'xray-git-'));
  const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: top, stdio: 'pipe' }).toString().trim();
  const dir = path.join(top, 'xray');
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'checklist.md'), '## /x\n- [a.one] One.\n- [a.two] Two.\n');
  fs.writeFileSync(path.join(dir, 'adapter.js'), "export const roles = ['crew'];\n");
  fs.writeFileSync(path.join(top, 'One.jsx'), "xray({ id: 'a.one' })\n");
  git('init', '-q');
  git('add', '-A');
  git('commit', '-qm', 'one');
  const commit = git('rev-parse', 'HEAD');
  const result = { role: 'crew', status: 'pass', commit };
  fs.writeFileSync(path.join(dir, 'results.json'), JSON.stringify({ 'a.one': { 1: result }, 'a.two': { 1: result } }));
  fs.appendFileSync(path.join(top, 'One.jsx'), '// changed\n');
  spawnSync(process.execPath, [path.resolve('runtime/report.js'), dir]);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, 'stale.json'), 'utf8')), ['a.one|1']);
});
