import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { supabase, supabaseAnonKey, supabaseUrl } from './supabase';
import type { Profile } from './database';

export type AuthErrorCode =
  | 'invalid_credentials'
  | 'email_not_confirmed'
  | 'weak_password'
  | 'email_taken'
  | 'rate_limited'
  | 'network'
  | 'unknown'
  | 'signup_disabled'
  | 'invalid_token';

export interface AuthResult {
  ok: boolean;
  /** True when the account exists but must confirm the email first. */
  needsEmailConfirmation?: boolean;
  error?: string;
  code?: AuthErrorCode;
}

/**
 * Supabase returns raw messages that are either cryptic or unsafe to show
 * verbatim (they can leak whether an account exists). Map them to friendly,
 * non-enumerating copy instead.
 */
function mapAuthError(err: any): { message: string; code: AuthErrorCode } {
  const status = err?.status;
  const msg = String(err?.message ?? '').toLowerCase();
  const code = String(err?.code ?? '');

  if (code === 'email_not_confirmed' || msg.includes('email not confirmed')) {
    return {
      message: 'Please confirm your email first. Check your inbox for the verification link.',
      code: 'email_not_confirmed',
    };
  }
  if (
    code === 'user_already_exists' ||
    msg.includes('already registered') ||
    msg.includes('already been registered')
  ) {
    return { message: 'An account with that email already exists. Try signing in.', code: 'email_taken' };
  }
  if (code === 'weak_password' || msg.includes('password should be at least')) {
    return { message: 'Password must be at least 8 characters long.', code: 'weak_password' };
  }
  if (
    code === 'invalid_credentials' ||
    msg.includes('invalid login credentials') ||
    msg.includes('invalid_credentials')
  ) {
    return { message: 'Incorrect email or password.', code: 'invalid_credentials' };
  }
  if (
    status === 429 ||
    code === 'rate_limit_exceeded' ||
    code === 'over_email_send_rate_limit' ||
    msg.includes('rate limit') ||
    msg.includes('too many')
  ) {
    return {
      message: 'Too many attempts. Please wait a minute and try again.',
      code: 'rate_limited',
    };
  }
  if (msg.includes('signup is disabled') || code === 'signup_disabled') {
    return { message: 'New registrations are currently disabled.', code: 'signup_disabled' };
  }
  if (msg.includes('token') && (msg.includes('invalid') || msg.includes('expired'))) {
    return {
      message: 'This link is invalid or has expired. Request a new one.',
      code: 'invalid_token',
    };
  }
  if (msg.includes('fetch') || msg.includes('network') || msg.includes('failed to fetch')) {
    return {
      message: 'Network error — check your connection and try again.',
      code: 'network',
    };
  }
  return { message: 'Something went wrong. Please try again.', code: 'unknown' };
}

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  profile: Profile | null;
  /** True until the initial session has been resolved. */
  loading: boolean;
  signIn: (email: string, password: string) => Promise<AuthResult>;
  signUp: (email: string, password: string, fullName: string) => Promise<AuthResult>;
  signOut: () => Promise<void>;
  sendPasswordReset: (email: string) => Promise<AuthResult>;
  updatePassword: (newPassword: string) => Promise<AuthResult>;
  resendConfirmation: (email: string) => Promise<AuthResult>;
  /**
   * Third-party providers this project has actually enabled, as reported by
   * GoTrue's public /auth/v1/settings. Empty until that responds.
   */
  externalProviders: Record<string, boolean>;
  /** Full-page redirect to Google's consent screen. */
  signInWithGoogle: () => Promise<AuthResult>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [externalProviders, setExternalProviders] = useState<Record<string, boolean>>({});

  const loadProfile = useCallback(async (userId: string | undefined) => {
    if (!userId) {
      setProfile(null);
      return;
    }
    const { data } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();
    setProfile((data as Profile) ?? null);
  }, []);

  useEffect(() => {
    let mounted = true;

    supabase.auth
      .getSession()
      .then(({ data: { session: s } }) => {
        if (!mounted) return;
        setSession(s);
        setUser(s?.user ?? null);
        if (s?.user) void loadProfile(s.user.id);
        setLoading(false);
      })
      .catch(() => {
        if (mounted) setLoading(false);
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, s) => {
      if (!mounted) return;
      setSession(s);
      setUser(s?.user ?? null);
      if (s?.user) {
        void loadProfile(s.user.id);
      } else {
        setProfile(null);
      }
      setLoading(false);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [loadProfile]);

  /**
   * Ask GoTrue which OAuth providers are configured, so we only ever render a
   * button for one that is live. A provider that is enabled in code but not yet
   * given credentials would otherwise appear and fail on click.
   */
  useEffect(() => {
    let mounted = true;
    fetch(`${supabaseUrl}/auth/v1/settings`, { headers: { apikey: supabaseAnonKey } })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: any) => {
        const ext = json?.external;
        if (mounted && ext && typeof ext === 'object') {
          setExternalProviders(ext as Record<string, boolean>);
        }
      })
      .catch(() => {
        // Leave the map empty: the buttons stay hidden rather than broken.
      });
    return () => {
      mounted = false;
    };
  }, []);

  const signIn = useCallback(async (email: string, password: string): Promise<AuthResult> => {
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });
      if (error) {
        const mapped = mapAuthError(error);
        return { ok: false, error: mapped.message, code: mapped.code };
      }
      if (!data.session) {
        return {
          ok: false,
          error: 'Could not start a session. Please try again.',
          code: 'unknown',
        };
      }
      return { ok: true };
    } catch (err) {
      const mapped = mapAuthError(err);
      return { ok: false, error: mapped.message, code: mapped.code };
    }
  }, []);

  /**
   * Hands the browser to Google. On the way back Supabase lands on our
   * redirect URL with the tokens in the fragment, which supabase-js reads
   * (detectSessionInUrl) and turns into a session.
   */
  const signInWithGoogle = useCallback(async (): Promise<AuthResult> => {
    try {
      // Detect desktop app (Pake) - custom URL scheme protocol, not http/https
      const isDesktopApp = window.location.protocol !== 'http:' &&
        window.location.protocol !== 'https:';

      if (isDesktopApp) {
        // Desktop app flow: open Google consent in external browser so the
        // user's Google account session cookies are available, then redirect
        // back to the desktop app via zephra:// custom URL scheme.
        const redirectUri = `${window.location.origin}/auth/oauth-callback`;
        const clientId = '1094367817253-3odcpgs07sb8njhi28drbgevqe5v0057.apps.googleusercontent.com';
        const googleOAuthUrl = `https://accounts.google.com/o/oauth2/v2/auth?client_id=${clientId}&redirect_uri=${encodeURIComponent(redirectUri)}&response_type=token&access_type=offline&scope=openid%20email%20profile&prompt=consent`;

        // Try to open in external browser first
        const opened = window.open(googleOAuthUrl, '_blank');

        // If window.open didn't navigate away (some webviews don't support
        // external links), fall back to navigating in the webview itself.
        // The webview will load Google consent, user logs in, Google redirects
        // to zephra://auth/callback which launches the desktop app.
        if (!opened || opened.closed) {
          window.location.href = googleOAuthUrl;
        }

        return { ok: true };
      }

      // Web / mobile WebView flow: use Supabase OAuth which handles the
      // redirect internally. accounts.google.com opens internally on mobile
      // WebView (appConfig rule) so OAuth session cookies persist.
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}${window.location.pathname}`,
        },
      });
      if (error) {
        const mapped = mapAuthError(error);
        return { ok: false, error: mapped.message, code: mapped.code };
      }
      return { ok: true };
    } catch (err) {
      const mapped = mapAuthError(err);
      return { ok: false, error: mapped.message, code: mapped.code };
    }
  }, []);

  const signUp = useCallback(
    async (email: string, password: string, fullName: string): Promise<AuthResult> => {
      try {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim().toLowerCase(),
          password,
          options: {
            data: { full_name: fullName.trim() },
            emailRedirectTo: `${window.location.origin}`,
          },
        });
        if (error) {
          const mapped = mapAuthError(error);
          return { ok: false, error: mapped.message, code: mapped.code };
        }
        // email confirmation is enabled, so session is usually null here
        if (!data.session) {
          return { ok: true, needsEmailConfirmation: true };
        }
        return { ok: true, needsEmailConfirmation: false };
      } catch (err) {
        const mapped = mapAuthError(err);
        return { ok: false, error: mapped.message, code: mapped.code };
      }
    },
    [],
  );

  const signOut = useCallback(async () => {
    try {
      await supabase.auth.signOut();
    } catch {
      // Local session is cleared regardless — never leave a stale token behind.
    } finally {
      setSession(null);
      setUser(null);
      setProfile(null);
    }
  }, []);

  const sendPasswordReset = useCallback(async (email: string): Promise<AuthResult> => {
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (error) {
        const mapped = mapAuthError(error);
        return { ok: false, error: mapped.message, code: mapped.code };
      }
      return { ok: true };
    } catch (err) {
      const mapped = mapAuthError(err);
      return { ok: false, error: mapped.message, code: mapped.code };
    }
  }, []);

  const updatePassword = useCallback(async (newPassword: string): Promise<AuthResult> => {
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) {
        const mapped = mapAuthError(error);
        return { ok: false, error: mapped.message, code: mapped.code };
      }
      return { ok: true };
    } catch (err) {
      const mapped = mapAuthError(err);
      return { ok: false, error: mapped.message, code: mapped.code };
    }
  }, []);

  const resendConfirmation = useCallback(async (email: string): Promise<AuthResult> => {
    try {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: email.trim().toLowerCase(),
        options: { emailRedirectTo: `${window.location.origin}` },
      });
      if (error) {
        const mapped = mapAuthError(error);
        return { ok: false, error: mapped.message, code: mapped.code };
      }
      return { ok: true };
    } catch (err) {
      const mapped = mapAuthError(err);
      return { ok: false, error: mapped.message, code: mapped.code };
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    if (user?.id) await loadProfile(user.id);
  }, [user?.id, loadProfile]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      session,
      profile,
      loading,
      signIn,
      signUp,
      signInWithGoogle,
      externalProviders,
      signOut,
      sendPasswordReset,
      updatePassword,
      resendConfirmation,
      refreshProfile,
    }),
    [
      user,
      session,
      profile,
      loading,
      signIn,
      signUp,
      signInWithGoogle,
      externalProviders,
      signOut,
      sendPasswordReset,
      updatePassword,
      resendConfirmation,
      refreshProfile,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
