// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
import { API_BASE_URL } from '../../../config/api';
import { authFetch } from '../../api/authFetch';

export async function lookup<T>(path: string, body: object, signal: AbortSignal): Promise<T> {
  const response = await authFetch(API_BASE_URL + '/dashboard/emails/' + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    signal, body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error('Lookup failed');
  return response.json();
}
