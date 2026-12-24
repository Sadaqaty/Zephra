import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  LogIn,
  Mail,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { Modal } from '@/components/ui/Modal';
import { Spinner, ErrorBanner } from '@/components/ui/primitives';
import { cn } from '@/lib/cn';

type Mode = 'signin' | 'signup' | 'forgot' | 'reset' | 'unconfirmed';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialMode?: 'signin' | 'signup';
  /** Called after a successful sign-in. */
  onSignedIn?: () => void;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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

function IconInput({
  icon,
  trailing,
  children,
}: {
  icon: React.ReactNode;
  trailing?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-3.5 top-1/2 z-10 -translate-y-1/2 text-dim">
        {icon}
      </span>
      {children}
      {trailing && (
        <span className="absolute right-2.5 top-1/2 z-10 -translate-y-1/2">{trailing}</span>
      )}
    </div>
  );
}

/**
 * Google's four-colour "G". lucide-react ships no brand marks, so this is the
 * official path set inline to keep the button recognisable and dependency-free.
 */
function GoogleIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true" focusable="false">
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  );
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  onClose,
  initialMode = 'signin',
  onSignedIn,
}) => {
  const {
    signIn,
    signUp,
    signInWithGoogle,
    externalProviders,
    sendPasswordReset,
    updatePassword,
    resendConfirmation,
  } = useAuth();

  const [mode, setMode] = useState<Mode>(initialMode);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [oauthLoading, setOauthLoading] = useState(false);
  const [oauthError, setOauthError] = useState('');

  // Support Supabase password-recovery links (#access_token=...&type=recovery)
  useEffect(() => {
    if (!isOpen) return;
    const hash = window.location.hash || '';
    if (hash.includes('type=recovery')) {
      setMode('reset');
      window.history.replaceState(null, '', window.location.pathname);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    setMode(initialMode);
    setError('');
    setInfo('');
    setDone(false);
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
  }, [isOpen, initialMode]);

  const title = useMemo(() => {
    switch (mode) {
      case 'signup':
        return 'Create your account';
      case 'forgot':
        return 'Reset your password';
      case 'reset':
        return 'Choose a new password';
      case 'unconfirmed':
        return 'Confirm your email';
      default:
        return 'Welcome back';
    }
  }, [mode]);

  const eyebrow = useMemo(() => {
    switch (mode) {
      case 'signup':
        return 'New account';
      case 'forgot':
      case 'reset':
        return 'Account recovery';
      case 'unconfirmed':
        return 'Email verification';
      default:
        return 'Secure sign in';
    }
  }, [mode]);

  if (!isOpen) return null;

  const validate = (): string | null => {
    if (mode === 'signup' && fullName.trim().length < 2) {
      return 'Please enter your name.';
    }
    if (mode !== 'reset' && !EMAIL_RE.test(email.trim())) {
      return 'Please enter a valid email address.';
    }
    if (mode === 'signin' || mode === 'signup' || mode === 'reset') {
      if (!password) return 'Please enter your password.';
    }
    if (mode === 'signup') {
      const problem = passwordProblem(password);
      if (problem) return problem;
    }
    if (mode === 'reset') {
      const problem = passwordProblem(password);
      if (problem) return problem;
      if (password !== confirmPassword) return 'Passwords do not match.';
    }
    return null;
  };

  const submit = async (e: React.FormEvent) => {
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
      if (mode === 'signin') {
        const res = await signIn(email, password);
        if (!res.ok) {
          setError(res.error ?? 'Sign in failed.');
          return;
        }
        setDone(true);
        onSignedIn?.();
        setTimeout(onClose, 450);
        return;
      }

      if (mode === 'signup') {
        const res = await signUp(email, password, fullName);
        if (!res.ok) {
          setError(res.error ?? 'Registration failed.');
          return;
        }
        if (res.needsEmailConfirmation) {
          setMode('unconfirmed');
          setInfo('Almost there — check your inbox to verify your email.');
        } else {
          setDone(true);
          onSignedIn?.();
          setTimeout(onClose, 450);
        }
        return;
      }

      if (mode === 'forgot') {
        const res = await sendPasswordReset(email);
        if (!res.ok) {
          setError(res.error ?? 'Could not send the reset email.');
          return;
        }
        setInfo('Password reset link sent. Check your inbox (and spam folder).');
        return;
      }

      if (mode === 'reset') {
        const res = await updatePassword(password);
        if (!res.ok) {
          setError(res.error ?? 'Could not update your password.');
          return;
        }
        setDone(true);
        setInfo('Password updated. You are signed in.');
        setTimeout(onClose, 1100);
        return;
      }

      if (mode === 'unconfirmed') {
        const res = await resendConfirmation(email);
        if (!res.ok) {
          setError(res.error ?? 'Could not resend the email.');
          return;
        }
        setInfo('Confirmation email sent again.');
      }
    } finally {
      setLoading(false);
    }
  };

  const switchMode = (next: Mode) => {
    setMode(next);
    setError('');
    setInfo('');
    setDone(false);
    setPassword('');
    setConfirmPassword('');
  };

  /** Leaves the app for Google's consent screen and returns with a session. */
  const continueWithGoogle = async () => {
    setError('');
    setInfo('');
    setOauthError('');
    setOauthLoading(true);
    try {
      const res = await signInWithGoogle();
      // On success the browser navigates away, so nothing else to do here.
      if (!res.ok) setOauthError(res.error ?? 'Could not start Google sign-in.');
    } finally {
      setOauthLoading(false);
    }
  };

  const showEmailField = mode !== 'reset';
  const showPasswordField = mode === 'signin' || mode === 'signup' || mode === 'reset';
  const showConfirmField = mode === 'reset';
  const showNameField = mode === 'signup';
  // Only offer Google when the project has it configured, otherwise the click
  // would dead-end on a provider that was never given credentials.
  const showOAuth = (mode === 'signin' || mode === 'signup') && externalProviders.google === true;

  const score = passwordScore(password);
  const inputCls = 'field pl-11';

  return (
    <Modal
      open={isOpen}
      onClose={onClose}
      eyebrow={eyebrow}
      title={title}
      maxWidth="sm:max-w-md"
      busy={loading}
    >
      {done && mode !== 'unconfirmed' ? (
        <div className="flex flex-col items-center gap-3 py-8 text-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-full border border-gold/30 bg-gold/10">
            <CheckCircle2 className="h-7 w-7 text-gold" />
          </span>
          <p className="text-sm font-semibold text-ink">
            {mode === 'reset' ? 'Password updated' : 'You are signed in'}
          </p>
          <p className="text-xs text-mute">Closing…</p>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          {showOAuth && (
            <div className="space-y-3">
              <button
                type="button"
                onClick={continueWithGoogle}
                disabled={loading || oauthLoading}
                className="btn btn-lg btn-block border border-line bg-white text-[#1f1f1f] hover:bg-[#f6f8fa]"
              >
                {oauthLoading ? (
                  <Spinner className="h-4 w-4" />
                ) : (
                  <GoogleIcon className="h-[18px] w-[18px]" />
                )}
                <span>{oauthLoading ? 'Opening Google…' : 'Continue with Google'}</span>
              </button>

              {oauthError && <ErrorBanner message={oauthError} />}

              <div className="flex items-center gap-3 text-[11px] font-semibold tracking-wider text-dim uppercase">
                <span className="h-px flex-1 bg-line" />
                <span>or</span>
                <span className="h-px flex-1 bg-line" />
              </div>
            </div>
          )}

          {info && (
            <div className="flex items-start gap-2.5 rounded-xl border border-gold/30 bg-gold/10 px-3.5 py-3 text-xs leading-relaxed text-ink">
              <Mail className="mt-0.5 h-4 w-4 shrink-0 text-gold" />
              <span>{info}</span>
            </div>
          )}

          {showNameField && (
            <div>
              <label className="label" htmlFor="auth-name">
                Full name
              </label>
              <IconInput icon={<UserPlus className="h-4 w-4" />}>
                <input
                  id="auth-name"
                  type="text"
                  autoComplete="name"
                  required
                  placeholder="Jane Smith"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className={inputCls}
                />
              </IconInput>
            </div>
          )}

          {showEmailField && (
            <div>
              <label className="label" htmlFor="auth-email">
                Email address
              </label>
              <IconInput icon={<Mail className="h-4 w-4" />}>
                <input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  inputMode="email"
                  required
                  placeholder="you@company.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={inputCls}
                />
              </IconInput>
            </div>
          )}

          {showPasswordField && (
            <div>
              <div className="mb-1.5 flex items-center justify-between gap-3">
                <label className="label mb-0" htmlFor="auth-password">
                  Password
                </label>
                {mode === 'signin' && (
                  <button
                    type="button"
                    onClick={() => switchMode('forgot')}
                    className="text-[11px] font-semibold text-gold hover:underline"
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <IconInput
                icon={<Lock className="h-4 w-4" />}
                trailing={
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="rounded-lg p-1.5 text-dim transition-colors hover:text-ink"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                }
              >
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                  required
                  placeholder={mode === 'signin' ? '••••••••' : 'At least 8 characters'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="field pl-11 pr-11"
                />
              </IconInput>

              {(mode === 'signup' || mode === 'reset') && password && (
                <div className="mt-2.5">
                  <div className="flex gap-1">
                    {[1, 2, 3, 4].map((n) => (
                      <span
                        key={n}
                        className={cn(
                          'h-1 flex-1 rounded-full transition-colors duration-300',
                          n <= score ? STRENGTH[score].cls : 'bg-line',
                        )}
                      />
                    ))}
                  </div>
                  <p className="mt-1.5 text-[11px] text-dim">
                    {STRENGTH[score].label} — 8+ characters with a letter and a number.
                  </p>
                </div>
              )}
            </div>
          )}

          {showConfirmField && (
            <div>
              <label className="label" htmlFor="auth-confirm">
                Confirm new password
              </label>
              <IconInput icon={<Lock className="h-4 w-4" />}>
                <input
                  id="auth-confirm"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  placeholder="Repeat the password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className={inputCls}
                />
              </IconInput>
              {confirmPassword && confirmPassword !== password && (
                <p className="mt-1.5 text-[11px] text-bad">Passwords do not match.</p>
              )}
            </div>
          )}

          {error && <ErrorBanner message={error} />}

          <button type="submit" disabled={loading} className="btn btn-primary btn-block btn-lg">
            {loading ? (
              <>
                <Spinner className="h-4 w-4" />
                <span>Please wait…</span>
              </>
            ) : (
              <>
                {mode === 'signin' && <LogIn className="h-4 w-4" />}
                {mode === 'signup' && <UserPlus className="h-4 w-4" />}
                {(mode === 'forgot' || mode === 'unconfirmed') && <Mail className="h-4 w-4" />}
                {mode === 'reset' && <ShieldCheck className="h-4 w-4" />}
                <span>
                  {mode === 'signin' && 'Sign in'}
                  {mode === 'signup' && 'Create account'}
                  {mode === 'forgot' && 'Send reset link'}
                  {mode === 'reset' && 'Update password'}
                  {mode === 'unconfirmed' && 'Resend confirmation email'}
                </span>
                {mode !== 'forgot' && mode !== 'unconfirmed' && <ArrowRight className="h-4 w-4" />}
              </>
            )}
          </button>

          {/* Mode switches */}
          <div className="space-y-2 border-t border-line pt-4 text-center text-xs text-mute">
            {mode === 'signin' && (
              <div>
                No account yet?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('signup')}
                  className="font-bold text-gold hover:underline"
                >
                  Create one
                </button>
              </div>
            )}
            {mode === 'signup' && (
              <div>
                Already registered?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('signin')}
                  className="font-bold text-gold hover:underline"
                >
                  Sign in
                </button>
              </div>
            )}
            {(mode === 'forgot' || mode === 'unconfirmed') && (
              <button
                type="button"
                onClick={() => switchMode('signin')}
                className="font-bold text-gold hover:underline"
              >
                Back to sign in
              </button>
            )}
            {mode === 'reset' && (
              <div className="flex items-center justify-center gap-1.5 text-dim">
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>Your session stays valid while you reset.</span>
              </div>
            )}
          </div>

          {mode === 'signin' && (
            <div className="flex items-center gap-2.5 rounded-xl border border-line bg-obsidian px-3.5 py-2.5 text-[11px] leading-relaxed text-dim">
              <Check className="h-3.5 w-3.5 shrink-0 text-ok" />
              <span>Your email and password go straight to Supabase Auth — never to our servers.</span>
            </div>
          )}
        </form>
      )}
    </Modal>
  );
};

export default AuthModal;
