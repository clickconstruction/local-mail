// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

// The search box in the top bar. "/" puts the cursor in it from anywhere, and the
// down arrow or Enter hands the keyboard to the results.

import React, { useEffect, useRef } from 'react';
import { Search, X } from 'lucide-react';
import { isTyping } from '../../utils/isTyping';

const FOCUS_KEY = '/';

export interface TopSearchBoxProps {
  text: string;
  onTextChange: (text: string) => void;
  // Start searching on input or submission. Focusing alone keeps the current view.
  onSearchWanted: () => void;
  resultsRef: React.RefObject<HTMLUListElement | null>;
}

const TopSearchBox: React.FC<TopSearchBoxProps & { native: boolean }> = ({
  text, onTextChange, onSearchWanted, resultsRef, native,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const focusSearch = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.altKey) return;
      const slash = event.key === FOCUS_KEY && !event.metaKey && !isTyping(event.target);
      const find = native && event.metaKey && !event.shiftKey && event.key.toLowerCase() === 'f';
      if (!slash && !find) return;
      if (document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"][data-state="open"]')) return;
      event.preventDefault();
      inputRef.current?.focus();
      inputRef.current?.select();
    };
    window.addEventListener('keydown', focusSearch);
    return () => window.removeEventListener('keydown', focusSearch);
  }, [native]);

  const handleKey = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (native && event.key === 'Escape') {
      event.preventDefault();
      if (text) onTextChange('');
      else event.currentTarget.blur();
      return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'Enter') return;
    event.preventDefault();
    onSearchWanted();
    // The results may still be hidden until the tab change commits.
    const results = resultsRef.current;
    if (results?.getClientRects().length) results.focus();
    else requestAnimationFrame(() => {
      if (document.activeElement === inputRef.current) resultsRef.current?.focus();
    });
  };

  return (
    <div className="mail-search relative min-w-[160px] flex-1 max-w-xl" data-testid="top-search-box">
      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      <input
        ref={inputRef}
        type="search"
        value={text}
        onChange={(event) => {
          onTextChange(event.target.value);
          onSearchWanted();
        }}
        onKeyDown={handleKey}
        aria-keyshortcuts={native ? '/ Meta+F' : '/'}
        placeholder={native ? 'Search all mail' : 'Search all mail, or ask a question'}
        aria-label="Search all mail"
        className="h-8 w-full rounded-md border border-input bg-background pl-8 pr-8 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-search-cancel-button]:hidden"
      />
      {text === '' ? (
        <kbd aria-hidden="true" className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 rounded border border-border px-1 text-xs text-muted-foreground">
          {native ? '⌘F' : FOCUS_KEY}
        </kbd>
      ) : (
        <button
          type="button"
          className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
          aria-label="Clear the search"
          onClick={() => {
            onTextChange('');
            inputRef.current?.focus();
          }}
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
};

export default TopSearchBox;
