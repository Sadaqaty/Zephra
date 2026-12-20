export const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type, x-ingest-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

/** Verifies the caller's JWT and returns the authenticated user, or null. */
export async function requireUser(req: Request): Promise<{ user: any; error: Response | null }> {
  const authHeader = req.headers.get('Authorization');
  if (!authHeader) {
    return { user: null, error: json({ error: 'Missing authorization header' }, 401) };
  }

  const { createClient } = await import(
    'https://esm.sh/@supabase/supabase-js@2'
  );

  const client = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_ANON_KEY')!,
    { global: { headers: { Authorization: authHeader } } },
  );

  const { data, error } = await client.auth.getUser();
  if (error || !data.user) {
    return { user: null, error: json({ error: 'Invalid or expired session' }, 401) };
  }
  return { user: data.user, error: null };
}

/** Service-role client: bypasses RLS. Never expose this key to the browser. */
export async function adminClient() {
  const { createClient } = await import(
    'https://esm.sh/@supabase/supabase-js@2'
  );
  return createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}

/**
 * Shared-secret gate for machine-to-machine endpoints (ingestion, cron).
 * Accepts either the INGEST_SECRET header or a service_role JWT.
 */
export async function requireServiceOrSecret(req: Request): Promise<boolean> {
  const secret = req.headers.get('x-ingest-secret');
  const expected = Deno.env.get('INGEST_SECRET');
  if (expected && secret && secret === expected) return true;

  const authHeader = req.headers.get('Authorization');
  if (!authHeader) return false;
  if (!authHeader.startsWith('Bearer ')) return false;

  const token = authHeader.replace('Bearer ', '');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (serviceKey && token === serviceKey) return true;

  // Also allow a valid user session for manual "send my alerts now" actions.
  const { user, error } = await requireUser(req);
  return !error && !!user;
}
