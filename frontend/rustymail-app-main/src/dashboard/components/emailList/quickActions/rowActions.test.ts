// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

// Run with: node --test src/dashboard/components/emailList/quickActions/rowActions.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keyForAction } from '../../process/processLogic.ts';
import { ROW_ACTION_GROUPS, STRIP_ACTIONS, keyCapFor, keyIsTaken, keyTargetUid, rowActionForKey } from './rowActions.ts';

const all = ROW_ACTION_GROUPS.flat();

test('the strip shows Reply, Task and Move, and Delete last', () => {
  assert.deepEqual(STRIP_ACTIONS.map((spec) => spec.action), ['reply', 'task', 'move', 'trash']);
});

test('the More menu lists every action, the strip’s included, each once', () => {
  const actions = all.map((spec) => spec.action);
  assert.equal(new Set(actions).size, actions.length);
  for (const spec of STRIP_ACTIONS) assert.ok(actions.includes(spec.action));
  assert.equal(all[all.length - 1].action, 'trash');
});

test('each action’s key is the Process screen’s key for the same decision', () => {
  assert.equal(keyCapFor('reply'), keyForAction('respond'));
  assert.equal(keyCapFor('forward'), keyForAction('forward'));
  assert.equal(keyCapFor('task'), keyForAction('defer'));
  assert.equal(keyCapFor('waiting'), keyForAction('delegate'));
  assert.equal(keyCapFor('move'), keyForAction('file'));
});

test('no two actions share a key, and every action has a name and a key', () => {
  const caps = all.map((spec) => keyCapFor(spec.action));
  assert.equal(new Set(caps).size, caps.length);
  for (const spec of all) {
    assert.ok(spec.label.length > 0);
    assert.ok(keyCapFor(spec.action).length > 0);
  }
});

test('the key drawn beside an action is the key that asks for it', () => {
  for (const spec of all.filter((candidate) => candidate.action !== 'trash')) {
    assert.equal(rowActionForKey({ key: keyCapFor(spec.action) }), spec.action);
    assert.equal(rowActionForKey({ key: keyCapFor(spec.action).toLowerCase() }), spec.action);
  }
});

test('the delete key asks for Delete, as it always has', () => {
  assert.equal(rowActionForKey({ key: 'Backspace' }), 'trash');
  assert.equal(rowActionForKey({ key: 'Delete' }), 'trash');
  assert.equal(rowActionForKey({ key: 'Backspace', repeat: true }), null);
  assert.equal(rowActionForKey({ key: 'Backspace' }, { tagName: 'INPUT' }), null);
});

test('a letter is only typing while the keyboard is in a field', () => {
  assert.equal(rowActionForKey({ key: 'r' }, { tagName: 'INPUT' }), null);
  assert.equal(rowActionForKey({ key: 'r' }, { tagName: 'textarea' }), null);
  assert.equal(rowActionForKey({ key: 'r' }, { tagName: 'DIV', isContentEditable: true }), null);
  assert.equal(rowActionForKey({ key: 'r' }, { tagName: 'BUTTON' }), 'reply');
});

test('a key with Command, Control or Option, or a held key, is not a quick action', () => {
  assert.equal(rowActionForKey({ key: 'r', metaKey: true }), null);
  assert.equal(rowActionForKey({ key: 't', ctrlKey: true }), null);
  assert.equal(rowActionForKey({ key: 'f', altKey: true }), null);
  assert.equal(rowActionForKey({ key: 't', repeat: true }), null);
});

test('the Process screen’s other keys do nothing on a row', () => {
  for (const key of ['Enter', 's', 'z', 'u', 'x', ' ', 'ArrowDown']) {
    assert.equal(rowActionForKey({ key }), null);
  }
});

test('a key acts on the open mail', () => {
  assert.equal(keyTargetUid(null, 20, [30, 20, 10]), 20);
  assert.equal(keyTargetUid(undefined, 20, [30, 20, 10]), 20);
});

test('pointing at another row’s strip aims the keys at that row', () => {
  assert.equal(keyTargetUid(10, 20, [30, 20, 10]), 10);
  assert.equal(keyTargetUid(10, undefined, [30, 20, 10]), 10);
});

test('a row that has left the list is no longer the target', () => {
  assert.equal(keyTargetUid(10, 20, [30, 20]), 20);
  assert.equal(keyTargetUid(null, 20, [30, 10]), undefined);
  assert.equal(keyTargetUid(null, undefined, [30, 10]), undefined);
});

test('a compose window, a confirmation or an open menu owns its keys', () => {
  assert.equal(keyIsTaken('trash', { dialogs: 0, ownDialogs: 0, menus: 0 }), false);
  assert.equal(keyIsTaken('reply', { dialogs: 0, ownDialogs: 0, menus: 0 }), false);
  assert.equal(keyIsTaken('trash', { dialogs: 1, ownDialogs: 0, menus: 0 }), true);
  assert.equal(keyIsTaken('trash', { dialogs: 2, ownDialogs: 1, menus: 0 }), true);
  assert.equal(keyIsTaken('task', { dialogs: 0, ownDialogs: 0, menus: 1 }), true);
});

test('in the preview of a mail only the delete key acts', () => {
  const preview = { dialogs: 1, ownDialogs: 1, menus: 0 };
  assert.equal(keyIsTaken('trash', preview), false);
  for (const action of ['reply', 'forward', 'task', 'waiting', 'move'] as const) {
    assert.equal(keyIsTaken(action, preview), true);
  }
});
