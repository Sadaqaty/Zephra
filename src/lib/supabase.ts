import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  // Fail loudly instead of silently running against a placeholder project.
  throw new Error(
    'Missing Supabase configuration. Copy .env.example to .env and set ' +
      'VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.',
  );
}

if (supabaseUrl.includes('placeholder') || supabaseAnonKey === 'placeholder-key') {
  throw new Error('Supabase URL/anon key still contain placeholder values.');
}

/**
 * Single Supabase client.
 *
 * The anon key is a PUBLIC credential: every query it can run is governed by
 * Row Level Security. `leads` and `contacts` are locked down server-side and
 * only reachable through the masked RPCs in `src/lib/leads.ts`.
 */
export const supabase: SupabaseClient = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    storageKey: 'laas-auth',
  },
});

export { supabaseUrl, supabaseAnonKey };
