import React from 'react';
import { TagPills } from './RecordView';
import IconButton, { IconSizeContext } from './IconButton';

// The shaded header of an edit dialog: the title (with optional marks and tags) on the left and, on the right, small
// icon buttons (Save, Lock, Duplicate, Disable, Delete ...) and the close button. Same look as the header of the
// read-only view (RecordView), so view and edit dialogs match. Put it inside the <form> so a Save icon (type="submit") works.
export default function EditHeader({ title, titleSuffix = null, tags = [], actions, onClose }) {
  return (
    <div className="sticky top-0 z-20 flex items-start justify-between gap-3 rounded-xl border border-border bg-muted px-4 py-3 shadow-sm">
      <div className="min-w-0">
        <h3 className="break-words text-xl font-semibold text-foreground" style={{ margin: 0 }}>{title}{titleSuffix ? <> {titleSuffix}</> : null}</h3>
        <TagPills tags={tags} />
      </div>
      <div className="flex shrink-0 items-center gap-0.5">
        <IconSizeContext.Provider value="lg">{actions}</IconSizeContext.Provider>
        <IconButton size="lg" icon="close" label="Close" hint="Close without saving." placement="below" onClick={onClose} />
      </div>
    </div>
  );
}
