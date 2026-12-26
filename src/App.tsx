import React, { useCallback, useEffect, useState } from 'react';
import { Navbar, type Tab } from './components/layout/Navbar';
import { BottomNav } from './components/layout/BottomNav';
import { LandingPage } from './components/landing/LandingPage';
import { MapExplorer } from './components/map/MapExplorer';
import { PurchasedLeadsDashboard } from './components/dashboard/PurchasedLeadsDashboard';
import { CheckoutModal, type CheckoutInput } from './components/checkout/CheckoutModal';
import { AuthModal } from './components/auth/AuthModal';
import { ResetPage } from './components/auth/ResetPage';
import { OAuthCallback } from './components/auth/OAuthCallback';
import { AuthProvider, useAuth } from './lib/auth';
import { supabase } from './lib/supabase';
import { LegalPage, type LegalDoc } from './components/legal/LegalPage';
import { ErrorBoundary } from './components/ui/ErrorBoundary';

/** View ↔ address bar. Keeps deep links and back/forward working. */
const PATHS: Record<Tab, string> = {
  landing: '/',
  explorer: '/explorer',
  dashboard: '/vault',
};

/** Standalone auth pages (rendered chrome-free, outside the tab system). */
const AUTH_PATHS: string[] = ['/reset-password', '/auth/oauth-callback'];

function tabFromPath(pathname: string): Tab {
  if (pathname.startsWith('/explorer')) return 'explorer';
  if (pathname.startsWith('/vault')) return 'dashboard';
  return 'landing';
}

/**
 * Legal documents are standalone pages, not tabs: they have their own chrome-free
 * layout, their own <title>, and must never be bounced by the sign-in redirects
 * below (tabFromPath('/privacy') would otherwise read as 'landing' and a
 * signed-in visitor would be shoved into the explorer).
 */
const DOCUMENT_PATHS: LegalDoc[] = ['privacy', 'terms'];

function documentFromPath(pathname: string): LegalDoc | null {
  return DOCUMENT_PATHS.find(
    (p) => pathname === `/${p}` || pathname.startsWith(`/${p}/`),
  ) ?? null;
}

function isAuthPath(pathname: string): boolean {
  return AUTH_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

function AppShell() {
  const { user, loading, signOut } = useAuth();

  // Start from the URL so a deep link (or a reload on /explorer) lands in the
  // right view instead of always flashing the overview.
  const [tab, setTab] = useState<Tab>(() => tabFromPath(window.location.pathname));
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [checkoutInput, setCheckoutInput] = useState<CheckoutInput | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);
  const [doc, setDoc] = useState<LegalDoc | null>(() =>
    documentFromPath(window.location.pathname),
  );
  const [authPage, setAuthPage] = useState<boolean>(() =>
    isAuthPath(window.location.pathname),
  );

  // Resolve the initial session before rendering gated views.
  const [booted, setBooted] = useState(false);
  useEffect(() => {
    if (!loading) setBooted(true);
  }, [loading]);

  // Back / forward move between views.
  useEffect(() => {
    const onPopState = () => {
      setDoc(documentFromPath(window.location.pathname));
      setTab(tabFromPath(window.location.pathname));
      setAuthPage(isAuthPath(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Support Supabase password-recovery links landing on the app.
  useEffect(() => {
    const hash = window.location.hash || '';
    if (hash.includes('type=recovery') && hash.includes('access_token')) {
      // Navigate to the standalone reset page, preserving the recovery token hash.
      // If already on /reset-password, let ResetPage handle the hash directly.
      if (window.location.pathname !== '/reset-password') {
        window.location.href = `${window.location.origin}/reset-password${hash}`;
      }
    }
  }, []);

  // Handle zephra://auth/callback from desktop app deep link.
  // When the desktop app is launched via zephra://auth/callback#access_token=...,
  // extract the token and establish the Supabase session.
  useEffect(() => {
    const handleDesktopCallback = async () => {
      const href = window.location.href || '';
      if (!href.startsWith('zephra://auth/callback')) return;

      try {
        const hash = href.split('#')[1] || '';
        const params = new URLSearchParams(hash);
        const accessToken = params.get('access_token');
        const refreshToken = params.get('refresh_token');

        if (!accessToken) return;

        await supabase.auth.setSession({
          access_token: accessToken,
          ...(refreshToken ? { refresh_token: refreshToken } : {}),
        } as { access_token: string; refresh_token: string });

        // Redirect to explorer once session is established
        window.location.replace('/explorer');
      } catch (err) {
        console.error('Desktop OAuth callback failed:', err);
      }
    };

    void handleDesktopCallback();
  }, []);

  const openAuth = useCallback((mode: 'signin' | 'signup' = 'signin') => {
    setAuthMode(mode);
    setAuthOpen(true);
  }, []);

  /** Gate for actions that need a real session. Never fabricates a user. */
  const requireAuth = useCallback(() => {
    if (user) return true;
    openAuth('signin');
    return false;
  }, [user, openAuth]);

  /**
   * Signed-in users have no use for the overview: their index page IS the
   * explorer, so a session landing on '/' is moved to '/explorer' rather than
   * being shown marketing again. The reverse applies to '/vault' with no
   * session — send them home and raise the sign-in sheet.
   */
  useEffect(() => {
    // A document route or auth page is outside the tab system — never bounce off it.
    if (!booted || doc || authPage) return;
    if (user && tab === 'landing') {
      setTab('explorer');
      window.history.replaceState({}, '', PATHS.explorer);
    } else if (!user && tab === 'dashboard') {
      setTab('landing');
      window.history.replaceState({}, '', PATHS.landing);
      openAuth('signin');
    }
  }, [booted, user, tab, doc, authPage, openAuth]);

  // Keep the address bar in step with the view for every other transition
  // (sign-in, sign-out, order complete) that changes the tab directly.
  useEffect(() => {
    // …but a document route or auth page owns its own URL, so leave it alone.
    if (!booted || doc || authPage) return;
    const path = PATHS[tab];
    if (window.location.pathname !== path) {
      window.history.replaceState({}, '', path);
    }
  }, [booted, tab, doc, authPage]);

  const navigate = useCallback(
    (next: Tab) => {
      // The explorer is open to everyone — it only ever reads masked data.
      // The vault needs a real session.
      if (next === 'dashboard' && !user) {
        openAuth('signin');
        return;
      }
      // A signed-in user asking for the overview gets the explorer instead:
      // the overview is the anonymous index page and no longer applies.
      const target: Tab = user && next === 'landing' ? 'explorer' : next;

      setDoc(null);
      setTab(target);
      if (window.location.pathname !== PATHS[target]) {
        window.history.pushState({}, '', PATHS[target]);
      }
      // Scroll the page back to the top when switching away from long pages.
      if (target !== 'explorer') window.scrollTo({ top: 0, behavior: 'auto' });
    },
    [user, openAuth],
  );

  const handleOrderComplete = useCallback(() => {
    setDoc(null);
    setCheckoutInput(null);
    setRefreshToken((t) => t + 1);
    setTab('dashboard');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const handleSignOut = useCallback(async () => {
    await signOut();
    setDoc(null);
    setTab('landing');
    // Land on the overview explicitly: the address-bar effect is skipped while a
    // document route is active, so it would otherwise leave /privacy in the bar.
    if (window.location.pathname !== PATHS.landing) {
      window.history.replaceState({}, '', PATHS.landing);
    }
    setCheckoutInput(null);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [signOut]);

  return (
    <div className="flex min-h-[100dvh] flex-col bg-obsidian font-sans text-ink">
      <Navbar
        activeTab={tab}
        onNavigate={navigate}
        userEmail={user?.email ?? null}
        onOpenAuth={() => openAuth('signin')}
        onSignOut={handleSignOut}
      />

      <main className="flex flex-1 flex-col app-main">
        <ErrorBoundary>
          {!booted ? (
            <div className="flex flex-1 items-center justify-center gap-3 text-sm text-mute">
              <span className="h-5 w-5 animate-spin rounded-full border-2 border-gold border-t-transparent" />
              Restoring session…
            </div>
          ) : authPage ? (
            window.location.pathname.startsWith('/auth/oauth-callback') ? (
              <OAuthCallback />
            ) : (
              <ResetPage />
            )
          ) : doc ? (
            <LegalPage doc={doc} />
          ) : tab === 'landing' ? (
          <LandingPage
            onOpenExplorer={() => navigate('explorer')}
            onOpenAuth={() => openAuth('signin')}
            onOpenSignup={() => openAuth('signup')}
          />
        ) : tab === 'explorer' ? (
          <MapExplorer
            requireAuth={requireAuth}
            onInitiateCheckout={(input) => setCheckoutInput(input)}
            refreshToken={refreshToken}
          />
        ) : (
          <PurchasedLeadsDashboard
            userEmail={user?.email ?? undefined}
            refreshToken={refreshToken}
          />
        )}
        </ErrorBoundary>
      </main>

      <BottomNav
        activeTab={tab}
        onNavigate={navigate}
        userEmail={user?.email ?? null}
        onOpenAuth={() => openAuth('signin')}
        onSignOut={handleSignOut}
      />

      <CheckoutModal
        isOpen={checkoutInput !== null}
        onClose={() => setCheckoutInput(null)}
        input={checkoutInput}
        onOrderComplete={handleOrderComplete}
      />

      <AuthModal
        isOpen={authOpen}
        onClose={() => setAuthOpen(false)}
        initialMode={authMode}
        onSignedIn={() => {
          setAuthOpen(false);
          // Land users on the product after a fresh sign-in.
          setTab((t) => (t === 'landing' ? 'explorer' : t));
          setRefreshToken((x) => x + 1);
        }}
      />
    </div>
  );
}

export function App() {
  return (
    <AuthProvider>
      <AppShell />
    </AuthProvider>
  );
}

export default App;
