import React from 'react';
import { AlertTriangle, Inbox, Loader2, RefreshCw } from 'lucide-react';
import { cn } from '@/lib/cn';

/* ------------------------------------------------------------------ spinner */

export const Spinner: React.FC<{ className?: string; label?: string }> = ({
  className = 'h-4 w-4',
  label,
}) => (
  <span className="inline-flex items-center gap-2" role="status" aria-live="polite">
    <Loader2 className={cn('animate-spin text-gold', className)} aria-hidden />
    {label && <span className="text-xs text-mute">{label}</span>}
  </span>
);

/* ---------------------------------------------------------------- skeleton */

export const Skeleton: React.FC<{ className?: string }> = ({ className }) => (
  <div className={cn('skeleton', className)} aria-hidden />
);

export const LeadCardSkeleton: React.FC = () => (
  <div className="card animate-pulse-soft space-y-3 p-4">
    <div className="flex items-center gap-3">
      <Skeleton className="h-4 w-20" />
      <Skeleton className="h-3 w-12" />
    </div>
    <Skeleton className="h-4 w-2/3" />
    <Skeleton className="h-3 w-full" />
    <div className="grid grid-cols-2 gap-2 pt-1">
      <Skeleton className="h-11" />
      <Skeleton className="h-11" />
    </div>
  </div>
);

/* -------------------------------------------------------------- empty/error */

interface StateProps {
  title: string;
  description?: string;
  action?: React.ReactNode;
  icon?: React.ReactNode;
}

export const EmptyState: React.FC<StateProps> = ({
  title,
  description,
  action,
  icon = <Inbox className="h-6 w-6" />,
}) => (
  <div className="card flex flex-col items-center gap-3 px-6 py-10 text-center">
    <div className="flex h-12 w-12 items-center justify-center rounded-full border border-line bg-obsidian text-dim">
      {icon}
    </div>
    <div className="space-y-1.5">
      <h4 className="text-sm font-bold text-ink">{title}</h4>
      {description && (
        <p className="mx-auto max-w-sm text-xs leading-relaxed text-mute">{description}</p>
      )}
    </div>
    {action}
  </div>
);

export const ErrorBanner: React.FC<{
  message: string;
  onRetry?: () => void;
  className?: string;
}> = ({ message, onRetry, className }) => (
  <div
    role="alert"
    className={cn(
      'flex items-start gap-2.5 rounded-xl border border-bad/30 bg-bad/10 px-3.5 py-3 text-xs text-bad',
      className,
    )}
  >
    <AlertTriangle className="mt-px h-4 w-4 shrink-0" />
    <span className="flex-1 leading-relaxed">{message}</span>
    {onRetry && (
      <button
        onClick={onRetry}
        className="btn btn-xs btn-ghost shrink-0"
        aria-label="Retry"
      >
        <RefreshCw className="h-3 w-3" /> Retry
      </button>
    )}
  </div>
);

/* -------------------------------------------------------------------- stat */

export const Stat: React.FC<{ label: string; value: React.ReactNode; accent?: boolean }> = ({
  label,
  value,
  accent,
}) => (
  <div className="flex items-baseline justify-between gap-3 py-1.5">
    <span className="text-xs text-mute">{label}</span>
    <span
      className={cn(
        'truncate text-sm font-bold tabular-nums',
        accent ? 'text-gold' : 'text-ink',
      )}
    >
      {value}
    </span>
  </div>
);

/* ---------------------------------------------------------- segmented tabs */

export interface TabDef<T extends string> {
  id: T;
  label: string;
  icon?: React.ReactNode;
  badge?: number;
}

export const SegmentedTabs: React.FC<{
  tabs: TabDef<string>[];
  active: string;
  onChange: (id: string) => void;
  size?: 'sm' | 'md';
  className?: string;
}> = ({ tabs, active, onChange, size = 'md', className }) => (
  <div className={cn('segment', size === 'sm' && 'text-xs', className)} role="tablist">
    {tabs.map((t) => (
      <button
        key={t.id}
        role="tab"
        aria-selected={active === t.id}
        data-active={active === t.id}
        onClick={() => onChange(t.id)}
        className="segment-btn flex items-center justify-center gap-1.5"
      >
        {t.icon}
        <span>{t.label}</span>
        {typeof t.badge === 'number' && t.badge > 0 && (
          <span className="ml-0.5 rounded-full bg-gold/15 px-1.5 py-px text-[10px] font-bold text-gold">
            {t.badge}
          </span>
        )}
      </button>
    ))}
  </div>
);
