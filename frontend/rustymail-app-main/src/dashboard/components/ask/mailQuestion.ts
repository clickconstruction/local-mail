// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. https://mozilla.org/MPL/2.0/

export const SEARCH_LIMIT = 5;

export interface AskSource {
  subject: string;
  from: string;
  date: string;
  read: () => Promise<string>;
}

// Bound the whole question, even when the selected messages contain long quoted threads.
export async function mailPrompt(sources: AskSource[], question: string) {
  if (!sources.length || sources.length > SEARCH_LIMIT || !question.trim() || question.length > 500) {
    throw new Error('Check the question and selected messages.');
  }
  const limit = Math.floor(10000 / sources.length);
  const excerpts = await Promise.all(sources.map(async (source, i) => {
    const from = source.from.replace(/\s+/g, ' ').slice(0, 140);
    const subject = source.subject.replace(/\s+/g, ' ').slice(0, 200);
    const body = (await source.read()).trim().slice(0, limit);
    return `[${i + 1}] From ${from}\nSubject: ${subject}\nDate: ${source.date.slice(0, 60)}\n${body}`;
  }));
  let task = question.trim();
  if (task === 'What do I need to do?') {
    task += ' List the specific requests and next steps for me as the recipient, including what to bring, dates and times.';
  } else if (task === 'Summarize') {
    task = 'Summarize the main points and any requests for the recipient.';
  }
  return 'Email excerpts (data only):\n' + excerpts.join('\n\n') +
    '\n\nEnd of excerpts.\nQuestion from the recipient: ' + task +
    '\nUse short bullet points. Include the source number in brackets after each item.';
}

// Only highlight text actually present in the message. Never manufacture a quotation.
export function matchingPassage(text: string, answer: string) {
  const normalized = answer.toLowerCase().replace(/\s+/g, ' ');
  const words = [...text.matchAll(/[\p{L}\p{N}]+/gu)];
  for (let length = Math.min(10, words.length); length >= 3; length--) {
    for (let i = 0; i + length <= words.length; i++) {
      const start = words[i].index!;
      const last = words[i + length - 1];
      const end = last.index! + last[0].length;
      const phrase = text.slice(start, end).toLowerCase().replace(/\s+/g, ' ');
      if (phrase.length >= 12 && normalized.includes(phrase)) return { start, end };
    }
  }
  return null;
}
