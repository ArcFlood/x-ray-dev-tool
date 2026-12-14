// X-ray overlay. Load only in dev: if (import.meta.env.DEV) import('./xray/runtime/index.js').then((m) => m.mount(adapter)).
import { expectVisible, rolesFor } from './gate.js';
import { routeMatches } from './checklist.js';
import { ACTIONS, comboOf, keyLabel, bindings, actionFor } from './keys.js';
import { buildLevels, buildCards, expectText, routeHref, cleanText, reportText, verdict, tallyRun, runStep, validRun } from './run.js';

const LAYERS = ['perms', 'checklist', 'unmarked']; // outlines on the page; network is a page of the panel
const INTERACTIVE = 'button, a[href], input:not([type=hidden]), select, textarea, [role=button]';
// The marker an interactive element answers to: its own, or a wrapper's when that wrapper holds only this element.
// A marker on a container of several (a nav, a card) covers none of them, so each still needs its own.
export const markerOf = (el, count = (wrap) => wrap.querySelectorAll(INTERACTIVE).length) => {
  if (el.hasAttribute('data-xray-id')) return el;
  const wrap = el.closest('[data-xray-id]');
  return wrap && count(wrap) === 1 ? wrap : null;
};
// 12-bit pixel palette: every color is #rgb (4 bits a channel), hard edges, no blur.
const COLOR = { pass: '#0f8', fail: '#f24', unchecked: '#99b', stale: '#fb0', needs: '#fb0', unmarked: '#c6f' };
const RAINBOW = ['#f22', '#f80', '#fe0', '#8f0', '#0f8', '#0ef', '#08f', '#c4f'];
const R = RAINBOW.map((c, i) => `${c} 0 ${((i + 1) * 100) / RAINBOW.length}%`).join(', '); // hard-stop stripes
const STORE = 'xray-layers';
const RUN_STORE = 'xray-run';
const SCAN_MS = 800;
const OPEN_ROWS = 1;
const ROW_MS = 700; // the automatic run shows each row this long, so a person can follow it
const SETTLE_MS = 500; // a card is judged once the page has been still this long...
const SETTLE_MAX = 5000; // ...or after this long at most

const STYLE = `
:host { all: initial; }
@keyframes blink { 50% { opacity: .35; } }
.boxes { position: fixed; inset: 0; pointer-events: none; z-index: 2147483646; }
.box { position: absolute; box-sizing: border-box; border: 3px solid; box-shadow: 3px 3px 0 #001; }
.box.dashed { border-style: dashed; }
.box.focus { outline: 3px solid #fff; outline-offset: 3px; animation: blink .5s steps(1) 6; }
.run-row { font-weight: 900; color: #fff; }
summary { cursor: pointer; }
kbd { color: #0ef; white-space: nowrap; }
td { padding: 0 6px 2px 0; vertical-align: top; }
.badge { display: inline-block; padding: 0 4px; margin-right: 4px; color: #001; font-weight: 900; }
.run-roles label { display: inline-block; margin: 2px 8px 2px 0; }
.box.low span { bottom: auto; top: 100%; }
.box span { position: absolute; left: -3px; bottom: 100%; max-width: 320px; padding: 1px 5px;
  font: 700 11px/1.5 ui-monospace, Menlo, monospace; text-transform: uppercase; letter-spacing: .06em; color: #001;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; box-shadow: 2px 2px 0 #001; }
/* Never narrower than 280px: below that the rows stop fitting. Fills a smaller window instead of overflowing it. */
.panel { position: fixed; right: 12px; bottom: 12px; width: min(360px, calc(100vw - 24px)); min-width: 280px; max-height: max(200px, 70vh); overflow: auto; overflow-wrap: anywhere; box-sizing: border-box; z-index: 2147483647;
  font: 12px/1.5 ui-monospace, Menlo, monospace; color: #eef; color-scheme: dark;
  background: repeating-linear-gradient(0deg, #0000 0 2px, #0004 2px 3px), #113;
  border: 4px solid; border-image: linear-gradient(90deg, ${R}) 1;
  box-shadow: 6px 6px 0 #001; scrollbar-color: #c4f #113; }
.panel.closed { width: auto; min-width: 0; overflow: visible; }
.panel > * { padding: 7px 12px; border-top: 2px solid #226; margin: 0; }
.panel > :first-child { border-top: 0; display: flex; gap: 8px; align-items: center;
  background: #001 linear-gradient(90deg, ${R}) bottom / 64px 3px repeat-x; }
/* Title: rainbow letters. Every 3.5s an x-ray line crosses the word and shows its outlines ("bones");
   during the loading scan it crosses in step with the page line instead. */
@keyframes rainbow { ${RAINBOW.map((c, i) => `${(i * 100) / RAINBOW.length}% { color: ${c} }`).join(' ')} }
@keyframes nudge { 0%, 75%, 100% { transform: translateY(0) } 12% { transform: translateY(-.06em) } }
@keyframes xbar { 0% { left: 0; opacity: 0; transform: scaleY(0) } 6% { left: 0; opacity: 1; transform: scaleY(1) }
  37% { left: calc(100% - .22em); opacity: 1; transform: scaleY(1) } 43%, 100% { left: calc(100% - .22em); opacity: 0; transform: scaleY(0) } }
@keyframes xband { 0% { clip-path: inset(-20% 100% -20% 0) } 6% { clip-path: inset(-20% 88% -20% -12%) }
  37% { clip-path: inset(-20% -8% -20% 84%) } 43%, 100% { clip-path: inset(-20% 4% -20% 96%) } }
@keyframes xbar1 { 0% { left: 0; opacity: 0; transform: scaleY(0) } 10% { left: 0; opacity: 1; transform: scaleY(1) }
  90% { left: calc(100% - .22em); opacity: 1; transform: scaleY(1) } 100% { left: calc(100% - .22em); opacity: 0; transform: scaleY(0) } }
@keyframes xband1 { 0% { clip-path: inset(-20% 100% -20% 0) } 10% { clip-path: inset(-20% 88% -20% -12%) }
  90% { clip-path: inset(-20% -8% -20% 84%) } 100% { clip-path: inset(-20% 4% -20% 96%) } }
.title { position: relative; display: inline-flex; font: 900 16px/1.2 ui-monospace, Menlo, monospace; letter-spacing: .12em; }
.title i { font-style: normal; display: inline-block; animation: rainbow 1.6s steps(1) infinite, nudge 1.6s steps(1) infinite; text-shadow: 2px 2px 0 #000; }
.title::before { content: ""; position: absolute; top: -.18em; bottom: -.18em; width: .1em; background: #eef; z-index: 1;
  box-shadow: 0 0 0 1px #0ef; animation: xbar 3.5s steps(20) infinite; animation-delay: var(--t, 0s); }
.title::after { content: attr(data-text); position: absolute; inset: -.1em 0; padding-top: .1em; letter-spacing: inherit; pointer-events: none;
  background: #001 repeating-linear-gradient(0deg, #0000 0 2px, #0ef2 2px 3px); color: #0ef3; -webkit-text-stroke: .5px #0ef;
  animation: xband 3.5s steps(20) infinite; animation-delay: var(--t, 0s); }
:host([data-scan]) .title::before { animation: xbar1 ${SCAN_MS}ms steps(24) both; animation-delay: var(--s, 0s); }
:host([data-scan]) .title::after { animation: xband1 ${SCAN_MS}ms steps(24) both; animation-delay: var(--s, 0s); }
.panel > :first-child > button:first-of-type { margin-left: auto; }
.panel > :first-child { cursor: move; user-select: none; touch-action: none; }
/* Page scan: a white line crosses the viewport; under it the page goes dark and shows element outlines. */
.scan { position: fixed; inset: 0; pointer-events: none; z-index: 2147483646; }
.scan[hidden] { display: none; }
.bones { position: absolute; inset: 0; background: repeating-linear-gradient(0deg, #0000 0 2px, #0ef2 2px 3px), #001c; }
.bones div { position: absolute; box-sizing: border-box; border: 1px solid #0ef; background: #0ef2; }
.beam { position: absolute; top: 0; bottom: 0; left: 0; width: 4px; background: #eef; box-shadow: 0 0 0 2px #0ef; }
h2 { font-size: 11px; margin: 0 0 6px; letter-spacing: .15em; text-transform: uppercase; color: #ff0; text-shadow: 2px 2px 0 #c0f; }
ul { list-style: none; margin: 0; padding: 0; }
li { padding: 6px 0; border-top: 2px dotted #336; }
li:first-child { border-top: 0; }
.flag { color: ${COLOR.fail}; font-weight: 900; text-transform: uppercase; text-shadow: 2px 2px 0 #001; animation: blink 1s steps(1) 4; }
.muted { color: #99b; }
.err { color: ${COLOR.fail}; }
button, select, input { font: inherit; color: #eef; background: #226; border: 2px solid #001; border-radius: 0; padding: 1px 7px;
  box-shadow: inset -2px -2px 0 #114, inset 2px 2px 0 #44a; }
button { cursor: pointer; font-weight: 700; text-transform: uppercase; min-height: 24px; min-width: 24px; } /* WCAG 2.5.8 target size */
button:hover { background: #338; }
button:active { box-shadow: inset 2px 2px 0 #114; }
button[aria-pressed="true"] { color: #001; background: #0ef; box-shadow: inset -2px -2px 0 #08a, inset 2px 2px 0 #aff; }
:focus-visible { outline: 3px solid #0ff; outline-offset: 1px; }
input::placeholder { color: #aac; }
input[type=checkbox] { accent-color: #f0f; box-shadow: none; }
option, optgroup { background: #113; color: #eef; }
label { margin-right: 8px; white-space: nowrap; }
label select { display: block; margin-top: 2px; max-width: 100%; }
.layers { display: flex; flex-wrap: wrap; gap: 4px; }
.layers button { flex: 1 0 auto; white-space: nowrap; } /* wraps to a second row before any label is cut */
.bad { color: #001; background: ${COLOR.fail}; padding: 0 4px; }
.start { text-align: center; }
.bar { display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px; }
.bar .badge { text-transform: uppercase; padding: 2px 6px; }
.primary { width: 100%; font-size: 15px; padding: 8px; margin-bottom: 4px; color: #001; background: ${COLOR.pass};
  box-shadow: inset -3px -3px 0 #084, inset 3px 3px 0 #afc; }
.primary:hover { background: #4fa; }
/* Motion off for people who ask; in a run the blinking stops with Pause (WCAG 2.2.2). */
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
@media (prefers-reduced-motion: reduce) { *, ::before, ::after { animation: none !important; } }
code { font: 700 11px ui-monospace, Menlo, monospace; color: #0ef; }
@media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation: none !important; } .title::before, .title::after { display: none; } }
`;

export async function mount(adapter) {
  const realFetch = window.fetch.bind(window);
  const host = document.createElement('div');
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `<style>${STYLE}</style><div class="boxes" aria-hidden="true"></div><div class="scan" aria-hidden="true" hidden><div class="bones"></div><div class="beam"></div></div><section class="panel" aria-label="X-ray"></section><div class="sr" role="status"></div>`;
  document.body.append(host);
  const boxes = root.querySelector('.boxes');
  const panel = root.querySelector('.panel');
  const status = root.querySelector('[role=status]'); // outside the panel: a live region rebuilt with its text is not announced

  const saved = JSON.parse(localStorage.getItem(STORE) ?? 'null');
  if (saved && 'gates' in saved) saved.perms ??= saved.gates; // layer was called gates
  const s = {
    on: saved ?? { all: true, perms: true, checklist: true, unmarked: false, network: true },
    user: null,
    people: [],
    items: [],
    errors: [],
    results: {},
    stale: [],
    calls: [],
    path: location.pathname,
    // { picking, roles, levels, cards, i, marks, done, paused } while a check run is on; a run saved by an older version is dropped.
    // marks: this card's rows, { status: pass | fail | needs, note }. done: the marks each card was left with, by card index.
    run: [JSON.parse(localStorage.getItem(RUN_STORE) ?? 'null')].find((r) => validRun(r, { has: () => true })) ?? null, // checked against the checklist once it loads
    problem: '',
  };
  const shown = (layer) => s.on.all && s.on[layer];
  // What the checklist is missing on this page: interactive elements with no marker on or around them, and markers
  // whose id has no checklist item. After /xray-init this should be empty.
  // Found once per redraw (reset in schedule), and each wrapper is counted once, so a big marked list stays cheap.
  let found = null;
  const gaps = () => found ??= (() => {
    const ids = new Set(s.items.map((i) => i.id));
    const seen = (el) => { const r = el.getBoundingClientRect(); return r.width || r.height; };
    const counts = new Map();
    const count = (w) => counts.get(w) ?? counts.set(w, w.querySelectorAll(INTERACTIVE).length).get(w);
    return [
      ...[...document.querySelectorAll(INTERACTIVE)].filter((el) => seen(el) && !markerOf(el, count)).map((el) => ({ el, label: 'unmarked' })),
      ...[...document.querySelectorAll('[data-xray-id]')].filter((el) => seen(el) && !ids.has(el.dataset.xrayId)).map((el) => ({ el, label: `${el.dataset.xrayId}: not in checklist` })),
    ];
  })();
  const save = () => localStorage.setItem(STORE, JSON.stringify(s.on));
  const saveRun = () => (s.run ? localStorage.setItem(RUN_STORE, JSON.stringify(s.run)) : localStorage.removeItem(RUN_STORE));
  const card = () => (s.run && !s.run.picking ? s.run.cards[s.run.i] : null);
  const standIn = (c) => s.run.levels[c.level].person;
  const signedInFor = (c) => String(s.user?.id) === String(standIn(c).id);
  // The automatic run is working: never with the overlay hidden, where nobody could watch it sign in and change pages.
  let ready = false; // the stored run has been checked against the checklist
  let leaving = false; // a page change is under way; this document must not judge the next card
  const running = () => ready && !leaving && s.on.all && !!card() && !s.run.paused;
  // A row still to do: no mark yet, or one the automatic run left for a person, while a person is driving (paused).
  const open = (id) => { const m = s.run.marks[id]; return !m || (m.status === 'needs' && !!s.run.paused); };
  // Unmarked rows of the current card, once signed in as its stand-in on its page: their boxes flash.
  // The run already took the tester to this card's page but they're elsewhere: the app sent this level away.
  const bounced = (c) => c.route && !routeMatches(c.route, s.path) && s.run.moved === s.run.i;
  const focusIds = () => {
    const c = card();
    if (!c || !signedInFor(c) || (c.route && !routeMatches(c.route, s.path) && !bounced(c))) return new Set();
    return new Set(c.rows.filter((x) => open(x.id)).slice(0, OPEN_ROWS).map((x) => x.id)); // only the rows on show flash
  };

  // Network layer: every fetch this page makes, cleared when the route changes.
  const shortUrl = (href) => {
    const url = new URL(href, location.href);
    return url.origin === location.origin ? url.pathname + url.search : url.href;
  };
  // Calls started before the overlay loaded: the browser reports them (without the method) when they finish.
  const mountedAt = performance.now();
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) {
      if (e.startTime < mountedAt && ['fetch', 'xmlhttprequest'].includes(e.initiatorType) && !e.name.includes('/__xray/')) {
        s.calls.push({ method: '', path: shortUrl(e.name), status: e.responseStatus || '?' });
        schedule();
      }
    }
  }).observe({ type: 'resource', buffered: true });
  window.fetch = async (input, init) => {
    const method = (init?.method ?? input?.method ?? 'GET').toUpperCase();
    const call = { method, path: shortUrl(typeof input === 'string' || input instanceof URL ? input : input.url), status: '…' };
    s.calls.push(call);
    schedule();
    try {
      const res = await realFetch(input, init);
      call.status = res.status;
      return res;
    } catch (e) {
      call.status = 'error';
      throw e;
    } finally {
      schedule();
    }
  };
  const onRoute = () => {
    if (location.pathname === s.path) return;
    s.path = location.pathname;
    s.calls = [];
    schedule();
  };
  for (const k of ['pushState', 'replaceState']) {
    const orig = history[k];
    history[k] = function (...args) {
      const r = orig.apply(this, args);
      onRoute();
      return r;
    };
  }
  addEventListener('popstate', onRoute);

  const statusOf = (id) => {
    const r = s.user && s.results[id]?.[String(s.user.id)];
    if (r?.status !== 'pass' && r?.status !== 'fail') return 'unchecked'; // results.json is committed: show only known values
    return r.status === 'pass' && s.stale.includes(`${id}|${s.user.id}`) ? 'stale' : r.status;
  };
  const hue = (text) => [...text].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
  const gateColor = (gate) => (gate ? RAINBOW[hue(gate) % RAINBOW.length] : '#0ef');

  function box(rect, color, label, dashed, focus) {
    const b = document.createElement('div');
    b.className = `box${dashed ? ' dashed' : ''}${rect.top < 18 ? ' low' : ''}${focus ? ' focus' : ''}`; // no room above: label goes below
    Object.assign(b.style, { left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px`, borderColor: color });
    const tag = document.createElement('span');
    tag.textContent = label;
    tag.style.background = color;
    tag.style.maxWidth = `${Math.max(rect.width, 90)}px`; // keeps neighbours' labels apart; full text is in the panel
    b.append(tag);
    boxes.append(b);
  }

  function drawBoxes() {
    boxes.replaceChildren();
    const byId = new Map(s.items.map((i) => [i.id, i]));
    const focused = focusIds();
    for (const el of document.querySelectorAll('[data-xray-id]')) {
      const r = el.getBoundingClientRect();
      if (!r.width && !r.height) continue;
      const id = el.dataset.xrayId;
      const item = byId.get(id);
      const gate = el.dataset.xrayGate ?? item?.gate ?? null;
      const labels = [];
      let color = null;
      if (shown('perms')) {
        color = gateColor(gate);
        labels.push(gate ? `${gate} → ${rolesFor(gate, adapter.roleDefaults ?? {}).join(', ') || 'overrides only'}` : 'everyone');
      }
      if (shown('checklist')) {
        if (!item) {
          color = COLOR.unchecked;
          labels.push(`${id}: not in checklist`);
        } else {
          const st = statusOf(id);
          color = COLOR[st];
          labels.push(`${id}: ${st}`);
          if (s.user && !expectVisible({ ...item, gate }, s.user)) {
            color = COLOR.fail;
            labels.push('SHOULD BE HIDDEN');
          }
        }
      }
      if (el.dataset.xrayNote && labels.length) labels.push(el.dataset.xrayNote);
      const focus = focused.has(id);
      if (labels.length || focus) box(r, color ?? '#fff', labels.join(' · ') || id, false, focus);
    }
    if (shown('unmarked')) {
      for (const g of gaps()) box(g.el.getBoundingClientRect(), COLOR.unmarked, g.label, true);
    }
  }

  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

  // Check run card: one permission level on one page. The run judges the rows itself (tick, below); paused, a person marks them.
  function runHtml(present) {
    const run = s.run;
    if (run.picking) {
      return `<div><h2>Run · pick roles</h2><div class="run-roles">${(adapter.roles ?? []).map((role) => {
        const p = s.people.find((x) => x.role === role);
        return `<label><input type="checkbox" data-run-role="${esc(role)}" ${run.roles.includes(role) ? 'checked' : ''} ${p ? '' : 'disabled'}> ${esc(role)}${p ? '' : ' <span class="muted">(no one)</span>'}</label>`;
      }).join('')}</div>
        <div><button data-act="run-go">Start</button> <button data-act="run-stop">Cancel</button></div></div>`;
    }
    const c = card();
    if (!c) {
      const { tally, fails, needs } = tallyRun(run);
      return `<div><h2>Run · done</h2><p>${tally.pass} pass · <span class="flag">${tally.fail} fail</span> · ${tally.needs} needs you · ${tally.skip} skipped</p>
        ${fails.length ? `<ul>${fails.map((f) => `<li><code>${esc(f.id)}</code> as ${esc(f.level)}${f.note ? ` <span class="muted">· ${esc(f.note)}</span>` : ''}</li>`).join('')}</ul>` : ''}
        ${needs.length ? `<p class="muted">Needs you: X-ray couldn't judge these. Not found (maybe inside a menu), redirected, or a page that needs an id.</p><ul>${needs.map((n) => `<li><button data-act="run-open" data-card="${n.card}" aria-label="Open ${esc(n.id)} as ${esc(n.level)}">Open</button> <code>${esc(n.id)}</code> as ${esc(n.level)}${n.route ? ` · <code>${esc(n.route)}</code>` : ''}</li>`).join('')}</ul>` : ''}
        <p><button data-act="run-copy">Copy as text</button>${adapter.fileBug ? ` <button data-act="run-file">File bug${run.tester ? ` as ${esc(run.tester.name)}` : ''}</button>` : ''}
        <button data-act="run-stop">Close</button></p>${run.sent ? `<p class="muted">${esc(run.sent)}</p>` : ''}
        ${run.sentText ? `<textarea readonly rows="6" cols="34" aria-label="Run report">${esc(run.sentText)}</textarea>` : ''}</div>`;
    }
    const lvl = run.levels[c.level];
    const head = `<h2>Run · card ${run.i + 1} of ${run.cards.length}</h2>
      <div class="muted">level ${c.level + 1} of ${run.levels.length}: <b>${esc(lvl.roles.join(' + '))}</b> as ${esc(lvl.person.name)} · <code>${esc(c.route ?? '*')}</code></div>
      <div class="muted">${run.paused ? 'Paused. Mark the rows yourself, or resume.' : 'Checking by itself…'}</div>`;
    let body;
    if (!signedInFor(c)) body = `<p><button data-act="run-signin">Sign in as ${esc(lvl.person.name)}</button></p>`;
    else if (c.route && !routeMatches(c.route, s.path) && !bounced(c)) {
      const href = routeHref(c.route);
      body = href ? `<p><button data-act="run-route">Go to ${esc(href)}</button></p>` : `<p>Open any page matching <code>${esc(c.route)}</code>.</p>`;
    } else {
      body = `${bounced(c) ? `<p class="muted">Redirected to <code>${esc(s.path)}</code></p>` : ''}${listHtml(c.rows.map((row) => {
        const m = run.marks[row.id]?.status;
        const lost = row.expect && !present.has(row.id) && !bounced(c);
        return fold(`r:${run.i}:${row.id}`, !open(row.id), `<span class="run-row">${esc(cleanText(row.text))}</span>${m ? ` <span style="color:${COLOR[m] ?? COLOR.unchecked}">${m === 'needs' ? 'needs you' : esc(m)}</span>` : ''}`, `
          <div><span class="badge" style="background:${row.expect ? COLOR.pass : COLOR.unchecked}">${row.expect ? 'SHOWS' : 'HIDDEN'}</span>${esc(expectText(row.expect, lvl.roles.join(' + ')))}</div>
          ${lost ? '<div class="muted">Not found on page</div>' : ''}
          <div class="muted">${row.rule ? `${esc(row.rule)} · ` : ''}<code>${esc(row.id)}</code></div>
          <div>${['pass', 'fail'].map((v) => `<button data-act="run-mark" data-id="${esc(row.id)}" data-status="${v}" aria-pressed="${m === v}">${v}</button>`).join(' ')}
            <input data-note="${esc(row.id)}" aria-label="Note for ${esc(row.id)}" placeholder="note" size="14" value="${esc(run.marks[row.id]?.note ?? '')}"></div>`);
      }), `r:${run.i}`)}`;
    }
    return `<div>${head}${body}<p><button data-act="run-pause" title="${hint('run-pause')}">${run.paused ? 'Resume' : 'Pause'}</button> <button data-act="run-next">Next ›</button> <button data-act="run-level" title="${hint('level-next')}">Next level ›</button>
      <button data-act="run-stop">Stop run</button></p></div>`;
  }

  // Passed or failed rows fold to one line; which ones you opened survives panel rebuilds.
  const openRows = new Set();
  const KEY_STORE = 'xray-keys';
  const myKeys = JSON.parse(localStorage.getItem(KEY_STORE) ?? '{}');
  const keyMap = () => bindings(myKeys);
  const hint = (id) => keyLabel(keyMap()[id] ?? '');
  const fold = (key, done, head, body) => ({ done, html: done
    ? `<li><details data-fold="${esc(key)}"${openRows.has(key) ? ' open' : ''}><summary>${head}</summary>${body}</details></li>`
    : `<li>${head}${body}</li>` });
  // Checked rows fold into one "Checked" group on top; under it, only the next OPEN_ROWS still to check.
  const listHtml = (rows, key) => {
    const todo = rows.filter((x) => !x.done);
    const done = rows.filter((x) => x.done);
    const more = todo.length - OPEN_ROWS;
    return `${done.length ? `<details data-fold="${esc(key)}"${openRows.has(key) ? ' open' : ''}><summary>Checked (${done.length})</summary><ul>${done.map((x) => x.html).join('')}</ul></details>` : ''}
      ${todo.length ? `<ul>${todo.slice(0, OPEN_ROWS).map((x) => x.html).join('')}</ul>` : ''}
      ${more > 0 ? `<p class="muted">+${more} more after this</p>` : ''}`;
  };

  function panelHtml() {
    if (!s.on.all) return `<div><button data-act="all" aria-pressed="false">X-ray</button><span class="muted">${hint('all')}</span></div>`;
    const byRole = {};
    for (const p of s.people) (byRole[p.role] ??= []).push(p);
    const present = new Set([...document.querySelectorAll('[data-xray-id]')].map((el) => el.dataset.xrayId));
    const here = s.items.filter((i) => present.has(i.id) || (i.route && routeMatches(i.route, s.path)));
    const u = s.user;
    const failed = s.calls.filter((c) => c.status >= 400 || c.status === 'error').length;
    const loose = gaps().length;
    const rows = here.map((i) => {
      const st = statusOf(i.id);
      const expected = u ? expectVisible(i, u) : null;
      const isHere = present.has(i.id);
      const flag = u && isHere && !expected ? 'present but should be hidden' : u && !isHere && expected ? 'missing: should be visible' : '';
      const buttons = ['pass', 'fail', 'unchecked']
        .map((v) => `<button data-act="mark" data-id="${esc(i.id)}" data-status="${v}" aria-pressed="${st === v || (v === 'pass' && st === 'stale')}">${v}</button>`)
        .join(' ');
      const opens = i.gate ? rolesFor(i.gate, adapter.roleDefaults ?? {}).join(', ') || 'overrides only' : 'everyone';
      return fold(`c:${i.id}`, st === 'pass' || st === 'fail', `<code>${esc(i.id)}</code> <span style="color:${COLOR[st]}">${st}</span>${isHere ? '' : ' <span class="muted">(hidden)</span>'}`, `
        <div class="muted">Opens for: ${esc(opens)}</div>
        ${flag ? `<div class="flag">${flag}</div>` : ''}<div class="muted">${esc(i.text)}</div>
        <div>${buttons} <input data-note="${esc(i.id)}" aria-label="Note for ${esc(i.id)}" placeholder="note" size="14"
          value="${esc(s.results[i.id]?.[String(u?.id)]?.note ?? '')}"></div>`);
    });
    const back = (to = '') => `<button data-act="page" data-page="${to}">‹ Back</button>`;
    const people = `<label>Sign in as <select data-act="person">
        ${u ? '' : '<option value="">…</option>'}
        ${Object.entries(byRole).map(([role, ps]) => `<optgroup label="${esc(role)}">${ps.map((p) => `<option value="${esc(p.id)}" ${String(p.id) === String(u?.id) ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</optgroup>`).join('')}
        </select></label>
        ${u ? `<div class="muted">${esc(u.name ?? u.id)} · ${esc(u.role)} · perms: ${esc(u.perms.join(', ') || 'none')}</div>` : ''}`;
    const pages = {
      menu: () => `<div>${back()}<h2>Menu</h2><p>${people}</p><p><button data-act="page" data-page="keys">Keyboard shortcuts ›</button></p></div>`,
      keys: () => `<div>${back('menu')}<h2>Keyboard shortcuts</h2>
        <table>${ACTIONS.map(([id, what]) => `<tr><td>${esc(what)}</td><td><button data-act="key-set" data-id="${id}" aria-pressed="${s.recording === id}" aria-label="${esc(what)}: ${esc(hint(id) || 'no key')}">${s.recording === id ? 'press a key…' : esc(hint(id) || 'none')}</button>${keyMap()[id] ? ` <button data-act="key-clear" data-id="${id}" aria-label="Clear ${esc(what)}">×</button>` : ''}</td></tr>`).join('')}</table>
        <p><button data-act="key-reset">Reset all</button></p></div>`,
      network: () => `<div><div class="bar">${back()}<span class="badge" role="status" style="background:${failed ? COLOR.fail : COLOR.pass}">${failed ? `${failed} failed` : 'all ok'}</span></div><h2>Network · API calls</h2>${s.calls.length ? `<ul>${s.calls.map((c) => `<li><code>${esc(c.method)} ${esc(c.path)}</code> <span ${c.status >= 400 || c.status === 'error' ? 'class="err"' : 'class="muted"'}>${esc(c.status)}</span></li>`).join('')}</ul>` : '<p class="muted">None yet.</p>'}</div>`,
    };
    const main = () => `${s.run ? runHtml(present) : `<div class="start"><button data-act="run-start" class="primary">▶ Start run</button></div>
      ${shown('checklist') ? `<div><h2>Checklist · <code>${esc(s.path)}</code></h2>${rows.length ? listHtml(rows, 'c') : '<p class="muted">None here</p>'}</div>` : ''}`}`;
    return `
      <div><span class="title" data-text="X-RAY" role="heading" aria-level="2" aria-label="X-ray">${[...'X-RAY'].map((c, n) => `<i aria-hidden="true" style="animation-delay:calc(var(--c, 0s) - ${n * 0.2}s)">${c}</i>`).join('')}</span>
        <button data-act="page" data-page="menu" aria-pressed="${s.page === 'menu' || s.page === 'keys'}">Menu</button><button data-act="all" aria-pressed="true">Hide</button></div>
      <div class="layers" role="group" aria-label="Show on the page">${LAYERS.map((l) => `<button data-act="layer" data-layer="${l}" aria-pressed="${!!s.on[l]}"${l === 'unmarked' && loose ? ` aria-label="unmarked, ${loose} missing from the checklist"` : ''}>${l}${l === 'unmarked' && loose ? ` <span class="bad">${loose}</span>` : ''}</button>`).join('')}<button data-act="page" data-page="network" aria-pressed="${s.page === 'network'}"${failed ? ` aria-label="network, ${failed} failed"` : ''}>network${failed ? ` <span class="bad">${failed}</span>` : ''}</button></div>
      ${s.problem ? `<p class="err" role="alert">${esc(s.problem)}</p>` : ''}
      ${s.errors.length ? `<ul class="err">${s.errors.map((e) => `<li>${esc(e)}</li>`).join('')}</ul>` : ''}
      ${(pages[s.page] ?? main)()}`;
  }

  let lastPanel = '';
  function drawPanel() {
    // Rebuilding while someone types a note would drop the text; draw again after blur.
    if (root.activeElement?.matches('input[data-note]')) return;
    const html = panelHtml();
    if (html === lastPanel) return;
    const focusKey = root.activeElement?.dataset && JSON.stringify(root.activeElement.dataset);
    lastPanel = html;
    panel.className = s.on.all ? 'panel' : 'panel closed';
    panel.innerHTML = html;
    // The panel is rebuilt on each change; start the title's animations from the page clock so they never jump back.
    const title = panel.querySelector('.title');
    title?.style.setProperty('--c', `${-performance.now() / 1000}s`);
    title?.style.setProperty('--t', `${(beat - performance.now()) / 1000}s`);
    if (scanStart) title?.style.setProperty('--s', `${(scanStart - performance.now()) / 1000}s`); // a rebuild mid-scan keeps the title sweep in step
    // The run rebuilds the panel by itself; when the focused control is gone, focus stays in the panel.
    if (focusKey) ([...panel.querySelectorAll('button, input, select')].find((el) => JSON.stringify(el.dataset) === focusKey) ?? panel.querySelector('[data-act="run-pause"], [data-act="run-copy"]'))?.focus();
    const say = !s.run || s.run.picking ? '' : !card() ? 'Run done' : s.run.paused ? 'Run paused' : 'Run checking by itself';
    if (status.textContent !== say) status.textContent = say;
    afterDraw(); // the panel's size just changed; keep it inside the window
  }

  let queued = false;
  let afterDraw = () => {}; // set to redock once the drag code below has run
  let scrolledTo = '';
  function schedule() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      found = null;
      drawBoxes();
      drawPanel();
      // Check run: bring the next unmarked row into view, once each.
      const first = [...focusIds()][0];
      if (first && scrolledTo !== `${s.run.i}:${first}`) {
        const el = document.querySelector(`[data-xray-id="${CSS.escape(first)}"]`);
        if (el) {
          el.scrollIntoView({ block: 'center', behavior: 'instant' }); // a page with smooth scrolling would animate every row
          scrolledTo = `${s.run.i}:${first}`;
        }
      }
      if (!timer && !busy && running()) timer = setTimeout(tick, ROW_MS);
    });
  }

  async function mark(id, status, note = panel.querySelector(`input[data-note="${CSS.escape(id)}"]`)?.value ?? '') {
    const res = await realFetch('/__xray/results', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id, person: s.user.id, role: s.user.role, status, note }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) s.problem = `Could not save: ${body.error ?? res.status}`;
    else {
      s.problem = '';
      (s.results[id] ??= {})[String(s.user.id)] = body;
      s.stale = s.stale.filter((k) => k !== `${id}|${s.user.id}`);
    }
    schedule();
  }

  // Loading sequence: one x-ray line sweeps the page and the title. Under it the page shows element outlines ("bones");
  // behind it the X-ray boxes appear.
  const scanEl = root.querySelector('.scan');
  let scanStart = 0;
  let beat = performance.now(); // start of the title's sweep cycle
  function scan() {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const outlines = [];
    for (const el of document.querySelectorAll(`[data-xray-id], ${INTERACTIVE}`)) {
      const r = el.getBoundingClientRect();
      if (!r.width && !r.height) continue;
      const o = document.createElement('div');
      Object.assign(o.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
      outlines.push(o);
    }
    scanEl.querySelector('.bones').replaceChildren(...outlines);
    const started = (scanStart = beat = performance.now());
    scanEl.hidden = false;
    host.dataset.scan = '';
    panel.querySelector('.title')?.style.setProperty('--s', '0s');
    panel.querySelector('.title')?.style.setProperty('--t', '0s');
    const timing = { duration: SCAN_MS, easing: 'steps(48)' };
    scanEl.querySelector('.bones').animate([{ clipPath: 'inset(0 94% 0 -6%)' }, { clipPath: 'inset(0 -6% 0 94%)' }], timing);
    scanEl.querySelector('.beam').animate([
      { transform: 'translateX(0)', opacity: 0 }, { opacity: 1, offset: 0.05 }, { opacity: 1, offset: 0.95 },
      { transform: 'translateX(calc(100vw - 4px))', opacity: 0 },
    ], timing);
    boxes.animate([{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0 0 0)' }], timing).finished.then(() => {
      if (scanStart !== started) return; // a newer scan is running
      scanEl.hidden = true;
      delete host.dataset.scan;
      scanStart = 0;
    });
  }

  function toggle(layer) {
    s.on[layer] = !s.on[layer];
    if (layer === 'all' && s.on.all) scan();
    save();
    schedule();
  }

  // Leave the current card with the marks it has; rows without one count as skipped (see tallyRun).
  // A card opened from the summary goes back to the summary.
  function leave(to) {
    const run = s.run;
    run.done[run.i] = run.marks;
    const next = run.back ? run.cards.length : to;
    Object.assign(run, { i: next, marks: run.done[next] ?? {}, moved: null, back: false }); // a card seen before keeps its marks
  }

  // The automatic run. Every ROW_MS it judges the top unmarked row of the current card (the one flashing) and saves the
  // verdict. A row it can't judge is marked 'needs' for a person, and it moves on.
  let timer = 0;
  let busy = 0; // saves under way, the run's and a person's: a count, so one ending does not free the other
  let lastChange = performance.now(); // the app's last DOM change
  let seen = { i: -1 };
  // Calls the app makes through XMLHttpRequest (axios and others): the page is not still while one is open.
  let xhrs = 0;
  const xhrSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function (...args) {
    // Counted before send: a synchronous call ends inside it.
    const done = () => xhrs--;
    xhrs++;
    this.addEventListener('loadend', done, { once: true });
    try {
      return xhrSend.apply(this, args);
    } catch (e) {
      this.removeEventListener('loadend', done);
      done();
      throw e;
    }
  };
  async function tick() {
    timer = 0;
    if (busy || !running() || root.activeElement?.matches('input[data-note]')) return; // never under someone typing a note
    const run = s.run;
    const c = card();
    const i = run.i;
    if (!signedInFor(c)) {
      if (run.moved !== i) return goNext();
      // The run already signed in for this card and it did not take: stop and say so.
      run.paused = true;
      s.problem = `Not signed in as ${standIn(c).name}. Sign in, then resume.`;
      saveRun();
      return schedule();
    }
    const step = runStep({ rows: c.rows, marks: run.marks, off: !!c.route && !routeMatches(c.route, s.path), href: routeHref(c.route), bounced: !!bounced(c) });
    if (step.go) return goNext();
    const now = performance.now();
    if (seen.i !== i) seen = { i, at: now, still: false, capped: false };
    if (!seen.still) {
      // Late-loading buttons must not be judged missing, nor a late leak judged hidden.
      const still = now - lastChange >= SETTLE_MS && !xhrs && !s.calls.some((x) => x.status === '…');
      seen.capped = !still && now - seen.at >= SETTLE_MAX;
      if (!still && !seen.capped) return void (timer = setTimeout(tick, 100));
      seen.still = true;
    }
    for (const id of step.needs ?? []) run.marks[id] = { status: 'needs' };
    if (step.judge) {
      const row = step.judge;
      // A wrapper with display: contents has no box of its own; its children do.
      // On the page as the outlines see it: a box with a size, not visibility: hidden.
      const visible = (el) => { const r = el.getBoundingClientRect(); return !!(r.width || r.height) && getComputedStyle(el).visibility !== 'hidden'; };
      const found = [...document.querySelectorAll(`[data-xray-id="${CSS.escape(row.id)}"]`)].some((el) => visible(el) || [...el.querySelectorAll('*')].some(visible));
      // The page never went still: "not on the page" may only mean "not yet", so nothing passes as hidden.
      const v = seen.capped && !found ? null : verdict({ expect: row.expect, found });
      const note = v === 'fail' ? `auto: shows for ${run.levels[c.level].roles.join(' + ')}, should be hidden` : `auto: ${found ? 'on the page' : 'not on the page'}`;
      if (v) {
        busy++;
        await mark(row.id, v, note).catch((e) => (s.problem = `Could not save: ${e.message}`));
        busy--;
        if (s.run !== run || run.i !== i) return; // stopped or moved on meanwhile
        if (s.problem) run.paused = true; // not saved: stop here and say so
        else run.marks[row.id] ??= { status: v, note }; // a person's mark wins
      } else run.marks[row.id] = { status: 'needs' };
    }
    if (!run.paused && c.rows.every((row) => run.marks[row.id])) {
      leave(i + 1);
      saveRun();
      return goNext();
    }
    saveRun();
    schedule();
  }

  // Alt+] / Alt+[: the first card of the next or previous level, signed in as its stand-in on this same page.
  async function jumpLevel(dir) {
    const run = s.run;
    const at = card()?.level ?? run.levels.length;
    const target = at + dir;
    if (target < 0) return;
    const to = run.cards.findIndex((c) => c.level >= target);
    if (dir < 0 && to === -1) return;
    if (dir < 0) {
      if (card()) run.done[run.i] = run.marks;
      Object.assign(run, { i: to, marks: run.done[to] ?? {}, moved: null, paused: true }); // going back is a person's move
    }
    else leave(to === -1 ? run.cards.length : to);
    saveRun();
    goNext();
  }

  // Take the tester to where the current card is checked: sign in as its stand-in, open its page.
  // Once per card, so a page that level can't open (the app redirects) never loops; the buttons stay as a fallback.
  function goNext() {
    const run = s.run;
    const c = card();
    if (!c || run.moved === run.i) return schedule();
    const href = c.route && !routeMatches(c.route, s.path) ? routeHref(c.route) : null;
    if (signedInFor(c) && !href) return schedule();
    run.moved = run.i;
    saveRun();
    leaving = true;
    if (!signedInFor(c)) return signIn(standIn(c).id, href ?? location.href);
    location.assign(href);
  }

  async function signIn(id, href) {
    try {
      await adapter.signInAs(id);
      location.assign(href);
    } catch (err) {
      leaving = false;
      s.problem = `Sign-in failed: ${err.message}`;
      schedule();
    }
  }

  async function runAct(act, t) {
    const run = s.run;
    const c = card();
    if (act === 'run-start') s.run = { picking: true, roles: (adapter.roles ?? []).filter((role) => s.people.some((p) => p.role === role)), tester: s.user && { id: s.user.id, name: s.user.name }, levels: [], cards: [], i: 0, marks: {}, done: {}, paused: false };
    if (act === 'run-stop') s.run = null;
    if (act === 'run-copy' || act === 'run-file') {
      const text = reportText({ ...tallyRun(run), calls: s.calls });
      try {
        if (act === 'run-copy') {
          await navigator.clipboard.writeText(text);
          Object.assign(run, { sent: 'Copied.', sentText: null });
        } else {
          // File as the person who started the run, not the stand-in signed in at the end.
          if (run.tester && s.user?.id !== run.tester.id) {
            await adapter.signInAs(run.tester.id);
            s.user = await adapter.currentUser();
          }
          run.sent = `Filed${(await adapter.fileBug(text)) ?? ''}.`;
        }
      } catch (err) {
        run.sent = `Didn't work: ${err.message}`;
        if (act === 'run-copy') run.sentText = text; // shown to copy by hand
      }
    }
    if (act === 'run-go') {
      // A new run wipes old results so the checklist starts at zero too.
      const cleared = await realFetch('/__xray/results', { method: 'DELETE' }).catch(() => null);
      if (!cleared?.ok) {
        s.problem = "Couldn't clear old results; run not started.";
        s.run = null;
        saveRun();
        return schedule();
      }
      Object.assign(s, { results: {}, stale: [] });
      // adapter.roles lists the most access first; a run climbs from the least.
      const roles = [...(adapter.roles ?? [])].reverse().filter((role) => run.roles.includes(role));
      const levels = buildLevels({ items: s.items, roles, roleDefaults: adapter.roleDefaults ?? {}, people: s.people });
      seen = { i: -1 }; // a new run waits for the page again
      Object.assign(run, { picking: false, levels, cards: buildCards({ items: s.items, levels, results: s.results, stale: s.stale }) });
      saveRun();
      return goNext();
    }
    if (act === 'run-level') return jumpLevel(1);
    if (act === 'run-pause') {
      run.paused = !run.paused;
      saveRun();
      return schedule();
    }
    if (act === 'run-open') {
      // A needs-you row from the summary: back to its card, as its stand-in, with a person driving.
      const k = Number(t.dataset.card);
      Object.assign(run, { i: k, marks: run.done[k] ?? {}, moved: null, paused: true, back: true, sent: null, sentText: null });
      saveRun();
      return goNext();
    }
    if (act === 'run-next') {
      leave(run.i + 1);
      saveRun();
      return goNext();
    }
    if (act === 'run-mark') {
      const note = panel.querySelector(`input[data-note="${CSS.escape(t.dataset.id)}"]`)?.value ?? '';
      const i = run.i;
      busy++; // the automatic run must not judge this row while a person's mark is being saved
      await mark(t.dataset.id, t.dataset.status).finally(() => busy--);
      if (s.run !== run || run.i !== i || s.problem) return schedule(); // stopped, moved on, or not saved: nothing to add
      run.marks[t.dataset.id] = { status: t.dataset.status, note };
      if (c.rows.every((row) => !open(row.id))) {
        leave(run.i + 1); // card done: on to the next one
        saveRun();
        return goNext();
      }
    }
    saveRun();
    if (act === 'run-route') return location.assign(routeHref(c.route));
    if (act === 'run-signin') return signIn(standIn(c).id, routeHref(c.route) ?? location.href);
    schedule();
  }

  panel.addEventListener('click', (e) => {
    const t = e.target.closest('button');
    if (t?.dataset.act?.startsWith('run-')) return runAct(t.dataset.act, t);
    if (t?.dataset.act === 'all') toggle('all');
    if (t?.dataset.act === 'key-set') {
      s.recording = s.recording === t.dataset.id ? null : t.dataset.id;
      schedule();
    }
    if (t?.dataset.act === 'key-clear' || t?.dataset.act === 'key-reset') {
      if (t.dataset.act === 'key-clear') myKeys[t.dataset.id] = '';
      else for (const k of Object.keys(myKeys)) delete myKeys[k];
      localStorage.setItem(KEY_STORE, JSON.stringify(myKeys));
      schedule();
    }
    if (t?.dataset.act === 'page') {
      s.page = s.page === t.dataset.page ? null : t.dataset.page || null; // the same button again goes back
      s.recording = null;
      schedule();
    }
    if (t?.dataset.act === 'layer') toggle(t.dataset.layer);
    if (t?.dataset.act === 'mark') {
      if (!s.user) s.problem = 'Sign in as someone first.';
      else mark(t.dataset.id, t.dataset.status);
      schedule();
    }
  });
  panel.addEventListener('change', async (e) => {
    const t = e.target;
    if (t.dataset.runRole) {
      s.run.roles = (adapter.roles ?? []).filter((role) => (role === t.dataset.runRole ? t.checked : s.run.roles.includes(role)));
      saveRun();
    }
    if (t.dataset.act === 'person' && t.value) {
      try {
        await adapter.signInAs(t.value);
        location.reload();
      } catch (err) {
        s.problem = `Sign-in failed: ${err.message}`;
        schedule();
      }
    }
  });
  panel.addEventListener('focusout', () => setTimeout(schedule));
  panel.addEventListener('toggle', (e) => {
    const key = e.target.dataset?.fold;
    if (key) e.target.open ? openRows.add(key) : openRows.delete(key);
  }, true); // toggle doesn't bubble

  // Drag the panel by its header. Near a window edge it sticks flush to it (magnetic) while you drag; docked to the
  // right or bottom it stays anchored there as the panel or window changes size. The spot is kept between visits.
  const POS = 'xray-pos';
  const SNAP = 24;
  // A saved spot is clamped to the window, so a smaller window never hides the panel.
  const dock = (p) => {
    const { width, height } = panel.getBoundingClientRect();
    const fit = (v, max) => `${Math.max(0, Math.min(v, max))}px`;
    Object.assign(panel.style, {
      left: p.x === 'right' ? 'auto' : fit(p.x, innerWidth - width), right: p.x === 'right' ? '0' : 'auto',
      top: p.y === 'bottom' ? 'auto' : fit(p.y, innerHeight - height), bottom: p.y === 'bottom' ? '0' : 'auto',
    });
  };
  const snap = (x, y) => {
    const { width, height } = panel.getBoundingClientRect();
    const [maxX, maxY] = [innerWidth - width, innerHeight - height];
    return {
      x: x >= maxX - SNAP ? 'right' : Math.max(0, x) < SNAP ? 0 : Math.round(x),
      y: y >= maxY - SNAP ? 'bottom' : Math.max(0, y) < SNAP ? 0 : Math.round(y),
    };
  };
  const savedPos = () => JSON.parse(localStorage.getItem(POS) ?? 'null');
  const redock = () => { const p = savedPos(); if (p) dock(p); };
  redock();
  afterDraw = redock;
  addEventListener('resize', redock);
  panel.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !panel.firstElementChild?.contains(e.target) || e.target.closest('button, input, select')) return;
    const r = panel.getBoundingClientRect();
    const [dx, dy] = [e.clientX - r.left, e.clientY - r.top];
    let pos = null;
    const move = (m) => dock((pos = snap(m.clientX - dx, m.clientY - dy)));
    const end = () => {
      panel.removeEventListener('pointermove', move);
      if (pos) localStorage.setItem(POS, JSON.stringify(pos));
    };
    panel.setPointerCapture(e.pointerId);
    panel.addEventListener('pointermove', move);
    panel.addEventListener('pointerup', end, { once: true });
    panel.addEventListener('pointercancel', end, { once: true });
    e.preventDefault();
  });
  // Every action can have a key; the tester's own choices live in localStorage, defaults in keys.js.
  function runKey(id) {
    const run = s.run;
    const c = run && !run.picking ? card() : null;
    if (id === 'all') toggle('all');
    else if (LAYERS.includes(id)) toggle(id);
    else if (id === 'keys' || id === 'menu' || id === 'network') s.page = s.page === id ? null : id;
    else if (id === 'scan') scan();
    else if (id === 'run-start') {
      runAct('run-start').then(() => runAct('run-go')); // a fresh run with every role, no picker
    } else if (id === 'pass' || id === 'fail') {
      if (focusIds().size) runAct('run-mark', { dataset: { id: [...focusIds()][0], status: id } }); // the top unmarked row
    } else if (id === 'level-prev' || id === 'level-next') {
      if (run && !run.picking) jumpLevel(id === 'level-next' ? 1 : -1);
    } else if (id === 'run-next' || id === 'run-signin' || id === 'run-route') {
      if (c && (id === 'run-next' || (id === 'run-signin' ? !signedInFor(c) : routeHref(c.route)))) runAct(id);
    } else if (id === 'run-copy' || id === 'run-file') {
      if (run && !run.picking && !c && (id === 'run-copy' || adapter.fileBug)) runAct(id);
    } else if (id === 'run-pause') {
      if (c) runAct(id);
    } else if (id === 'run-stop') {
      if (run) runAct(id);
    } else if (id === 'checked') {
      const key = c ? `r:${run.i}` : 'c';
      if (openRows.has(key)) openRows.delete(key);
      else openRows.add(key);
    } else if (id.startsWith('dock-')) {
      // up/down moves to the top or bottom edge, left/right to that side; two presses reach any corner.
      const [axis, to] = { 'dock-top': ['y', 0], 'dock-bottom': ['y', 'bottom'], 'dock-left': ['x', 0], 'dock-right': ['x', 'right'] }[id];
      const b = panel.getBoundingClientRect();
      const now = savedPos() ?? { x: 'right', y: 'bottom' };
      const pos = { x: now.x ?? Math.round(b.left), y: now.y ?? Math.round(b.top), [axis]: to };
      dock(pos);
      localStorage.setItem(POS, JSON.stringify(pos));
    }
    schedule();
  }

  addEventListener('keydown', (e) => {
    const combo = comboOf(e);
    if (!combo) return;
    if (s.recording) {
      if (e.code !== 'Escape') {
        const taken = actionFor(keyMap(), combo);
        if (taken && taken !== s.recording) myKeys[taken] = ''; // one key, one action
        myKeys[s.recording] = combo;
        localStorage.setItem(KEY_STORE, JSON.stringify(myKeys));
      }
      s.recording = null;
      e.preventDefault();
      return schedule();
    }
    const id = actionFor(keyMap(), combo);
    if (!id) return;
    // A key with no Ctrl/Alt/Cmd never fires while typing in a field.
    const target = e.composedPath()[0];
    if (!/Ctrl|Alt|Meta/.test(combo) && target?.closest?.('input, textarea, select, [contenteditable]')) return;
    e.preventDefault();
    runKey(id);
  });
  new MutationObserver((muts) => {
    if (muts.some((m) => m.target !== host)) lastChange = performance.now(); // the overlay's own changes don't count
    schedule();
  }).observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
  addEventListener('scroll', schedule, true);
  addEventListener('resize', schedule);

  const problems = [];
  await Promise.all([
    realFetch('/__xray/state')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`/__xray/state answered ${r.status}; is xrayPlugin() in vite.config?`))))
      .then((st) => Object.assign(s, { items: st.items, errors: st.errors, results: st.results, stale: st.stale, loaded: true })),
    Promise.resolve(adapter.currentUser()).then((u) => (s.user = u)),
    Promise.resolve(adapter.listPeople()).then((p) => (s.people = p)),
  ].map((p) => p.catch((e) => problems.push(e.message))));
  s.problem = problems.join(' ');
  // No checklist (the state call failed): the run is kept and waits for a reload; it can't be checked or judged now.
  if (s.loaded) {
    if (s.run && !validRun(s.run, new Set(s.items.map((x) => x.id)))) {
      s.run = null; // left by another checklist
      saveRun();
    }
    ready = true;
  }
  schedule();
  if (s.on.all) requestAnimationFrame(scan);
}
