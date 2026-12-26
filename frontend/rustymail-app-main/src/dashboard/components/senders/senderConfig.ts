// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The numbers and lists sender controls go by, in one place.

import sharedMailProviders from './sharedMailProviders.json';

// Mail providers anyone can have an address at. Grouping by one of these domains
// would join strangers, so it is not offered. A domain also covers its subdomains.
export const SHARED_MAIL_PROVIDERS: readonly string[] = sharedMailProviders;

// How many subjects after the newest a closed group names on its preview line.
export const GROUP_PREVIEW_SUBJECTS = 2;

// Opens the sender menu for the mail in the reading pane: W for "who". S is snooze's.
export const SENDER_MENU_KEY = 'w';

// Whether the app this dashboard is built into tells its owner about new mail. The
// "Notify me" setting is offered only where it does something (VITE_SENDER_NOTIFICATIONS).
export const SENDER_NOTIFICATIONS = import.meta.env?.VITE_SENDER_NOTIFICATIONS === 'true';
