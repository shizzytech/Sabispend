'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { Copy, KeyRound, Loader2, LogOut, RefreshCw, ShieldAlert, Trash2 } from 'lucide-react';
import {
  generateGuestRecoveryLink,
  revokeGuestRecoveryLink,
  revokeOtherGuestSessions,
} from '@/app/actions';

export type ActiveRecoveryKeySummary = {
  id: string;
  token_prefix?: string | null;
  failed_attempts?: number;
  last_used_at: string | null;
  expires_at?: string | null;
  created_at: string;
};

export type SecurityAuditLogItem = {
  id: string;
  event_type: string;
  created_at: string;
};

const AUDIT_LABELS: Record<string, string> = {
  recovery_credential_generated: 'Recovery link generated',
  recovery_credential_replaced: 'Recovery link replaced (old link invalidated)',
  recovery_credential_revoked: 'Recovery link revoked',
  recovery_link_redeemed: 'New session opened using recovery link',
  recovery_link_failed: 'Failed recovery link validation attempt',
  guest_otp_recovery_redeemed: 'Recovered access using verified phone OTP',
  other_sessions_revoked: 'Other device sessions revoked',
  phone_number_changed: 'Registered phone number updated',
  auth_account_linked: 'Guest account linked to registered login',
  payout_account_updated: 'Payout bank account updated',
  payout_account_revealed: 'Saved payout bank details revealed',
};

export function GuestRecoveryManager({
  activeRecoveryKey,
  activeSessionCount = 1,
  securityAuditLogs = [],
}: {
  activeRecoveryKey: ActiveRecoveryKeySummary | null;
  activeSessionCount?: number;
  securityAuditLogs?: SecurityAuditLogItem[];
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [generatedUrl, setGeneratedUrl] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [revokeSessionsOpen, setRevokeSessionsOpen] = React.useState(false);
  const [revokeConfirmText, setRevokeConfirmText] = React.useState('');
  const [isGenerating, startGenerateTransition] = React.useTransition();
  const [isRevoking, startRevokeTransition] = React.useTransition();
  const [isRevokingSessions, startRevokeSessionsTransition] = React.useTransition();

  const handleGenerate = () => {
    setError(null);
    startGenerateTransition(async () => {
      const res = await generateGuestRecoveryLink();
      if (res?.error || !res?.recoveryPath) {
        setError(res?.error || 'Could not generate a recovery link.');
        return;
      }
      const fullUrl =
        typeof window !== 'undefined'
          ? `${window.location.origin}${res.recoveryPath}`
          : res.recoveryPath;
      setGeneratedUrl(fullUrl);
      toast({
        title: activeRecoveryKey ? 'Recovery Link Replaced' : 'Recovery Link Generated',
        description:
          'Save this link somewhere private. Any previous recovery link has been invalidated, while currently logged-in devices stay active.',
      });
      router.refresh();
    });
  };

  const handleRevoke = () => {
    setError(null);
    startRevokeTransition(async () => {
      const res = await revokeGuestRecoveryLink();
      if (res?.error) {
        setError(res.error);
        return;
      }
      setGeneratedUrl(null);
      toast({
        title: 'Recovery Link Revoked',
        description: 'Your saved recovery link has been permanently disabled.',
      });
      router.refresh();
    });
  };

  const handleRevokeOtherSessions = (e: React.FormEvent) => {
    e.preventDefault();
    startRevokeSessionsTransition(async () => {
      const res = await revokeOtherGuestSessions({
        confirmationText: revokeConfirmText,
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
        title: 'Other Sessions Revoked',
        description: res?.message || 'Only this device session remains active.',
      });
      setRevokeSessionsOpen(false);
      setRevokeConfirmText('');
      router.refresh();
    });
  };

  const handleCopy = () => {
    if (!generatedUrl) return;
    navigator.clipboard.writeText(generatedUrl);
    toast({
      title: 'Recovery Link Copied',
      description: 'Store it safely (e.g. personal notes, email, or your own private chat).',
    });
  };

  return (
    <Card className="mb-8 border-primary/25 bg-primary/5">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2 text-lg">
              <KeyRound className="h-5 w-5 text-primary" />
              Account Recovery
            </CardTitle>
            <CardDescription>
              Want to access your SabiSpend account on another phone or browser? Generate a secure recovery link and save it somewhere safe.
            </CardDescription>
          </div>
          {activeRecoveryKey ? (
            <Badge variant="outline" className="border-primary/40 text-primary">
              Active Recovery Credential
            </Badge>
          ) : (
            <Badge variant="secondary">No Recovery Link</Badge>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {error && (
          <Alert variant="destructive">
            <ShieldAlert className="h-4 w-4" />
            <AlertDescription className="text-xs">{error}</AlertDescription>
          </Alert>
        )}

        {generatedUrl && (
          <div className="rounded-md border border-primary/30 bg-background p-3.5 space-y-2.5">
            <p className="text-xs font-semibold text-foreground">
              Your One-Time Shown Recovery Link (Save Safely)
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <Input
                readOnly
                value={generatedUrl}
                className="font-mono text-xs bg-muted/30"
                onClick={(e) => e.currentTarget.select()}
              />
              <Button type="button" size="sm" onClick={handleCopy} className="flex-shrink-0">
                <Copy className="h-3.5 w-3.5 mr-1.5" />
                Copy Link
              </Button>
            </div>
            <p className="text-[11px] text-muted-foreground">
              Save this in your notes, email, or private chat. Treat it like a password: anyone holding this link can recover a session for your account until you revoke or replace it. SabiSpend stores only a hash and will not show this full link again.
            </p>
          </div>
        )}

        {activeRecoveryKey && !generatedUrl && (
          <div className="rounded-md border bg-background/80 p-3 text-xs text-muted-foreground flex flex-wrap items-center justify-between gap-2">
            <span>
              Credential{' '}
              <code className="font-mono text-foreground">
                {activeRecoveryKey.token_prefix ? `${activeRecoveryKey.token_prefix}...` : 'active'}
              </code>{' '}
              generated on {new Date(activeRecoveryKey.created_at).toLocaleDateString()}
              {activeRecoveryKey.last_used_at
                ? ` · Last recovered on ${new Date(activeRecoveryKey.last_used_at).toLocaleDateString()}`
                : ' · Not yet used for recovery'}
              {activeRecoveryKey.expires_at
                ? ` · Expires ${new Date(activeRecoveryKey.expires_at).toLocaleDateString()}`
                : ' · Reusable until revoked or replaced'}
              .
            </span>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          {!activeRecoveryKey ? (
            <Button
              type="button"
              size="sm"
              disabled={isGenerating || isRevoking}
              onClick={handleGenerate}
            >
              {isGenerating ? (
                <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
              ) : (
                <KeyRound className="h-3.5 w-3.5 mr-1.5" />
              )}
              Generate Recovery Link
            </Button>
          ) : (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={isGenerating || isRevoking}
                >
                  {isGenerating ? (
                    <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
                  )}
                  Generate New Recovery Link
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Replace Active Recovery Link?</AlertDialogTitle>
                  <AlertDialogDescription>
                    Generating a new recovery link will invalidate your previous recovery link. Your currently logged-in devices will remain connected.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction onClick={handleGenerate}>
                    Generate New Recovery Link
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}

          {activeRecoveryKey && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="text-destructive hover:text-destructive"
              disabled={isGenerating || isRevoking}
              onClick={handleRevoke}
            >
              {isRevoking ? (
                <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
              ) : (
                <Trash2 className="h-3.5 w-3.5 mr-1.5" />
              )}
              Revoke Link
            </Button>
          )}

          {activeSessionCount > 1 && (
            <Dialog open={revokeSessionsOpen} onOpenChange={setRevokeSessionsOpen}>
              <DialogTrigger asChild>
                <Button type="button" size="sm" variant="outline" className="ml-auto">
                  <LogOut className="h-3.5 w-3.5 mr-1.5" />
                  Revoke All Other Sessions ({activeSessionCount - 1})
                </Button>
              </DialogTrigger>
              <DialogContent className="sm:max-w-md">
                <form onSubmit={handleRevokeOtherSessions} className="space-y-3 text-xs">
                  <DialogHeader>
                    <DialogTitle className="text-base">Revoke All Other Device Sessions</DialogTitle>
                    <DialogDescription>
                      There are currently {activeSessionCount} active device sessions for your guest account. Confirm to sign out all other browsers and keep only this device active.
                    </DialogDescription>
                  </DialogHeader>
                  <div className="space-y-1">
                    <Label htmlFor="revoke-other-confirm">Type REVOKE to confirm</Label>
                    <Input
                      id="revoke-other-confirm"
                      value={revokeConfirmText}
                      onChange={(e) => setRevokeConfirmText(e.target.value)}
                      placeholder="REVOKE"
                      required
                    />
                  </div>
                  <DialogFooter>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setRevokeSessionsOpen(false)}
                    >
                      Cancel
                    </Button>
                    <Button
                      type="submit"
                      variant="destructive"
                      disabled={isRevokingSessions || revokeConfirmText.trim().toUpperCase() !== 'REVOKE'}
                    >
                      {isRevokingSessions && <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />}
                      Revoke Other Sessions
                    </Button>
                  </DialogFooter>
                </form>
              </DialogContent>
            </Dialog>
          )}
        </div>

        {securityAuditLogs.length > 0 && (
          <div className="pt-3 border-t space-y-1.5">
            <p className="text-xs font-semibold text-foreground">Recent Security Activity</p>
            <ul className="space-y-1 text-[11px] text-muted-foreground">
              {securityAuditLogs.map((ev) => (
                <li key={ev.id} className="flex flex-wrap items-center justify-between gap-2">
                  <span>{AUDIT_LABELS[ev.event_type] || ev.event_type.replace(/_/g, ' ')}</span>
                  <span>{new Date(ev.created_at).toLocaleString()}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
