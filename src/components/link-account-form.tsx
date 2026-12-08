'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { AlertCircle, Loader2, UserCheck, UserPlus } from 'lucide-react';
import { GuestRecoveryCard } from '@/components/guest-recovery-card';
import { confirmNewAuthenticatedProfile, logout } from '@/app/actions';

export function LinkAccountForm({
  email,
  defaultFullName,
  defaultPhoneNumber,
}: {
  email?: string | null;
  defaultFullName?: string | null;
  defaultPhoneNumber?: string | null;
}) {
  const router = useRouter();
  const [fullName, setFullName] = React.useState(defaultFullName || '');
  const [phoneNumber, setPhoneNumber] = React.useState(defaultPhoneNumber || '');
  const [error, setError] = React.useState<string | null>(null);
  const [existingMatchPhone, setExistingMatchPhone] = React.useState<string | null>(null);
  const [isPending, startTransition] = React.useTransition();

  const handleCreateNew = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setExistingMatchPhone(null);

    startTransition(async () => {
      const res = await confirmNewAuthenticatedProfile({
        fullName,
        phoneNumber: phoneNumber || undefined,
      });
      if (res?.error) {
        setError(res.error);
        if (res.existingAccountFound && phoneNumber) {
          setExistingMatchPhone(phoneNumber);
        }
        return;
      }
      router.push(res?.redirectTo || '/dashboard');
      router.refresh();
    });
  };

  return (
    <div className="w-full max-w-2xl space-y-6">
      <div className="text-center space-y-2">
        <h1 className="text-3xl font-headline text-foreground">
          Connect Your SabiSpend Account
        </h1>
        <p className="text-sm text-muted-foreground max-w-xl mx-auto">
          You signed in{email ? ` as ${email}` : ''}, but we could not safely auto-match an existing SabiSpend profile. To protect your groups, contributions, and obligations from duplicate accounts, choose how you want to continue.
        </p>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Card className="border-primary/30">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <UserCheck className="h-5 w-5 text-primary" />
              I Have Joined a Group Before
            </CardTitle>
            <CardDescription className="text-xs">
              Recover and link your existing guest account so all past records transfer safely.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <GuestRecoveryCard
              mode="link"
              defaultPhoneNumber={existingMatchPhone || defaultPhoneNumber || ''}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <UserPlus className="h-5 w-5 text-primary" />
              I Am Brand New to SabiSpend
            </CardTitle>
            <CardDescription className="text-xs">
              Create a fresh profile to start or manage new groups.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreateNew} className="space-y-3 text-xs">
              {error && (
                <Alert variant="destructive">
                  <AlertCircle className="h-4 w-4" />
                  <AlertTitle>Profile Check</AlertTitle>
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="new-profile-name">Full Name</Label>
                <Input
                  id="new-profile-name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Bisi Adebayo"
                  required
                  disabled={isPending}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="new-profile-phone">WhatsApp / Phone Number (Recommended)</Label>
                <Input
                  id="new-profile-phone"
                  type="tel"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  placeholder="e.g. 08031234567"
                  disabled={isPending}
                />
                <p className="text-[11px] text-muted-foreground">
                  If an existing guest account already uses this number, we will prompt you to link it instead of creating a duplicate.
                </p>
              </div>
              <Button type="submit" variant="outline" className="w-full" disabled={isPending}>
                {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Create New Profile
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>

      <div className="text-center">
        <form action={logout}>
          <Button type="submit" variant="link" className="text-xs text-muted-foreground">
            Sign out and use another login method
          </Button>
        </form>
      </div>
    </div>
  );
}
