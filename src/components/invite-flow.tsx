'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import Link from 'next/link';
import { Check, Loader2 } from 'lucide-react';
import { acceptInvite } from '@/app/actions';

type InviteFlowProps = {
  token: string;
  groupName: string;
  inviterName: string;
};

export function InviteFlow({ token, groupName, inviterName }: InviteFlowProps) {
  const [view, setView] = useState<'confirm' | 'loading' | 'success' | 'error'>('confirm');
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ groupId: string } | null>(null);

  const handleJoin = async () => {
    setView('loading');
    const res = await acceptInvite(token);
    if (res.error) {
      setError(res.error);
      setView('error');
    } else if (res.success && res.groupId) {
      setResult({ groupId: res.groupId });
      setView('success');
    }
  };

  if (view === 'loading') {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-background p-4 text-center">
        <div className="w-full max-w-md space-y-4">
          <Loader2 className="mx-auto h-12 w-12 animate-spin text-primary" />
          <h1 className="text-3xl font-headline text-foreground">Adding you to the group…</h1>
          <p className="text-muted-foreground">This won’t take more than a second.</p>
        </div>
      </div>
    );
  }
  
  if (view === 'success' && result) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-background p-4 text-center">
        <div className="w-full max-w-md space-y-6">
          <h1 className="text-4xl font-headline text-foreground">🎉 You’re in!</h1>
          <p className="text-lg">You’ve joined {groupName}.</p>
          
          <Card className="text-left bg-muted/30">
            <CardContent className="pt-6">
              <p className="font-medium mb-3">You can now:</p>
                <ul className="space-y-2 text-muted-foreground">
                    <li className="flex items-center gap-2"><Check className="h-4 w-4 text-primary" /> See shared expenses</li>
                    <li className="flex items-center gap-2"><Check className="h-4 w-4 text-primary" /> Know who paid for what</li>
                    <li className="flex items-center gap-2"><Check className="h-4 w-4 text-primary" /> Track balances clearly</li>
                </ul>
            </CardContent>
          </Card>
          
          <div className="w-full space-y-2 pt-4">
            <Button size="lg" className="w-full" asChild>
              <Link href={`/groups/${result.groupId}?new_member=true`}>Go to Group</Link>
            </Button>
            <Button variant="outline" className="w-full" asChild>
                <Link href="/login">Create free account (optional)</Link>
            </Button>
          </div>

          <p className="text-xs text-muted-foreground !mt-8">
            Creating an account lets you save your history<br/> and get reminders — totally optional.
          </p>
        </div>
      </div>
    );
  }

  if (view === 'error') {
     return (
        <div className="flex min-h-screen flex-col items-center justify-center bg-background p-4 text-center">
            <Card className="w-full max-w-sm">
                <CardHeader>
                    <CardTitle>An Error Occurred</CardTitle>
                </CardHeader>
                <CardContent>
                    <p className="text-muted-foreground">
                        {error || "Something went wrong. Please try again."}
                    </p>
                    <Button asChild className="mt-6 w-full">
                        <Link href="/">Go to Homepage</Link>
                    </Button>
                </CardContent>
            </Card>
        </div>
    );
  }
  
  // Default view is 'confirm'
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background p-4 text-center">
      <div className="w-full max-w-md space-y-6">
        <h1 className="text-3xl font-headline text-foreground">You've been invited to join a group</h1>
        <Card className="text-left w-full">
          <CardHeader>
            <CardTitle>{groupName}</CardTitle>
            <CardDescription>Shared expenses group</CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-sm font-medium">Invited by: {inviterName}</p>
          </CardContent>
        </Card>
        <p className="text-muted-foreground max-w-xs mx-auto">
          Track shared expenses together so everyone knows who paid and who’s owing — no awkward talk.
        </p>
        <div className="w-full space-y-2 pt-4">
          <Button size="lg" className="w-full" onClick={handleJoin}>
            Join Group
          </Button>
          <Button asChild variant="link" className="text-muted-foreground font-normal">
            <Link href={`/decline/${token}`}>No thanks</Link>
          </Button>
        </div>
        <p className="text-xs text-muted-foreground !mt-8">
          No signup required. <br />You can create an account later if you want.
        </p>
      </div>
    </div>
  );
}
