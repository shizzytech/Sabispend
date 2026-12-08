'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { Loader2, ShieldAlert } from 'lucide-react';
import { dismissRecoveryAlert, revokeOtherGuestSessions } from '@/app/actions';

export type RecoverySessionEvent = {
  id: string;
  created_at: string;
  device_label?: string | null;
};

export function RecoverySecurityBanner({
  recoveries,
}: {
  recoveries: RecoverySessionEvent[];
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [confirmText, setConfirmText] = React.useState('');
  const [isDismissing, startDismissTransition] = React.useTransition();
  const [isRevoking, startRevokeTransition] = React.useTransition();

  if (!recoveries || recoveries.length === 0) return null;

  const latest = recoveries[0];

  const handleDismiss = () => {
    startDismissTransition(async () => {
      await dismissRecoveryAlert();
      router.refresh();
    });
  };

  const handleRevokeAll = (e: React.FormEvent) => {
    e.preventDefault();
    startRevokeTransition(async () => {
      const res = await revokeOtherGuestSessions({
        confirmationText: confirmText,
        revokeRecoveryCredential: true,
      });
      if (res?.error) {
        toast({
          variant: 'destructive',
          title: 'Could not revoke sessions',
          description: res.error,
        });
        return;
      }
      toast({
        title: 'Security Action Completed',
        description: res?.message || 'Other device sessions and active recovery link revoked.',
      });
      setConfirmOpen(false);
      setConfirmText('');
      router.refresh();
    });
  };

  return (
    <Alert variant="destructive" className="mb-6 bg-amber-50/70 border-amber-500/50 text-amber-950 dark:bg-amber-950/30 dark:text-amber-100">
      <ShieldAlert className="h-4 w-4 text-amber-700 dark:text-amber-400" />
      <AlertTitle className="font-semibold">
        Account Recovery Link Used ({recoveries.length} recent session{recoveries.length > 1 ? 's' : ''})
      </AlertTitle>
      <AlertDescription className="text-xs space-y-3 mt-1">
        <p>
          Your saved SabiSpend recovery link was used to start a new device session on{' '}
          <strong>{new Date(latest.created_at).toLocaleString()}</strong>. If this was you on another phone, you can dismiss this notice. If you did not authorize it, revoke all other sessions and disable your recovery link immediately.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
            <DialogTrigger asChild>
              <Button type="button" size="sm" variant="destructive" className="h-7 px-2.5 text-xs">
                Not Me — Revoke Other Sessions &amp; Link
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-md">
              <form onSubmit={handleRevokeAll} className="space-y-3 text-xs">
                <DialogHeader>
                  <DialogTitle className="text-base">
                    Confirm Session &amp; Recovery Revocation
                  </DialogTitle>
                  <DialogDescription>
                    This will immediately log out all other devices and invalidate your active recovery link. Only this device will remain connected.
                  </DialogDescription>
                </DialogHeader>
                <div className="space-y-1">
                  <Label htmlFor="banner-revoke-confirm">Type REVOKE to confirm</Label>
                  <Input
                    id="banner-revoke-confirm"
                    value={confirmText}
                    onChange={(e) => setConfirmText(e.target.value)}
                    placeholder="REVOKE"
                    required
                  />
                </div>
                <DialogFooter>
                  <Button type="button" variant="outline" onClick={() => setConfirmOpen(false)}>
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    variant="destructive"
                    disabled={isRevoking || confirmText.trim().toUpperCase() !== 'REVOKE'}
                  >
                    {isRevoking && <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />}
                    Revoke Other Sessions &amp; Link
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>

          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-7 px-2.5 text-xs bg-background"
            disabled={isDismissing}
            onClick={handleDismiss}
          >
            {isDismissing && <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />}
            I Recognize This (Dismiss)
          </Button>
        </div>
      </AlertDescription>
    </Alert>
  );
}
