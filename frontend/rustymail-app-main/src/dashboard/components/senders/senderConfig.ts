// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The numbers and lists sender controls go by, in one place.

import sharedMailProviders from './sharedMailProviders.json';

// Mail providers anyone can have an address at. Grouping by one of these domains
// would join strangers, so it is not offered. A domain also covers its subdomains.
export const SHARED_MAIL_PROVIDERS: readonly string[] = sharedMailProviders;

// How many of a grouped sender's mails show when its row is opened in the list.
// The rest are one press away in Search.
export const GROUP_OPEN_ROWS = 5;

// How many subjects after the newest a closed group names on its preview line.
export const GROUP_PREVIEW_SUBJECTS = 2;

// Opens the sender menu for the mail in the reading pane.
export const SENDER_MENU_KEY = 's';
