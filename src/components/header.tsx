'use client';

import Link from 'next/link';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Button } from '@/components/ui/button';
import { Lock, PlusCircle, ShieldCheck, User as UserIcon } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useEffect, useState, useCallback } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { UpgradeNudge } from './upgrade-nudge';
import { logout } from '@/app/actions';

type SessionIdentity = {
  kind: 'authenticated' | 'authenticated_unlinked' | 'guest' | 'anonymous';
  userId: string | null;
  displayName: string | null;
  email: string | null;
  phoneNumber: string | null;
  avatarUrl: string | null;
};

export default function Header() {
  const [identity, setIdentity] = useState<SessionIdentity | null>(null);
  const [loading, setLoading] = useState(true);
  const [nudgeFeature, setNudgeFeature] = useState<string | null>(null);

  const loadIdentity = useCallback(async () => {
    try {
      const res = await fetch('/api/session-identity', { cache: 'no-store' });
      if (res.ok) {
        const data = (await res.json()) as SessionIdentity;
        setIdentity(data);
        if (data.kind === 'authenticated') {
          setNudgeFeature(null);
        }
        return;
      }
    } catch {
      // Fallback to Supabase client session below if API call fails transiently.
    }

    const supabase = createClient();
    const {
      data: { session },
    } = await supabase.auth.getSession();

    if (session?.user) {
      setIdentity({
        kind: 'authenticated',
        userId: null,
        displayName:
          (session.user.user_metadata?.full_name as string | undefined) ||
          session.user.email ||
          'User',
        email: session.user.email ?? null,
        phoneNumber: null,
        avatarUrl: (session.user.user_metadata?.avatar_url as string | undefined) || null,
      });
      setNudgeFeature(null);
    } else {
      setIdentity({
        kind: 'anonymous',
        userId: null,
        displayName: null,
        email: null,
        phoneNumber: null,
        avatarUrl: null,
      });
    }
  }, []);

  useEffect(() => {
    let active = true;

    loadIdentity().finally(() => {
      if (active) setLoading(false);
    });

    const supabase = createClient();
    const { data: authListener } = supabase.auth.onAuthStateChange(() => {
      loadIdentity();
    });

    return () => {
      active = false;
      if (authListener?.subscription) {
        authListener.subscription.unsubscribe();
      }
    };
  }, [loadIdentity]);

  const handleLogout = async () => {
    await logout();
  };

  const isAuthenticated = identity?.kind === 'authenticated';
  const isGuest = identity?.kind === 'guest';
  const isUnlinkedAuth = identity?.kind === 'authenticated_unlinked';

  const handleNewGroupClick = (e: React.MouseEvent) => {
    if (!isAuthenticated) {
      e.preventDefault();
      setNudgeFeature('Create a New Group');
    }
  };

  if (loading) {
    return (
      <header className="sticky top-0 z-40 w-full border-b bg-background/80 backdrop-blur-sm">
        <div className="container flex h-16 items-center space-x-4 sm:justify-between sm:space-x-0">
          <div className="flex gap-6 md:gap-10">
            <Link href="/dashboard" className="flex items-center space-x-2">
              <span className="inline-block font-headline text-2xl font-bold">SabiSpend</span>
            </Link>
          </div>
          <div className="flex flex-1 items-center justify-end space-x-4">
            <nav className="flex items-center space-x-2">
              <Skeleton className="h-9 w-[118px]" />
              <Skeleton className="h-9 w-9 rounded-full" />
            </nav>
          </div>
        </div>
      </header>
    );
  }

  const getInitials = (name: string) => {
    if (!name) return 'U';
    const nameParts = name.trim().split(/\s+/);
    if (nameParts.length > 1 && nameParts[0] && nameParts[1]) {
      return `${nameParts[0][0]}${nameParts[1][0]}`.toUpperCase();
    }
    return name.replace(/[^a-zA-Z0-9]/g, '').substring(0, 2).toUpperCase() || 'U';
  };

  const displayName = identity?.displayName || (isGuest ? 'Guest Member' : 'User');
  const displaySubtitle = identity?.email || identity?.phoneNumber || null;
  const avatarUrl = identity?.avatarUrl || undefined;
  const homeHref = isAuthenticated
    ? '/dashboard'
    : isGuest
    ? '/dashboard?continue_as_guest=true'
    : isUnlinkedAuth
    ? '/link-account'
    : '/dashboard?continue_as_guest=true';

  return (
    <>
      <header className="sticky top-0 z-40 w-full border-b bg-background/80 backdrop-blur-sm">
        <div className="container flex h-16 items-center space-x-4 sm:justify-between sm:space-x-0">
          <div className="flex gap-6 md:gap-10">
            <Link href={homeHref} className="flex items-center space-x-2">
              <span className="inline-block font-headline text-2xl font-bold">SabiSpend</span>
            </Link>
          </div>
          <div className="flex flex-1 items-center justify-end space-x-2 sm:space-x-3">
            <nav className="flex items-center space-x-2">
              {isAuthenticated ? (
                <Button asChild>
                  <Link href="/groups/create">
                    <PlusCircle className="mr-2 h-4 w-4" />
                    New Group
                  </Link>
                </Button>
              ) : (
                <Button variant={isGuest ? 'outline' : 'default'} onClick={handleNewGroupClick}>
                  {isGuest && <Lock className="mr-1.5 h-3.5 w-3.5" />}
                  {!isGuest && <PlusCircle className="mr-2 h-4 w-4" />}
                  New Group
                </Button>
              )}

              {isAuthenticated ? (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" className="relative h-8 w-8 rounded-full">
                      <Avatar className="h-9 w-9">
                        <AvatarImage src={avatarUrl} alt={displayName} />
                        <AvatarFallback>{getInitials(displayName)}</AvatarFallback>
                      </Avatar>
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent className="w-56" align="end" forceMount>
                    <DropdownMenuLabel className="font-normal">
                      <div className="flex flex-col space-y-1">
                        <p className="text-sm font-medium leading-none">{displayName}</p>
                        {displaySubtitle && (
                          <p className="text-xs leading-none text-muted-foreground">
                            {displaySubtitle}
                          </p>
                        )}
                      </div>
                    </DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem asChild>
                      <Link href="/history">Transaction History</Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild>
                      <Link href="/settings">Profile &amp; Settings</Link>
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onClick={handleLogout} className="cursor-pointer">
                      Log out
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : isGuest ? (
                <>
                  <Button asChild size="sm" className="hidden sm:inline-flex">
                    <Link href="/login">
                      <ShieldCheck className="mr-1.5 h-3.5 w-3.5" />
                      Set Up Account
                    </Link>
                  </Button>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="ghost"
                        className="relative flex items-center gap-2 rounded-full pl-1 pr-2 h-9"
                        aria-label="Open guest profile menu"
                      >
                        <Avatar className="h-8 w-8 border">
                          <AvatarImage src={avatarUrl} alt={displayName} />
                          <AvatarFallback>{getInitials(displayName)}</AvatarFallback>
                        </Avatar>
                        <Badge variant="secondary" className="hidden md:inline-flex text-[10px] px-1.5 py-0">
                          Guest
                        </Badge>
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent className="w-64" align="end" forceMount>
                      <DropdownMenuLabel className="font-normal">
                        <div className="flex flex-col space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-sm font-medium leading-none truncate">{displayName}</p>
                            <Badge variant="secondary" className="text-[10px]">
                              Guest Profile
                            </Badge>
                          </div>
                          {displaySubtitle && (
                            <p className="text-xs leading-none text-muted-foreground">
                              {displaySubtitle}
                            </p>
                          )}
                        </div>
                      </DropdownMenuLabel>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem asChild>
                        <Link href="/profile" className="flex items-center justify-between w-full">
                          <span className="flex items-center gap-2">
                            <UserIcon className="h-3.5 w-3.5" />
                            Guest Profile &amp; Groups
                          </span>
                        </Link>
                      </DropdownMenuItem>
                      <DropdownMenuItem asChild>
                        <Link href="/dashboard?continue_as_guest=true">Dashboard</Link>
                      </DropdownMenuItem>
                      <DropdownMenuItem asChild>
                        <Link href="/my-debts">Your Pending Shares</Link>
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        onClick={() => setNudgeFeature('Create a New Group')}
                        className="cursor-pointer justify-between text-muted-foreground"
                      >
                        <span>Create New Group</span>
                        <Lock className="h-3.5 w-3.5" />
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={() => setNudgeFeature('Full Transaction History')}
                        className="cursor-pointer justify-between text-muted-foreground"
                      >
                        <span>Transaction History</span>
                        <Lock className="h-3.5 w-3.5" />
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={() => setNudgeFeature('Full Account Settings & Preferences')}
                        className="cursor-pointer justify-between text-muted-foreground"
                      >
                        <span>Account Settings</span>
                        <Lock className="h-3.5 w-3.5" />
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem asChild>
                        <Link href="/login" className="font-medium text-primary">
                          Complete Account Setup
                        </Link>
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={handleLogout} className="cursor-pointer">
                        End Guest Session
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </>
              ) : isUnlinkedAuth ? (
                <div className="flex items-center gap-2">
                  <Button asChild size="sm">
                    <Link href="/link-account">Complete Profile</Link>
                  </Button>
                  <Button variant="ghost" size="sm" onClick={handleLogout}>
                    Log out
                  </Button>
                </div>
              ) : (
                <Button variant="ghost" asChild>
                  <Link href="/login">Sign In</Link>
                </Button>
              )}
            </nav>
          </div>
        </div>
      </header>
      <UpgradeNudge
        open={Boolean(nudgeFeature)}
        onOpenChange={(open) => {
          if (!open) setNudgeFeature(null);
        }}
        featureName={nudgeFeature || undefined}
      />
    </>
  );
}
