import React from 'react';
import { LogOut, MapPin, ShieldCheck, ArrowUpRight, Compass } from 'lucide-react';
import { cn } from '@/lib/cn';

export type Tab = 'landing' | 'explorer' | 'dashboard';

interface NavbarProps {
  activeTab: Tab;
  onNavigate: (tab: Tab) => void;
  userEmail: string | null;
  onOpenAuth: () => void;
  onSignOut: () => void;
}

const DESKTOP_TABS: { id: Tab; label: string; icon: React.ReactNode }[] = [
  { id: 'landing', label: 'Overview', icon: <Compass className="h-3.5 w-3.5" /> },
  { id: 'explorer', label: 'Explorer', icon: <MapPin className="h-3.5 w-3.5" /> },
  { id: 'dashboard', label: 'Vault', icon: <ShieldCheck className="h-3.5 w-3.5" /> },
];

export const Navbar: React.FC<NavbarProps> = ({
  activeTab,
  onNavigate,
  userEmail,
  onOpenAuth,
  onSignOut,
}) => {
  return (
    <header
      className="sticky top-0 z-50 glass border-b border-line"
      style={{ height: 'var(--nav-h)' }}
    >
      <div className="mx-auto flex h-full max-w-[1600px] items-center justify-between gap-3 px-4 sm:px-6">
        {/* Brand */}
        <button
          onClick={() => onNavigate('landing')}
          className="group flex shrink-0 items-center gap-2.5"
          aria-label="Zephra home"
        >
          <img
            src="/zephra-tile.png"
            alt=""
            width={36}
            height={36}
            className="h-9 w-9 rounded-xl shadow-glow transition-transform duration-300 ease-out group-hover:-rotate-6 group-hover:scale-105"
          />
          <span className="flex flex-col items-start leading-none">
            <span className="text-[15px] font-extrabold tracking-tight text-ink">ZEPHRA</span>
            <span className="hidden text-[9px] font-semibold uppercase tracking-[0.16em] text-dim sm:block">
              Geospatial lead intelligence
            </span>
          </span>
        </button>

        {/* Desktop navigation. The overview is the anonymous index page — a
            signed-in user's home is the explorer, so it is not offered. */}
        <nav className="hidden items-center gap-1 md:flex" aria-label="Primary">
          {DESKTOP_TABS.filter(
            (t) => (t.id !== 'dashboard' || userEmail) && (t.id !== 'landing' || !userEmail),
          ).map((t) => (
            <button
              key={t.id}
              onClick={() => onNavigate(t.id)}
              aria-current={activeTab === t.id ? 'page' : undefined}
              className={cn(
                'relative flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-[13px] font-semibold transition-all duration-200 ease-out',
                activeTab === t.id
                  ? 'bg-surface text-ink shadow-soft'
                  : 'text-mute hover:bg-surface2 hover:text-ink',
              )}
            >
              {t.icon}
              {t.label}
              {activeTab === t.id && (
                <span className="absolute inset-x-3 -bottom-[13px] h-0.5 rounded-full bg-gold" />
              )}
            </button>
          ))}
        </nav>

        {/* Session */}
        <div className="flex shrink-0 items-center gap-2">
          {userEmail ? (
            <>
              <div className="hidden items-center gap-2 rounded-xl border border-line bg-surface px-3 py-1.5 lg:flex">
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-ok opacity-60" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-ok" />
                </span>
                <span className="max-w-[190px] truncate text-xs font-medium text-ink">
                  {userEmail}
                </span>
              </div>
              <button
                onClick={onSignOut}
                className="btn btn-sm btn-ghost hidden sm:inline-flex"
                title="Sign out"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden lg:inline">Sign out</span>
              </button>
            </>
          ) : (
            <button onClick={onOpenAuth} className="btn btn-sm btn-primary">
              <span>Sign in</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    </header>
  );
};

export default Navbar;
