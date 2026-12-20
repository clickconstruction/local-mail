// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

// The footer stays outside the scrolling rows, even on a single page.
import React from 'react';
import { Button } from '../../../components/ui/button';
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';
import { formatEmailCount } from '../syncMenu/storedMail';

interface EmailPaginationProps {
  connection?: React.ReactNode;
  counts?: { total: number; local: number };
  currentPage: number;
  setCurrentPage: React.Dispatch<React.SetStateAction<number>>;
  totalPages: number;
}

const pageButton = 'h-7 w-6 p-0 [@container(min-width:20rem)]:w-7';

export const EmailPagination: React.FC<EmailPaginationProps> = ({
  connection, counts, currentPage, setCurrentPage, totalPages,
}) => {
  const paged = totalPages > 1;
  const pageLabel = `Page ${currentPage} of ${totalPages}`;
  return (
    <footer className="flex shrink-0 items-center gap-x-0.5 border-t px-1 py-1 text-xs tabular-nums text-muted-foreground [container-type:inline-size]">
      {connection}
      <div role="status" aria-label="Folder count" className="flex min-h-6 min-w-0 flex-1 flex-col justify-center leading-4 [container-type:inline-size]">
        <span className="font-medium text-foreground/80 [@container(max-width:5.5rem)]:text-[11px]">{counts ? formatEmailCount(counts.total) : '—'}</span>
        {counts && counts.local < counts.total && (
          <span className="text-[11px] tracking-tight" title={`${counts.local.toLocaleString()} on this Mac`}>
            {counts.local.toLocaleString()} <span className="[@container(min-width:6.5rem)]:hidden">local</span>
            <span className="hidden [@container(min-width:6.5rem)]:inline">on this Mac</span>
          </span>
        )}
      </div>
      {paged && (
        <nav aria-label="Message pages" className="ml-auto flex shrink-0 items-center [@container(min-width:20rem)]:gap-0.5">
          <Button variant="ghost" className={pageButton} title="First page" aria-label="First page"
            onClick={() => setCurrentPage(1)} disabled={currentPage === 1}>
            <ChevronsLeft />
          </Button>
          <Button variant="ghost" className={pageButton} title="Previous page" aria-label="Previous page"
            onClick={() => setCurrentPage(p => Math.max(1, p - 1))} disabled={currentPage === 1}>
            <ChevronLeft />
          </Button>
          <span title={pageLabel} className="whitespace-nowrap text-[11px] [@container(min-width:20rem)]:px-0.5 [@container(min-width:20rem)]:text-xs">
            <span className="hidden [@container(min-width:20rem)]:inline">{pageLabel}</span>
            <span className="[@container(min-width:20rem)]:hidden">
              <span className="sr-only">Page </span>{currentPage} / {totalPages}
            </span>
          </span>
          <Button variant="ghost" className={pageButton} title="Next page" aria-label="Next page"
            onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))} disabled={currentPage >= totalPages}>
            <ChevronRight />
          </Button>
          <Button variant="ghost" className={pageButton} title="Last page" aria-label="Last page"
            onClick={() => setCurrentPage(totalPages)} disabled={currentPage >= totalPages}>
            <ChevronsRight />
          </Button>
        </nav>
      )}
    </footer>
  );
};
