// Keyboard shortcuts: every X-ray action, its default key (empty = none), and the tester's own choices.
// A combo is the modifiers in a fixed order plus KeyboardEvent.code, e.g. 'Ctrl+Alt+ArrowUp' (Alt is Option on a Mac).
export const ACTIONS = [
  ['all', 'Show or hide X-ray', 'Alt+KeyX'],
  ['perms', 'Layer: perms', 'Alt+Digit1'],
  ['checklist', 'Layer: checklist', 'Alt+Digit2'],
  ['unmarked', 'Layer: unmarked', 'Alt+Digit3'],
  ['network', 'Network page', 'Alt+Digit4'],
  ['menu', 'Menu', ''],
  ['keys', 'Keyboard shortcuts', 'Alt+Slash'],
  ['scan', 'Replay the page scan', ''],
  ['run-start', 'Start a run with every role', 'Alt+KeyR'],
  ['pass', 'Pass the top row', 'Alt+KeyE'],
  ['fail', 'Fail the top row', 'Alt+KeyF'],
  ['run-pause', 'Pause or resume the run', 'Alt+KeyP'],
  ['run-next', 'Next card', ''],
  ['level-prev', 'Previous level', 'Alt+BracketLeft'],
  ['level-next', 'Next level', 'Alt+BracketRight'],
  ['run-signin', "Sign in as the card's person", ''],
  ['run-route', "Go to the card's page", ''],
  ['run-stop', 'Stop the run', ''],
  ['run-copy', 'Copy the run as text', ''],
  ['run-file', 'File the run as a bug', ''],
  ['checked', 'Open or close Checked', ''],
  ['dock-top', 'Dock to the top', 'Ctrl+Alt+ArrowUp'],
  ['dock-bottom', 'Dock to the bottom', 'Ctrl+Alt+ArrowDown'],
  ['dock-left', 'Dock to the left', 'Ctrl+Alt+ArrowLeft'],
  ['dock-right', 'Dock to the right', 'Ctrl+Alt+ArrowRight'],
];

const MODS = [['Ctrl', 'ctrlKey'], ['Alt', 'altKey'], ['Shift', 'shiftKey'], ['Meta', 'metaKey']];

export function comboOf(e) {
  if (/^(Control|Alt|Shift|Meta|OS)/.test(e.code)) return null; // still holding modifiers
  return [...MODS.filter(([, k]) => e[k]).map(([name]) => name), e.code].join('+');
}

const NAMES = { Meta: 'Cmd', BracketLeft: '[', BracketRight: ']', Slash: '/', Backslash: '\\', Period: '.', Comma: ',',
  Semicolon: ';', Quote: "'", Minus: '-', Equal: '=', Backquote: '`', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' };
export const keyLabel = (combo) => combo.split('+').filter(Boolean)
  .map((p) => NAMES[p] ?? p.replace(/^(Key|Digit|Numpad)/, '')).join('+');

export const bindings = (saved = {}) => ({ ...Object.fromEntries(ACTIONS.map(([id, , key]) => [id, key])), ...saved });
export const actionFor = (b, combo) => (combo && Object.keys(b).find((id) => b[id] === combo)) || null;
