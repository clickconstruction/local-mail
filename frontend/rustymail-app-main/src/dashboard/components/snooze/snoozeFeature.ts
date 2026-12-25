// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Whether this build of the dashboard has snooze. It exists for the spike, so that
// the same code can be shown with and without it side by side (VITE_SNOOZE_SPIKE=on).

export const SNOOZE_ON = import.meta.env.VITE_SNOOZE_SPIKE === 'on';
