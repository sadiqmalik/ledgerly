import React from 'react';

const two = n => String(n).padStart(2, '0');
// "2025-10-11 12:22:11" (this browser's local time).
export const fmt = iso => {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`;
};

// Two lines: "Created 2025-10-11 12:22:11" and, when it changed afterwards, "Updated 2025-10-12 09:05:40". Empty when the
// time is unknown (rows from before timestamps were added). Design rule: every record shows when it was made (docs/TECH_SPECS.md).
export const stampText = (createdAt, updatedAt) => {
  const created = createdAt ? `Created ${fmt(createdAt)}` : '';
  const changed = updatedAt && (!createdAt || Math.abs(Date.parse(updatedAt) - Date.parse(createdAt)) > 60000);
  return [created, changed ? `Updated ${fmt(updatedAt)}` : ''].filter(Boolean).join('\n');
};

export default function Stamp({ createdAt, updatedAt, className = 'mt-1 text-xs text-muted-foreground' }) {
  const text = stampText(createdAt, updatedAt);
  return text ? <p className={`whitespace-pre-line ${className}`}>{text}</p> : null;
}

// The footer of a card or header: an optional "Created by", then the created/updated time, under a thin divider and pinned
// to the bottom of a card (flex column). One look everywhere. Renders nothing when there is nothing to show.
export function StampFooter({ createdAt, updatedAt, by = '', extra = '', className = '' }) {
  const text = stampText(createdAt, updatedAt);
  if (!text && !by && !extra) return null;
  return (
    <div className={`mt-auto pt-3 ${className}`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 border-t border-border pt-2 text-xs text-muted-foreground">
        {by && <span>Created by <span className="font-medium text-foreground">{by}</span></span>}
        {text && <span className="whitespace-pre-line">{text}</span>}
        {extra && <span>{extra}</span>}
      </div>
    </div>
  );
}
