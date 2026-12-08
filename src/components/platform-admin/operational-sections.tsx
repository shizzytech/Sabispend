'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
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
  createSupportTicketAction,
  grantPlatformAdminAction,
  revokeGuestSessionAdminAction,
  revokePlatformInviteAction,
  revokeRecoveryCredentialAdminAction,
  togglePlatformAdminActiveAction,
  updatePlatformSettingAction,
  updateSupportTicketStatusAction,
} from '@/app/platform-admin/actions';
import type {
  ControlCentreSection,
  PlatformControlCentreSnapshot,
} from '@/lib/platform-admin/data';
import type { PlatformAdminRole } from '@/lib/platform-admin/auth';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  ExternalLink,
  KeyRound,
  Loader2,
  ShieldCheck,
  XCircle,
} from 'lucide-react';

interface OperationalSectionsProps {
  section: Exclude<ControlCentreSection, 'overview'>;
  snapshot: PlatformControlCentreSnapshot;
  adminRole: PlatformAdminRole;
  initialQuery?: string;
  initialFilter?: string;
}

function MigrationNotice({ tableName }: { tableName: string }) {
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

function ConfirmReasonActionButton({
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
            placeholder="e.g. User reported compromised link on support ticket..."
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

export function OperationalSections({
  section,
  snapshot,
  adminRole,
  initialQuery = '',
  initialFilter = 'all',
}: OperationalSectionsProps) {
  const router = useRouter();
  const { toast } = useToast();
  const [localFilter, setLocalFilter] = React.useState(initialFilter);
  const [localQuery, setLocalQuery] = React.useState(initialQuery);

  // Support ticket form state
  const [ticketSubject, setTicketSubject] = React.useState('');
  const [ticketCategory, setTicketCategory] = React.useState<
    'account_recovery' | 'contribution_dispute' | 'payout_issue' | 'invite_problem' | 'general'
  >('general');
  const [ticketPriority, setTicketPriority] = React.useState<'low' | 'medium' | 'high' | 'urgent'>('medium');
  const [ticketDesc, setTicketDesc] = React.useState('');
  const [creatingTicket, setCreatingTicket] = React.useState(false);

  // Config form state
  const [editingSettingKey, setEditingSettingKey] = React.useState<string | null>(null);
  const [editingSettingJson, setEditingSettingJson] = React.useState('');
  const [savingSetting, setSavingSetting] = React.useState(false);

  // Admin Access grant state
  const [newAdminEmail, setNewAdminEmail] = React.useState('');
  const [newAdminName, setNewAdminName] = React.useState('');
  const [newAdminRole, setNewAdminRole] = React.useState<'super_admin' | 'support' | 'finance_ops' | 'auditor'>('support');
  const [grantingAdmin, setGrantingAdmin] = React.useState(false);

  React.useEffect(() => {
    setLocalQuery(initialQuery);
  }, [initialQuery]);

  React.useEffect(() => {
    setLocalFilter(initialFilter);
  }, [initialFilter]);

  const normalizedQ = localQuery.trim().toLowerCase();

  if (section === 'users') {
    const filteredUsers = snapshot.users.filter((u) => {
      if (localFilter === 'guest' && u.auth_id) return false;
      if (localFilter === 'registered' && !u.auth_id) return false;
      if (localFilter === 'active' && u.accountStatus !== 'active') return false;
      if (localFilter === 'suspended' && u.accountStatus !== 'suspended') return false;
      if (localFilter === 'pending_verification' && !u.pendingVerification) return false;
      if (localFilter === 'recovery_problems' && !u.hasRecoveryProblems) return false;
      if (localFilter === 'duplicates' && !u.isDuplicatePhone) return false;
      if (localFilter === 'recent' && !u.isRecentlyJoined) return false;
      if (!normalizedQ) return true;
      return (
        u.id.toLowerCase().includes(normalizedQ) ||
        (u.auth_id || '').toLowerCase().includes(normalizedQ) ||
        (u.display_name || '').toLowerCase().includes(normalizedQ) ||
        (u.phone_number || '').toLowerCase().includes(normalizedQ)
      );
    });

    const userFilterChips: Array<{ id: string; label: string }> = [
      { id: 'all', label: 'All members' },
      { id: 'guest', label: 'Guest members' },
      { id: 'registered', label: 'Registered members' },
      { id: 'active', label: 'Active accounts' },
      { id: 'suspended', label: 'Suspended accounts' },
      { id: 'pending_verification', label: 'Pending verification' },
      { id: 'recovery_problems', label: 'Recovery problems' },
      { id: 'duplicates', label: 'Possible duplicates' },
      { id: 'recent', label: 'Recently joined' },
    ];

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-headline text-2xl font-bold">User Directory</h1>
            <p className="text-sm text-muted-foreground">
              Search and investigate any SabiSpend guest or registered member, view security &amp; financial records, or open Assist Member workflows.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Input
              value={localQuery}
              onChange={(e) => setLocalQuery(e.target.value)}
              placeholder="Search name, phone, or user ID..."
              className="w-64 h-9"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {userFilterChips.map((chip) => (
            <Button
              key={chip.id}
              type="button"
              size="sm"
              variant={localFilter === chip.id ? 'default' : 'outline'}
              className="h-7 text-xs"
              onClick={() => setLocalFilter(chip.id)}
            >
              {chip.label}
            </Button>
          ))}
        </div>

        <Card>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Member</TableHead>
                  <TableHead>Account type</TableHead>
                  <TableHead>Groups</TableHead>
                  <TableHead>Account status</TableHead>
                  <TableHead>Joined</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredUsers.map((u) => (
                  <TableRow key={u.id}>
                    <TableCell>
                      <Link
                        href={`/platform-admin/users/${u.id}`}
                        className="font-medium text-sm hover:underline"
                      >
                        {u.display_name || 'Unnamed Member'}
                      </Link>
                      <p className="text-xs text-muted-foreground">
                        {u.maskedPhone || 'No phone'} •{' '}
                        <span className="font-mono text-[11px]">{u.id.slice(0, 8)}...</span>
                      </p>
                    </TableCell>
                    <TableCell>
                      <Badge variant={u.auth_id ? 'default' : 'secondary'}>
                        {u.auth_id ? 'Registered' : 'Guest'}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-sm font-medium">{u.groupCount}</TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        <Badge
                          variant={
                            u.accountStatus === 'suspended'
                              ? 'destructive'
                              : u.accountStatus === 'restricted'
                              ? 'outline'
                              : 'secondary'
                          }
                          className={
                            u.accountStatus === 'restricted'
                              ? 'border-amber-500/50 text-amber-700 dark:text-amber-300'
                              : u.accountStatus === 'active'
                              ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                              : ''
                          }
                        >
                          {u.accountStatus === 'active'
                            ? 'Active'
                            : u.accountStatus === 'restricted'
                            ? 'Restricted'
                            : 'Suspended'}
                        </Badge>
                        {u.isDuplicatePhone && (
                          <Badge variant="destructive" className="text-[10px]">
                            Duplicate
                          </Badge>
                        )}
                        {u.hasRecoveryProblems && (
                          <Badge variant="outline" className="text-[10px] border-amber-500/50 text-amber-700">
                            Recovery Issue
                          </Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {new Date(u.created_at).toLocaleDateString('en-GB', {
                        day: 'numeric',
                        month: 'short',
                      })}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button asChild size="sm" variant="outline">
                        <Link href={`/platform-admin/users/${u.id}`}>View</Link>
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
                {filteredUsers.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-8 text-sm text-muted-foreground">
                      No matching member records.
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

  if (section === 'groups') {
    const filteredGroups = snapshot.groups.filter((g) => {
      if (localFilter !== 'all' && g.group_kind !== localFilter) return false;
      if (!normalizedQ) return true;
      return (
        g.id.toLowerCase().includes(normalizedQ) ||
        g.name.toLowerCase().includes(normalizedQ) ||
        g.ownerName.toLowerCase().includes(normalizedQ)
      );
    });

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-headline text-2xl font-bold">Group Management</h1>
            <p className="text-sm text-muted-foreground">
              Platform-wide oversight of all contribution, savings, and shared expense groups. Group owners never gain platform admin access.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Input
              value={localQuery}
              onChange={(e) => setLocalQuery(e.target.value)}
              placeholder="Filter group name or ID..."
              className="w-56 h-9"
            />
            <Select value={localFilter} onValueChange={setLocalFilter}>
              <SelectTrigger className="w-44 h-9">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Group Types</SelectItem>
                <SelectItem value="rotational">Rotational Ajo</SelectItem>
                <SelectItem value="accumulated_savings">Accumulated Savings</SelectItem>
                <SelectItem value="shared_expense">Shared Expenses</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <Card>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Group</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Group Owner</TableHead>
                  <TableHead>Members</TableHead>
                  <TableHead>Cycle / Plan Status</TableHead>
                  <TableHead>Created</TableHead>
                  <TableHead className="text-right">Inspect</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredGroups.map((g) => (
                  <TableRow key={g.id}>
                    <TableCell>
                      <p className="font-medium text-sm">{g.name}</p>
                      <p className="text-[11px] font-mono text-muted-foreground">{g.id}</p>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline">{g.group_kind}</Badge>
                    </TableCell>
                    <TableCell className="text-xs">
                      <span>{g.ownerName}</span>{' '}
                      {g.ownerIsGuest && (
                        <Badge variant="secondary" className="text-[10px]">
                          Guest
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-sm font-medium">{g.memberCount}</TableCell>
                    <TableCell>
                      {g.cycleStatus || g.savingsStatus ? (
                        <Badge variant="secondary">{g.cycleStatus || g.savingsStatus}</Badge>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {new Date(g.created_at).toLocaleDateString()}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button asChild size="sm" variant="outline">
                        <Link href={`/platform-admin/groups/${g.id}`}>
                          View
                        </Link>
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
                {filteredGroups.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-8 text-sm text-muted-foreground">
                      No matching groups found.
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

  if (section === 'contributions') {
    const filteredClaims = snapshot.contributionsAndPayouts.claims.filter((c) => {
      if (localFilter === 'pending' && c.status !== 'verification_pending') return false;
      if (!normalizedQ) return true;
      return (
        (c.reference || '').toLowerCase().includes(normalizedQ) ||
        c.groupName.toLowerCase().includes(normalizedQ) ||
        c.memberName.toLowerCase().includes(normalizedQ) ||
        c.id.toLowerCase().includes(normalizedQ)
      );
    });

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-headline text-2xl font-bold">Contributions &amp; Payouts</h1>
            <p className="text-sm text-muted-foreground">
              Monitor submitted contribution claims, ready payout turns, and confirmed payouts across all cycles.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Input
              value={localQuery}
              onChange={(e) => setLocalQuery(e.target.value)}
              placeholder="Search reference, member, group..."
              className="w-60 h-9"
            />
            <Select value={localFilter} onValueChange={setLocalFilter}>
              <SelectTrigger className="w-44 h-9">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Activity</SelectItem>
                <SelectItem value="pending">Pending Claims Only</SelectItem>
                <SelectItem value="payouts">Ready &amp; Payouts</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Rotational Rounds Ready for Payout ({snapshot.contributionsAndPayouts.readyRounds.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Group</TableHead>
                  <TableHead>Round</TableHead>
                  <TableHead>Recipient</TableHead>
                  <TableHead>Expected Total</TableHead>
                  <TableHead>Due Date</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {snapshot.contributionsAndPayouts.readyRounds.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="font-medium text-sm">{r.groupName}</TableCell>
                    <TableCell>Round {r.round_number}</TableCell>
                    <TableCell>{r.recipientName}</TableCell>
                    <TableCell className="font-semibold">₦{r.expected_total.toLocaleString()}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {r.due_date ? new Date(r.due_date).toLocaleDateString() : '—'}
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary">{r.payout_status}</Badge>
                    </TableCell>
                  </TableRow>
                ))}
                {snapshot.contributionsAndPayouts.readyRounds.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-6 text-xs text-muted-foreground">
                      No rotational rounds currently waiting in ready_for_payout state.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Recent Contribution Payment Claims ({filteredClaims.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Member</TableHead>
                  <TableHead>Group</TableHead>
                  <TableHead>Amount</TableHead>
                  <TableHead>Reference</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Date</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredClaims.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell className="font-medium text-sm">{c.memberName}</TableCell>
                    <TableCell className="text-xs">{c.groupName}</TableCell>
                    <TableCell className="font-semibold">₦{c.amount.toLocaleString()}</TableCell>
                    <TableCell className="text-xs font-mono">{c.reference || '—'}</TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          c.status === 'confirmed'
                            ? 'default'
                            : c.status === 'rejected'
                            ? 'destructive'
                            : 'secondary'
                        }
                      >
                        {c.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {new Date(c.created_at).toLocaleDateString()}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (section === 'recovery') {
    const canMutate = adminRole === 'super_admin' || adminRole === 'support';

    return (
      <div className="space-y-6">
        <div>
          <h1 className="font-headline text-2xl font-bold">Account Recovery &amp; Identity Trust</h1>
          <p className="text-sm text-muted-foreground">
            Investigate duplicate guest profiles, active guest device sessions, recovery credentials, and locked OTP challenges.
          </p>
        </div>

        {/* Duplicate Phone Identity Clusters */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-600" />
              Possible Duplicate Phone Identities ({snapshot.recovery.duplicatePhoneClusters.length})
            </CardTitle>
            <CardDescription>
              Users sharing the same trailing 10 phone digits across legacy or concurrent guest flows.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {snapshot.recovery.duplicatePhoneClusters.length > 0 ? (
              snapshot.recovery.duplicatePhoneClusters.map((cluster) => (
                <div key={cluster.phoneSuffix} className="rounded-lg border p-3 space-y-2">
                  <p className="text-xs font-semibold font-mono">
                    Phone suffix: ...{cluster.phoneSuffix} ({cluster.users.length} profiles)
                  </p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {cluster.users.map((u) => (
                      <div key={u.id} className="rounded bg-muted/40 p-2 text-xs">
                        <p className="font-medium">{u.display_name || 'Unnamed'}</p>
                        <p className="text-muted-foreground">{u.phone_number}</p>
                        <p className="font-mono text-[10px] text-muted-foreground">{u.id}</p>
                        <Badge variant={u.auth_id ? 'default' : 'secondary'} className="mt-1 text-[10px]">
                          {u.auth_id ? 'Registered' : 'Guest'}
                        </Badge>
                      </div>
                    ))}
                  </div>
                </div>
              ))
            ) : (
              <p className="text-xs text-muted-foreground">No duplicate phone clusters detected.</p>
            )}
          </CardContent>
        </Card>

        {/* Recovery Credentials */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-primary" />
              Guest Recovery Credentials ({snapshot.recovery.credentials.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Member</TableHead>
                  <TableHead>Prefix</TableHead>
                  <TableHead>Failed Attempts</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Created</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {snapshot.recovery.credentials.map((cred) => (
                  <TableRow key={cred.id}>
                    <TableCell className="text-sm font-medium">{cred.memberName}</TableCell>
                    <TableCell className="font-mono text-xs">{cred.token_prefix}...</TableCell>
                    <TableCell>
                      <Badge variant={cred.failed_attempts > 0 ? 'destructive' : 'outline'}>
                        {cred.failed_attempts}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Badge variant={cred.revoked_at ? 'secondary' : 'default'}>
                        {cred.revoked_at ? 'Revoked' : 'Active'}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {new Date(cred.created_at).toLocaleDateString()}
                    </TableCell>
                    <TableCell className="text-right">
                      {!cred.revoked_at && canMutate && (
                        <ConfirmReasonActionButton
                          triggerLabel="Revoke Key"
                          title="Revoke guest recovery credential?"
                          description="This immediately invalidates the member's saved recovery link without signing out existing device sessions."
                          actionLabel="Revoke Credential"
                          onConfirm={async (reason) => {
                            const res = await revokeRecoveryCredentialAdminAction(
                              cred.id,
                              cred.user_id,
                              reason
                            );
                            if (res?.error) {
                              toast({ variant: 'destructive', title: 'Error', description: res.error });
                            } else {
                              toast({ title: 'Recovery credential revoked' });
                              router.refresh();
                            }
                          }}
                        />
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        {/* Active Guest Sessions */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Active Guest Device Sessions ({snapshot.recovery.activeSessions.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Member</TableHead>
                  <TableHead>Device Label</TableHead>
                  <TableHead>Source</TableHead>
                  <TableHead>Last Seen</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {snapshot.recovery.activeSessions.map((sess) => (
                  <TableRow key={sess.id}>
                    <TableCell className="text-sm font-medium">{sess.memberName}</TableCell>
                    <TableCell className="text-xs">{sess.device_label || 'Browser Session'}</TableCell>
                    <TableCell>
                      <Badge variant="outline">{sess.recovery_source || 'invite'}</Badge>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {sess.last_seen_at ? new Date(sess.last_seen_at).toLocaleString() : '—'}
                    </TableCell>
                    <TableCell className="text-right">
                      {canMutate && (
                        <ConfirmReasonActionButton
                          triggerLabel="End Session"
                          title="Terminate active guest session?"
                          description="The browser holding this guest session will lose access until recovered or re-invited."
                          actionLabel="Terminate Session"
                          onConfirm={async (reason) => {
                            const res = await revokeGuestSessionAdminAction(
                              sess.id,
                              sess.user_id,
                              reason
                            );
                            if (res?.error) {
                              toast({ variant: 'destructive', title: 'Error', description: res.error });
                            } else {
                              toast({ title: 'Guest session terminated' });
                              router.refresh();
                            }
                          }}
                        />
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (section === 'invitations') {
    const canMutate = adminRole === 'super_admin' || adminRole === 'support';
    const filteredInvites = snapshot.invitations.filter((inv) => {
      if (localFilter === 'expired' && inv.status !== 'expired') return false;
      if (localFilter === 'active' && inv.status !== 'active') return false;
      if (!normalizedQ) return true;
      return (
        inv.token.toLowerCase().includes(normalizedQ) ||
        (inv.group_name || '').toLowerCase().includes(normalizedQ) ||
        (inv.invited_phone_number || '').toLowerCase().includes(normalizedQ)
      );
    });

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-headline text-2xl font-bold">Invitations Monitor</h1>
            <p className="text-sm text-muted-foreground">
              Inspect direct and community invitations, check expiration states, and revoke problematic links.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Input
              value={localQuery}
              onChange={(e) => setLocalQuery(e.target.value)}
              placeholder="Search token, group, or phone..."
              className="w-56 h-9"
            />
            <Select value={localFilter} onValueChange={setLocalFilter}>
              <SelectTrigger className="w-40 h-9">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Invites</SelectItem>
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="expired">Expired</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <Card>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Token</TableHead>
                  <TableHead>Group</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Invitee / Uses</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredInvites.map((inv) => (
                  <TableRow key={inv.id}>
                    <TableCell className="font-mono text-xs">{inv.token}</TableCell>
                    <TableCell className="text-sm font-medium">{inv.group_name || inv.group_id}</TableCell>
                    <TableCell>
                      <Badge variant="outline">{inv.invite_type}</Badge>
                    </TableCell>
                    <TableCell className="text-xs">
                      {inv.invited_phone_number || `Uses: ${inv.used_count}`}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          inv.status === 'active'
                            ? 'default'
                            : inv.status === 'revoked'
                            ? 'destructive'
                            : 'secondary'
                        }
                      >
                        {inv.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      {inv.status === 'active' && canMutate && (
                        <ConfirmReasonActionButton
                          triggerLabel="Revoke"
                          title={`Revoke invite ${inv.token}?`}
                          description="Members will no longer be able to join using this invite token."
                          actionLabel="Revoke Invite"
                          onConfirm={async (reason) => {
                            const res = await revokePlatformInviteAction(inv.id, reason);
                            if (res?.error) {
                              toast({ variant: 'destructive', title: 'Error', description: res.error });
                            } else {
                              toast({ title: 'Invite revoked' });
                              router.refresh();
                            }
                          }}
                        />
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (section === 'disputes') {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="font-headline text-2xl font-bold">Disputes &amp; Defaults</h1>
          <p className="text-sm text-muted-foreground">
            Track escalated rotational defaults, late fees, and resolution stages across groups.
          </p>
        </div>

        <Card>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Member</TableHead>
                  <TableHead>Group</TableHead>
                  <TableHead>Amount Owed</TableHead>
                  <TableHead>Late Fee</TableHead>
                  <TableHead>Stage</TableHead>
                  <TableHead>Created</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {snapshot.disputes.map((d) => (
                  <TableRow key={d.id}>
                    <TableCell className="font-medium text-sm">{d.memberName}</TableCell>
                    <TableCell className="text-xs">{d.groupName}</TableCell>
                    <TableCell className="font-semibold">₦{d.amount_owed.toLocaleString()}</TableCell>
                    <TableCell className="text-xs">₦{d.late_fee_applied.toLocaleString()}</TableCell>
                    <TableCell>
                      <Badge variant={d.status === 'resolved' ? 'secondary' : 'destructive'}>
                        {d.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {new Date(d.created_at).toLocaleDateString()}
                    </TableCell>
                  </TableRow>
                ))}
                {snapshot.disputes.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-8 text-sm text-muted-foreground">
                      No defaults or disputes recorded.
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

  if (section === 'support') {
    const handleCreateTicket = async (e: React.FormEvent) => {
      e.preventDefault();
      setCreatingTicket(true);
      const res = await createSupportTicketAction({
        subject: ticketSubject,
        category: ticketCategory,
        priority: ticketPriority,
        description: ticketDesc,
      });
      setCreatingTicket(false);
      if (res?.error) {
        toast({ variant: 'destructive', title: 'Could not create ticket', description: res.error });
        return;
      }
      toast({ title: `Ticket ${res.ticketNumber} created` });
      setTicketSubject('');
      setTicketDesc('');
      router.refresh();
    };

    return (
      <div className="space-y-6">
        <div>
          <h1 className="font-headline text-2xl font-bold">Support Centre</h1>
          <p className="text-sm text-muted-foreground">
            Log and resolve member inquiries, recovery assistance requests, and escalated complaints.
          </p>
        </div>

        {!snapshot.supportTickets.tableReady && <MigrationNotice tableName="support_tickets" />}

        <div className="grid gap-6 lg:grid-cols-3">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Log New Support Ticket</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCreateTicket} className="space-y-3">
                <div className="space-y-1.5">
                  <Label htmlFor="ticket-subject">Subject</Label>
                  <Input
                    id="ticket-subject"
                    value={ticketSubject}
                    onChange={(e) => setTicketSubject(e.target.value)}
                    placeholder="e.g. Guest lost phone before generating recovery link"
                    required
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1.5">
                    <Label>Category</Label>
                    <Select
                      value={ticketCategory}
                      onValueChange={(v) => setTicketCategory(v as typeof ticketCategory)}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="account_recovery">Account Recovery</SelectItem>
                        <SelectItem value="contribution_dispute">Contribution Dispute</SelectItem>
                        <SelectItem value="payout_issue">Payout Issue</SelectItem>
                        <SelectItem value="invite_problem">Invite Problem</SelectItem>
                        <SelectItem value="general">General</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label>Priority</Label>
                    <Select
                      value={ticketPriority}
                      onValueChange={(v) => setTicketPriority(v as typeof ticketPriority)}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="low">Low</SelectItem>
                        <SelectItem value="medium">Medium</SelectItem>
                        <SelectItem value="high">High</SelectItem>
                        <SelectItem value="urgent">Urgent</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ticket-desc">Notes</Label>
                  <Textarea
                    id="ticket-desc"
                    rows={3}
                    value={ticketDesc}
                    onChange={(e) => setTicketDesc(e.target.value)}
                    placeholder="Details reported by member or group admin..."
                  />
                </div>
                <Button type="submit" className="w-full" disabled={creatingTicket}>
                  {creatingTicket && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Create Ticket
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle className="text-base">
                Ticket Queue ({snapshot.supportTickets.items.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Ticket</TableHead>
                    <TableHead>Priority</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Quick Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {snapshot.supportTickets.items.map((t) => (
                    <TableRow key={t.id}>
                      <TableCell>
                        <p className="font-mono text-xs text-muted-foreground">{t.ticket_number}</p>
                        <p className="text-sm font-medium">{t.subject}</p>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline">{t.priority}</Badge>
                      </TableCell>
                      <TableCell>
                        <Badge variant={t.status === 'resolved' ? 'secondary' : 'default'}>
                          {t.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        {t.status !== 'resolved' && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={async () => {
                              const res = await updateSupportTicketStatusAction(
                                t.id,
                                'resolved',
                                'Marked resolved from Control Centre'
                              );
                              if (res?.error) {
                                toast({ variant: 'destructive', title: 'Error', description: res.error });
                              } else {
                                toast({ title: `${t.ticket_number} resolved` });
                                router.refresh();
                              }
                            }}
                          >
                            Resolve
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                  {snapshot.supportTickets.items.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={4} className="text-center py-8 text-xs text-muted-foreground">
                        No support tickets recorded yet.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  if (section === 'notifications') {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="font-headline text-2xl font-bold">Notifications &amp; OTP Dispatches</h1>
          <p className="text-sm text-muted-foreground">
            Monitor verification code delivery states and member communication queues.
          </p>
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
                </TableRow>
              </TableHeader>
              <TableBody>
                {snapshot.recovery.verificationCodes.map((code) => (
                  <TableRow key={code.id}>
                    <TableCell className="font-medium text-sm">{code.memberName}</TableCell>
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
                  </TableRow>
                ))}
                {snapshot.recovery.verificationCodes.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-8 text-sm text-muted-foreground">
                      No OTP notification records found.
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

  if (section === 'config') {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="font-headline text-2xl font-bold">Platform Configuration</h1>
          <p className="text-sm text-muted-foreground">
            Manage operational thresholds stored in <code>platform_settings</code> (Super Admin only).
          </p>
        </div>

        {!snapshot.platformSettings.tableReady && <MigrationNotice tableName="platform_settings" />}

        <Card>
          <CardContent className="divide-y pt-4">
            {snapshot.platformSettings.items.map((setting) => {
              const isEditing = editingSettingKey === setting.key;
              return (
                <div key={setting.key} className="py-4 first:pt-0 last:pb-0 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-mono text-sm font-semibold">{setting.key}</p>
                      <p className="text-xs text-muted-foreground">{setting.description}</p>
                    </div>
                    {adminRole === 'super_admin' && !isEditing && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setEditingSettingKey(setting.key);
                          setEditingSettingJson(JSON.stringify(setting.value, null, 2));
                        }}
                      >
                        Edit JSON
                      </Button>
                    )}
                  </div>
                  {isEditing ? (
                    <div className="space-y-2 pt-2">
                      <Textarea
                        rows={3}
                        className="font-mono text-xs"
                        value={editingSettingJson}
                        onChange={(e) => setEditingSettingJson(e.target.value)}
                      />
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          disabled={savingSetting}
                          onClick={async () => {
                            setSavingSetting(true);
                            const res = await updatePlatformSettingAction(
                              setting.key,
                              editingSettingJson,
                              'Updated via Platform Configuration'
                            );
                            setSavingSetting(false);
                            if (res?.error) {
                              toast({ variant: 'destructive', title: 'Error', description: res.error });
                            } else {
                              toast({ title: `Updated ${setting.key}` });
                              setEditingSettingKey(null);
                              router.refresh();
                            }
                          }}
                        >
                          Save
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setEditingSettingKey(null)}
                        >
                          Cancel
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <pre className="rounded bg-muted p-2.5 text-xs font-mono overflow-x-auto">
                      {JSON.stringify(setting.value)}
                    </pre>
                  )}
                </div>
              );
            })}
            {snapshot.platformSettings.items.length === 0 && (
              <p className="text-xs text-muted-foreground py-4">
                No configuration rows found yet.
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    );
  }

  if (section === 'health') {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="font-headline text-2xl font-bold">System Health &amp; Schema Readiness</h1>
          <p className="text-sm text-muted-foreground">
            Live backend connectivity, cryptographic key status, and database table readiness.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Supabase Database</CardTitle>
            </CardHeader>
            <CardContent className="flex items-center justify-between">
              <span className="text-lg font-bold">
                {snapshot.health.dbConnected ? 'Connected' : 'Error'}
              </span>
              <Badge variant={snapshot.health.dbConnected ? 'default' : 'destructive'}>
                {snapshot.health.dbLatencyMs} ms
              </Badge>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Service Role Backend</CardTitle>
            </CardHeader>
            <CardContent className="flex items-center justify-between">
              <span className="text-sm font-medium">SUPABASE_SERVICE_ROLE_KEY</span>
              {snapshot.health.serviceRoleConfigured ? (
                <CheckCircle2 className="h-5 w-5 text-emerald-600" />
              ) : (
                <XCircle className="h-5 w-5 text-destructive" />
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Payout Encryption</CardTitle>
            </CardHeader>
            <CardContent className="flex items-center justify-between">
              <span className="text-sm font-medium">PAYOUT_ENCRYPTION_KEY</span>
              {snapshot.health.payoutEncryptionConfigured ? (
                <CheckCircle2 className="h-5 w-5 text-emerald-600" />
              ) : (
                <XCircle className="h-5 w-5 text-destructive" />
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Admin Allowlist Env</CardTitle>
            </CardHeader>
            <CardContent className="flex items-center justify-between">
              <span className="text-sm font-medium">PLATFORM_ADMIN_*</span>
              {snapshot.health.envBootstrapConfigured ? (
                <CheckCircle2 className="h-5 w-5 text-emerald-600" />
              ) : (
                <Badge variant="secondary">DB Only</Badge>
              )}
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Control Centre Schema Checklist</CardTitle>
            <CardDescription>
              SQL script: <code>supabase/migrations/20261208_platform_control_centre.sql</code>
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Table</TableHead>
                  <TableHead>Purpose</TableHead>
                  <TableHead className="text-right">Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {snapshot.tableReadiness.map((t) => (
                  <TableRow key={t.table}>
                    <TableCell className="font-mono text-xs">{t.table}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">{t.requiredFor}</TableCell>
                    <TableCell className="text-right">
                      <Badge variant={t.ready ? 'default' : 'secondary'}>
                        {t.ready ? 'Ready' : 'Migration Pending'}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (section === 'audit') {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="font-headline text-2xl font-bold">Platform &amp; Security Audit Logs</h1>
          <p className="text-sm text-muted-foreground">
            Immutable operational history of Control Centre actions and member security events.
          </p>
        </div>

        {!snapshot.auditLogs.adminAuditReady && (
          <MigrationNotice tableName="platform_admin_audit_logs" />
        )}

        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Platform Administrator Actions ({snapshot.auditLogs.adminLogs.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Admin</TableHead>
                  <TableHead>Action</TableHead>
                  <TableHead>Target</TableHead>
                  <TableHead>Reason</TableHead>
                  <TableHead>Timestamp</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {snapshot.auditLogs.adminLogs.map((log) => (
                  <TableRow key={log.id}>
                    <TableCell className="text-xs">
                      <p className="font-medium">{log.admin_email}</p>
                      <Badge variant="outline" className="text-[10px]">
                        {log.admin_role}
                      </Badge>
                    </TableCell>
                    <TableCell className="font-mono text-xs">{log.action}</TableCell>
                    <TableCell className="text-xs">
                      {log.target_type ? `${log.target_type}: ${log.target_id}` : '—'}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">{log.reason || '—'}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {new Date(log.created_at).toLocaleString()}
                    </TableCell>
                  </TableRow>
                ))}
                {snapshot.auditLogs.adminLogs.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={5} className="text-center py-6 text-xs text-muted-foreground">
                      No Control Centre administrative actions recorded yet.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Recent Member Security Events ({snapshot.auditLogs.securityLogs.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Member</TableHead>
                  <TableHead>Event</TableHead>
                  <TableHead>Timestamp</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {snapshot.auditLogs.securityLogs.map((s) => (
                  <TableRow key={s.id}>
                    <TableCell className="text-sm font-medium">{s.memberName}</TableCell>
                    <TableCell className="font-mono text-xs">{s.event_type}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {new Date(s.created_at).toLocaleString()}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Admin Access section
  const handleGrantAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setGrantingAdmin(true);
    const res = await grantPlatformAdminAction({
      email: newAdminEmail,
      role: newAdminRole,
      displayName: newAdminName,
    });
    setGrantingAdmin(false);
    if (res?.error) {
      toast({ variant: 'destructive', title: 'Could not grant access', description: res.error });
      return;
    }
    toast({ title: `Granted ${newAdminRole} to ${newAdminEmail}` });
    setNewAdminEmail('');
    setNewAdminName('');
    router.refresh();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-headline text-2xl font-bold">Platform Admin Access</h1>
        <p className="text-sm text-muted-foreground">
          Strictly separated from group ownership. Group admins and creators never receive platform administration privileges automatically.
        </p>
      </div>

      {!snapshot.adminAccess.tableReady && <MigrationNotice tableName="platform_admins" />}

      <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-primary" />
              Authorize Platform Admin
            </CardTitle>
            <CardDescription>
              Requires <code>super_admin</code> role. Target user must sign in via Supabase Auth.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleGrantAdmin} className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="admin-email">Supabase Auth Email</Label>
                <Input
                  id="admin-email"
                  type="email"
                  value={newAdminEmail}
                  onChange={(e) => setNewAdminEmail(e.target.value)}
                  placeholder="ops@sabispend.com"
                  required
                  disabled={adminRole !== 'super_admin'}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="admin-name">Display Name (Optional)</Label>
                <Input
                  id="admin-name"
                  value={newAdminName}
                  onChange={(e) => setNewAdminName(e.target.value)}
                  placeholder="Support Lead"
                  disabled={adminRole !== 'super_admin'}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Role Tier</Label>
                <Select
                  value={newAdminRole}
                  onValueChange={(v) => setNewAdminRole(v as typeof newAdminRole)}
                  disabled={adminRole !== 'super_admin'}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="super_admin">super_admin</SelectItem>
                    <SelectItem value="support">support</SelectItem>
                    <SelectItem value="finance_ops">finance_ops</SelectItem>
                    <SelectItem value="auditor">auditor</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <Button
                type="submit"
                className="w-full"
                disabled={grantingAdmin || adminRole !== 'super_admin'}
              >
                {grantingAdmin && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Grant Platform Access
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">Authorized Administrators</CardTitle>
            <CardDescription>
              Environment bootstrap entries configured: {snapshot.adminAccess.envEmailsCount} email(s),{' '}
              {snapshot.adminAccess.envAuthIdsCount} auth ID(s).
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Admin</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {snapshot.adminAccess.dbAdmins.map((adm) => (
                  <TableRow key={adm.id}>
                    <TableCell>
                      <p className="text-sm font-medium">{adm.display_name || adm.email}</p>
                      <p className="text-xs text-muted-foreground">{adm.email}</p>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline">{adm.role}</Badge>
                    </TableCell>
                    <TableCell>
                      <Badge variant={adm.is_active ? 'default' : 'secondary'}>
                        {adm.is_active ? 'Active' : 'Suspended'}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      {adminRole === 'super_admin' && (
                        <Button
                          size="sm"
                          variant={adm.is_active ? 'destructive' : 'outline'}
                          onClick={async () => {
                            const res = await togglePlatformAdminActiveAction(
                              adm.id,
                              !adm.is_active
                            );
                            if (res?.error) {
                              toast({ variant: 'destructive', title: 'Error', description: res.error });
                            } else {
                              toast({
                                title: adm.is_active ? 'Admin suspended' : 'Admin reactivated',
                              });
                              router.refresh();
                            }
                          }}
                        >
                          {adm.is_active ? 'Suspend' : 'Reactivate'}
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
                {snapshot.adminAccess.dbAdmins.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={4} className="text-center py-6 text-xs text-muted-foreground">
                      No database platform_admins entries yet (using env bootstrap allowlist).
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
