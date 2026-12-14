// Check run: one card per permission level per page. Roles that expect the same thing for every item share a level.
import { expectVisible } from './gate.js';

const DONE = new Set(['pass', 'fail']);

// Each level is checked as the first person of its first role; nobody to sign in as means the role is left out.
export function buildLevels({ items, roles, roleDefaults, people }) {
  const levels = [];
  for (const role of roles) {
    const p = people.find((x) => x.role === role);
    if (!p) continue;
    const user = { role, perms: roleDefaults[role] ?? [] };
    const expects = Object.fromEntries(items.map((i) => [i.id, expectVisible(i, user)]));
    const same = levels.find((l) => items.every((i) => l.expects[i.id] === expects[i.id]));
    if (same) same.roles.push(role);
    else levels.push({ roles: [role], person: { id: p.id, name: p.name }, expects });
  }
  return levels;
}

// Level first (one sign-in each), then route in checklist order; rows already pass or fail (and not stale) are dropped.
export function buildCards({ items, levels, results, stale }) {
  const routes = [...new Set(items.map((i) => i.route))];
  const cards = [];
  levels.forEach((lvl, level) => {
    for (const route of routes) {
      const rows = items
        .filter((i) => i.route === route)
        .filter((i) => {
          const r = results[i.id]?.[String(lvl.person.id)];
          return !(r && DONE.has(r.status) && !stale.includes(`${i.id}|${lvl.person.id}`));
        })
        .map((i) => ({ id: i.id, text: cleanText(i.text), rule: plainRule(i), expect: lvl.expects[i.id] }));
      if (rows.length) cards.push({ level, route, rows });
    }
  });
  return cards;
}

// The automatic run's call on one row. null: it should show but isn't on the page (maybe inside a closed menu), so a person must look.
export const verdict = ({ expect, found }) => (expect === found ? 'pass' : found ? 'fail' : null);

// What the automatic run does next on a card: go to its page (once), leave it, hand rows to a person, or judge one row.
// off: not on the card's page. bounced: the run already went there and the app sent this level away. href: null for /x/:id.
export function runStep({ rows, marks, off, href, bounced }) {
  if (off && !bounced && href) return { go: true };
  const todo = rows.filter((row) => !marks[row.id]);
  if (!todo.length) return { leave: true };
  return off ? { needs: todo.map((row) => row.id) } : { judge: todo[0] };
}

// A run kept in localStorage is resumed only if it fits this checklist: it now acts by itself on page load, and another
// project served on the same localhost port may have left one.
export const validRun = (run, ids) => Number.isInteger(run?.i) && !!run.done && !!run.marks && Array.isArray(run.levels) && Array.isArray(run.cards)
  && run.cards.every((c) => Number.isInteger(c.level) && !!run.levels[c.level] && Array.isArray(c.rows) && c.rows.every((row) => ids.has(row.id)));

// A run's counts, from the marks each card was left with. Rows never marked, and cards never reached, count as skipped.
export function tallyRun({ cards, levels, done }) {
  const out = { tally: { pass: 0, fail: 0, needs: 0, skip: 0 }, fails: [], needs: [] };
  cards.forEach((c, card) => {
    for (const row of c.rows) {
      const m = done[card]?.[row.id];
      out.tally[m?.status in out.tally ? m.status : 'skip']++;
      const entry = { id: row.id, level: levels[c.level].roles.join(' + '), route: c.route, text: row.text, expect: row.expect, note: m?.note, card };
      if (m?.status === 'fail') out.fails.push(entry);
      if (m?.status === 'needs') out.needs.push(entry);
    }
  });
  return out;
}

export const expectText = (shows, who) =>
  shows ? `Should show for ${who}. Pass if it's there and works.` : `Should be hidden for ${who}. Pass if you can't find it.`;

const list = (xs, word) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} ${word} ${xs.at(-1)}` : xs[0]);
const and = (xs) => list(xs, 'and');

// The checklist's gate/show/hide, said in words: perm:a_b|role:x -> "Needs the a b permission, or the x role."
export function plainRule({ gate, show = [], hide = [] }) {
  const parts = gate?.split('|').map((g) => g.split(':')) ?? [];
  const named = (kind, word) => {
    const xs = parts.filter(([k]) => k === kind).map(([, n]) => n.replaceAll('_', ' '));
    return xs.length ? `the ${list(xs, 'or')} ${word}${xs.length > 1 && kind === 'perm' ? 's' : ''}` : null;
  };
  const needs = parts.length ? [named('perm', 'permission'), named('role', 'role')].filter(Boolean) : null;
  const base = needs ? `Needs ${needs.join(', or ')}` : 'Everyone';
  const except = hide.length ? `${needs ? '. Except' : ', except'} ${and(hide)}` : '';
  return `${base}${except}.${show.length ? ` Also ${and(show)}.` : ''}`;
}

// Drop the leading "gate: …. hide: …. show: …." notes; plainRule says them in words.
export const cleanText = (text) => text.replace(/^(?:(?:gate|hide|show):[^.]*\.\s*)+/i, '');

// A link only for routes with no parameters; '*' means any page. Only a path on this site: '//host' would leave it.
export const routeHref = (route) => (route && /^\/(?![/\\])/.test(route) && !route.includes(':') ? route : null);

// A finished run as plain text, to paste into any bug tracker or hand to an app's fileBug.
export function reportText({ tally, fails, needs = [], calls }) {
  const bad = calls.filter((c) => c.status >= 400 || c.status === 'error');
  const lines = [`X-ray run: ${tally.pass} pass, ${tally.fail} fail, ${tally.skip} skipped${tally.needs ? `, ${tally.needs} needs you` : ''}`];
  const where = (f) => `- ${f.id}, as ${f.level}${f.route ? ` on ${f.route}` : ''}${f.text ? `: ${f.text}` : '.'}`;
  if (fails.length) {
    lines.push('', 'Fails:', ...fails.map((f) => where(f)
      + `${f.expect === undefined ? '' : ` Expected: ${f.expect ? 'shows' : 'hidden'}.`}${f.note ? ` Note: ${f.note}` : ''}`));
  }
  if (needs.length) lines.push('', 'Needs you (not found, redirected, or a page that needs an id):', ...needs.map(where));
  if (bad.length) lines.push('', 'Failed API calls on the last page:', ...bad.map((c) => `- ${c.method ? `${c.method} ` : ''}${c.path} ${c.status}`));
  return lines.join('\n');
}
