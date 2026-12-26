// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  STRIP_BUTTON_CLASS_NAME,
  STRIP_DELETE_BUTTON_CLASS_NAME,
  STRIP_REVEAL_CLASS_NAME,
  STRIP_ROOMY_ONLY_CLASS_NAME,
  rowWithStripClassName,
  stripSurface,
} from './stripLook.ts';

const isHiding = (name: string) => name === 'hidden' || name === 'invisible' || name.endsWith(':hidden');

test('the strip can be reached with Tab: it is clipped, never taken out of the page', () => {
  const names = STRIP_REVEAL_CLASS_NAME.split(' ');
  assert.ok(names.includes('sr-only'));
  assert.equal(names.some(isHiding), false);
});

test('the strip shows under the mouse, with the keyboard on it, and while its menu is open', () => {
  const names = STRIP_REVEAL_CLASS_NAME.split(' ');
  assert.ok(names.includes('group-hover:not-sr-only'));
  assert.ok(names.includes('group-has-[:focus-visible]:not-sr-only'));
  assert.ok(names.includes('group-has-[[data-state=open]]:not-sr-only'));
});

test('a strip button the keyboard is on is marked with the theme ring', () => {
  for (const className of [STRIP_BUTTON_CLASS_NAME, STRIP_DELETE_BUTTON_CLASS_NAME]) {
    const names = className.split(' ');
    assert.ok(names.includes('focus-visible:ring-2'));
    assert.ok(names.includes('focus-visible:ring-ring'));
  }
});

test('only Delete turns red, and only when pointed at', () => {
  const isRed = (name: string) => name.includes('red-');
  assert.equal(STRIP_BUTTON_CLASS_NAME.split(' ').some(isRed), false);
  const deleteReds = STRIP_DELETE_BUTTON_CLASS_NAME.split(' ').filter(isRed);
  assert.ok(deleteReds.length > 0);
  assert.ok(deleteReds.every((name) => name.includes('hover:')));
});

test('a narrow list drops the roomy actions until there is room for them', () => {
  const names = STRIP_ROOMY_ONLY_CLASS_NAME.split(' ');
  assert.ok(names.includes('hidden'));
  assert.ok(names.some((name) => name.startsWith('[@container(min-width:') && name.endsWith(':inline-flex')));
});

test('the strip has the colour of the row it lies on', () => {
  assert.equal(stripSurface(true).fill, 'bg-accent');
  assert.equal(stripSurface(false).fill, 'bg-muted');
  // The open mail keeps its own colour; another row is filled while it holds the keyboard or an open menu.
  assert.equal(rowWithStripClassName(true), '');
  assert.ok(rowWithStripClassName(false).split(' ').every((name) => name.endsWith(':bg-muted')));
});
