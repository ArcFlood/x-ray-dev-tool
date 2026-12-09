// Spread onto an element: <button {...xray({ id: 'requests.new-button', gate: 'perm:coordinate_events' })}>.
// Vite turns import.meta.env.DEV into false in builds, so production gets () => ({}) and no data-xray-* strings.
export const xray = import.meta.env.DEV
  ? ({ id, gate, note }) => ({
      'data-xray-id': id,
      ...(gate && { 'data-xray-gate': gate }),
      ...(note && { 'data-xray-note': note }),
    })
  : () => ({});
