'use client';

// ---------------------------------------------------------------------------
// PopoverFrame — the click-anchored card chrome of the reader (desktop)
// ---------------------------------------------------------------------------
// Positioning, pointer triangle and dismissal, shared by the word card and the
// topic-item card.
// ---------------------------------------------------------------------------

import * as React from 'react';

const POPOVER_WIDTH = 320;

type Props = {
  label: string;
  x: number;
  y: number;
  containerWidth: number;
  onClose: () => void;
  children: React.ReactNode;
};

function clampLeft(x: number, containerWidth: number): number {
  return Math.max(
    8,
    Math.min(x - POPOVER_WIDTH / 2, containerWidth - POPOVER_WIDTH),
  );
}

export function PopoverFrame({ label, x, y, containerWidth, onClose, children }: Props) {
  const popoverRef = React.useRef<HTMLDivElement>(null);

  // Return focus to whatever was focused when the card opened (e.g. the word a
  // keyboard user activated) once it closes. Captured in a layout effect, which
  // React runs before the passive autoFocus effect below — so we record the
  // opener, not the skip button. Restored on unmount; the card always unmounts
  // on close (annotated-view gates it on `cardOpen`). Non-modal card → no focus
  // trap, only this return-focus.
  const openerRef = React.useRef<HTMLElement | null>(null);
  React.useLayoutEffect(() => {
    openerRef.current = document.activeElement as HTMLElement | null;
    return () => {
      const opener = openerRef.current;
      if (opener && opener.isConnected && opener !== document.body) {
        opener.focus();
      }
    };
  }, []);

  React.useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (popoverRef.current?.contains(target)) return;
      if (target.closest('[data-word]')) return;
      // A click on a toast notification (e.g. the vocab save/undo confirmation,
      // `role="status"`) is part of the card's own flow — most importantly the
      // "undo from the toast" affordance (Req 8.5), which reverts the save in
      // place. Treating it as a click-away would tear the card down mid-undo.
      if (target.closest('[role="status"]')) return;
      onClose();
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [onClose]);

  const adjustedX = clampLeft(x, containerWidth);
  const pointerLeft = x - adjustedX - 6;

  return (
    <div
      ref={popoverRef}
      role="dialog"
      aria-label={label}
      data-testid="word-popover"
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          onClose();
        }
      }}
      style={{
        position: 'absolute',
        left: adjustedX,
        top: y,
        width: POPOVER_WIDTH,
        zIndex: 30,
        background: 'var(--color-card)',
        border: '1px solid var(--color-ink)',
        borderRadius: 'var(--radius-md)',
        boxShadow: 'var(--shadow-3)',
        animation: 'fade .18s ease both',
      }}
    >
      {/* Pointer triangle, re-anchored over the click center */}
      <div
        aria-hidden
        style={{
          position: 'absolute',
          top: -7,
          left: pointerLeft,
          width: 12,
          height: 12,
          background: 'var(--color-card)',
          borderTop: '1px solid var(--color-ink)',
          borderLeft: '1px solid var(--color-ink)',
          transform: 'rotate(45deg)',
        }}
      />

      {children}
    </div>
  );
}
