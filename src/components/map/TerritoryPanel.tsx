import React, { useEffect, useState } from 'react';
import {
  Bell,
  BellOff,
  Crosshair,
  Mail,
  MapPin,
  Pause,
  Play,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import {
  deleteTerritory,
  fetchAlerts,
  sendPendingAlerts,
  updateTerritory,
} from '@/lib/api';
import type { LeadAlert, Territory } from '@/lib/database';
import { EmptyState, ErrorBanner, Spinner } from '@/components/ui/primitives';
import { cn } from '@/lib/cn';

interface TerritoryPanelProps {
  territories: Territory[];
  loading: boolean;
  error: string;
  drawMode: boolean;
  onStartDraw: () => void;
  onCancelDraw: () => void;
  onRefresh: () => Promise<void> | void;
  onSelectOnMap: (t: Territory) => void;
}

const STATUS_STYLE: Record<string, { label: string; cls: string }> = {
  pending: { label: 'Queued', cls: 'badge-warn' },
  sending: { label: 'Sending', cls: 'badge-info' },
  sent: { label: 'Emailed', cls: 'badge-ok' },
  failed: { label: 'Failed', cls: 'badge-bad' },
  skipped: { label: 'Skipped', cls: 'badge-muted' },
};

export const TerritoryPanel: React.FC<TerritoryPanelProps> = ({
  territories,
  loading,
  error,
  drawMode,
  onStartDraw,
  onCancelDraw,
  onRefresh,
  onSelectOnMap,
}) => {
  const [alerts, setAlerts] = useState<LeadAlert[]>([]);
  const [alertsError, setAlertsError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [sendMsg, setSendMsg] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const loadAlerts = async () => {
    const res = await fetchAlerts(15);
    if (res.data) {
      setAlerts(res.data);
      setAlertsError('');
    } else if (res.error) {
      setAlertsError(res.error);
    }
  };

  useEffect(() => {
    void loadAlerts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [territories.length]);

  const toggle = async (t: Territory, patch: Partial<Territory>) => {
    setBusyId(t.id);
    const res = await updateTerritory(t.id, patch);
    setBusyId(null);
    if (res.error) {
      setAlertsError(res.error);
      return;
    }
    await onRefresh();
    void loadAlerts();
  };

  const remove = async (t: Territory) => {
    setBusyId(t.id);
    const res = await deleteTerritory(t.id);
    setBusyId(null);
    if (res.error) {
      setAlertsError(res.error);
      return;
    }
    setConfirmDelete(null);
    await onRefresh();
    void loadAlerts();
  };

  const sendNow = async () => {
    setSending(true);
    setSendMsg('');
    const res = await sendPendingAlerts();
    setSending(false);
    if (res.error) {
      setSendMsg(res.error);
      return;
    }
    setSendMsg(
      res.data && res.data.sent > 0
        ? `Sent ${res.data.sent} alert email${res.data.sent === 1 ? '' : 's'}.`
        : 'No pending alerts to send.',
    );
    void loadAlerts();
  };

  const pendingTotal = territories.reduce((sum, t) => sum + (t.pending_alerts || 0), 0);

  return (
    <div className="space-y-5">
      {/* Header + CTA */}
      <div className="space-y-2.5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-ink">Digital fences</h2>
            <p className="mt-0.5 text-[11px] leading-relaxed text-mute">
              Draw an area on the map — we batch alert emails and notify you when your fence
              reaches its match threshold.
            </p>
          </div>
          <button
            onClick={onRefresh}
            aria-label="Refresh territories"
            className="shrink-0 rounded-lg border border-line p-2 text-mute transition-colors hover:border-line2 hover:bg-surface2 hover:text-ink"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        </div>

        <button
          onClick={drawMode ? onCancelDraw : onStartDraw}
          className={cn('btn btn-block', drawMode ? 'btn-danger' : 'btn-primary')}
        >
          {drawMode ? (
            <>
              <Pause className="h-4 w-4" /> Cancel drawing
            </>
          ) : (
            <>
              <Crosshair className="h-4 w-4" /> Draw new fence
            </>
          )}
        </button>
      </div>

      {error && <ErrorBanner message={error} onRetry={() => void onRefresh()} />}
      {alertsError && <ErrorBanner message={alertsError} />}

      {/* Territory list */}
      {loading ? (
        <div className="flex items-center justify-center gap-2 py-8 text-xs text-mute">
          <Spinner className="h-4 w-4" /> Loading fences…
        </div>
      ) : territories.length === 0 ? (
        <EmptyState
          icon={<MapPin className="h-6 w-6" />}
          title="No fences yet"
          description="Draw your first territory to start getting alert emails."
          action={
            <button onClick={onStartDraw} className="btn btn-sm btn-primary">
              <Crosshair className="h-3.5 w-3.5" /> Draw a fence
            </button>
          }
        />
      ) : (
        <ul className="space-y-2.5">
          {territories.map((t) => (
            <li key={t.id} className="card card-hover p-3.5">
              <div className="flex items-start justify-between gap-2">
                <button
                  onClick={() => onSelectOnMap(t)}
                  className="min-w-0 flex-1 text-left"
                  title="Fly to territory"
                >
                  <h3 className="flex items-center gap-1.5 truncate text-xs font-bold text-ink">
                    <MapPin className="h-3.5 w-3.5 shrink-0 text-gold" />
                    <span className="truncate">{t.name}</span>
                  </h3>
                  <p className="mt-1 text-[10px] leading-relaxed text-mute">
                    {t.area_sq_km ? `${Number(t.area_sq_km).toLocaleString()} km²` : '—'}
                    {' · '}
                    {t.category_filter || 'All categories'}
                    {t.total_alerts > 0 && (
                      <>
                        {' · '}
                        <span className="font-semibold text-gold">
                          {t.total_alerts} matched
                        </span>
                      </>
                    )}
                    {t.notify_threshold && (
                      <>
                        {' · '}
                        <span className="font-semibold text-gold">
                          Alert every {t.notify_threshold.toLocaleString()}
                        </span>
                      </>
                    )}
                  </p>
                </button>

                {confirmDelete === t.id ? (
                  <div className="flex shrink-0 gap-1">
                    <button
                      onClick={() => remove(t)}
                      disabled={busyId === t.id}
                      className="btn btn-xs btn-danger"
                    >
                      {busyId === t.id ? '…' : 'Delete'}
                    </button>
                    <button
                      onClick={() => setConfirmDelete(null)}
                      className="btn btn-xs btn-ghost"
                    >
                      Keep
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={() => setConfirmDelete(t.id)}
                    aria-label={`Delete ${t.name}`}
                    title="Delete territory"
                    className="shrink-0 rounded-lg p-1.5 text-dim transition-colors hover:bg-bad/10 hover:text-bad"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <div className="mt-2.5 grid grid-cols-2 gap-1.5">
                <button
                  onClick={() => toggle(t, { is_active: !t.is_active })}
                  disabled={busyId === t.id}
                  className={cn(
                    'btn btn-xs',
                    t.is_active ? 'border border-ok/30 bg-ok/10 text-ok' : 'btn-ghost',
                  )}
                >
                  {t.is_active ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
                  {t.is_active ? 'Monitoring' : 'Paused'}
                </button>

                <button
                  onClick={() => toggle(t, { notify_email: !t.notify_email })}
                  disabled={busyId === t.id}
                  title={t.notify_email ? 'Email alerts on' : 'Email alerts off'}
                  className={cn(
                    'btn btn-xs',
                    t.notify_email ? 'border border-gold/30 bg-gold/10 text-gold' : 'btn-ghost',
                  )}
                >
                  {t.notify_email ? <Bell className="h-3 w-3" /> : <BellOff className="h-3 w-3" />}
                  {t.notify_email
                    ? t.notify_threshold
                      ? `Email (${t.notify_threshold.toLocaleString()})`
                      : 'Email off'
                    : 'Email off'}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {/* Alerts feed */}
      <div className="space-y-2.5 border-t border-line pt-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[11px] font-bold uppercase tracking-[0.1em] text-mute">
            Alert activity
          </h3>
          {pendingTotal > 0 && (
            <button onClick={sendNow} disabled={sending} className="btn btn-xs btn-ghost text-gold">
              {sending ? <Spinner className="h-3 w-3" /> : <Mail className="h-3 w-3" />}
              Send {pendingTotal} now
            </button>
          )}
        </div>

        {sendMsg && (
          <div className="inset-panel px-3 py-2 text-[11px] leading-relaxed text-mute">
            {sendMsg}
          </div>
        )}

        {alerts.length === 0 ? (
          <p className="text-[11px] leading-relaxed text-dim">
            No alerts yet. New leads matching your fences will show up here.
          </p>
        ) : (
          <ul className="space-y-1.5">
            {alerts.map((a) => {
              const style = STATUS_STYLE[a.status] ?? STATUS_STYLE.skipped;
              return (
                <li
                  key={a.id}
                  className="inset-panel flex items-center gap-2.5 px-3 py-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[11px] font-semibold text-ink">
                      {a.lead_name || 'New lead'}
                    </p>
                    <p className="truncate text-[10px] text-dim">
                      {a.territory_name}
                      {a.lead_category ? ` · ${a.lead_category}` : ''}
                    </p>
                  </div>
                  <span className={cn('badge shrink-0', style.cls)}>{style.label}</span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
};

export default TerritoryPanel;
