import React, { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Snap points for the mobile bottom sheet, expressed as **percentage of the
 * parent container that the sheet covers**. `top` is derived as `100 - snap`.
 */
export type Snap = 'hidden' | 'peek' | 'half' | 'full';

const SNAP_TOP: Record<Snap, number> = {
  hidden: 100,
  peek: 62,
  half: 34,
  full: 8,
};

const ORDER: Snap[] = ['hidden', 'peek', 'half', 'full'];

interface SheetProps {
  snap: Snap;
  onSnapChange: (s: Snap) => void;
  /** Sticky header — also the drag handle. */
  header: React.ReactNode;
  children: React.ReactNode;
  /** Rendered on the left of the header row (e.g. live counters). */
  headerAside?: React.ReactNode;
  /** Sticky action bar pinned above the scrollable body. */
  footer?: React.ReactNode;
  className?: string;
  /** Dragging the sheet away should close/cancel the current mode. */
  onDismiss?: () => void;
}

/**
 * A pointer-driven bottom sheet with inertia snapping.
 *
 * Positioning uses `top` rather than `transform` so the scrollable body always
 * matches the visible region exactly — no dead scroll space at any snap point.
 */
export const Sheet: React.FC<SheetProps> = ({
  snap,
  onSnapChange,
  header,
  headerAside,
  footer,
  children,
  className = '',
  onDismiss,
}) => {
  const [top, setTop] = useState(SNAP_TOP[snap]);
  const [dragging, setDragging] = useState(false);
  const startY = useRef(0);
  const startTop = useRef(0);
  const lastY = useRef(0);
  const lastT = useRef(0);
  const velocity = useRef(0);

  // Follow external snap changes (tab switches, mode changes).
  useEffect(() => {
    if (!dragging) setTop(SNAP_TOP[snap]);
  }, [snap, dragging]);

  const settle = useCallback(
    (currentTop: number, vel: number) => {
      let target: Snap;

      // A decisive flick moves one step in the flick direction.
      if (Math.abs(vel) > 0.55) {
        const idx = ORDER.findIndex((s) => SNAP_TOP[s] === currentTop);
        const base = idx === -1 ? ORDER.indexOf(snap) : idx;
        const dir = vel > 0 ? 1 : -1; // positive velocity = dragging down
        target = ORDER[Math.min(ORDER.length - 1, Math.max(0, base + dir))];
      } else {
        target = ORDER.reduce((best, s) =>
          Math.abs(SNAP_TOP[s] - currentTop) < Math.abs(SNAP_TOP[best] - currentTop) ? s : best,
        );
      }

      if (target === 'hidden' && onDismiss) onDismiss();
      onSnapChange(target);
      setTop(SNAP_TOP[target]);
    },
    [snap, onSnapChange, onDismiss],
  );

  const onPointerDown = (e: React.PointerEvent) => {
    // Only the header/handle drags the sheet; the body scrolls normally.
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setDragging(true);
    startY.current = e.clientY;
    startTop.current = top;
    lastY.current = e.clientY;
    lastT.current = e.timeStamp;
    velocity.current = 0;
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!dragging) return;
    const dy = e.clientY - startY.current;
    const next = Math.min(100, Math.max(0, startTop.current + (dy / window.innerHeight) * 100));
    setTop(next);

    const dt = e.timeStamp - lastT.current;
    if (dt > 0) velocity.current = ((e.clientY - lastY.current) / window.innerHeight) * (16 / dt);
    lastY.current = e.clientY;
    lastT.current = e.timeStamp;
  };

  const onPointerUp = (e: React.PointerEvent) => {
    if (!dragging) return;
    (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    setDragging(false);
    settle(top, velocity.current);
  };

  const hidden = top >= 99.5;

  return (
    <div
      className={`absolute inset-x-0 bottom-0 z-[450] flex flex-col overflow-hidden border-t border-line bg-surface shadow-[0_-24px_60px_-30px_rgba(0,0,0,.95)] transition-[top] duration-300 ease-out ${
        dragging ? 'transition-none' : ''
      } ${hidden ? 'pointer-events-none' : ''} ${className}`}
      style={{ top: `${top}%`, borderTopLeftRadius: 20, borderTopRightRadius: 20 }}
      role="dialog"
      aria-modal="false"
    >
      {/* Drag handle + header */}
      <div
        className="shrink-0 cursor-grab touch-none select-none active:cursor-grabbing"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <div className="pt-2.5 pb-1">
          <span className="grabber" />
        </div>
        <div className="flex items-center justify-between gap-3 px-4 pb-3">
          <div className="min-w-0 flex-1">{header}</div>
          {headerAside}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4">
        {children}
      </div>

      {footer && (
        <div className="shrink-0 border-t border-line bg-surface px-4 py-3 pb-[calc(0.75rem+var(--safe-b))]">
          {footer}
        </div>
      )}
    </div>
  );
};

export default Sheet;
