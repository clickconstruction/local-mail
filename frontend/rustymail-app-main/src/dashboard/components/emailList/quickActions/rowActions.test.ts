// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

// Run with: node --test src/dashboard/components/emailList/quickActions/rowActions.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keyForAction } from '../../process/processLogic.ts';
import { listSnoozeKey } from '../../snooze/snoozeKeys.ts';
import { ROW_ACTION_GROUPS, keyCapFor, keyIsTaken, keyTargetUid, rowActionForKey, rowActionGroupsFor, stripActionsFor } from './rowActions.ts';

const all = ROW_ACTION_GROUPS.flat();
const inInbox = { isAsleep: false };
const putAway = { isAsleep: true };
// The actions this file's listener answers: every one with a key except Delete and Snooze, which keep their own rules.
const lettered = all.filter((spec) => !['trash', 'snooze', 'wake'].includes(spec.action));

test('the strip shows Reply, Task and Move, and Delete last', () => {
  assert.deepEqual(stripActionsFor().map((spec) => spec.action), ['reply', 'task', 'move', 'trash']);
});

test('where mail can be snoozed the strip has Snooze before Move', () => {
  assert.deepEqual(stripActionsFor(inInbox).map((spec) => spec.action), ['reply', 'task', 'snooze', 'move', 'trash']);
  assert.deepEqual(stripActionsFor(putAway).map((spec) => spec.action), ['reply', 'task', 'snooze', 'move', 'trash']);
});

test('the More menu lists every action, the strip’s included, each once', () => {
  const actions = all.map((spec) => spec.action);
  assert.equal(new Set(actions).size, actions.length);
  for (const snooze of [undefined, inInbox, putAway]) {
    const offered = rowActionGroupsFor(snooze).flat().map((spec) => spec.action);
    for (const spec of stripActionsFor(snooze)) assert.ok(offered.includes(spec.action));
    assert.equal(offered[offered.length - 1], 'trash');
    assert.equal(rowActionGroupsFor(snooze).some((group) => group.length === 0), false);
  }
});

test('Snooze is offered only where mail can be snoozed, and bringing a mail back only while it is put away', () => {
  const offered = (snooze?: { isAsleep: boolean }) => rowActionGroupsFor(snooze).flat().map((spec) => spec.action);
  assert.equal(offered().includes('snooze'), false);
  assert.equal(offered().includes('wake'), false);
  assert.equal(offered(inInbox).includes('snooze'), true);
  assert.equal(offered(inInbox).includes('wake'), false);
  assert.equal(offered(putAway).includes('snooze'), true);
  assert.equal(offered(putAway).includes('wake'), true);
});

test('a mail already put away is offered a change of its time', () => {
  const labelOf = (snooze: { isAsleep: boolean }) => rowActionGroupsFor(snooze).flat().find((spec) => spec.action === 'snooze')?.label;
  assert.equal(labelOf(inInbox), 'Snooze');
  assert.equal(labelOf(putAway), 'Change snooze');
});

test('each action’s key is the Process screen’s key for the same decision', () => {
  assert.equal(keyCapFor('reply'), keyForAction('respond'));
  assert.equal(keyCapFor('forward'), keyForAction('forward'));
  assert.equal(keyCapFor('task'), keyForAction('defer'));
  assert.equal(keyCapFor('waiting'), keyForAction('delegate'));
  assert.equal(keyCapFor('move'), keyForAction('file'));
});

test('Snooze shows the key its own listener answers, and this one leaves that key alone', () => {
  assert.equal(keyCapFor('snooze'), 'S');
  assert.equal(listSnoozeKey({ key: 's' }), 'pick');
  assert.equal(rowActionForKey({ key: 's' }), null);
  assert.equal(rowActionForKey({ key: 'S' }), null);
});

test('no two actions share a key, and every action has a name', () => {
  const caps = all.map((spec) => keyCapFor(spec.action)).filter((cap) => cap !== undefined);
  assert.equal(new Set(caps).size, caps.length);
  for (const spec of all) assert.ok(spec.label.length > 0);
  // Only bringing a snoozed mail back has no key of its own in the list.
  assert.deepEqual(all.filter((spec) => keyCapFor(spec.action) === undefined).map((spec) => spec.action), ['wake']);
});

test('the key drawn beside an action is the key that asks for it', () => {
  for (const spec of lettered) {
    const cap = keyCapFor(spec.action);
    assert.ok(cap);
    assert.equal(rowActionForKey({ key: cap }), spec.action);
    assert.equal(rowActionForKey({ key: cap.toLowerCase() }), spec.action);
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
