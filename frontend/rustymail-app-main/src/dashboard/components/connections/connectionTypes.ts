// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

// Another app this one talks to, as GET /connections answers it. The token is
// never part of it: it goes in once and stays on the server.
export interface AppConnection {
  // What the server calls the app, e.g. todo_tooling.
  app: string;
  name: string;
  // What connecting gets the owner, in a sentence or two.
  summary: string;
  // Everything that is sent to the app, and where.
  what_it_does: string;
  // Whether the owner can connect by signing in, without a token of their own.
  signs_in: boolean;
  // Whether the app is in use. Off until turned on here; the server remembers it.
  enabled: boolean;
  connected: boolean;
  // Whether a connection made here is kept but turned off: turning the app back
  // on resumes it.
  paused: boolean;
  // Where it was connected: on this screen, or where the server is started.
  set_in: 'dashboard' | 'settings' | null;
  // Where the app is reached, or would be if it were connected now.
  url: string;
  connected_at: string | null;
  checked_at: string | null;
  // What the last try said, if it failed.
  last_error: string | null;
}

export interface ConnectInput {
  app: string;
  url: string;
  token: string;
  // Turn the app on first: connecting is the owner's decision to use it.
  turnOn: boolean;
}

export interface SignInInput {
  app: string;
  email: string;
  password: string;
  turnOn: boolean;
}
