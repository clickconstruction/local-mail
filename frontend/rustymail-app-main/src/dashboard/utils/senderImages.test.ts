// This Source Code Form is subject to the Mozilla Public License, v. 2.0.
// https://mozilla.org/MPL/2.0/

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { imageSender, imagesAllowed, rememberImages } from './senderImages.ts';

test('image choices use the full address and keep aliases separate', () => {
  assert.equal(imageSender('  Store+News@Example.COM '), 'store+news@example.com');
  assert.notEqual(imageSender('store+news@example.com'), imageSender('store@example.com'));
});

test('missing and ambiguous senders have no shared preference', () => {
  for (const from of [null, undefined, '', 'Shop', '@', 'a@b,c@d', 'Name <user@example.com>', 'a@b@c']) {
    assert.equal(imageSender(from), null);
  }
});

test('show remembers one sender and hide removes it, including after a failed save', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const data = new Map<string, string>();
  const storage = { getItem: data.get.bind(data), setItem: data.set.bind(data), removeItem: data.delete.bind(data) };
  const sender = 'shop@example.com';
  try {
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
    assert.equal(imagesAllowed(sender), false);
    assert.equal(rememberImages(sender, true), true);
    assert.equal(imagesAllowed(sender), true);
    assert.equal(imagesAllowed('other@example.com'), false);
    storage.removeItem = () => { throw new Error('storage unavailable'); };
    assert.equal(rememberImages(sender, false), false);
    assert.equal(imagesAllowed(sender), false);
    storage.removeItem = data.delete.bind(data);
    assert.equal(rememberImages(sender, false), true);
    assert.equal(data.size, 0);
    assert.equal(imagesAllowed(sender), false);
  } finally {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  }
});
