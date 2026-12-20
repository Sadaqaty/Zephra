import React, { useState } from 'react';
import { Compass, LogOut, MapPin, ShieldCheck, User, Mail } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Modal } from '@/components/ui/Modal';
import type { Tab } from './Navbar';

interface BottomNavProps {
  activeTab: Tab;
  onNavigate: (tab: Tab) => void;
  userEmail: string | null;
  onOpenAuth: () => void;
  onSignOut: () => void;
}

/**
 * Mobile-only primary navigation. Anchored to the bottom, respects the device
 * safe area, and keeps every target at a comfortable 44px+.
 */
export const BottomNav: React.FC<BottomNavProps> = ({
  activeTab,
  onNavigate,
  userEmail,
  onOpenAuth,
  onSignOut,
}) => {
  const [accountOpen, setAccountOpen] = useState(false);

  // The overview is the anonymous index page. Once signed in, the explorer is
  // the home view, so "Overview" is not offered on the mobile bar either.
  const items: {
    id: string;
    label: string;
    icon: React.ReactNode;
    onClick: () => void;
    active: boolean;
  }[] = [];

  if (!userEmail) {
    items.push({
      id: 'landing',
      label: 'Overview',
      icon: <Compass className="h-5 w-5" />,
      onClick: () => onNavigate('landing'),
      active: activeTab === 'landing',
    });
  }

  items.push({
    id: 'explorer',
    label: 'Explorer',
    icon: <MapPin className="h-5 w-5" />,
    onClick: () => onNavigate('explorer'),
    active: activeTab === 'explorer',
  });

  if (userEmail) {
    items.push({
      id: 'dashboard',
      label: 'Vault',
      icon: <ShieldCheck className="h-5 w-5" />,
      onClick: () => onNavigate('dashboard'),
      active: activeTab === 'dashboard',
    });
    items.push({
      id: 'account',
      label: 'Account',
      icon: <User className="h-5 w-5" />,
      onClick: () => setAccountOpen(true),
      active: false,
    });
  } else {
    items.push({
      id: 'signin',
      label: 'Sign in',
      icon: <User className="h-5 w-5" />,
      onClick: onOpenAuth,
      active: false,
    });
  }

  return (
    <>
      <nav
        className="fixed inset-x-0 bottom-0 z-50 border-t border-line glass md:hidden"
        style={{ paddingBottom: 'var(--safe-b)' }}
        aria-label="Primary"
      >
        <ul className="mx-auto flex max-w-lg items-stretch">
          {items.map((item) => (
            <li key={item.id} className="flex-1">
              <button
                onClick={item.onClick}
                aria-current={item.active ? 'page' : undefined}
                className={cn(
                  'flex w-full flex-col items-center justify-center gap-1 rounded-lg px-1 transition-colors duration-150',
                  'active:bg-surface2',
                )}
                style={{
                  height: 'var(--tabbar-h)',
                  color: item.active ? 'rgb(var(--c-gold))' : 'rgb(var(--c-mute))',
                }}
              >
                <span
                  className={cn(
                    'transition-transform duration-200 ease-out',
                    item.active && 'scale-110',
                  )}
                >
                  {item.icon}
                </span>
                <span
                  className={cn(
                    'text-[10px] font-semibold tracking-tight',
                    item.active && 'text-gold',
                  )}
                >
                  {item.label}
                </span>
                <span
                  className={cn(
                    'h-1 w-1 rounded-full transition-all duration-200',
                    item.active ? 'bg-gold opacity-100' : 'opacity-0',
                  )}
                />
              </button>
            </li>
          ))}
        </ul>
      </nav>

      <Modal
        open={accountOpen}
        onClose={() => setAccountOpen(false)}
        eyebrow="Signed in"
        title="Your account"
      >
        <div className="space-y-4">
          <div className="inset-panel flex items-center gap-3 p-3.5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gold/15 text-gold">
              <User className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-ink">{userEmail}</p>
              <p className="text-[11px] text-mute">Access to your lead vault and fences</p>
            </div>
          </div>

          <div className="inset-panel space-y-2.5 p-3.5 text-xs text-mute">
            <div className="flex items-center gap-2">
              <Mail className="h-3.5 w-3.5 text-dim" />
              <span>Alert emails are sent to this address</span>
            </div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-3.5 w-3.5 text-dim" />
              <span>Contact details unlock only after payment</span>
            </div>
          </div>

          <button
            onClick={() => {
              setAccountOpen(false);
              onSignOut();
            }}
            className="btn btn-block btn-danger"
          >
            <LogOut className="h-4 w-4" />
            Sign out
          </button>
        </div>
      </Modal>
    </>
  );
};

export default BottomNav;
