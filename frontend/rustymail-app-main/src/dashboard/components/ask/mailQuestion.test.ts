// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. https://mozilla.org/MPL/2.0/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mailPrompt, matchingPassage, SEARCH_LIMIT } from './mailQuestion.ts';

const source = { from: 'Alex', subject: 'Site visit', date: 'Friday', read: async () => 'Bring the plans.' };
test('Ask limits the number of messages and requires a question before reading', async () => {
  let reads = 0;
  const mail = { ...source, read: async () => { reads++; return 'Mail'; } };
  await assert.rejects(mailPrompt([mail], ' '));
  await assert.rejects(mailPrompt(Array(SEARCH_LIMIT + 1).fill(mail), 'Summary?'));
  await assert.rejects(mailPrompt([], 'Question'));
  assert.equal(reads, 0);
});
test('Ask keeps the source order, bounds the excerpts and separates the user question', async () => {
  const long = { ...source, from: 'Anne', read: async () => 'x'.repeat(12000) + 'TRUNCATED' };
  const prompt = await mailPrompt([long, source], 'When?');
  assert.ok(prompt.includes('[1] From Anne'));
  assert.ok(prompt.includes('[2] From Alex'));
  assert.ok(!prompt.includes('TRUNCATED'));
  assert.ok(prompt.indexOf('When?') > prompt.indexOf('Bring the plans.'));
});
test('highlight only a passage in the original mail', () => {
  const text = 'Hello. Bring the   floor plan to the site.';
  const match = matchingPassage(text, 'Please bring the floor plan [1].');
  assert.ok(match);
  assert.equal(text.slice(match.start, match.end), 'Bring the   floor plan');
  assert.equal(matchingPassage(text, 'No shared passage.'), null);
});
