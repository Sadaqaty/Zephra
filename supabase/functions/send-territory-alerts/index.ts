import { json, requireServiceOrSecret, adminClient } from '../_shared/http.ts';

/**
 * SEND-TERRITORY-ALERTS
 * Machine-to-machine. Drains pending lead_alerts per territory, but only
 * emails when the territory's pending count reaches its notify_threshold
 * (25 / 50 / 100 / 1000). Each email shows a category breakdown instead of a
 * raw lead list.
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

/**
 * Build a category breakdown from alert snapshots:
 *   { "Coffee Shop": 5, "Barber": 10, ... }
 */
function categoryBreakdown(alerts: AlertRow[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const a of alerts) {
    const l = a.lead_snapshot ?? {};
    const cat =
      l.standard_category || l.main_category || 'Business';
    counts[cat] = (counts[cat] ?? 0) + 1;
  }
  return counts;
}

/**
 * Beautiful, branded HTML email with category breakdown.
 */
function buildEmail(
  territoryName: string,
  alerts: AlertRow[],
  threshold: number | null,
  notifiedCount: number,
): { subject: string; html: string } {
  const breakdown = categoryBreakdown(alerts);
  const sortedCats = Object.entries(breakdown)
    .sort(([, a], [, b]) => b - a)
    .slice(0, 8);

  const catRows = sortedCats
    .map(([cat, n]) => {
      const pct = Math.round((n / alerts.length) * 100);
      return `
        <tr>
          <td style="padding:8px 12px;border-bottom:1px solid #232834;color:#f3f2ee;font-size:13px;font-weight:600;">
            ${escapeHtml(cat)}
          </td>
          <td style="padding:8px 12px;border-bottom:1px solid #232834;color:#d99b38;font-size:13px;font-weight:700;text-align:right;">
            ${n}
          </td>
          <td style="padding:8px 12px;border-bottom:1px solid #232834;color:#9199a6;font-size:12px;text-align:right;">
            ${pct}%
          </td>
        </tr>`;
    })
    .join('');

  const total = alerts.length;
  const appUrl = Deno.env.get('APP_URL') ?? 'http://localhost:5173';

  // Friendly threshold label
  let thresholdLabel = 'every new lead';
  if (threshold === 25) thresholdLabel = 'every 25 new leads';
  else if (threshold === 50) thresholdLabel = 'every 50 new leads';
  else if (threshold === 100) thresholdLabel = 'every 100 new leads';
  else if (threshold === 1000) thresholdLabel = 'every 1,000 new leads';

  const subject = `✨ ${total} new business${total === 1 ? '' : 'es'} in "${escapeHtml(territoryName)}"`;

  const html = `
  <!DOCTYPE html>
  <html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Zephra Territory Alert</title>
  </head>
  <body style="margin:0;padding:0;background:#0b0d12;color:#f3f2ee;font-family:'Inter','Segoe UI',Helvetica,Arial,sans-serif;-webkit-font-smoothing:antialiased;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#0b0d12;padding:24px;">
      <tr>
        <td align="center">
          <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="max-width:600px;background:#12151d;border:1px solid #232834;border-radius:12px;overflow:hidden;">
            
            <!-- Header -->
            <tr>
              <td style="background:linear-gradient(135deg,#161b22 0%,#0f1217 100%);padding:24px 28px;border-bottom:1px solid #232834;">
                <table role="presentation" cellspacing="0" cellpadding="0" border="0">
                  <tr>
                    <td style="padding-right:12px;">
                      <div style="width:36px;height:36px;background:#d99b38;border-radius:8px;display:flex;align-items:center;justify-content:center;">
                        <span style="color:#0b0d12;font-weight:900;font-size:16px;">Z</span>
                      </div>
                    </td>
                    <td>
                      <div style="color:#d99b38;font-size:10px;font-weight:800;letter-spacing:.16em;text-transform:uppercase;">Zephra · Leads as a Service</div>
                      <div style="color:#f3f2ee;font-size:19px;font-weight:800;letter-spacing:-.02em;line-height:1.25;">${escapeHtml(territoryName)}</div>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>

            <!-- Body -->
            <tr>
              <td style="padding:26px 28px;">
                <p style="margin:0 0 6px;color:#9199a6;font-size:13px;line-height:1.6;">
                  <strong style="color:#d99b38;">${total}</strong> new business${total === 1 ? '' : 'es'}
                  just landed inside your digital fence
                  <strong style="color:#f3f2ee;">${escapeHtml(territoryName)}</strong>.
                </p>
                <p style="margin:0 0 20px;color:#c6c8d1;font-size:13px;line-height:1.6;">
                  Your alert is set to <strong style="color:#f3f2ee;">notify every ${thresholdLabel}</strong>.
                  Here is the category breakdown:
                </p>

                <!-- Category breakdown table -->
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#0b0d12;border:1px solid #232834;border-radius:8px;overflow:hidden;">
                  <thead>
                    <tr>
                      <th style="text-align:left;padding:12px 16px;color:#9199a6;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.1em;border-bottom:1px solid #232834;">Category</th>
                      <th style="text-align:right;padding:12px 16px;color:#9199a6;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.1em;border-bottom:1px solid #232834;">Count</th>
                      <th style="text-align:right;padding:12px 16px;color:#9199a6;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.1em;border-bottom:1px solid #232834;">Share</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${catRows}
                  </tbody>
                </table>

                <!-- CTA -->
                <div style="margin-top:24px;text-align:center;">
                  <a href="${escapeHtml(appUrl)}/vault"
                     style="display:inline-block;background:#d99b38;color:#0b0d12;font-weight:800;font-size:14px;padding:14px 30px;border-radius:8px;text-decoration:none;letter-spacing:.02em;">
                    Open my leads
                  </a>
                </div>
              </td>
            </tr>

            <!-- Footer -->
            <tr>
              <td style="padding:18px 28px;border-top:1px solid #232834;">
                <p style="margin:0;color:#5c6470;font-size:11px;line-height:1.6;text-align:center;">
                  You receive this because email alerts are enabled for this territory
                  <span style="color:#d99b38;">(${thresholdLabel})</span>.
                  <br />
                  Manage fences and notification preferences in your Zephra dashboard.
                </p>
                <p style="margin:10px 0 0;color:#5c6470;font-size:10px;line-height:1.6;text-align:center;">
                  Zephra · Leads as a Service · Operated by Fixare Studio
                </p>
              </td>
            </tr>

          </table>
        </td>
      </tr>
    </table>
  </body>
  </html>`;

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

    // Resolve recipients: profile email + territory info (incl. threshold).
    const userIds = [...new Set(alerts.map((a: AlertRow) => a.user_id))];
    const territoryIds = [...new Set(alerts.map((a: AlertRow) => a.territory_id))];

    const [{ data: profiles }, { data: territories }] = await Promise.all([
      admin.from('profiles').select('id, email, full_name').in('id', userIds),
      admin.from('territories')
        .select('id, name, notify_email, notify_threshold, notified_count')
        .in('id', territoryIds),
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
      if (!t || t.notify_email === false) continue;

      // Only send if threshold is met (or no threshold = send anything).
      const threshold = t.notify_threshold ?? null;
      const pendingForTerr = (grouped.get(a.user_id)?.get(a.territory_id) ?? []).length + 1;
      if (threshold !== null && pendingForTerr < threshold) continue;

      if (!grouped.has(a.user_id)) grouped.set(a.user_id, new Map());
      const byTerritory = grouped.get(a.user_id)!;
      if (!byTerritory.has(a.territory_id)) byTerritory.set(a.territory_id, []);
      byTerritory.get(a.territory_id)!.push(a);
    }

    let sent = 0;
    let skipped = 0;
    let failed = 0;

    for (const [userId, byTerritory] of grouped) {
      const to = emailByUser.get(userId);
      if (!to) {
        for (const [, group] of byTerritory) {
          skipped += group.length;
          await admin
            .from('lead_alerts')
            .update({ status: 'failed', error: 'No email address on profile' })
            .in('id', group.map((a) => a.id));
        }
        continue;
      }

      for (const [territoryId, group] of byTerritory) {
        const t = territoryById.get(territoryId);
        if (!t) continue;

        const threshold = t.notify_threshold ?? null;
        const pendingCount = group.length;

        // Only send when threshold is met (or threshold is null = send all).
        if (threshold !== null && pendingCount < threshold) {
          skipped += pendingCount;
          // Reset these back to pending so they accumulate for next time.
          await admin
            .from('lead_alerts')
            .update({ status: 'pending', attempts: 0 })
            .in('id', group.map((a) => a.id));
          continue;
        }

        try {
          const { subject, html } = buildEmail(
            t.name ?? 'your territory',
            group,
            threshold,
            t.notified_count ?? 0,
          );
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

          // Update notified_count on territory.
          await admin
            .from('territories')
            .update({ notified_count: (t.notified_count ?? 0) + pendingCount })
            .eq('id', territoryId);

          sent += pendingCount;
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
          failed += pendingCount;
        }
      }
    }

    return json({ ok: true, processed: alerts.length, sent, skipped, failed });
  } catch (err) {
    console.error('send-territory-alerts unexpected error', err);
    return json({ error: 'Unexpected server error' }, 500);
  }
});
