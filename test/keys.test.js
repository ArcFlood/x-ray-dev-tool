import test from 'node:test';
import assert from 'node:assert/strict';
import { ACTIONS, comboOf, keyLabel, bindings, actionFor } from '../runtime/keys.js';

test('a key press becomes a combo; modifier keys alone do not', () => {
  assert.equal(comboOf({ code: 'KeyX', altKey: true }), 'Alt+KeyX');
  assert.equal(comboOf({ code: 'ArrowUp', ctrlKey: true, altKey: true }), 'Ctrl+Alt+ArrowUp');
  assert.equal(comboOf({ code: 'KeyK', metaKey: true, shiftKey: true }), 'Shift+Meta+KeyK');
  assert.equal(comboOf({ code: 'AltLeft', altKey: true }), null);
});

test('combos read the way a keyboard does', () => {
  assert.equal(keyLabel('Alt+KeyX'), 'Alt+X');
  assert.equal(keyLabel('Alt+Digit3'), 'Alt+3');
  assert.equal(keyLabel('Alt+BracketLeft'), 'Alt+[');
  assert.equal(keyLabel('Ctrl+Alt+ArrowUp'), 'Ctrl+Alt+↑');
  assert.equal(keyLabel('Meta+Slash'), 'Cmd+/');
  assert.equal(keyLabel(''), '');
});

test('saved choices override defaults; an empty one clears it; new actions start empty', () => {
  const b = bindings({ all: 'Alt+KeyZ', pass: '' });
  assert.equal(b.all, 'Alt+KeyZ');
  assert.equal(b.pass, '');
  assert.equal(b.fail, 'Alt+KeyF');
  assert.equal(b['run-copy'], '');
  assert.equal(b['run-pause'], 'Alt+KeyP');
  assert.equal(actionFor(b, 'Alt+KeyZ'), 'all');
  assert.equal(actionFor(b, 'Alt+KeyX'), null);
  assert.equal(actionFor(b, ''), null);
  assert.ok(ACTIONS.every(([id, label]) => id && label));
});
