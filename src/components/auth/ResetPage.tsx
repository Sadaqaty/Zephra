import React, { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { Spinner, ErrorBanner } from '@/components/ui/primitives';
import {
  ShieldCheck,
  Mail,
  Lock,
  Eye,
  EyeOff,
  CheckCircle2,
  ArrowRight,
  LogIn,
  X,
} from 'lucide-react';
import { cn } from '@/lib/cn';

const SITE = 'https://zephra.fixarestudio.com';
const UPDATED = '24 December 2026';

const EMAIL_RE = /^[^\s@]+@[^\s@]+$/;

function passwordProblem(pw: string): string | null {
  if (pw.length < 8) return 'Password must be at least 8 characters.';
  if (!/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw)) {
    return 'Include at least one letter and one number.';
  }
  return null;
}

/** 0–4 score used by the live strength meter. */
function passwordScore(pw: string): number {
  if (!pw) return 0;
  let s = 0;
  if (pw.length >= 8) s++;
  if (pw.length >= 12) s++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) s++;
  if (/[0-9]/.test(pw) && /[^A-Za-z0-9]/.test(pw)) s++;
  return Math.min(4, s);
}

const STRENGTH = [
  { label: 'Too short', cls: 'bg-bad' },
  { label: 'Weak', cls: 'bg-bad' },
  { label: 'Fair', cls: 'bg-warn' },
  { label: 'Good', cls: 'bg-warn' },
  { label: 'Strong', cls: 'bg-ok' },
];

/**
 * Standalone password-reset page. Supabase sends recovery emails with a link
 * like:
 *
 *   https://zephra.fixarestudio.com/reset-password#access_token=…&refresh_token=…&type=recovery&expires_in=…
 *
 * This page parses the token from the hash, establishes a temporary Supabase
 * session with it, and lets the user choose a new password. It is a full page
 * (not a modal) so the buyer never lands on a login popup after clicking the
 * email link.
 */
export const ResetPage: React.FC = () => {
  const { updatePassword } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [hasValidToken, setHasValidToken] = useState(false);
  const [tokenError, setTokenError] = useState('');

  /* ------------------------------------------------------------------ */
  /* Parse the recovery token from the URL hash and set the Supabase      */
  /* session so that updateUser() is authorised for the reset.            */
  /* ------------------------------------------------------------------ */
  useEffect(() => {
    const hash = window.location.hash || '';
    const params = new URLSearchParams(hash.replace(/^#/, ''));
    const accessToken = params.get('access_token');
    const refreshToken = params.get('refresh_token');
    const type = params.get('type');

    if (!accessToken || !refreshToken || type !== 'recovery') {
      setTokenError(
        'This reset link is invalid or has expired. Request a new one from the sign-in screen.',
      );
      setHasValidToken(false);
      return;
    }

    void supabase
      .auth.setSession({ access_token: accessToken, refresh_token: refreshToken })
      .then(({ data, error }) => {
        if (error || !data?.session) {
          setTokenError(
            'This reset link is invalid or has expired. Request a new one from the sign-in screen.',
          );
          setHasValidToken(false);
          return;
        }
        setHasValidToken(true);
        setTokenError('');
        // Pre-fill email from the recovered session if available.
        if (data.session.user.email) setEmail(data.session.user.email);
      })
      .catch(() => {
        setTokenError(
          'This reset link is invalid or has expired. Request a new one from the sign-in screen.',
        );
        setHasValidToken(false);
      });

    // Clean the hash from the URL so a refresh doesn't re-apply the token.
    window.history.replaceState(null, '', window.location.pathname);
  }, []);

  /* ------------------------------------------------------------------ */
  /* Page title / meta swap (same pattern as LegalPage).                  */
  /* ------------------------------------------------------------------ */
  useEffect(() => {
    const prevTitle = document.title;
    document.title = 'Reset your password — Zephra';
    const desc = document.querySelector('meta[name="description"]');
    const prevDesc = desc ? desc.getAttribute('content') : null;
    if (desc) desc.setAttribute('content', 'Set a new password for your Zephra account.');
    return () => {
      document.title = prevTitle;
      if (prevDesc !== null && desc) desc.setAttribute('content', prevDesc);
    };
  }, []);

  const validate = (): string | null => {
    if (!EMAIL_RE.test(email.trim())) {
      return 'Please enter a valid email address.';
    }
    const problem = passwordProblem(password);
    if (problem) return problem;
    if (password !== confirmPassword) return 'Passwords do not match.';
    return null;
  };

  const submit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      setError('');
      setInfo('');

      const validationError = validate();
      if (validationError) {
        setError(validationError);
        return;
      }

      setLoading(true);
      try {
        const res = await updatePassword(password);
        if (!res.ok) {
          setError(res.error ?? 'Could not update your password.');
          return;
        }
        setDone(true);
        setInfo('Password updated. You are signed in.');
      } finally {
        setLoading(false);
      }
    },
    [password, updatePassword],
  );

  const passwordScoreValue = passwordScore(password);

  if (done) {
    return (
      <div className="mx-auto w-full max-w-md flex-1 px-4 py-10 sm:px-6 lg:px-8 flex flex-col items-center justify-center min-h-[60vh]">
        <div className="flex h-16 w-16 items-center justify-center rounded-full border border-gold/30 bg-gold/10 mb-4">
          <CheckCircle2 className="h-8 w-8 text-gold" />
        </div>
        <h1 className="text-2xl font-extrabold tracking-tight text-ink mb-2">Password updated</h1>
        <p className="text-xs text-mute text-center mb-8">
          Your password has been changed. You can now sign in with your new password.
        </p>
        <button
          onClick={() => {
            window.location.href = '/';
          }}
          className="btn btn-primary btn-lg"
        >
          <ArrowRight className="h-4 w-4 mr-2" />
          Sign in
        </button>
      </div>
    );
  }

  // No valid recovery token — show an error with a path back to sign in.
  if (!hasValidToken) {
    return (
      <div className="mx-auto w-full max-w-md flex-1 px-4 py-10 sm:px-6 lg:px-8 flex flex-col items-center justify-center min-h-[60vh]">
        <div className="flex h-16 w-16 items-center justify-center rounded-full border border-bad/30 bg-bad/10 mb-4">
          <ShieldCheck className="h-8 w-8 text-bad" />
        </div>
        <h1 className="text-2xl font-extrabold tracking-tight text-ink mb-2">
          Invalid reset link
        </h1>
        <p className="text-xs text-mute text-center mb-6">{tokenError}</p>
        <div className="flex flex-col gap-3 w-full">
          <button
            onClick={() => {
              window.location.href = '/';
            }}
            className="btn btn-primary btn-lg"
          >
            <LogIn className="h-4 w-4 mr-2" />
            Go to sign in
          </button>
          <button
            onClick={() => {
              window.location.href = '/';
            }}
            className="btn btn-ghost btn-lg text-[11px]"
          >
            Request a new reset link
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-md flex-1 px-4 py-10 sm:px-6 lg:px-8">
      <header className="space-y-3 border-b border-line pb-6 mb-8">
        <span className="label">Account recovery</span>
        <h1 className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
          Reset your password
        </h1>
        <p className="text-xs text-dim">
          Enter a new password for your Zephra account.
        </p>
      </header>

      {info && (
        <div className="flex items-start gap-2.5 rounded-xl border border-gold/30 bg-gold/10 px-3.5 py-3 text-xs leading-relaxed text-ink mb-6">
          <Mail className="mt-0.5 h-4 w-4 shrink-0 text-gold" />
          <span>{info}</span>
        </div>
      )}

      {error && <ErrorBanner message={error} className="mb-6" />}

      <form onSubmit={submit} className="space-y-4">
        <div>
          <label className="label" htmlFor="reset-email">
            Email address
          </label>
          <div className="relative">
            <Mail className="absolute left-3.5 top-1/2 z-10 -translate-y-1/2 text-dim h-4 w-4" />
            <input
              id="reset-email"
              type="email"
              autoComplete="email"
              inputMode="email"
              required
              placeholder="you@company.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="field pl-11"
            />
          </div>
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between gap-3">
            <label className="label mb-0" htmlFor="reset-password">
              New password
            </label>
          </div>
          <div className="relative">
            <Lock className="absolute left-3.5 top-1/2 z-10 -translate-y-1/2 text-dim h-4 w-4" />
            <input
              id="reset-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              required
              placeholder="At least 8 characters"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="field pl-11 pr-11"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute right-2.5 top-1/2 z-10 -translate-y-1/2 rounded-lg p-1.5 text-dim transition-colors hover:text-ink"
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          {password && (
            <div className="mt-2.5">
              <div className="flex gap-1">
                {[1, 2, 3, 4].map((n) => (
                  <span
                    key={n}
                    className={cn(
                      'h-1 flex-1 rounded-full transition-colors duration-300',
                      n <= passwordScoreValue
                        ? STRENGTH[passwordScoreValue].cls
                        : 'bg-line',
                    )}
                  />
                ))}
              </div>
              <p className="mt-1.5 text-[11px] text-dim">
                {STRENGTH[passwordScoreValue].label} — 8+ characters with a letter and a number.
              </p>
            </div>
          )}
        </div>

        <div>
          <label className="label" htmlFor="reset-confirm">
            Confirm new password
          </label>
          <div className="relative">
            <Lock className="absolute left-3.5 top-1/2 z-10 -translate-y-1/2 text-dim h-4 w-4" />
            <input
              id="reset-confirm"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              required
              placeholder="Repeat the password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="field pl-11"
            />
          </div>
          {confirmPassword && confirmPassword !== password && (
            <p className="mt-1.5 text-[11px] text-bad">Passwords do not match.</p>
          )}
        </div>

        <button
          type="submit"
          disabled={loading}
          className="btn btn-primary btn-block btn-lg"
        >
          {loading ? (
            <>
              <Spinner className="h-4 w-4" />
              <span>Updating…</span>
            </>
          ) : (
            <>
              <ShieldCheck className="h-4 w-4 mr-2" />
              <span>Update password</span>
              <ArrowRight className="h-4 w-4 ml-2" />
            </>
          )}
        </button>

        <div className="mt-6 border-t border-line pt-6 text-center text-xs text-mute">
          <ShieldCheck className="h-3.5 w-3.5 mb-2" />
          <p>Your email and password go straight to Supabase Auth — never to our servers.</p>
        </div>
      </form>
    </div>
  );
};

export default ResetPage;
