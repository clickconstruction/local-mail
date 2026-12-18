// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

// Run with: node --test src/dashboard/components/reader/readingMode.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  READING_MODES, opensFormatted, opensWithImages, readingModeChoice, readingModeFrom, styleWithoutFetches,
} from './readingMode.ts';

test('a stored mode is kept and anything else falls back to safe', () => {
  assert.equal(readingModeFrom('full'), 'full');
  assert.equal(readingModeFrom('safe'), 'safe');
  assert.equal(readingModeFrom('very-safe'), 'very-safe');
  assert.equal(readingModeFrom(null), 'safe');
  assert.equal(readingModeFrom(undefined), 'safe');
  assert.equal(readingModeFrom(''), 'safe');
  assert.equal(readingModeFrom('FULL'), 'safe');
  assert.equal(readingModeFrom('everything'), 'safe');
});

test('each mode shows less than the one before it', () => {
  assert.deepEqual(READING_MODES.map((choice) => choice.mode), ['full', 'safe', 'very-safe']);
  assert.deepEqual(READING_MODES.map((choice) => [opensFormatted(choice.mode), opensWithImages(choice.mode)]),
    [[true, true], [true, false], [false, false]]);
});

test('every mode has a name and says what it does', () => {
  for (const { mode } of READING_MODES) {
    const choice = readingModeChoice(mode);
    assert.equal(choice.mode, mode);
    assert.ok(choice.label.length > 0 && choice.hint.length > 0);
  }
});

test('a style keeps its layout and loses anything that could load', () => {
  assert.equal(styleWithoutFetches('color: red; padding: 4px'), 'color: red; padding: 4px');
  assert.equal(styleWithoutFetches('color: rgb(1, 2, 3); width: calc(100% - 4px)'),
    'color: rgb(1, 2, 3); width: calc(100% - 4px)');
  assert.equal(styleWithoutFetches('color: red; background-image: url(https://t.example.test/p.gif)'), 'color: red');
  assert.equal(styleWithoutFetches('background: #fff URL ("https://t.example.test/p.gif") no-repeat; margin: 0'), 'margin: 0');
  assert.equal(styleWithoutFetches('list-style: image-set("https://t.example.test/a.png" 1x)'), '');
  assert.equal(styleWithoutFetches('background: u\\72l(https://t.example.test/p.gif); font-size: 12px'), 'font-size: 12px');
  assert.equal(styleWithoutFetches(''), '');
});
