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
  cleanupExpiredInvitesAdminAction,
  revokePlatformInviteAction,
} from '@/app/platform-admin/actions';
import type { PlatformControlCentreSnapshot } from '@/lib/platform-admin/data';
import type { PlatformAdminRole } from '@/lib/platform-admin/auth';
import { formatAdminDate } from '@/lib/platform-admin/format';
import { ConfirmReasonActionButton } from '@/components/platform-admin/trust-and-support-sections';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  KeyRound,
  Link2,
  Mail,
  Search,
  ShieldAlert,
  UserPlus,
  XCircle,
} from 'lucide-react';

interface InvitationsSectionProps {
  snapshot: PlatformControlCentreSnapshot;
  adminRole: PlatformAdminRole;
  initialQuery?: string;
  initialFilter?: string;
}

const STATUS_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'pending', label: 'Pending' },
  { id: 'accepted', label: 'Accepted' },
  { id: 'expired', label: 'Expired' },
  { id: 'revoked', label: 'Revoked' },
  { id: 'declined', label: 'Declined' },
  { id: 'failed', label: 'Failed Attempts' },
] as const;

const TYPE_FILTERS = [
  { id: 'all', label: 'All Mechanisms' },
  { id: 'direct', label: 'Direct Invitations' },
  { id: 'group', label: 'Reusable Group Invitations' },
] as const;

function getStatusBadgeVariant(
  effectiveStatus: string
): 'default' | 'secondary' | 'destructive' | 'outline' {
  if (effectiveStatus === 'pending') return 'default';
  if (effectiveStatus === 'revoked' || effectiveStatus === 'declined') return 'destructive';
  return 'secondary';
}

export function InvitationsSection({
  snapshot,
  adminRole,
  initialQuery = '',
  initialFilter = 'all',
}: InvitationsSectionProps) {
  const router = useRouter();
  const { toast } = useToast();

  const [query, setQuery] = React.useState(initialQuery);
  const [statusFilter, setStatusFilter] = React.useState(initialFilter);
  const [typeFilter, setTypeFilter] = React.useState<'all' | 'direct' | 'group'>('all');

  React.useEffect(() => {
    setQuery(initialQuery);
  }, [initialQuery]);

  React.useEffect(() => {
    setStatusFilter(initialFilter === 'active' ? 'pending' : initialFilter);
  }, [initialFilter]);

  const canSupportMutate = adminRole === 'super_admin' || adminRole === 'support';
  const { stats, items } = snapshot.invitesOps;

  const q = query.trim().toLowerCase();
  const filteredInvites = items.filter((inv) => {
    if (statusFilter === 'failed') {
      if (!inv.hasFailedSignal) return false;
    } else if (statusFilter !== 'all' && inv.effectiveStatus !== statusFilter) {
      return false;
    }

    if (typeFilter !== 'all' && inv.inviteType !== typeFilter) {
      return false;
    }

    if (!q) return true;
    return (
      inv.token.toLowerCase().includes(q) ||
      inv.groupName.toLowerCase().includes(q) ||
      inv.inviterName.toLowerCase().includes(q) ||
      (inv.recipientName || '').toLowerCase().includes(q) ||
      (inv.maskedPhone || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-2xl font-bold">Invitation Management</h1>
          <p className="text-sm text-muted-foreground">
            Inspect invitations, resolve failed acceptances, extend expiries, revoke or replace links without direct database edits.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canSupportMutate && (
            <ConfirmReasonActionButton
              triggerLabel="Cleanup Stale Expired"
              variant="outline"
              title="Mark past-due active invites as expired?"
              description="Finds all active invitations whose expires_at timestamp is in the past and marks them expired."
              actionLabel="Mark Expired"
              onConfirm={async (reason) => {
                const res = await cleanupExpiredInvitesAdminAction(reason);
                if (res?.error) {
                  toast({ variant: 'destructive', title: 'Error', description: res.error });
                } else {
                  toast({ title: `Updated ${res.count || 0} stale invite(s) to expired` });
                  router.refresh();
                }
              }}
            />
          )}
        </div>
      </div>

      {/* 6 Required Dashboard Metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <button
          type="button"
          onClick={() => setStatusFilter('all')}
          className="text-left"
        >
          <Card className={statusFilter === 'all' ? 'border-primary' : undefined}>
            <CardContent className="p-4">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Total Invitations</span>
                <Mail className="h-3.5 w-3.5" />
              </div>
              <p className="mt-1 text-2xl font-bold">{stats.total}</p>
            </CardContent>
          </Card>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('pending')}
          className="text-left"
        >
          <Card className={statusFilter === 'pending' ? 'border-primary' : undefined}>
            <CardContent className="p-4">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Pending</span>
                <Clock className="h-3.5 w-3.5 text-blue-500" />
              </div>
              <p className="mt-1 text-2xl font-bold">{stats.pending}</p>
            </CardContent>
          </Card>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('accepted')}
          className="text-left"
        >
          <Card className={statusFilter === 'accepted' ? 'border-primary' : undefined}>
            <CardContent className="p-4">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Accepted</span>
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
              </div>
              <p className="mt-1 text-2xl font-bold">{stats.accepted}</p>
            </CardContent>
          </Card>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('expired')}
          className="text-left"
        >
          <Card className={statusFilter === 'expired' ? 'border-primary' : undefined}>
            <CardContent className="p-4">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Expired</span>
                <Clock className="h-3.5 w-3.5 text-amber-500" />
              </div>
              <p className="mt-1 text-2xl font-bold">{stats.expired}</p>
            </CardContent>
          </Card>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('revoked')}
          className="text-left"
        >
          <Card className={statusFilter === 'revoked' ? 'border-primary' : undefined}>
            <CardContent className="p-4">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Revoked</span>
                <XCircle className="h-3.5 w-3.5 text-destructive" />
              </div>
              <p className="mt-1 text-2xl font-bold">{stats.revoked}</p>
            </CardContent>
          </Card>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('failed')}
          className="text-left"
        >
          <Card className={statusFilter === 'failed' ? 'border-primary' : undefined}>
            <CardContent className="p-4">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Failed Attempts</span>
                <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
              </div>
              <p className="mt-1 text-2xl font-bold">{stats.failedAttempts}</p>
              <p className="text-[10px] text-muted-foreground truncate">
                {stats.failedBreakdown.declinedInvites} declined •{' '}
                {stats.failedBreakdown.staleOrUnusedExpired} expired unused •{' '}
                {stats.failedBreakdown.supportTickets} tickets
              </p>
            </CardContent>
          </Card>
        </button>
      </div>

      {/* Explicit Architectural & Security Distinction Card */}
      <Card className="border-slate-200 dark:border-slate-800">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-semibold flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-primary" />
            Security Boundary: Three Distinct Access Mechanisms
          </CardTitle>
          <CardDescription className="text-xs">
            Direct invitations, reusable group invitations, and guest recovery credentials serve different security boundaries and must never be used interchangeably.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div className="rounded-lg border p-3 space-y-1 bg-muted/30">
            <div className="flex items-center gap-1.5 font-semibold">
              <UserPlus className="h-3.5 w-3.5 text-primary" />
              1. Direct Invitations
            </div>
            <p className="text-muted-foreground">
              Single-use token (<code className="font-mono">max_uses = 1</code>) bound to one{' '}
              <code className="font-mono">target_user_id</code> and phone number. Grants new membership in one specific group; cannot recover lost devices.
            </p>
          </div>
          <div className="rounded-lg border p-3 space-y-1 bg-muted/30">
            <div className="flex items-center gap-1.5 font-semibold">
              <Link2 className="h-3.5 w-3.5 text-blue-600" />
              2. Reusable Group Invitations
            </div>
            <p className="text-muted-foreground">
              Multi-use community link (<code className="font-mono">invite_type = &apos;group&apos;</code>) for onboarding new group participants via <code className="font-mono">/i/[token]</code>. Never issue for guest device recovery.
            </p>
          </div>
          <div className="rounded-lg border p-3 space-y-1 bg-muted/30">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 font-semibold">
                <KeyRound className="h-3.5 w-3.5 text-amber-600" />
                3. Guest Recovery Credentials
              </span>
              <Link
                href="/platform-admin?section=recovery"
                className="text-[11px] font-medium text-primary hover:underline"
              >
                Open Recovery
              </Link>
            </div>
            <p className="text-muted-foreground">
              Per-member HMAC-hashed session key redeemed at <code className="font-mono">/recover/[token]</code>. Restores an existing Guest profile across devices without modifying group memberships.
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Search & Filters */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[260px] max-w-md">
            <Search className="h-4 w-4 text-muted-foreground absolute left-2.5 top-2.5" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search token, group, inviter, recipient, or masked phone..."
              className="pl-8 h-9"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {TYPE_FILTERS.map((tf) => (
              <Button
                key={tf.id}
                type="button"
                size="sm"
                variant={typeFilter === tf.id ? 'secondary' : 'outline'}
                className="h-8 text-xs"
                onClick={() => setTypeFilter(tf.id)}
              >
                {tf.label}
              </Button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {STATUS_FILTERS.map((sf) => (
            <Button
              key={sf.id}
              type="button"
              size="sm"
              variant={statusFilter === sf.id ? 'default' : 'outline'}
              className="h-7 text-xs"
              onClick={() => setStatusFilter(sf.id)}
            >
              {sf.label}
            </Button>
          ))}
        </div>
      </div>

      {/* Invitations Directory Table */}
      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Token &amp; Mechanism</TableHead>
                <TableHead>Group</TableHead>
                <TableHead>Inviter</TableHead>
                <TableHead>Recipient / Phone</TableHead>
                <TableHead>Status &amp; Expiry</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredInvites.map((inv) => (
                <TableRow key={inv.id}>
                  <TableCell>
                    <div className="space-y-1">
                      <Link
                        href={`/platform-admin/invitations/${inv.id}`}
                        className="font-mono text-xs font-semibold hover:underline block"
                      >
                        {inv.token}
                      </Link>
                      <Badge variant="outline" className="text-[10px]">
                        {inv.inviteType === 'group'
                          ? 'Reusable Group Invite'
                          : 'Direct Invite'}
                      </Badge>
                    </div>
                  </TableCell>

                  <TableCell>
                    <Link
                      href={`/platform-admin/groups/${inv.groupId}`}
                      className="text-sm font-medium hover:underline"
                    >
                      {inv.groupName}
                    </Link>
                    <p className="text-[11px] text-muted-foreground capitalize">
                      Role: {inv.role}
                    </p>
                  </TableCell>

                  <TableCell>
                    {inv.inviterId ? (
                      <Link
                        href={`/platform-admin/users/${inv.inviterId}`}
                        className="text-xs font-medium hover:underline"
                      >
                        {inv.inviterName}
                      </Link>
                    ) : (
                      <span className="text-xs">{inv.inviterName}</span>
                    )}
                  </TableCell>

                  <TableCell className="text-xs">
                    {inv.targetUserId ? (
                      <div className="space-y-0.5">
                        <Link
                          href={`/platform-admin/users/${inv.targetUserId}`}
                          className="font-medium hover:underline block"
                        >
                          {inv.recipientName || 'Target Member'}
                        </Link>
                        {inv.maskedPhone && (
                          <span className="text-muted-foreground font-mono">
                            {inv.maskedPhone}
                          </span>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-0.5">
                        {inv.maskedPhone ? (
                          <span className="font-mono">{inv.maskedPhone}</span>
                        ) : (
                          <span className="text-muted-foreground">Open group link</span>
                        )}
                        <p className="text-[11px] text-muted-foreground">
                          Uses: {inv.usedCount}
                          {inv.maxUses !== null ? ` / ${inv.maxUses}` : ' (unlimited)'}
                        </p>
                      </div>
                    )}
                  </TableCell>

                  <TableCell>
                    <div className="space-y-1">
                      <Badge
                        variant={getStatusBadgeVariant(inv.effectiveStatus)}
                        className="capitalize"
                      >
                        {inv.effectiveStatus}
                      </Badge>
                      {inv.failedSignalLabel && (
                        <p className="text-[11px] text-amber-600 dark:text-amber-400">
                          {inv.failedSignalLabel}
                        </p>
                      )}
                      {inv.expiresAt && (
                        <p className="text-[10px] text-muted-foreground">
                          Exp: {formatAdminDate(inv.expiresAt)}
                        </p>
                      )}
                    </div>
                  </TableCell>

                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-1.5">
                      <Button asChild size="sm" variant="outline" className="h-7 text-xs">
                        <Link href={`/platform-admin/invitations/${inv.id}`}>
                          <Eye className="mr-1 h-3 w-3" />
                          Inspect
                        </Link>
                      </Button>
                      {inv.effectiveStatus === 'pending' && canSupportMutate && (
                        <ConfirmReasonActionButton
                          triggerLabel="Revoke"
                          title={`Revoke invite ${inv.token}?`}
                          description="Members will no longer be able to join using this invite token."
                          actionLabel="Revoke Invite"
                          onConfirm={async (reason) => {
                            const res = await revokePlatformInviteAction(inv.id, reason);
                            if (res?.error) {
                              toast({
                                variant: 'destructive',
                                title: 'Error',
                                description: res.error,
                              });
                            } else {
                              toast({ title: 'Invite revoked' });
                              router.refresh();
                            }
                          }}
                        />
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
              {filteredInvites.length === 0 && (
                <TableRow>
                  <TableCell
                    colSpan={6}
                    className="text-center py-8 text-sm text-muted-foreground"
                  >
                    No invitations match your current search or filters.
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
