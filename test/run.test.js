import test from 'node:test';
import assert from 'node:assert/strict';
import { buildLevels, buildCards, expectText, routeHref, plainRule, cleanText, reportText, verdict, tallyRun, runStep, validRun } from '../runtime/run.js';

const items = [
  { id: 'home.a', route: '/', gate: 'perm:x', show: [], hide: [], text: 'A' },
  { id: 'cal.b', route: '/calendar', gate: null, show: [], hide: [], text: 'B' },
  { id: 'home.c', route: '/', gate: null, show: [], hide: ['client'], text: 'C' },
];
const roleDefaults = { manager: ['x'], lead: [], crew: [], client: [] };
const people = [
  { id: 9, name: 'Crew Two', role: 'crew' }, { id: 1, name: 'Mia', role: 'manager' },
  { id: 5, name: 'Lee', role: 'lead' }, { id: 2, name: 'Cal', role: 'crew' }, { id: 3, name: 'Cli', role: 'client' },
];
const roles = ['manager', 'lead', 'crew', 'client'];
const levels = buildLevels({ items, roles, roleDefaults, people });

test('roles that expect the same for every item merge into one level', () => {
  assert.deepEqual(levels.map((l) => l.roles), [['manager'], ['lead', 'crew'], ['client']]);
  assert.deepEqual(levels[1].person, { id: 5, name: 'Lee' });
  assert.deepEqual(levels[1].expects, { 'home.a': false, 'cal.b': true, 'home.c': true });
});

test('one differing item splits a merged level', () => {
  const split = buildLevels({ items: [...items, { id: 'x.d', route: '/', gate: 'role:lead', show: [], hide: [], text: 'D' }], roles, roleDefaults, people });
  assert.deepEqual(split.map((l) => l.roles), [['manager'], ['lead'], ['crew'], ['client']]);
});

test('roles with no one to sign in as, or not picked, are left out', () => {
  assert.deepEqual(buildLevels({ items, roles: ['lead', 'partner'], roleDefaults, people }).map((l) => l.roles), [['lead']]);
});

test('one card per level per route, level first, rows in checklist order', () => {
  const cards = buildCards({ items, levels, results: {}, stale: [] });
  assert.equal(cards.length, 6);
  assert.deepEqual(cards.map((c) => `${c.level}:${c.route}`), ['0:/', '0:/calendar', '1:/', '1:/calendar', '2:/', '2:/calendar']);
  assert.deepEqual(cards[2].rows, [
    { id: 'home.a', text: 'A', rule: 'Needs the x permission.', expect: false },
    { id: 'home.c', text: 'C', rule: 'Everyone, except client.', expect: true },
  ]);
});

test('rows already pass or fail for the stand-in are dropped; empty cards go; stale comes back', () => {
  const results = { 'cal.b': { 1: { status: 'pass' }, 5: { status: 'fail' }, 3: { status: 'pass' } }, 'home.a': { 3: { status: 'unchecked' } } };
  const cards = buildCards({ items, levels, results, stale: ['cal.b|3'] });
  assert.deepEqual(cards.map((c) => `${c.level}:${c.route}`), ['0:/', '1:/', '2:/', '2:/calendar']);
});

test('expectation text and Go to links', () => {
  assert.equal(expectText(true, 'lead + crew'), "Should show for lead + crew. Pass if it's there and works.");
  assert.equal(expectText(false, 'client'), "Should be hidden for client. Pass if you can't find it.");
  assert.equal(routeHref('/calendar'), '/calendar');
  assert.equal(routeHref('/requests/:id'), null);
  assert.equal(routeHref('*'), null);
  assert.equal(routeHref(null), null);
  assert.equal(routeHref('//evil.example'), null); // would leave the site
  assert.equal(routeHref('/\\evil.example'), null);
  assert.equal(routeHref('calendar'), null);
});

test('rules and descriptions read as plain English', () => {
  const rule = (gate, show = [], hide = []) => plainRule({ gate, show, hide });
  assert.equal(rule('perm:accounting'), 'Needs the accounting permission.');
  assert.equal(rule('perm:coordinate_events|role:lead'), 'Needs the coordinate events permission, or the lead role.');
  assert.equal(rule('role:leadership|role:manager|role:crew'), 'Needs the leadership, manager or crew role.');
  assert.equal(rule(null, ['partner'], ['client', 'crew']), 'Everyone, except client and crew. Also partner.');
  assert.equal(cleanText('gate: perm:accounting. Accounting link in the top bar.'), 'Accounting link in the top bar.');
  assert.equal(cleanText('gate: perm:x. hide: client. show: a, b. API rejects others with 403.'), 'API rejects others with 403.');
});

test('run report as plain text: tally, each fail with what was expected, failed calls', () => {
  const text = reportText({
    tally: { pass: 3, fail: 1, skip: 2 },
    fails: [{ id: 'home.arrange', level: 'client', route: '/', text: 'Arrange Home opens the layout dialog.', expect: false, note: 'still there' }],
    calls: [{ method: 'GET', path: '/api/x', status: 200 }, { method: 'POST', path: '/api/y', status: 403 }, { method: '', path: '/api/z', status: 'error' }],
  });
  assert.equal(text, [
    'X-ray run: 3 pass, 1 fail, 2 skipped',
    '',
    'Fails:',
    '- home.arrange, as client on /: Arrange Home opens the layout dialog. Expected: hidden. Note: still there',
    '',
    'Failed API calls on the last page:',
    '- POST /api/y 403',
    '- /api/z error',
  ].join('\n'));
  assert.equal(reportText({ tally: { pass: 1, fail: 0, skip: 0 }, fails: [], calls: [] }), 'X-ray run: 1 pass, 0 fail, 0 skipped');
});

test('automatic verdict: pass when the page matches, fail on a leak, null when a person must look', () => {
  assert.equal(verdict({ expect: true, found: true }), 'pass');
  assert.equal(verdict({ expect: false, found: false }), 'pass');
  assert.equal(verdict({ expect: false, found: true }), 'fail');
  assert.equal(verdict({ expect: true, found: false }), null); // may be inside a closed menu
  assert.equal(verdict({ expect: undefined, found: false }), null); // no known expectation never passes
});

test('run counts come from the marks each card was left with; unmarked rows and unvisited cards are skipped', () => {
  const cards = buildCards({ items, levels, results: {}, stale: [] });
  // card 0: manager on /; card 1: manager on /calendar
  const out = tallyRun({ cards, levels, done: { 0: { 'home.a': { status: 'fail', note: 'gone' }, 'home.c': { status: 'pass' } }, 1: { 'cal.b': { status: 'needs' } } } });
  assert.deepEqual(out.tally, { pass: 1, fail: 1, needs: 1, skip: 6 });
  assert.deepEqual(out.fails, [{ id: 'home.a', level: 'manager', route: '/', text: 'A', expect: true, note: 'gone', card: 0 }]);
  assert.deepEqual(out.needs.map((n) => [n.id, n.level, n.route, n.card]), [['cal.b', 'manager', '/calendar', 1]]);
});

test('run report lists the rows that need a person', () => {
  const text = reportText({ tally: { pass: 1, fail: 0, needs: 1, skip: 0 }, fails: [], needs: [{ id: 'nav.more', level: 'crew', route: '*', text: 'More menu.' }], calls: [] });
  assert.equal(text, ['X-ray run: 1 pass, 0 fail, 0 skipped, 1 needs you', '', 'Needs you (not found, redirected, or a page that needs an id):', '- nav.more, as crew on *: More menu.'].join('\n'));
});

test('run counts: a status the run does not know counts as skipped', () => {
  const cards = buildCards({ items, levels, results: {}, stale: [] });
  const { tally } = tallyRun({ cards, levels, done: { 0: { 'home.a': { status: 'unchecked' } } } });
  assert.deepEqual(tally, { pass: 0, fail: 0, needs: 0, skip: 9 });
});

const rows = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];

test('run step: judges the first row without a mark, never one a person or the run already marked', () => {
  assert.deepEqual(runStep({ rows, marks: {} }), { judge: rows[0] });
  assert.deepEqual(runStep({ rows, marks: { a: { status: 'fail' }, b: { status: 'needs' } } }), { judge: rows[2] });
});

test('run step: a card with every row marked, or no rows, is left', () => {
  assert.deepEqual(runStep({ rows, marks: { a: { status: 'pass' }, b: { status: 'needs' }, c: { status: 'fail' } } }), { leave: true });
  assert.deepEqual(runStep({ rows: [], marks: {} }), { leave: true });
});

test('run step: off the card\'s page it goes there once; redirected or a /x/:id page, the unmarked rows need a person', () => {
  assert.deepEqual(runStep({ rows, marks: {}, off: true, href: '/admin', bounced: false }), { go: true });
  assert.deepEqual(runStep({ rows, marks: { a: { status: 'pass' } }, off: true, href: '/admin', bounced: true }), { needs: ['b', 'c'] }); // no second trip
  assert.deepEqual(runStep({ rows, marks: {}, off: true, href: null, bounced: false }), { needs: ['a', 'b', 'c'] });
});

test('a stored run is resumed only if it fits this checklist', () => {
  const run = { i: 0, levels: [{}], cards: [{ level: 0, rows: [{ id: 'home.a' }] }], marks: {}, done: {} };
  const ids = new Set(['home.a']);
  assert.equal(validRun(run, ids), true);
  assert.equal(validRun({ ...run, picking: true, cards: [] }, ids), true);
  assert.equal(validRun(run, new Set(['other.x'])), false); // another project's run on the same localhost port
  assert.equal(validRun({ ...run, i: '<b>' }, ids), false);
  assert.equal(validRun({ ...run, cards: [{ level: 3, rows: [] }] }, ids), false);
  assert.equal(validRun({ ...run, done: undefined }, ids), false); // saved by an older version
  assert.equal(validRun(null, ids), false);
  assert.equal(validRun({ ...run, cards: [{ level: 0 }] }, ids), false); // no rows: must not throw
  assert.equal(validRun({ ...run, marks: undefined }, ids), false);
});
