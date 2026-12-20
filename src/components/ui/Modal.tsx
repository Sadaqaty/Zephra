import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import { cn } from '@/lib/cn';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  /** Small uppercase label above the title. */
  eyebrow?: string;
  title: React.ReactNode;
  children: React.ReactNode;
  /** Sticky action bar pinned to the bottom of the dialog. */
  footer?: React.ReactNode;
  maxWidth?: string;
  /** Disable backdrop-close + hide the X while a request is in flight. */
  busy?: boolean;
  hideClose?: boolean;
}

/**
 * Responsive dialog: a bottom-anchored sheet on phones, a centred card from
 * `sm` up. Body scroll is locked while open.
 */
export const Modal: React.FC<ModalProps> = ({
  open,
  onClose,
  eyebrow,
  title,
  children,
  footer,
  maxWidth = 'sm:max-w-lg',
  busy = false,
  hideClose = false,
}) => {
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose, busy]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[9999] flex items-end justify-center sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label={typeof title === 'string' ? title : 'Dialog'}
    >
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-obsidian/80 backdrop-blur-md animate-fade-in"
        onMouseDown={() => {
          if (!busy) onClose();
        }}
      />

      {/* Panel */}
      <div
        className={cn(
          'relative flex max-h-[92dvh] w-full flex-col overflow-hidden',
          'border border-line bg-surface animate-sheet-up sm:animate-scale-in',
          'rounded-t-3xl sm:rounded-2xl',
          'shadow-[0_-24px_60px_-30px_rgba(0,0,0,.95)] sm:shadow-lift',
          maxWidth,
        )}
        onMouseDown={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-line px-5 pb-4 pt-4 sm:pt-5">
          <div className="min-w-0">
            {eyebrow && (
              <span className="mb-1 block text-[10px] font-bold uppercase tracking-[0.14em] text-gold">
                {eyebrow}
              </span>
            )}
            <h3 className="text-base font-bold leading-tight text-ink sm:text-lg">{title}</h3>
          </div>
          {!hideClose && (
            <button
              onClick={onClose}
              disabled={busy}
              aria-label="Close"
              className="-mr-1.5 -mt-1 shrink-0 rounded-full p-2 text-mute transition-colors hover:bg-surface2 hover:text-ink disabled:opacity-40"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5">
          {children}
        </div>

        {/* Footer */}
        {footer && (
          <div className="shrink-0 border-t border-line bg-obsidian/60 px-5 py-4 pb-[calc(1rem+var(--safe-b))] sm:pb-4">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};

export default Modal;
