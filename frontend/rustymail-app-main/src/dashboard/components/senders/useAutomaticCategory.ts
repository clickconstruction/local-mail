// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The category Local Mail chooses for a mail whose sender has none set. The Inbox
// lists carry it with each mail; the reading pane, which can show mail from
// anywhere, asks the server, so the rules live in one place.

import { useQuery } from '@tanstack/react-query';
import { API_BASE_URL } from '../../../config/api';
import { authFetch } from '../../api/authFetch';
import { groups, type Group } from '../emailList/inbox';

const AUTOMATIC_CATEGORY_QUERY_KEY = 'sender-automatic-category';

export function useAutomaticCategory(address: string, subject: string, isReply: boolean): Group | undefined {
  const { data } = useQuery({
    queryKey: [AUTOMATIC_CATEGORY_QUERY_KEY, address, subject, isReply],
    queryFn: async () => {
      const response = await authFetch(API_BASE_URL + '/dashboard/senders/automatic', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ address, subject, is_reply: isReply }),
      });
      if (!response.ok) throw new Error('The category of this mail is unavailable');
      const answer = await response.json() as { automatic?: Group };
      return answer.automatic;
    },
    enabled: address !== '',
    // The same mail is always sorted the same way.
    staleTime: Infinity,
  });
  return data && groups.includes(data) ? data : undefined;
}
