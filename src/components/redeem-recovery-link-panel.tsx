'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { AlertCircle, KeyRound, Loader2, ShieldCheck } from 'lucide-react';
import { redeemGuestRecoveryLink } from '@/app/actions';

export function RedeemRecoveryLinkPanel({
  token,
  isSignedIn = false,
}: {
  token: string;
  isSignedIn?: boolean;
}) {
  const router = useRouter();
  const [confirmAccountLink, setConfirmAccountLink] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [isPending, startTransition] = React.useTransition();

  const handleConfirm = () => {
    setError(null);
    startTransition(async () => {
      const res = await redeemGuestRecoveryLink({
        tokenOrUrl: token,
        confirmAccountLink: isSignedIn ? confirmAccountLink : false,
      });
      if (res?.error) {
        setError(res.error);
        return;
      }
      router.push(res?.redirectTo || '/dashboard?continue_as_guest=true');
      router.refresh();
    });
  };

  return (
    <Card className="w-full max-w-md">
      <CardHeader className="text-center space-y-2">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
          <KeyRound className="h-6 w-6" />
        </div>
        <CardTitle className="font-headline text-2xl">
          {isSignedIn ? 'Link Existing Guest Account' : 'Recover Your SabiSpend Account'}
        </CardTitle>
        <CardDescription>
          {isSignedIn
            ? 'Confirm using this recovery key to attach your original guest groups and financial records to your signed-in account.'
            : 'Confirm below to open a new secure session on this device for your existing guest account. No new account will be created.'}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="rounded-md border border-primary/25 bg-primary/5 p-3 text-xs text-muted-foreground flex items-start gap-2">
          <ShieldCheck className="h-4 w-4 text-primary flex-shrink-0 mt-0.5" />
          <span>
            For your protection, opening this link does not automatically sign in during link previews. Confirm manually to issue a device session.
          </span>
        </div>

        {error && (
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" />
            <AlertTitle>Recovery Failed</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {isSignedIn && (
          <div className="flex items-start gap-2.5 rounded-md border bg-muted/30 p-3 text-xs">
            <Checkbox
              id="confirm-link-redeem"
              checked={confirmAccountLink}
              onCheckedChange={(v) => setConfirmAccountLink(v === true)}
              disabled={isPending}
            />
            <Label htmlFor="confirm-link-redeem" className="leading-snug font-normal cursor-pointer">
              I confirm that I want to permanently connect this guest account and all its historical groups, contributions, and obligations to my signed-in account.
            </Label>
          </div>
        )}

        <Button
          type="button"
          size="lg"
          className="w-full"
          disabled={isPending || (isSignedIn && !confirmAccountLink)}
          onClick={handleConfirm}
        >
          {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          {isSignedIn ? 'Verify Key & Link Account' : 'Open My Account on This Device'}
        </Button>

        <div className="text-center text-xs text-muted-foreground pt-1">
          <Link href="/login" className="underline hover:text-primary">
            Back to Sign In / Other Recovery Options
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}
