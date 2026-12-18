// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

// A mail's words when it came with no plain-text part. The HTML is parsed into a
// document that is never shown, so nothing in it loads or runs.

const BLOCKS = 'p, div, tr, li, h1, h2, h3, h4, h5, h6, blockquote, table, pre, hr';

export function plainTextFromHtml(html: string): string {
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  parsed.querySelectorAll('script, style, head, title, template').forEach((node) => node.remove());
  parsed.querySelectorAll('br').forEach((node) => node.replaceWith('\n'));
  parsed.querySelectorAll('img').forEach((node) => {
    const alt = node.getAttribute('alt')?.trim();
    node.replaceWith(alt ? `[${alt}]` : '');
  });
  // A link shows where it really goes, which its words may not say.
  parsed.querySelectorAll('a[href]').forEach((node) => {
    const href = node.getAttribute('href')?.trim() ?? '';
    const words = node.textContent?.trim() ?? '';
    if (/^(https?:|mailto:)/i.test(href) && href !== words) node.append(` <${href}>`);
  });
  parsed.querySelectorAll('td, th').forEach((node) => node.append(' '));
  parsed.querySelectorAll(BLOCKS).forEach((node) => node.append('\n'));
  return (parsed.body?.textContent ?? '')
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
