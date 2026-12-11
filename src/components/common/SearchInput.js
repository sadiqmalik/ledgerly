import React from 'react';
import { inputCls } from '../settings/ui';

// The one search box: magnifier on the left, a clear button when something is typed. Same look on every screen.
export default function SearchInput({ value, onChange, placeholder = 'Search', ariaLabel, className = '' }) {
  return (
    <div className={`relative ${className}`}>
      <svg aria-hidden="true" viewBox="0 0 24 24" className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" />
      </svg>
      <input type="search" aria-label={ariaLabel || placeholder} placeholder={placeholder} value={value} onChange={e => onChange(e.target.value)}
        className={`${inputCls} !mt-0 !pl-8 ${value ? '!pr-8' : ''}`} />
      {value && (
        <button type="button" aria-label="Clear search" onClick={() => onChange('')}
          className="absolute right-1.5 top-1/2 inline-flex size-6 -translate-y-1/2 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground">&times;</button>
      )}
    </div>
  );
}
