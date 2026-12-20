import { json, requireServiceOrSecret, adminClient } from '../_shared/http.ts';

/**
 * SEND-TERRITORY-ALERTS
 * Machine-to-machine. Drains pending lead_alerts and emails each territory
 * owner via Resend, then marks them sent.
 *
 * Triggered by:
 *   * the `ingest-leads` function after new leads land, and
 *   * an optional pg_cron schedule (see 005_optional_cron.sql)
 *   * a signed-in user pressing "Send now" in the dashboard
 */

interface AlertRow {
  id: string;
  territory_id: string;
  user_id: string;
  lead_snapshot: Record<string, any>;
  attempts: number;
}

const BATCH_LIMIT = 500;

async function sendResend(payload: {
  from: string;
  to: string[];
  subject: string;
  html: string;
  headers?: Record<string, string>;
}): Promise<void> {
  const apiKey = Deno.env.get('RESEND_API_KEY');
  if (!apiKey) throw new Error('RESEND_API_KEY is not configured');

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Resend ${res.status}: ${text.slice(0, 300)}`);
  }
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildEmail(
  territoryName: string,
  alerts: AlertRow[],
  territoryId: string,
): { subject: string; html: string } {
  const rows = alerts
    .slice(0, 50)
    .map((a) => {
      const l = a.lead_snapshot ?? {};
      const category =
        l.standard_category || l.main_category || 'Business';
      const location = [l.city, l.country].filter(Boolean).join(', ') || '—';
      return `
        <tr>
          <td style="padding:9px 12px;border-bottom:1px solid #232834;color:#f3f2ee;font-size:13px;font-weight:600;">
            ${escapeHtml(l.name || 'Unnamed business')}
          </td>
          <td style="padding:9px 12px;border-bottom:1px solid #232834;color:#9199a6;font-size:13px;">
            ${escapeHtml(category)}
          </td>
          <td style="padding:9px 12px;border-bottom:1px solid #232834;color:#9199a6;font-size:13px;">
            ${escapeHtml(location)}
          </td>
        </tr>`;
    })
    .join('');

  const extra = alerts.length > 50 ? alerts.length - 50 : 0;
  const appUrl = Deno.env.get('APP_URL') ?? 'http://localhost:5173';

  const subject = `🚨 ${alerts.length} new lead${alerts.length === 1 ? '' : 's'} in "${territoryName}"`;

  const html = `
  <div style="background:#0b0d12;padding:28px 16px;font-family:Inter,Segoe UI,Helvetica,Arial,sans-serif;">
    <div style="max-width:600px;margin:0 auto;background:#12151d;border:1px solid #232834;border-radius:10px;overflow:hidden;">
      <div style="background:#0b0d12;padding:18px 24px;border-bottom:1px solid #232834;">
        <span style="color:#d99b38;font-size:11px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;">Zephra · Territory Alert</span>
        <h1 style="margin:6px 0 0;color:#f3f2ee;font-size:20px;line-height:1.3;">
          ${escapeHtml(territoryName)}
        </h1>
      </div>

      <div style="padding:24px;">
        <p style="margin:0 0 18px;color:#9199a6;font-size:14px;line-height:1.6;">
          <strong style="color:#d99b38;">${alerts.length}</strong>
          new lead${alerts.length === 1 ? '' : 's'} just landed inside your digital fence
          <strong style="color:#f3f2ee;">${escapeHtml(territoryName)}</strong>.
          They are ready to review on your dashboard.
        </p>

        <table style="width:100%;border-collapse:collapse;background:#0b0d12;border:1px solid #232834;border-radius:8px;overflow:hidden;">
          <thead>
            <tr style="background:#1a1f2c;">
              <th style="text-align:left;padding:10px 12px;color:#d99b38;font-size:11px;text-transform:uppercase;letter-spacing:.08em;">Business</th>
              <th style="text-align:left;padding:10px 12px;color:#d99b38;font-size:11px;text-transform:uppercase;letter-spacing:.08em;">Category</th>
              <th style="text-align:left;padding:10px 12px;color:#d99b38;font-size:11px;text-transform:uppercase;letter-spacing:.08em;">Location</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>

        ${extra > 0 ? `<p style="color:#9199a6;font-size:13px;margin-top:14px;">…and ${extra} more waiting in your dashboard.</p>` : ''}

        <div style="margin-top:26px;text-align:center;">
          <a href="${escapeHtml(appUrl)}/vault"
             style="display:inline-block;background:#d99b38;color:#0b0d12;font-weight:700;font-size:14px;padding:13px 26px;border-radius:7px;text-decoration:none;">
            Open my leads
          </a>
        </div>
      </div>

      <div style="padding:16px 24px;border-top:1px solid #232834;">
        <p style="margin:0;color:#5c6470;font-size:11px;line-height:1.6;">
          You receive this because email alerts are enabled for this territory.
          Manage fences and notification preferences in your Zephra dashboard.
        </p>
      </div>
    </div>
  </div>`;

  return { subject, html };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', {
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers':
          'authorization, x-client-info, apikey, content-type, x-ingest-secret',
      },
    });
  }
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const authorized = await requireServiceOrSecret(req);
  if (!authorized) return json({ error: 'Unauthorized' }, 401);

  const fromAddress = Deno.env.get('RESEND_FROM');
  if (!fromAddress) return json({ error: 'RESEND_FROM is not configured' }, 500);

  try {
    const admin = await adminClient();

    const { data: alerts, error } = await admin
      .from('lead_alerts')
      .select('id, territory_id, user_id, lead_snapshot, attempts')
      .eq('status', 'pending')
      .lt('attempts', 3)
      .order('created_at', { ascending: true })
      .limit(BATCH_LIMIT);

    if (error) {
      console.error('alert load error', error);
      return json({ error: 'Could not load pending alerts' }, 500);
    }
    if (!alerts || alerts.length === 0) {
      return json({ ok: true, sent: 0, message: 'No pending alerts' });
    }

    // Claim this batch so concurrent runs don't double-send.
    const alertIds = alerts.map((a: AlertRow) => a.id);
    const { error: claimErr } = await admin
      .from('lead_alerts')
      .update({ status: 'sending', attempts: (alerts[0]?.attempts ?? 0) + 1 })
      .in('id', alertIds)
      .eq('status', 'pending');
    if (claimErr) {
      console.error('claim error', claimErr);
      return json({ error: 'Could not claim alert batch' }, 500);
    }

    // Resolve recipients: profile email + territory name.
    const userIds = [...new Set(alerts.map((a: AlertRow) => a.user_id))];
    const territoryIds = [...new Set(alerts.map((a: AlertRow) => a.territory_id))];

    const [{ data: profiles }, { data: territories }] = await Promise.all([
      admin.from('profiles').select('id, email, full_name').in('id', userIds),
      admin.from('territories').select('id, name, notify_email').in('id', territoryIds),
    ]);

    const emailByUser = new Map<string, string>();
    (profiles ?? []).forEach((p: any) => {
      if (p.email) emailByUser.set(p.id, p.email);
    });

    const territoryById = new Map<string, any>();
    (territories ?? []).forEach((t: any) => territoryById.set(t.id, t));

    // Group: user -> territory -> alerts
    const grouped = new Map<string, Map<string, AlertRow[]>>();
    for (const a of alerts as AlertRow[]) {
      const t = territoryById.get(a.territory_id);
      if (t && t.notify_email === false) continue;

      if (!grouped.has(a.user_id)) grouped.set(a.user_id, new Map());
      const byTerritory = grouped.get(a.user_id)!;
      if (!byTerritory.has(a.territory_id)) byTerritory.set(a.territory_id, []);
      byTerritory.get(a.territory_id)!.push(a);
    }

    let sent = 0;
    let failed = 0;
    const failures = new Map<string, string>();

    for (const [userId, byTerritory] of grouped) {
      const to = emailByUser.get(userId);
      if (!to) {
        for (const [, group] of byTerritory) {
          failures.set('no_email', 'No email on profile');
          await admin
            .from('lead_alerts')
            .update({ status: 'failed', error: 'No email address on profile' })
            .in('id', group.map((a) => a.id));
          failed += group.length;
        }
        continue;
      }

      for (const [territoryId, group] of byTerritory) {
        const territoryName =
          territoryById.get(territoryId)?.name ?? 'your territory';
        try {
          const { subject, html } = buildEmail(territoryName, group, territoryId);
          await sendResend({
            from: fromAddress,
            to: [to],
            subject,
            html,
            headers: { 'X-Entity-Ref-ID': territoryId },
          });

          await admin
            .from('lead_alerts')
            .update({
              status: 'sent',
              email_sent_at: new Date().toISOString(),
              error: null,
            })
            .in('id', group.map((a) => a.id));
          sent += group.length;
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          console.error(`send failed for user ${userId}:`, message);
          await admin
            .from('lead_alerts')
            .update({
              status: 'failed',
              error: message.slice(0, 500),
            })
            .in('id', group.map((a) => a.id));
          failed += group.length;
        }
      }
    }

    return json({ ok: true, processed: alerts.length, sent, failed });
  } catch (err) {
    console.error('send-territory-alerts unexpected error', err);
    return json({ error: 'Unexpected server error' }, 500);
  }
});
