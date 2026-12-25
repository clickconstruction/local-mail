// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The spike pages, outside the dashboard's sign-in: they talk to no server.

import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import { ThemeProvider } from '@/contexts/ThemeContext';
import SenderControlsSpike from './SenderControlsSpike';

const SpikeApp = () => (
  <ThemeProvider>
    <TooltipProvider>
      <Toaster />
      <SenderControlsSpike />
    </TooltipProvider>
  </ThemeProvider>
);

export default SpikeApp;
