'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import Link from 'next/link';
import { Loader2 } from 'lucide-react';
import { declineInvite } from '@/app/actions';

type DeclineFlowProps = {
  token: string;
  groupName: string;
  inviterName: string;
};

export function DeclineFlow({ token, groupName, inviterName }: DeclineFlowProps) {
  const router = useRouter();
  const [view, setView] = useState<'confirm' | 'loading' | 'success' | 'error'>('confirm');
  const [error, setError] = useState<string | null>(null);

  const handleDecline = async () => {
    setView('loading');
    const res = await declineInvite(token);
    if (res.error) {
      setError(res.error);
      setView('error');
    } else {
      setView('success');
    }
  };
  
  if (view === 'loading') {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-background p-4 text-center">
        <div className="w-full max-w-md space-y-4">
          <Loader2 className="mx-auto h-12 w-12 animate-spin text-primary" />
          <h1 className="text-3xl font-headline text-foreground">Updating...</h1>
        </div>
      </div>
    );
  }
  
  if (view === 'success') {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-background p-4 text-center">
        <div className="w-full max-w-md space-y-6">
          <h1 className="text-4xl font-headline text-foreground">No worries 👍</h1>
          <p className="text-lg text-muted-foreground">You’ve declined the invite to {groupName}.</p>
          <p className="text-lg text-muted-foreground mt-2">You won’t receive reminders from this group.</p>
          <div className="w-full pt-4">
            <Button size="lg" className="w-full" asChild>
              <Link href="/">Close page</Link>
            </Button>
          </div>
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
        <h1 className="text-3xl font-headline text-foreground">Skip this group?</h1>
        <p className="text-muted-foreground">You were invited to join {groupName} by {inviterName}.</p>
        
        <Card className="text-left bg-muted/30">
            <CardContent className="pt-6">
              <p className="font-medium mb-3">If you decline:</p>
                <ul className="space-y-2 text-muted-foreground list-disc list-inside">
                    <li>You won’t be added</li>
                    <li>You won’t receive reminders</li>
                    <li>No one will be notified</li>
                </ul>
            </CardContent>
        </Card>

        <div className="w-full space-y-2 pt-4">
          <Button size="lg" className="w-full" variant="outline" onClick={handleDecline}>
            Decline Invite
          </Button>
           <Button variant="link" onClick={() => router.back()} className="text-muted-foreground font-normal">
            Go back
          </Button>
        </div>
      </div>
    </div>
  );
}
