// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

import { lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import './index.css'

// Spike pages show proposed features over made-up mail. They exist in development
// builds only, and sit outside the dashboard's sign-in because they need no server.
const SPIKE_PATH = '/spike/';
const SpikeApp = import.meta.env.DEV && window.location.pathname.startsWith(SPIKE_PATH)
  ? lazy(() => import('./dashboard/spike/SpikeApp'))
  : null;

createRoot(document.getElementById("root")!).render(
  SpikeApp ? <Suspense fallback={null}><SpikeApp /></Suspense> : <App />
);
