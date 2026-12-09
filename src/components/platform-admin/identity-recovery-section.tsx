'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useToast } from '@/hooks/use-toast';
import {
  resetRecoveryLockoutAdminAction,
  reviewIdentityReconciliationAction,
  revokeGuestSessionAdminAction,
  revokeRecoveryCredentialAdminAction,
} from '@/app/platform-admin/actions';
import type { PlatformControlCentreSnapshot } from '@/lib/platform-admin/data';
import type { PlatformAdminRole } from '@/lib/platform-admin/auth';
import { formatAdminDate, formatAdminDateTime } from '@/lib/platform-admin/format';
import {
  ConfirmReasonActionButton,
  MigrationNotice,
} from '@/components/platform-admin/trust-and-support-sections';
import {
  AlertTriangle,
  KeyRound,
  Search,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  Users,
} from 'lucide-react';

interface IdentityRecoverySectionProps {
  snapshot: PlatformControlCentreSnapshot;
  adminRole: PlatformAdminRole;
  initialQuery?: string;
  initialFilter?: string;
}

export function IdentityRecoverySection({
  snapshot,
  adminRole,
  initialQuery = '',
  initialFilter = 'all',
}: IdentityRecoverySectionProps) {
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

  const canSupportMutate = adminRole === 'super_admin' || adminRole === 'support';
  const canApproveMerge = adminRole === 'super_admin';
  const q = query.trim().toLowerCase();

  const stats = snapshot.recovery.stats;
  const statCards = [
    { label: 'Guest Accounts', value: stats.guestAccounts, icon: Users },
    { label: 'Registered Accounts', value: stats.registeredAccounts, icon: UserCheck },
    {
      label: 'Guests w/ Recovery Key',
      value: stats.guestsWithRecoveryCredentials,
      icon: KeyRound,
    },
    {
      label: 'Accounts Without Key',
      value: stats.accountsWithoutRecoveryCredentials,
      icon: ShieldAlert,
    },
    {
      label: 'Failed Recovery Attempts',
      value: stats.failedRecoveryAttempts,
      icon: AlertTriangle,
    },
    {
      label: 'Revoked Credentials',
      value: stats.revokedRecoveryCredentials,
      icon: ShieldCheck,
    },
    {
      label: 'Possible Duplicates',
      value: stats.possibleDuplicateAccounts,
      icon: AlertTriangle,
    },
    {
      label: 'Unresolved ID Disputes',
      value: stats.unresolvedIdentityDisputes,
      icon: ShieldAlert,
    },
  ];

  // Quick 8-Step Recovery Investigation Lookup across members
  const investigationMatches = snapshot.users
    .filter((u) => {
      if (!q) return false;
      return (
        (u.display_name || '').toLowerCase().includes(q) ||
        (u.phone_number || '').toLowerCase().includes(q) ||
        u.id.toLowerCase().includes(q)
      );
    })
    .slice(0, 10);

  const filteredCreds = snapshot.recovery.credentials.filter((cred) => {
    if (filter === 'failed' && cred.failed_attempts === 0) return false;
    if (filter === 'revoked' && !cred.revoked_at) return false;
    if (!q) return true;
    return (
      cred.memberName.toLowerCase().includes(q) ||
      cred.token_prefix.toLowerCase().includes(q) ||
      cred.user_id.toLowerCase().includes(q)
    );
  });

  const filteredSessions = snapshot.recovery.activeSessions.filter((sess) => {
    if (!q) return true;
    return (
      sess.memberName.toLowerCase().includes(q) ||
      (sess.device_label || '').toLowerCase().includes(q) ||
      sess.user_id.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-2xl font-bold flex items-center gap-2">
            <KeyRound className="h-6 w-6 text-primary" />
            Identity &amp; Recovery Management
          </h1>
          <p className="text-sm text-muted-foreground">
            Diagnose guest access issues, compare possible duplicate accounts side-by-side, and run controlled account linking approvals without blind one-click merges.
          </p>
        </div>

        <div className="relative w-72">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search member name, phone, or ID..."
            className="pl-8 h-9"
          />
        </div>
      </div>

      {/* 8 Dashboard Statistics Cards */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {statCards.map((card) => {
          const Icon = card.icon;
          return (
            <Card key={card.label}>
              <CardHeader className="flex flex-row items-center justify-between pb-1 space-y-0">
                <CardTitle className="text-xs font-medium text-muted-foreground">
                  {card.label}
                </CardTitle>
                <Icon className="h-4 w-4 text-primary" />
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-bold">{card.value.toLocaleString()}</p>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Recovery Investigation Member Search Results */}
      {q.length > 0 && (
        <Card className="border-primary/30 bg-primary/5">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">
              Recovery Investigation Matches ({investigationMatches.length})
            </CardTitle>
            <CardDescription className="text-xs">
              Open a member&apos;s Recovery Investigation view to check group memberships, recovery keys, duplicate siblings, and initiate recovery procedures.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {investigationMatches.length > 0 ? (
              investigationMatches.map((u) => (
                <div
                  key={u.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-background p-3 text-xs"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm">{u.display_name || 'Unnamed'}</span>
                      <Badge variant={u.auth_id ? 'default' : 'secondary'}>
                        {u.auth_id ? 'Registered' : 'Guest'}
                      </Badge>
                      {u.isDuplicatePhone && (
                        <Badge variant="destructive" className="text-[10px]">
                          Possible Duplicate
                        </Badge>
                      )}
                    </div>
                    <p className="text-muted-foreground mt-0.5">
                      {u.maskedPhone || 'No phone'} • {u.groupCount} group(s) •{' '}
                      {u.hasActiveRecoveryKey ? 'Recovery key active' : 'No recovery key'}
                    </p>
                  </div>
                  <Button asChild size="sm">
                    <Link href={`/platform-admin/recovery/${u.id}`}>
                      Investigate Identity
                    </Link>
                  </Button>
                </div>
              ))
            ) : (
              <p className="text-xs text-muted-foreground">No members match &ldquo;{query}&rdquo;.</p>
            )}
          </CardContent>
        </Card>
      )}

      {/* Filter Chips */}
      <div className="flex flex-wrap gap-1.5">
        {[
          { id: 'all', label: 'All Recovery' },
          { id: 'duplicates', label: `Duplicate Clusters (${snapshot.recovery.duplicatePhoneClusters.length})` },
          { id: 'cases', label: `Reconciliation Cases (${snapshot.recovery.reconciliationCases.length})` },
          { id: 'failed', label: 'Failed Attempts' },
          { id: 'revoked', label: 'Revoked Credentials' },
          { id: 'sessions', label: `Active Sessions (${snapshot.recovery.activeSessions.length})` },
        ].map((f) => (
          <Button
            key={f.id}
            type="button"
            size="sm"
            variant={filter === f.id ? 'default' : 'outline'}
            className="h-7 text-xs"
            onClick={() => setFilter(f.id)}
          >
            {f.label}
          </Button>
        ))}
      </div>

      {/* Duplicate Account Management */}
      {(filter === 'all' || filter === 'duplicates') && (
        <Card className="border-amber-500/40">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-600" />
              Possible Duplicate Identity ({snapshot.recovery.duplicatePhoneClusters.length})
            </CardTitle>
            <CardDescription>
              Compare records, investigate ownership, start controlled account linking, or escalate for manual review. Blind one-click merges are intentionally disabled.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {snapshot.recovery.duplicatePhoneClusters.length > 0 ? (
              snapshot.recovery.duplicatePhoneClusters.map((cluster) => {
                const primaryId = cluster.users[0]?.id;
                return (
                  <div key={cluster.phoneSuffix} className="rounded-lg border p-3.5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-semibold font-mono">
                        Warning: Possible Duplicate Identity • Phone suffix ...{cluster.phoneSuffix} ({cluster.users.length} records)
                      </p>
                      {primaryId && (
                        <Button asChild size="sm" variant="default" className="h-7 text-xs">
                          <Link href={`/platform-admin/recovery/${primaryId}`}>
                            Compare Records &amp; Reconcile
                          </Link>
                        </Button>
                      )}
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      {cluster.users.map((u) => (
                        <div
                          key={u.id}
                          className="rounded bg-muted/40 p-2.5 text-xs flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p className="font-medium truncate">{u.display_name || 'Unnamed'}</p>
                            <p className="font-mono text-[10px] text-muted-foreground truncate">
                              {u.id}
                            </p>
                            <Badge variant={u.auth_id ? 'default' : 'secondary'} className="mt-1 text-[10px]">
                              {u.auth_id ? 'Registered' : 'Guest'}
                            </Badge>
                          </div>
                          <Button asChild size="sm" variant="outline" className="h-7 text-xs">
                            <Link href={`/platform-admin/recovery/${u.id}`}>Investigate</Link>
                          </Button>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })
            ) : (
              <p className="text-xs text-muted-foreground">No duplicate phone clusters detected.</p>
            )}
          </CardContent>
        </Card>
      )}

      {/* Identity Reconciliation & Controlled Linking Queue */}
      {(filter === 'all' || filter === 'cases') && (
        <>
          {!snapshot.recovery.reconciliationTableReady && (
            <MigrationNotice tableName="identity_reconciliation_cases" />
          )}
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-primary" />
                Controlled Identity Reconciliation Cases ({snapshot.recovery.reconciliationCases.length})
              </CardTitle>
              <CardDescription>
                Permanent audit trail for recovery assistance, duplicate investigations, and Super Admin-approved controlled account linking.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Case</TableHead>
                    <TableHead>Primary Member</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Requested By</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {snapshot.recovery.reconciliationCases.map((c) => (
                    <TableRow key={c.id}>
                      <TableCell>
                        <p className="font-mono text-xs font-semibold">{c.caseNumber}</p>
                        <p className="text-xs text-muted-foreground line-clamp-1">{c.reason}</p>
                      </TableCell>
                      <TableCell>
                        <Link
                          href={`/platform-admin/recovery/${c.primaryUserId}`}
                          className="text-sm font-medium text-primary hover:underline"
                        >
                          {c.primaryMemberName}
                        </Link>
                        {c.secondaryUserIds.length > 0 && (
                          <p className="text-[10px] text-muted-foreground">
                            +{c.secondaryUserIds.length} sibling record(s)
                          </p>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className="text-[10px]">
                          {c.caseType}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            c.status === 'approved' || c.status === 'resolved'
                              ? 'default'
                              : c.status === 'rejected'
                              ? 'destructive'
                              : 'secondary'
                          }
                          className="text-[10px]"
                        >
                          {c.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {c.requestedByEmail}
                      </TableCell>
                      <TableCell className="text-right space-x-1.5">
                        <Button asChild size="sm" variant="outline">
                          <Link href={`/platform-admin/recovery/${c.primaryUserId}`}>Compare</Link>
                        </Button>
                        {c.status === 'pending_approval' && canApproveMerge && (
                          <ConfirmReasonActionButton
                            triggerLabel="Approve Link"
                            variant="outline"
                            title={`Approve controlled reconciliation ${c.caseNumber}?`}
                            description="Confirms ownership verification, obligation reconciliation, and payout audit before linking."
                            actionLabel="Approve Reconciliation"
                            onConfirm={async (notes) => {
                              const res = await reviewIdentityReconciliationAction({
                                caseId: c.id,
                                decision: 'approved',
                                approvalNotes: notes,
                                primaryUserId: c.primaryUserId,
                              });
                              if (res?.error) {
                                toast({ variant: 'destructive', title: 'Error', description: res.error });
                              } else {
                                toast({ title: `${c.caseNumber} approved` });
                                router.refresh();
                              }
                            }}
                          />
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                  {snapshot.recovery.reconciliationCases.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={6} className="text-center py-6 text-xs text-muted-foreground">
                        No reconciliation cases logged yet.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </>
      )}

      {/* Recovery Credentials */}
      {filter !== 'duplicates' && filter !== 'sessions' && filter !== 'cases' && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Guest Recovery Credentials ({filteredCreds.length})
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
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredCreds.map((cred) => (
                  <TableRow key={cred.id}>
                    <TableCell>
                      <Link
                        href={`/platform-admin/recovery/${cred.user_id}`}
                        className="text-sm font-medium hover:underline"
                      >
                        {cred.memberName}
                      </Link>
                    </TableCell>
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
                      {formatAdminDate(cred.created_at)}
                    </TableCell>
                    <TableCell className="text-right space-x-1.5">
                      {!cred.revoked_at && cred.failed_attempts > 0 && canSupportMutate && (
                        <ConfirmReasonActionButton
                          triggerLabel="Clear Lockout"
                          variant="outline"
                          title="Reset recovery rate-limit attempts?"
                          description="Resets failed_attempts to 0 so the verified member can retry their saved recovery link."
                          actionLabel="Clear Lockout"
                          onConfirm={async (reason) => {
                            const res = await resetRecoveryLockoutAdminAction(
                              cred.id,
                              cred.user_id,
                              reason
                            );
                            if (res?.error) {
                              toast({ variant: 'destructive', title: 'Error', description: res.error });
                            } else {
                              toast({ title: 'Recovery lockout cleared' });
                              router.refresh();
                            }
                          }}
                        />
                      )}
                      {!cred.revoked_at && canSupportMutate && (
                        <ConfirmReasonActionButton
                          triggerLabel="Revoke Key"
                          title="Revoke guest recovery credential?"
                          description="Immediately invalidates the saved recovery link without signing out existing device sessions."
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
      )}

      {/* Active Guest Sessions */}
      {filter !== 'duplicates' && filter !== 'failed' && filter !== 'revoked' && filter !== 'cases' && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Active Guest Device Sessions ({filteredSessions.length})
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
                {filteredSessions.map((sess) => (
                  <TableRow key={sess.id}>
                    <TableCell>
                      <Link
                        href={`/platform-admin/recovery/${sess.user_id}`}
                        className="text-sm font-medium hover:underline"
                      >
                        {sess.memberName}
                      </Link>
                    </TableCell>
                    <TableCell className="text-xs">{sess.device_label || 'Browser Session'}</TableCell>
                    <TableCell>
                      <Badge variant="outline">{sess.recovery_source || 'invite'}</Badge>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {formatAdminDateTime(sess.last_seen_at)}
                    </TableCell>
                    <TableCell className="text-right">
                      {canSupportMutate && (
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
      )}
    </div>
  );
}
