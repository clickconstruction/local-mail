// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

// Run with: node --test src/dashboard/components/folderTree/folderPane.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_FOLDER_PANE, MAX_FOLDER_PANE_WIDTH, MIN_FOLDER_PANE_WIDTH,
  draggedFolderPane, folderPaneFrom, toggledFolderPane,
} from './folderPane.ts';

test('a pane nobody has touched is open at its own width', () => {
  assert.deepEqual(folderPaneFrom(null), { width: null, open: true });
  assert.deepEqual(folderPaneFrom(''), DEFAULT_FOLDER_PANE);
});

test('a stored pane comes back as it was left', () => {
  assert.deepEqual(folderPaneFrom('{"width":240,"open":false}'), { width: 240, open: false });
  assert.deepEqual(folderPaneFrom('{"width":null,"open":false}'), { width: null, open: false });
});

test('a stored value that makes no sense is the default, and a width out of range is brought in', () => {
  assert.deepEqual(folderPaneFrom('not json'), DEFAULT_FOLDER_PANE);
  assert.deepEqual(folderPaneFrom('null'), DEFAULT_FOLDER_PANE);
  assert.deepEqual(folderPaneFrom('7'), DEFAULT_FOLDER_PANE);
  assert.deepEqual(folderPaneFrom('{"width":"wide"}'), { width: null, open: true });
  assert.deepEqual(folderPaneFrom('{"width":9000,"open":true}'), { width: MAX_FOLDER_PANE_WIDTH, open: true });
  assert.deepEqual(folderPaneFrom('{"width":3,"open":true}'), { width: MIN_FOLDER_PANE_WIDTH, open: true });
});

test('dragging the bar sets the width, within its limits', () => {
  const pane = { width: null, open: true };
  assert.deepEqual(draggedFolderPane(pane, 192, 40), { width: 232, open: true });
  assert.deepEqual(draggedFolderPane(pane, 192, -40), { width: 152, open: true });
  assert.deepEqual(draggedFolderPane(pane, 192, 900), { width: MAX_FOLDER_PANE_WIDTH, open: true });
  assert.deepEqual(draggedFolderPane(pane, 192, -100), { width: MIN_FOLDER_PANE_WIDTH, open: true });
});

test('dragging the bar nearly shut closes the pane and keeps its width for later', () => {
  assert.deepEqual(draggedFolderPane({ width: 232, open: true }, 232, -200), { width: 232, open: false });
  assert.deepEqual(draggedFolderPane({ width: null, open: true }, 192, -400), { width: null, open: false });
});

test('dragging the bar of a closed pane opens it', () => {
  const closed = { width: 232, open: false };
  assert.deepEqual(draggedFolderPane(closed, 0, 20), { width: 232, open: false });
  assert.deepEqual(draggedFolderPane(closed, 0, 180), { width: 180, open: true });
});

test('a toggle closes and opens without touching the width', () => {
  assert.deepEqual(toggledFolderPane({ width: 232, open: true }), { width: 232, open: false });
  assert.deepEqual(toggledFolderPane({ width: 232, open: false }), { width: 232, open: true });
});
