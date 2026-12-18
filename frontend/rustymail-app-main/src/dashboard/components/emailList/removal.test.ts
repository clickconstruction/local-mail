// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

// Run with: node --test src/dashboard/components/emailList/removal.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { folderLeaf, isAlreadyInTrash, isDeleteKey, nextAfterRemoval } from './removal.ts';

const list = [{ uid: 30 }, { uid: 20 }, { uid: 10 }];

test('the mail below takes the removed mail’s place', () => {
  assert.deepEqual(nextAfterRemoval(list, 30), { mail: { uid: 20 }, position: 0 });
  assert.deepEqual(nextAfterRemoval(list, 20), { mail: { uid: 10 }, position: 1 });
});

test('removing the last mail opens the one above it', () => {
  assert.deepEqual(nextAfterRemoval(list, 10), { mail: { uid: 20 }, position: 1 });
});

test('removing the only mail, or one not in the list, opens nothing', () => {
  assert.equal(nextAfterRemoval([{ uid: 7 }], 7), undefined);
  assert.equal(nextAfterRemoval(list, 99), undefined);
  assert.equal(nextAfterRemoval([], 1), undefined);
});

test('the Mac delete key and fn+delete both ask to delete', () => {
  assert.equal(isDeleteKey({ key: 'Backspace' }), true);
  assert.equal(isDeleteKey({ key: 'Delete' }), true);
  assert.equal(isDeleteKey({ key: 'd' }), false);
});

test('a press on the open mail’s text or a button still deletes', () => {
  assert.equal(isDeleteKey({ key: 'Backspace' }, { tagName: 'DIV' }), true);
  assert.equal(isDeleteKey({ key: 'Backspace' }, { tagName: 'BUTTON' }), true);
  assert.equal(isDeleteKey({ key: 'Backspace' }, { tagName: 'BODY' }), true);
});

test('a press inside a field is typing, not deleting', () => {
  assert.equal(isDeleteKey({ key: 'Backspace' }, { tagName: 'INPUT' }), false);
  assert.equal(isDeleteKey({ key: 'Backspace' }, { tagName: 'textarea' }), false);
  assert.equal(isDeleteKey({ key: 'Delete' }, { tagName: 'SELECT' }), false);
  assert.equal(isDeleteKey({ key: 'Backspace' }, { tagName: 'DIV', isContentEditable: true }), false);
});

test('a modifier or a held key does not delete', () => {
  assert.equal(isDeleteKey({ key: 'Backspace', metaKey: true }), false);
  assert.equal(isDeleteKey({ key: 'Backspace', ctrlKey: true }), false);
  assert.equal(isDeleteKey({ key: 'Backspace', altKey: true }), false);
  assert.equal(isDeleteKey({ key: 'Backspace', shiftKey: true }), false);
  assert.equal(isDeleteKey({ key: 'Backspace', repeat: true }), false);
});

test('a folder is named by the last part of its path', () => {
  assert.equal(folderLeaf('Deleted'), 'Deleted');
  assert.equal(folderLeaf('INBOX.Trash'), 'Trash');
  assert.equal(folderLeaf('[Gmail]/Trash'), 'Trash');
});

test('only the server saying the mail is in Trash already leads to deleting for good', () => {
  assert.equal(isAlreadyInTrash(new Error('Bad request: The mail is already in Trash.')), true);
  assert.equal(isAlreadyInTrash(new Error('The mail is already in Trash.')), true);
  assert.equal(isAlreadyInTrash(new Error('Bad request: This account has no trash folder.')), false);
  assert.equal(isAlreadyInTrash(new Error('Not found: Mail 7 is no longer in INBOX.')), false);
  assert.equal(isAlreadyInTrash('The mail is already in Trash.'), false);
});
