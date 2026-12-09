// X-ray overlay. Load only in dev: if (import.meta.env.DEV) import('./xray/runtime/index.js').then((m) => m.mount(adapter)).
import { expectVisible, rolesFor } from './gate.js';
import { routeMatches } from './checklist.js';

const LAYERS = ['gates', 'checklist', 'unmarked', 'network'];
const INTERACTIVE = 'button, a[href], input:not([type=hidden]), select, textarea, [role=button]';
const COLOR = { pass: '#15803d', fail: '#dc2626', unchecked: '#6b7280', stale: '#b45309', unmarked: '#ea580c' };
const STORE = 'xray-layers';

const STYLE = `
:host { all: initial; }
.boxes { position: fixed; inset: 0; pointer-events: none; z-index: 2147483646; }
.box { position: fixed; box-sizing: border-box; border: 2px solid; border-radius: 2px; }
.box.dashed { border-style: dashed; }
.box.low span { bottom: auto; top: 100%; border-radius: 0 0 2px 2px; }
.box span { position: absolute; left: -2px; bottom: 100%; max-width: 320px; padding: 1px 4px; font: 11px/1.4 system-ui, sans-serif;
  color: #fff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; border-radius: 2px 2px 0 0; }
.panel { position: fixed; right: 12px; bottom: 12px; width: 360px; max-height: 70vh; overflow: auto; z-index: 2147483647;
  font: 12px/1.4 system-ui, sans-serif; color: #111; background: #fff; border: 1px solid #999; border-radius: 6px;
  box-shadow: 0 4px 16px rgba(0,0,0,.25); }
.panel.closed { width: auto; overflow: visible; }
.panel > * { padding: 6px 10px; border-top: 1px solid #ddd; margin: 0; }
.panel > :first-child { border-top: 0; display: flex; gap: 8px; align-items: center; }
h2 { font-size: 12px; margin: 0 0 4px; }
ul { list-style: none; margin: 0; padding: 0; }
li { padding: 4px 0; border-top: 1px solid #eee; }
li:first-child { border-top: 0; }
.flag { color: ${COLOR.fail}; font-weight: 600; }
.muted { color: #555; }
.err { color: ${COLOR.fail}; }
button, select, input { font: inherit; }
button[aria-pressed="true"] { font-weight: 700; outline: 2px solid currentColor; }
label { margin-right: 8px; white-space: nowrap; }
code { font: 11px ui-monospace, monospace; }
`;

export async function mount(adapter) {
  const realFetch = window.fetch.bind(window);
  const host = document.createElement('div');
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `<style>${STYLE}</style><div class="boxes" aria-hidden="true"></div><section class="panel" aria-label="X-ray"></section>`;
  document.body.append(host);
  const boxes = root.querySelector('.boxes');
  const panel = root.querySelector('.panel');

  const saved = JSON.parse(localStorage.getItem(STORE) ?? 'null');
  const s = {
    on: saved ?? { all: true, gates: true, checklist: true, unmarked: false, network: true },
    user: null,
    people: [],
    items: [],
    errors: [],
    results: {},
    stale: [],
    calls: [],
    path: location.pathname,
    problem: '',
  };
  const shown = (layer) => s.on.all && s.on[layer];
  const save = () => localStorage.setItem(STORE, JSON.stringify(s.on));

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
    if (!r) return 'unchecked';
    return r.status === 'pass' && s.stale.includes(`${id}|${s.user.id}`) ? 'stale' : r.status;
  };
  const hue = (text) => [...text].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
  const gateColor = (gate) => (gate ? `hsl(${hue(gate)} 70% 38%)` : '#2563eb');

  function box(rect, color, label, dashed) {
    const b = document.createElement('div');
    b.className = `box${dashed ? ' dashed' : ''}${rect.top < 18 ? ' low' : ''}`; // no room above: label goes below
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
    for (const el of document.querySelectorAll('[data-xray-id]')) {
      const r = el.getBoundingClientRect();
      if (!r.width && !r.height) continue;
      const id = el.dataset.xrayId;
      const item = byId.get(id);
      const gate = el.dataset.xrayGate ?? item?.gate ?? null;
      const labels = [];
      let color = null;
      if (shown('gates')) {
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
      if (labels.length) box(r, color, labels.join(' · '));
    }
    if (shown('unmarked')) {
      for (const el of document.querySelectorAll(INTERACTIVE)) {
        if (el.hasAttribute('data-xray-id')) continue;
        const r = el.getBoundingClientRect();
        if (r.width || r.height) box(r, COLOR.unmarked, 'unmarked', true);
      }
    }
  }

  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

  function panelHtml() {
    if (!s.on.all) return `<div><button data-act="all" aria-pressed="false">X-ray</button><span class="muted">Alt+X</span></div>`;
    const byRole = {};
    for (const p of s.people) (byRole[p.role] ??= []).push(p);
    const present = new Set([...document.querySelectorAll('[data-xray-id]')].map((el) => el.dataset.xrayId));
    const here = s.items.filter((i) => present.has(i.id) || (i.route && routeMatches(i.route, s.path)));
    const u = s.user;
    const rows = here.map((i) => {
      const st = statusOf(i.id);
      const expected = u ? expectVisible(i, u) : null;
      const isHere = present.has(i.id);
      const flag = u && isHere && !expected ? 'present but should be hidden' : u && !isHere && expected ? 'missing: should be visible' : '';
      const buttons = ['pass', 'fail', 'unchecked']
        .map((v) => `<button data-act="mark" data-id="${esc(i.id)}" data-status="${v}" aria-pressed="${st === v || (v === 'pass' && st === 'stale')}">${v}</button>`)
        .join(' ');
      const opens = i.gate ? rolesFor(i.gate, adapter.roleDefaults ?? {}).join(', ') || 'overrides only' : 'everyone';
      return `<li><code>${esc(i.id)}</code> <span style="color:${COLOR[st]}">${st}</span>${isHere ? '' : ' <span class="muted">(hidden)</span>'}
        <div class="muted">Opens for: ${esc(opens)}</div>
        ${flag ? `<div class="flag">${flag}</div>` : ''}<div class="muted">${esc(i.text)}</div>
        <div>${buttons} <input data-note="${esc(i.id)}" aria-label="Note for ${esc(i.id)}" placeholder="note" size="14"
          value="${esc(s.results[i.id]?.[String(u?.id)]?.note ?? '')}"></div></li>`;
    });
    return `
      <div><strong>X-ray</strong>
        <button data-act="all" aria-pressed="true" title="Alt+X">Hide</button></div>
      <div role="group" aria-label="Layers">${LAYERS.map((l, n) => `<label><input type="checkbox" data-layer="${l}" ${s.on[l] ? 'checked' : ''}> ${l} <span class="muted">Alt+${n + 1}</span></label>`).join('')}</div>
      <div><label>Sign in as <select data-act="person">
        ${u ? '' : '<option value="">…</option>'}
        ${Object.entries(byRole).map(([role, ps]) => `<optgroup label="${esc(role)}">${ps.map((p) => `<option value="${esc(p.id)}" ${String(p.id) === String(u?.id) ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</optgroup>`).join('')}
        </select></label>
        ${u ? `<div class="muted">${esc(u.name ?? u.id)} · ${esc(u.role)} · perms: ${esc(u.perms.join(', ') || 'none')}</div>` : ''}</div>
      ${s.problem ? `<p class="err" role="alert">${esc(s.problem)}</p>` : ''}
      ${s.errors.length ? `<ul class="err">${s.errors.map((e) => `<li>${esc(e)}</li>`).join('')}</ul>` : ''}
      ${shown('checklist') ? `<div><h2>Checklist · <code>${esc(s.path)}</code></h2>${rows.length ? `<ul>${rows.join('')}</ul>` : '<p class="muted">No items for this route.</p>'}</div>` : ''}
      ${shown('network') ? `<div><h2>API calls</h2>${s.calls.length ? `<ul>${s.calls.map((c) => `<li><code>${esc(c.method)} ${esc(c.path)}</code> <span ${c.status >= 400 || c.status === 'error' ? 'class="flag"' : 'class="muted"'}>${esc(c.status)}</span></li>`).join('')}</ul>` : '<p class="muted">None yet.</p>'}</div>` : ''}`;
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
    if (focusKey) [...panel.querySelectorAll('button, input, select')].find((el) => JSON.stringify(el.dataset) === focusKey)?.focus();
  }

  let queued = false;
  function schedule() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      drawBoxes();
      drawPanel();
    });
  }

  async function mark(id, status) {
    const note = panel.querySelector(`input[data-note="${CSS.escape(id)}"]`)?.value ?? '';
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

  function toggle(layer) {
    s.on[layer] = !s.on[layer];
    save();
    schedule();
  }

  panel.addEventListener('click', (e) => {
    const t = e.target.closest('button');
    if (t?.dataset.act === 'all') toggle('all');
    if (t?.dataset.act === 'mark') {
      if (!s.user) s.problem = 'Sign in as someone first.';
      else mark(t.dataset.id, t.dataset.status);
      schedule();
    }
  });
  panel.addEventListener('change', async (e) => {
    const t = e.target;
    if (t.dataset.layer) toggle(t.dataset.layer);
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
  addEventListener('keydown', (e) => {
    if (!e.altKey || e.ctrlKey || e.metaKey) return;
    const n = e.code.startsWith('Digit') ? Number(e.code.slice(5)) : 0;
    if (e.code === 'KeyX') toggle('all');
    else if (n >= 1 && n <= LAYERS.length) toggle(LAYERS[n - 1]);
    else return;
    e.preventDefault();
  });
  new MutationObserver(schedule).observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
  addEventListener('scroll', schedule, true);
  addEventListener('resize', schedule);

  const problems = [];
  await Promise.all([
    realFetch('/__xray/state')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`/__xray/state answered ${r.status}; is xrayPlugin() in vite.config?`))))
      .then((st) => Object.assign(s, { items: st.items, errors: st.errors, results: st.results, stale: st.stale })),
    Promise.resolve(adapter.currentUser()).then((u) => (s.user = u)),
    Promise.resolve(adapter.listPeople()).then((p) => (s.people = p)),
  ].map((p) => p.catch((e) => problems.push(e.message))));
  s.problem = problems.join(' ');
  schedule();
}
