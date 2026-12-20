import { json, requireServiceOrSecret, adminClient } from '../_shared/http.ts';

/**
 * INGEST-LEADS
 * Machine-to-machine, protected by INGEST_SECRET (or a service_role JWT).
 *
 * This replaces any pipeline that currently writes to `leads` with the anon
 * key — which 001_lockdown_sensitive_tables.sql deliberately blocks.
 *
 * POST { "leads": [ { "place_id": "...", "name": "...", ... } ] }
 *   -> upserts by place_id, keeps geom in sync, fires territory matching,
 *      then drains the resulting email alerts.
 */

const MAX_BATCH = 2000;

const ALLOWED_COLUMNS = new Set([
  'place_id',
  'name',
  'query',
  'is_spending_on_ads',
  'reviews',
  'rating',
  'first_review',
  'website',
  'phone',
  'can_claim',
  'email',
  'linkedin',
  'twitter',
  'facebook',
  'youtube',
  'instagram',
  'owner_name',
  'main_category',
  'workday_timing',
  'is_temporarily_closed',
  'address',
  'review_keywords',
  'link',
  'contacts_count',
  'latitude',
  'longitude',
  'city',
  'country',
  'standard_category',
  'enriched_at',
  'contacts',
]);

function sanitizeLead(raw: any): Record<string, any> | null {
  if (!raw || typeof raw !== 'object') return null;

  const out: Record<string, any> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (!ALLOWED_COLUMNS.has(key)) continue;
    if (key === 'contacts') continue; // handled separately below
    if (value === undefined) continue;
    out[key] = value === null ? null : typeof value === 'object' ? JSON.stringify(value) : value;
  }

  if (!out.place_id || typeof out.place_id !== 'string' || out.place_id.trim() === '') {
    return null;
  }
  out.place_id = out.place_id.trim();

  if (!out.latitude && raw.latitude != null) out.latitude = String(raw.latitude);
  if (!out.longitude && raw.longitude != null) out.longitude = String(raw.longitude);

  return out;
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

  try {
    const body = await req.json();
    const rawLeads = Array.isArray(body?.leads)
      ? body.leads
      : Array.isArray(body)
        ? body
        : null;

    if (!rawLeads) {
      return json({ error: 'Body must be { "leads": [ ... ] } or a bare array' }, 400);
    }
    if (rawLeads.length === 0) {
      return json({ ok: true, inserted: 0, updated: 0, alerts: 0 });
    }
    if (rawLeads.length > MAX_BATCH) {
      return json(
        { error: `Batch too large (${rawLeads.length}). Maximum is ${MAX_BATCH} per request.` },
        413,
      );
    }

    const leads = rawLeads.map(sanitizeLead).filter(Boolean);
    if (leads.length === 0) {
      return json({ error: 'No valid leads — every record needs a place_id' }, 400);
    }

    const admin = await adminClient();

    // Count pending alerts before, so we can report how many were newly matched.
    const { count: before, error: beforeErr } = await admin
      .from('lead_alerts')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'pending');
    if (beforeErr) {
      console.error('alert count error', beforeErr);
    }

    // Upsert leads (geom + territory matching happen in DB triggers).
    const { data: inserted, error: upsertErr } = await admin
      .from('leads')
      .upsert(leads, { onConflict: 'place_id', ignoreDuplicates: false })
      .select('id');

    if (upsertErr) {
      console.error('ingest upsert error', upsertErr);
      return json({ error: `Ingest failed: ${upsertErr.message}` }, 500);
    }

    // Drain the alerts this batch produced.
    let alertsCreated = 0;
    try {
      const { count: after, error: afterErr } = await admin
        .from('lead_alerts')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'pending');
      if (afterErr) console.error('alert count error', afterErr);
      alertsCreated = Math.max(0, (after ?? 0) - (before ?? 0));

      if (alertsCreated > 0) {
        await fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/send-territory-alerts`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}`,
            'x-ingest-secret': Deno.env.get('INGEST_SECRET') ?? '',
          },
          body: JSON.stringify({ source: 'ingest' }),
        });
      }
    } catch (err) {
      // Never fail ingestion because an email failed; alerts stay 'pending'
      // and will be picked up by the next run / cron.
      console.error('alert dispatch error (non-fatal)', err);
    }

    return json({
      ok: true,
      received: rawLeads.length,
      written: inserted?.length ?? 0,
      new_alerts: alertsCreated,
    });
  } catch (err) {
    console.error('ingest-leads unexpected error', err);
    return json({ error: 'Unexpected server error' }, 500);
  }
});
