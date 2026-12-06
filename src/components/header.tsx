'use client';

import Link from 'next/link';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Button } from '@/components/ui/button';
import { PlusCircle } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { Skeleton } from '@/components/ui/skeleton';
import { UpgradeNudge } from './upgrade-nudge';

export default function Header() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [showUpgradeNudge, setShowUpgradeNudge] = useState(false);
  const router = useRouter();

  useEffect(() => {
    const getSession = async () => {
      const supabase = createClient();
      const {
        data: { session },
      } = await supabase.auth.getSession();
      
      setUser(session?.user ?? null);
      setLoading(false);
    };

    getSession();

    const supabase = createClient();
    const { data: authListener } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        setUser(session?.user ?? null);
        if (session?.user) {
            setShowUpgradeNudge(false);
        }
      }
    );

    return () => {
      if(authListener?.subscription) {
        authListener.subscription.unsubscribe();
      }
    };
  }, []);

  const handleLogout = async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push('/login');
  };
  
  const handleNewGroupClick = (e: React.MouseEvent) => {
    if (!user) {
        e.preventDefault();
        setShowUpgradeNudge(true);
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
    const nameParts = name.split(' ');
    if (nameParts.length > 1 && nameParts[0] && nameParts[1]) {
      return `${nameParts[0][0]}${nameParts[1][0]}`.toUpperCase();
    }
    return name.replace(/[^a-zA-Z0-9]/g, '').substring(0, 2).toUpperCase() || 'U';
  };

  const displayName = user?.user_metadata?.full_name || user?.email || 'User';
  const displayEmail = user?.email;
  const avatarUrl = user?.user_metadata?.avatar_url;

  return (
    <>
    <header className="sticky top-0 z-40 w-full border-b bg-background/80 backdrop-blur-sm">
      <div className="container flex h-16 items-center space-x-4 sm:justify-between sm:space-x-0">
        <div className="flex gap-6 md:gap-10">
          <Link href={user ? "/dashboard" : "/dashboard?continue_as_guest=true"} className="flex items-center space-x-2">
            <span className="inline-block font-headline text-2xl font-bold">SabiSpend</span>
          </Link>
        </div>
        <div className="flex flex-1 items-center justify-end space-x-4">
          <nav className="flex items-center space-x-2">
            <Button asChild={!!user} onClick={!user ? handleNewGroupClick : undefined}>
              <Link href="/groups/create">
                <PlusCircle className="mr-2 h-4 w-4" />
                New Group
              </Link>
            </Button>
            {user ? (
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
                    <p className="text-sm font-medium leading-none">
                      {displayName}
                    </p>
                    {displayEmail && <p className="text-xs leading-none text-muted-foreground">
                      {displayEmail}
                    </p>}
                  </div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <Link href="/history">Transaction History</Link>
                </DropdownMenuItem>
                 <DropdownMenuItem asChild>
                  <Link href="/settings">Settings</Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={handleLogout} className="cursor-pointer">
                    Log out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            ) : (
                <Button variant="ghost" asChild>
                    <Link href="/login">Sign In</Link>
                </Button>
            )}
          </nav>
        </div>
      </div>
    </header>
    <UpgradeNudge open={showUpgradeNudge} onOpenChange={setShowUpgradeNudge} />
    </>
  );
}
