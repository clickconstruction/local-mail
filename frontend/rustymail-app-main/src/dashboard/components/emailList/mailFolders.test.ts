// This Source Code Form is subject to the Mozilla Public License, v. 2.0.
// https://mozilla.org/MPL/2.0/

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { archiveFolder, missingTrash, trashChoices, trashKey, trashMove } from './mailFolders.ts';

const request = { account_id: 'owner@example.test', folder: 'INBOX', uids: [3, 7], outcome: 'trash' as const };

test('only the explicit pre-move rejection allows a Deleted lookup', () => {
  const message = 'Bad request: This account has no trash folder.';
  assert(missingTrash(400, message));
  assert(!missingTrash(500, message));
  assert(!missingTrash(400, 'Bad request: The mail is already in Trash.'));
  assert(!missingTrash(400, 'Move failed'));
});

test('Outlook Deleted is an existing-folder move with the same account and UIDs', () => {
  for (const name of ['Deleted', 'DELETED', 'INBOX.Deleted', 'INBOX/Deleted']) {
    assert.deepEqual(trashMove(request, ['Archive', name], ''), {
      ...request, outcome: 'file', to_folder: name, create_folder: false, remember: false,
    });
  }
});

test('absent, ambiguous and same-folder targets leave mail alone', () => {
  for (const folders of [[], ['Projects/Deleted'], ['Deleted', 'DELETED'], ['Archive'], ['Deleted drafts']]) {
    assert.throws(() => trashMove(request, folders, ''));
  }
  assert.throws(() => trashMove({ ...request, folder: 'Deleted' }, ['Deleted'], ''));
});

test('folder overrides are scoped and never silently replaced', () => {
  assert.notEqual(trashKey('work'), trashKey('personal'));
  assert.equal(trashMove(request, ['Corbeille', 'Deleted'], 'Corbeille').to_folder, 'Corbeille');
  assert.throws(() => trashMove(request, ['Deleted'], 'Corbeille'));
  assert.throws(() => trashMove(request, ['Archive'], 'Archive'));
  assert.deepEqual(trashChoices(['INBOX', 'INBOX.Archive', '[Gmail]/All Mail', 'Bin']), ['Bin']);
});

test('Archive needs an unambiguous destination and never substitutes Trash', () => {
  assert.equal(archiveFolder(['Trash', 'Archive', 'Deleted']), 'Archive');
  assert.equal(archiveFolder(['Archive', 'INBOX.Archive']), undefined);
  assert.equal(archiveFolder(['Trash', 'All Mail']), undefined);
});
