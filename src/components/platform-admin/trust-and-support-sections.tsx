'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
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
import { useToast } from '@/hooks/use-toast';
import {
  manageVerificationCodeAdminAction,
} from '@/app/platform-admin/actions';
import type { PlatformControlCentreSnapshot } from '@/lib/platform-admin/data';
import type { PlatformAdminRole } from '@/lib/platform-admin/auth';
import { IdentityRecoverySection } from '@/components/platform-admin/identity-recovery-section';
import { DisputesDefaultsSection } from '@/components/platform-admin/disputes-defaults-section';
import { SupportDeskSection } from '@/components/platform-admin/support-desk-section';
import { InvitationsSection } from '@/components/platform-admin/invitations-section';
import {
  Database,
  Loader2,
} from 'lucide-react';

export function MigrationNotice({ tableName }: { tableName: string }) {
  return (
    <Card className="border-amber-500/40 bg-amber-50/50 dark:bg-amber-950/20">
      <CardContent className="p-4 flex items-start gap-3 text-sm">
        <Database className="h-5 w-5 text-amber-600 flex-shrink-0 mt-0.5" />
        <div className="space-y-1">
          <p className="font-semibold text-amber-900 dark:text-amber-200">
            Database table <code>{tableName}</code> is not created yet
          </p>
          <p className="text-xs text-amber-800 dark:text-amber-300">
            Run <code>supabase/migrations/20261208_platform_control_centre.sql</code> in Supabase SQL Editor to enable full read/write operations for this module.
          </p>
        </div>
      </CardContent>
    </Card>
  );
}

export function ConfirmReasonActionButton({
  triggerLabel,
  title,
  description,
  actionLabel,
  variant = 'destructive',
  disabled,
  onConfirm,
}: {
  triggerLabel: string;
  title: string;
  description: string;
  actionLabel: string;
  variant?: 'destructive' | 'outline';
  disabled?: boolean;
  onConfirm: (reason: string) => Promise<void>;
}) {
  const [reason, setReason] = React.useState('');
  const [busy, setBusy] = React.useState(false);

  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button size="sm" variant={variant} disabled={disabled}>
          {triggerLabel}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <div className="space-y-2 py-2">
          <Label htmlFor="admin-action-reason" className="text-xs">
            Operational Audit Reason (Required)
          </Label>
          <Input
            id="admin-action-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. Member confirmed request on support case..."
          />
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => setReason('')}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            disabled={busy || reason.trim().length < 3}
            onClick={async (e) => {
              e.preventDefault();
              setBusy(true);
              await onConfirm(reason);
              setBusy(false);
              setReason('');
            }}
          >
            {busy && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
            {actionLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

interface TrustAndSupportSectionsProps {
  section: 'recovery' | 'invitations' | 'disputes' | 'support' | 'notifications';
  snapshot: PlatformControlCentreSnapshot;
  adminRole: PlatformAdminRole;
  initialQuery?: string;
  initialFilter?: string;
}

export function TrustAndSupportSections({
  section,
  snapshot,
  adminRole,
  initialQuery = '',
  initialFilter = 'all',
}: TrustAndSupportSectionsProps) {
  const router = useRouter();
  const { toast } = useToast();
  const [query, setQuery] = React.useState(initialQuery);
  const [filter, setFilter] = React.useState(initialFilter);

  React.useEffect(() => {
    setQuery(initialQuery);
  }, [initialQuery]);

  React.useEffect(() => {
    setFilter(initialFilter);
  }, [initialFilter]);

  const q = query.trim().toLowerCase();
  const canSupportMutate = adminRole === 'super_admin' || adminRole === 'support';

  if (section === 'recovery') {
    return (
      <IdentityRecoverySection
        snapshot={snapshot}
        adminRole={adminRole}
        initialQuery={initialQuery}
        initialFilter={initialFilter}
      />
    );
  }

  if (section === 'invitations') {
    return (
      <InvitationsSection
        snapshot={snapshot}
        adminRole={adminRole}
        initialQuery={initialQuery}
        initialFilter={initialFilter}
      />
    );
  }

  if (section === 'disputes') {
    return (
      <DisputesDefaultsSection
        snapshot={snapshot}
        adminRole={adminRole}
        initialQuery={initialQuery}
        initialFilter={initialFilter}
      />
    );
  }

  if (section === 'support') {
    return (
      <>
        {!snapshot.supportTickets.tableReady && <MigrationNotice tableName="support_tickets" />}
        <SupportDeskSection
          snapshot={snapshot}
          initialQuery={initialQuery}
          initialFilter={initialFilter}
        />
      </>
    );
  }

  // Notifications & OTP Dispatches
  const filteredCodes = snapshot.recovery.verificationCodes.filter((code) => {
    if (filter !== 'all' && code.status !== filter) return false;
    if (!q) return true;
    return (
      code.memberName.toLowerCase().includes(q) ||
      code.purpose.toLowerCase().includes(q) ||
      code.delivery_channel.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-2xl font-bold">Notifications &amp; OTP Dispatches</h1>
          <p className="text-sm text-muted-foreground">
            Monitor verification code delivery states, resolve locked challenges, and track WhatsApp dispatch queues.
          </p>
        </div>
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search member or purpose..."
          className="w-56 h-9"
        />
      </div>

      <div className="flex flex-wrap gap-1.5">
        {['all', 'pending_admin_dispatch', 'sent', 'verified', 'locked', 'expired'].map((st) => (
          <Button
            key={st}
            type="button"
            size="sm"
            variant={filter === st ? 'default' : 'outline'}
            className="h-7 text-xs"
            onClick={() => setFilter(st)}
          >
            {st.replace(/_/g, ' ')}
          </Button>
        ))}
      </div>

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Member</TableHead>
                <TableHead>Purpose</TableHead>
                <TableHead>Channel</TableHead>
                <TableHead>Attempts</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Issued</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredCodes.map((code) => (
                <TableRow key={code.id}>
                  <TableCell>
                    <Link
                      href={`/platform-admin/users/${code.user_id}`}
                      className="font-medium text-sm hover:underline"
                    >
                      {code.memberName}
                    </Link>
                  </TableCell>
                  <TableCell className="text-xs">{code.purpose}</TableCell>
                  <TableCell>
                    <Badge variant="outline">{code.delivery_channel}</Badge>
                  </TableCell>
                  <TableCell className="text-xs">{code.attempts}</TableCell>
                  <TableCell>
                    <Badge variant={code.status === 'locked' ? 'destructive' : 'secondary'}>
                      {code.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {new Date(code.created_at).toLocaleString()}
                  </TableCell>
                  <TableCell className="text-right space-x-1.5">
                    {code.status === 'pending_admin_dispatch' && canSupportMutate && (
                      <ConfirmReasonActionButton
                        triggerLabel="Mark Sent"
                        variant="outline"
                        title="Confirm verification code dispatched?"
                        description="Updates the challenge status to sent (raw OTP code is hashed and never stored in plaintext)."
                        actionLabel="Mark Sent"
                        onConfirm={async (reason) => {
                          const res = await manageVerificationCodeAdminAction({
                            codeId: code.id,
                            userId: code.user_id,
                            nextStatus: 'sent',
                            reason,
                          });
                          if (res?.error) {
                            toast({ variant: 'destructive', title: 'Error', description: res.error });
                          } else {
                            toast({ title: 'OTP dispatch marked sent' });
                            router.refresh();
                          }
                        }}
                      />
                    )}
                    {(code.status === 'locked' || code.status === 'pending_admin_dispatch') &&
                      canSupportMutate && (
                        <ConfirmReasonActionButton
                          triggerLabel="Clear"
                          title="Supersede verification challenge?"
                          description="Clears a locked or stale OTP challenge so the member can request a fresh verification code."
                          actionLabel="Supersede Challenge"
                          onConfirm={async (reason) => {
                            const res = await manageVerificationCodeAdminAction({
                              codeId: code.id,
                              userId: code.user_id,
                              nextStatus: 'superseded',
                              reason,
                            });
                            if (res?.error) {
                              toast({ variant: 'destructive', title: 'Error', description: res.error });
                            } else {
                              toast({ title: 'Verification challenge cleared' });
                              router.refresh();
                            }
                          }}
                        />
                      )}
                  </TableCell>
                </TableRow>
              ))}
              {filteredCodes.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7} className="text-center py-8 text-sm text-muted-foreground">
                    No OTP notification records match the selected filter.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
