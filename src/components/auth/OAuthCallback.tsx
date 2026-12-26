import React, { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { Spinner } from '@/components/ui/primitives';

/**
 * OAuth Callback Page
 *
 * This page receives the OAuth callback from Supabase after Google sign-in.
 * For desktop apps (Pake), it redirects to the zephra:// custom URL scheme
 * so the desktop app can capture the access token and establish the session.
 * For web browsers, it sets the session directly.
 */
export const OAuthCallback: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const handleCallback = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      // Get the session from Supabase (this handles the OAuth callback
      // automatically via detectSessionInUrl)
      const { data, error: sessionError } = await supabase.auth.getSession();

      if (sessionError || !data.session) {
        throw new Error(sessionError?.message || 'No session found');
      }

      const { access_token, refresh_token } = data.session;

      // Check if running in a desktop app (Pake) via custom URL scheme
      const isDesktopApp = window.location.protocol !== 'http:' &&
        window.location.protocol !== 'https:';

      if (isDesktopApp) {
        // Desktop app: redirect to zephra:// custom scheme so the
        // desktop app can capture the token and establish the session
        const callbackUrl = `zephra://auth/callback#access_token=${access_token}&refresh_token=${refresh_token}&expires_in=${data.session.expires_in}`;
        window.location.replace(callbackUrl);
      } else {
        // Web browser: session is already set by Supabase, redirect to explorer
        window.location.replace('/explorer');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'OAuth callback failed');
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    handleCallback();
  }, [handleCallback]);

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-obsidian text-ink">
        <Spinner className="h-6 w-6" />
        <p className="mt-4 text-sm text-mute">Completing sign-in…</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-obsidian text-ink p-6 text-center">
        <h1 className="text-xl font-bold text-bad mb-2">Sign-in failed</h1>
        <p className="text-sm text-mute mb-4">{error}</p>
        <button
          onClick={() => {
            window.location.replace('/');
          }}
          className="btn btn-primary"
        >
          Return to home
        </button>
      </div>
    );
  }

  return null;
};

export default OAuthCallback;