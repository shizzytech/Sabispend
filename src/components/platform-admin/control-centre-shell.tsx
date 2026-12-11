'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Bell,
  FileText,
  Headphones,
  KeyRound,
  Landmark,
  LayoutDashboard,
  Loader2,
  LogOut,
  Mail,
  Menu,
  Search,
  Settings2,
  Shield,
  ShieldAlert,
  Users,
  Layers,
  X,
} from 'lucide-react';
import type { ControlCentreSection } from '@/lib/platform-admin/data';
import type { PlatformAdminRole } from '@/lib/platform-admin/auth';
import {
  PLATFORM_ADMIN_ROLE_META,
  canAccessSection,
} from '@/lib/platform-admin/rbac';
import type { PlatformSearchResultItem } from '@/lib/platform-admin/search';
import { formatAdminDateTime } from '@/lib/platform-admin/format';
import { logout } from '@/app/actions';

interface NavGroup {
  label: string;
  items: Array<{
    id: ControlCentreSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badgeCount?: number;
  }>;
}

interface ControlCentreShellProps {
  activeSection: ControlCentreSection;
  adminEmail: string;
  adminName: string;
  adminRole: PlatformAdminRole;
  adminSource: 'env_allowlist' | 'database';
  aal?: 'aal1' | 'aal2' | null;
  mfaVerified?: boolean;
  sessionExpiresAt?: string | null;
  alertBadgeCounts: Partial<Record<ControlCentreSection, number>>;
  children: React.ReactNode;
}

export function ControlCentreShell({
  activeSection,
  adminEmail,
  adminName,
  adminRole,
  adminSource,
  aal = null,
  mfaVerified = false,
  sessionExpiresAt = null,
  alertBadgeCounts,
  children,
}: ControlCentreShellProps) {
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);
  const [searchQuery, setSearchQuery] = React.useState('');
  const [searchResults, setSearchResults] = React.useState<PlatformSearchResultItem[]>([]);
  const [searching, setSearching] = React.useState(false);
  const [searchOpen, setSearchOpen] = React.useState(false);
  const searchInputRef = React.useRef<HTMLInputElement>(null);

  const navGroups: NavGroup[] = [
    {
      label: 'Command',
      items: [
        { id: 'overview', label: 'Overview', icon: LayoutDashboard },
        { id: 'users', label: 'User Management', icon: Users },
        { id: 'groups', label: 'Group Management', icon: Layers },
      ],
    },
    {
      label: 'Financial Operations',
      items: [
        {
          id: 'contributions',
          label: 'Contributions & Payouts',
          icon: Landmark,
          badgeCount: alertBadgeCounts.contributions,
        },
        {
          id: 'disputes',
          label: 'Disputes & Defaults',
          icon: AlertTriangle,
          badgeCount: alertBadgeCounts.disputes,
        },
      ],
    },
    {
      label: 'Support & Trust',
      items: [
        {
          id: 'support',
          label: 'Support Centre',
          icon: Headphones,
          badgeCount: alertBadgeCounts.support,
        },
        {
          id: 'recovery',
          label: 'Account Recovery',
          icon: KeyRound,
          badgeCount: alertBadgeCounts.recovery,
        },
        {
          id: 'invitations',
          label: 'Invitations',
          icon: Mail,
          badgeCount: alertBadgeCounts.invitations,
        },
        { id: 'notifications', label: 'Notifications', icon: Bell },
      ],
    },
    {
      label: 'Platform & Governance',
      items: [
        { id: 'config', label: 'Platform Configuration', icon: Settings2 },
        { id: 'health', label: 'System Health', icon: Activity },
        { id: 'audit', label: 'Audit Logs', icon: FileText },
        { id: 'access', label: 'Admin Access', icon: ShieldAlert },
      ],
    },
  ];

  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
      if (e.key === 'Escape') {
        setSearchOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  React.useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setSearchResults([]);
      setSearching(false);
      return;
    }

    let cancelled = false;
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/platform-admin/search?q=${encodeURIComponent(q)}`,
          { cache: 'no-store' }
        );
        if (!cancelled && res.ok) {
          const json = (await res.json()) as { results: PlatformSearchResultItem[] };
          setSearchResults(json.results || []);
          setSearchOpen(true);
        }
      } catch {
        // Ignore transient network errors during typing
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 220);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchQuery]);

  const handleSelectResult = (href: string) => {
    setSearchOpen(false);
    setMobileMenuOpen(false);
    router.push(href);
  };

  const filteredNavGroups = navGroups
    .map((g) => ({
      ...g,
      items: g.items.filter((item) => canAccessSection(adminRole, item.id)),
    }))
    .filter((g) => g.items.length > 0);

  const renderNav = () => (
    <div className="space-y-6 py-4">
      {filteredNavGroups.map((group) => (
        <div key={group.label} className="px-3">
          <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            {group.label}
          </p>
          <div className="space-y-1">
            {group.items.map((item) => {
              const Icon = item.icon;
              const isActive = activeSection === item.id;
              return (
                <Link
                  key={item.id}
                  href={`/platform-admin?section=${item.id}`}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm transition-colors ${
                    isActive
                      ? 'bg-primary text-primary-foreground font-medium shadow-sm'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon className="h-4 w-4 flex-shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {Boolean(item.badgeCount && item.badgeCount > 0) && (
                    <Badge
                      variant={isActive ? 'secondary' : 'outline'}
                      className={`h-5 px-1.5 text-[10px] ${
                        isActive
                          ? ''
                          : 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                      }`}
                    >
                      {item.badgeCount}
                    </Badge>
                  )}
                </Link>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex">
      {/* Permanent Left Sidebar (Desktop) */}
      <aside className="hidden lg:flex lg:w-72 lg:flex-col lg:fixed lg:inset-y-0 bg-slate-900 text-slate-100 border-r border-slate-800 z-30">
        <div className="flex h-16 items-center gap-3 px-5 border-b border-slate-800">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <Shield className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="font-headline text-lg font-bold leading-none text-white truncate">
              SabiSpend
            </p>
            <p className="text-[11px] font-medium text-emerald-400 tracking-wide uppercase mt-1">
              Control Centre
            </p>
          </div>
        </div>

        <ScrollArea className="flex-1">{renderNav()}</ScrollArea>

        <div className="border-t border-slate-800 p-4 space-y-3 bg-slate-950/60">
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-white truncate">{adminName}</p>
              <Badge variant="outline" className="text-[10px] border-emerald-500/40 text-emerald-300">
                {PLATFORM_ADMIN_ROLE_META[adminRole]?.shortLabel || adminRole}
              </Badge>
            </div>
            <p className="text-[11px] text-slate-400 truncate">{adminEmail}</p>
            <p className="text-[10px] text-slate-500">
              Auth: {adminSource === 'env_allowlist' ? 'Env Bootstrap' : 'Admin Directory'} •{' '}
              {mfaVerified ? 'MFA Verified (AAL2)' : `Session ${aal || 'AAL1'}`}
            </p>
            {sessionExpiresAt && (
              <p className="text-[10px] text-slate-500">
                Expires: {formatAdminDateTime(sessionExpiresAt)}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button
              asChild
              variant="outline"
              size="sm"
              className="flex-1 h-8 text-xs bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-800 hover:text-white"
            >
              <Link href="/dashboard">
                <ArrowLeft className="mr-1.5 h-3 w-3" />
                App View
              </Link>
            </Button>
            <form action={logout}>
              <Button
                type="submit"
                variant="ghost"
                size="sm"
                className="h-8 px-2.5 text-slate-300 hover:text-white hover:bg-slate-800"
                title="Sign Out"
              >
                <LogOut className="h-3.5 w-3.5" />
              </Button>
            </form>
          </div>
        </div>
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/60"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] bg-slate-900 text-slate-100 flex flex-col h-full z-10">
            <div className="flex h-16 items-center justify-between px-4 border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <Shield className="h-5 w-5 text-emerald-400" />
                <span className="font-semibold text-sm">SabiSpend Control Centre</span>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="text-slate-300"
                onClick={() => setMobileMenuOpen(false)}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
            <ScrollArea className="flex-1">{renderNav()}</ScrollArea>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-72 flex flex-col min-w-0">
        {/* Top Navigation Bar with Global Search */}
        <header className="sticky top-0 z-20 h-16 border-b bg-background/95 backdrop-blur px-4 md:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 flex-1 max-w-2xl">
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="lg:hidden flex-shrink-0"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open Control Centre menu"
            >
              <Menu className="h-4 w-4" />
            </Button>

            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                ref={searchInputRef}
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  if (e.target.value.trim().length >= 2) setSearchOpen(true);
                }}
                onFocus={() => {
                  if (searchQuery.trim().length >= 2) setSearchOpen(true);
                }}
                placeholder="Search member, phone, group, transaction, payout, invite, or ticket..."
                className="pl-9 pr-16 h-9 bg-muted/40"
              />
              {searching ? (
                <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 animate-spin text-muted-foreground" />
              ) : (
                <kbd className="hidden sm:inline-flex absolute right-2.5 top-1/2 -translate-y-1/2 items-center rounded border bg-background px-1.5 py-0.5 text-[10px] font-mono text-muted-foreground">
                  Ctrl+K
                </kbd>
              )}

              {searchOpen && searchQuery.trim().length >= 2 && (
                <div className="absolute left-0 right-0 top-11 rounded-lg border bg-popover shadow-lg z-40 max-h-96 overflow-y-auto">
                  <div className="flex items-center justify-between px-3 py-2 border-b text-xs text-muted-foreground">
                    <span>
                      Global search results for &ldquo;{searchQuery.trim()}&rdquo;
                    </span>
                    <button
                      type="button"
                      onClick={() => setSearchOpen(false)}
                      className="hover:text-foreground"
                    >
                      Close
                    </button>
                  </div>
                  {searchResults.length > 0 ? (
                    <ul className="divide-y">
                      {searchResults.map((item) => (
                        <li key={item.id}>
                          <button
                            type="button"
                            onClick={() => handleSelectResult(item.href)}
                            className="w-full px-3 py-2.5 text-left hover:bg-muted/60 flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <p className="text-sm font-medium truncate">{item.title}</p>
                              <p className="text-xs text-muted-foreground truncate">
                                {item.subtitle}
                              </p>
                            </div>
                            <div className="flex items-center gap-1.5 flex-shrink-0">
                              <Badge variant="outline" className="text-[10px] capitalize">
                                {item.category}
                              </Badge>
                              {item.badge && (
                                <Badge variant="secondary" className="text-[10px]">
                                  {item.badge}
                                </Badge>
                              )}
                            </div>
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="p-4 text-xs text-muted-foreground text-center">
                      {searching ? 'Searching platform records...' : 'No matching records found.'}
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="hidden sm:flex items-center gap-2 flex-shrink-0">
            <div className="text-right leading-tight">
              <p className="text-xs font-semibold truncate max-w-[160px]">{adminName}</p>
              <p className="text-[10px] text-muted-foreground">
                {PLATFORM_ADMIN_ROLE_META[adminRole]?.shortLabel || adminRole}
              </p>
            </div>
            <Badge
              variant="outline"
              className="border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-[10px]"
            >
              {mfaVerified ? 'MFA AAL2' : (aal || 'AAL1').toUpperCase()}
            </Badge>
          </div>
        </header>

        <main className="flex-1 p-4 md:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
