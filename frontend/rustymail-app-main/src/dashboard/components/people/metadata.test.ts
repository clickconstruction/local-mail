// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cachedMetadata, mailbox, visibleBcc } from './metadata.ts';

test('only a single mailbox is prefilled', () => {
  assert.equal(mailbox('"Lee, Alex" <alex+work@example.test>'), 'alex+work@example.test');
  for (const value of ['invalid', 'one@test,other@test', 'one@test;other@test', 'one@test\r\nBcc: other@test', 'A <a@test>, B <b@test>']) {
    assert.equal(mailbox(value), '');
  }
});
test('metadata never copies a body or unlisted content', () => {
  const mail = { uid: 24, body_text: 'hidden', body_html: 'hidden', attachment_parts: 'hidden' };
  assert.deepEqual(JSON.parse(cachedMetadata(mail, 'Sent')), { uid: 24, folder: 'Sent' });
});
test('Bcc is only shown when recorded', () => {
  assert.deepEqual(visibleBcc(undefined), []);
  assert.deepEqual(visibleBcc([], { headers: null, sent_bcc: ['blind@test'] }), ['blind@test']);
  assert.deepEqual(visibleBcc([], { headers: { raw: '', bcc: ['copy@test'], reply_to: [] } }), ['copy@test']);
});
