// Parses xray/checklist.md: '## <route>' headings, then '- [<id>] gate: <gate>. hide: a, b. show: c. <description>' items.
const ID = /^[a-z0-9_-]+(\.[a-z0-9_-]+)+$/;
const GATE_PART = /^(perm|role):[a-z0-9_]+$/;

export function parseChecklist(md) {
  const items = [];
  const errors = [];
  let route = null;
  md.split(/\r?\n/).forEach((line, i) => {
    const heading = line.match(/^##\s+(\S+)/);
    if (heading) {
      route = heading[1];
      return;
    }
    const m = line.match(/^\s*-\s+\[([^\]]+)\]\s*(.*)$/);
    if (!m) return;
    const [, id, text] = m;
    const where = `line ${i + 1}`;
    if (!ID.test(id)) errors.push(`${where}: id "${id}" must be <page>.<thing>, lowercase, dot-separated`);
    if (items.some((x) => x.id === id)) errors.push(`${where}: duplicate id "${id}"`);
    if (!route) errors.push(`${where}: "${id}" has no '## <route>' heading above it`);
    const gate = text.match(/\bgate:\s*(\S+?)\.?(?=\s|$)/)?.[1] ?? null;
    if (gate && !gate.split('|').every((p) => GATE_PART.test(p))) {
      errors.push(`${where}: gate "${gate}" must be perm:<key> or role:<role>, joined by |`);
    }
    const list = (key) =>
      // Ends at a period or the end of the line; role keys are lowercase, so 'Client' still means client.
      text.match(new RegExp(`\\b${key}:\\s*([a-z0-9_, ]+?)\\s*(?:\\.|$)`, 'i'))?.[1].toLowerCase().split(',').map((s) => s.trim()).filter(Boolean) ?? [];
    items.push({ id, route, gate, show: list('show'), hide: list('hide'), text });
  });
  return { items, errors };
}

// '/events/:id' matches '/events/42'; '*' matches every route.
export function routeMatches(route, path) {
  if (route === '*') return true;
  const pattern = route
    .split('/')
    .map((s) => (s.startsWith(':') ? '[^/]+' : s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
    .join('/');
  return new RegExp(`^${pattern}/?$`).test(path);
}
