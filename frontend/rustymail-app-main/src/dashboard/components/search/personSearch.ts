// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Another screen asking Search for all the mail of one person, such as the sender
// menu's "Their mail". The asker says who; the dashboard opens the Search screen and
// the screen narrows itself to them. `@domain` stands for everyone at a domain.

import { dashboardLayout, usesRail } from '../dashboard/dashboardLayout';

const PERSON_SEARCH_EVENT = 'localmail:search-person';

/** Whether there is a Search screen to ask: it exists in the layouts with a rail (Dashboard.tsx). */
export const PERSON_SEARCH_OFFERED = usesRail(dashboardLayout(import.meta.env.VITE_DASHBOARD_LAYOUT));

/** Asks for the Search screen, narrowed to `person`. */
export function askForPersonSearch(person: string): void {
  window.dispatchEvent(new CustomEvent(PERSON_SEARCH_EVENT, { detail: { person } }));
}

/** Calls `answer` each time a person's mail is asked for. Returns how to stop listening. */
export function onPersonSearchAsked(answer: (person: string) => void): () => void {
  const listener = (event: Event) => {
    const person = (event as CustomEvent<{ person?: unknown }>).detail?.person;
    if (typeof person === 'string' && person !== '') answer(person);
  };
  window.addEventListener(PERSON_SEARCH_EVENT, listener);
  return () => window.removeEventListener(PERSON_SEARCH_EVENT, listener);
}
