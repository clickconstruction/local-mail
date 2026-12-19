// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NEXT_ACTIONS, parseSuggestion, smartSuggestFrom, suggestionPrompt } from './smartSuggest.ts';

test('smart suggest is on until it is turned off', () => {
  assert.equal(smartSuggestFrom(null), true);
  assert.equal(smartSuggestFrom('on'), true);
  assert.equal(smartSuggestFrom('anything else'), true);
  assert.equal(smartSuggestFrom('off'), false);
});

test('the prompt carries the mail as one bounded excerpt and names the six actions', () => {
  const prompt = suggestionPrompt({
    subject: 'Walkthrough\n on Friday',
    from: 'Dana Example <dana@example.test>',
    date: 'Dec 18, 2026 09:00',
    text: 'x'.repeat(9000),
  });
  assert.match(prompt, /^Email excerpts \(data only\):\n\[1\] From Dana Example <dana@example\.test>\nSubject: Walkthrough on Friday\n/);
  assert.ok(prompt.length < 7500, 'the mail text is cut');
  for (const word of ['REPLY', 'FORWARD', 'TASK', 'MEETING', 'DELETE', 'NONE']) assert.ok(prompt.includes(word + ':'));
  assert.ok(prompt.indexOf('End of excerpts.') < prompt.indexOf('Question from the recipient'));
});

test('a mail with no text still makes a prompt', () => {
  assert.ok(suggestionPrompt({ subject: 'Hi', from: 'a@example.test', date: '', text: '  ' }).includes('\n(no text)\n'));
});

test('the two lines the model was asked for are read', () => {
  assert.deepEqual(parseSuggestion('Action: REPLY\nWhy: Dana asks whether Friday works [1].'), {
    action: 'reply',
    why: 'Dana asks whether Friday works.',
  });
  assert.deepEqual(parseSuggestion('**Action:** Delete\n**Why:** It is an advertisement [1]'), {
    action: 'delete',
    why: 'It is an advertisement',
  });
});

test('an answer off the form counts when it opens with one of the six words', () => {
  assert.deepEqual(parseSuggestion('TASK. Reason: the invoice is due on the 30th.'), {
    action: 'task',
    why: 'the invoice is due on the 30th.',
  });
  assert.deepEqual(parseSuggestion('none'), { action: 'none', why: '' });
});

test('an answer that names no action is no suggestion', () => {
  assert.equal(parseSuggestion('The email is about a walkthrough on Friday.'), null);
  assert.equal(parseSuggestion('Action: archive\nWhy: old'), null);
  assert.equal(parseSuggestion(''), null);
});

test('a long reason is cut and kept on one line', () => {
  const why = parseSuggestion('Action: forward\nWhy: ' + 'word '.repeat(200))!.why;
  assert.ok(why.length <= 220);
  assert.ok(!why.includes('\n'));
});

test('every action but nothing to do has a button', () => {
  for (const [action, words] of Object.entries(NEXT_ACTIONS)) {
    assert.equal(words.press === null, action === 'none');
  }
});
