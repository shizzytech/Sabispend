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
import { useToast } from '@/hooks/use-toast';
import type {
  ControlCentreSection,
  PlatformControlCentreSnapshot,
} from '@/lib/platform-admin/data';
import type { PlatformAdminRole } from '@/lib/platform-admin/auth';
import { formatAdminDateTime } from '@/lib/platform-admin/format';
import { FinancialOperationsSection } from '@/components/platform-admin/financial-operations-section';
import {
  MigrationNotice,
  TrustAndSupportSections,
} from '@/components/platform-admin/trust-and-support-sections';
import { PlatformConfigSection } from '@/components/platform-admin/platform-config-section';
import { SystemHealthSection } from '@/components/platform-admin/system-health-section';
import { AdminAccessSection } from '@/components/platform-admin/admin-access-section';
import {
  CheckCircle2,
  Loader2,
  ShieldCheck,
  XCircle,
} from 'lucide-react';

interface OperationalSectionsProps {
  section: Exclude<ControlCentreSection, 'overview'>;
  snapshot: PlatformControlCentreSnapshot;
  adminRole: PlatformAdminRole;
  currentAdminEmail?: string;
  initialQuery?: string;
  initialFilter?: string;
}

export function OperationalSections({
  section,
  snapshot,
  adminRole,
  currentAdminEmail = '',
  initialQuery = '',
  initialFilter = 'all',
}: OperationalSectionsProps) {
  const router = useRouter();
  const { toast } = useToast();
  const [localFilter, setLocalFilter] = React.useState(initialFilter);
  const [localQuery, setLocalQuery] = React.useState(initialQuery);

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
      if (localFilter === 'active' && g.groupStatus !== 'active') return false;
      if (localFilter === 'archived' && g.groupStatus !== 'archived') return false;
      if (localFilter === 'disputes' && g.openDisputesCount === 0) return false;
      if (localFilter === 'overdue' && g.overdueContributionsCount === 0) return false;
      if (localFilter === 'pending_payouts' && g.pendingPayoutsCount === 0) return false;
      if (localFilter === 'inactive_admins' && !g.hasInactiveAdmin) return false;
      if (localFilter === 'fraud' && !g.suspectedFraud) return false;
      if (
        (localFilter === 'rotational' ||
          localFilter === 'accumulated_savings' ||
          localFilter === 'shared_expense') &&
        g.group_kind !== localFilter
      ) {
        return false;
      }
      if (!normalizedQ) return true;
      return (
        g.id.toLowerCase().includes(normalizedQ) ||
        g.name.toLowerCase().includes(normalizedQ) ||
        g.ownerName.toLowerCase().includes(normalizedQ)
      );
    });

    const groupFilterChips: Array<{ id: string; label: string }> = [
      { id: 'all', label: 'All groups' },
      { id: 'active', label: 'Active groups' },
      { id: 'archived', label: 'Archived groups' },
      { id: 'disputes', label: 'Groups with disputes' },
      { id: 'overdue', label: 'Overdue contributions' },
      { id: 'pending_payouts', label: 'Pending payouts' },
      { id: 'inactive_admins', label: 'Inactive administrators' },
      { id: 'fraud', label: 'Suspected fraudulent activity' },
    ];

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-headline text-2xl font-bold">Group Directory</h1>
            <p className="text-sm text-muted-foreground">
              Platform-wide oversight across all groups without needing to join. Inspect cycles, disputes, payouts, and governance controls.
            </p>
          </div>
          <Input
            value={localQuery}
            onChange={(e) => setLocalQuery(e.target.value)}
            placeholder="Filter group name, creator, or ID..."
            className="w-64 h-9"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {groupFilterChips.map((chip) => (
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
                  <TableHead>Group</TableHead>
                  <TableHead>Creator</TableHead>
                  <TableHead>Members</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Active Cycles</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Outstanding Issues</TableHead>
                  <TableHead>Created</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredGroups.map((g) => (
                  <TableRow key={g.id}>
                    <TableCell>
                      <Link
                        href={`/platform-admin/groups/${g.id}`}
                        className="font-medium text-sm hover:underline"
                      >
                        {g.name}
                      </Link>
                      <p className="text-[11px] font-mono text-muted-foreground">
                        {g.id.slice(0, 8)}...
                      </p>
                    </TableCell>
                    <TableCell className="text-xs">
                      <Link
                        href={`/platform-admin/users/${g.owner_id}`}
                        className="hover:underline font-medium"
                      >
                        {g.ownerName}
                      </Link>{' '}
                      {g.ownerIsGuest && (
                        <Badge variant="secondary" className="text-[10px]">
                          Guest
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-sm font-medium">{g.memberCount}</TableCell>
                    <TableCell>
                      <Badge variant="outline" className="text-[11px]">
                        {g.group_kind}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs font-medium">
                      {g.activeCyclesCount > 0
                        ? `${g.activeCyclesCount} active`
                        : g.cycleStatus || g.savingsStatus || '0'}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          g.groupStatus === 'suspended'
                            ? 'destructive'
                            : g.groupStatus === 'archived'
                            ? 'secondary'
                            : g.groupStatus === 'restricted'
                            ? 'outline'
                            : 'secondary'
                        }
                        className={
                          g.groupStatus === 'active'
                            ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                            : g.groupStatus === 'restricted'
                            ? 'border-amber-500/50 text-amber-700'
                            : ''
                        }
                      >
                        {g.groupStatus}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        {g.openDisputesCount > 0 && (
                          <Badge variant="destructive" className="text-[10px]">
                            {g.openDisputesCount} dispute(s)
                          </Badge>
                        )}
                        {g.overdueContributionsCount > 0 && (
                          <Badge variant="outline" className="text-[10px] border-amber-500/50 text-amber-700">
                            {g.overdueContributionsCount} overdue
                          </Badge>
                        )}
                        {g.pendingPayoutsCount > 0 && (
                          <Badge variant="secondary" className="text-[10px]">
                            {g.pendingPayoutsCount} payout(s)
                          </Badge>
                        )}
                        {g.suspectedFraud && (
                          <Badge variant="destructive" className="text-[10px]">
                            Flagged
                          </Badge>
                        )}
                        {g.openDisputesCount === 0 &&
                          g.overdueContributionsCount === 0 &&
                          g.pendingPayoutsCount === 0 &&
                          !g.suspectedFraud && (
                            <span className="text-xs text-muted-foreground">Clear</span>
                          )}
                      </div>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {new Date(g.created_at).toLocaleDateString('en-GB', {
                        day: 'numeric',
                        month: 'short',
                      })}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button asChild size="sm" variant="outline">
                        <Link href={`/platform-admin/groups/${g.id}`}>View</Link>
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
                {filteredGroups.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={9} className="text-center py-8 text-sm text-muted-foreground">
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
    return (
      <FinancialOperationsSection
        contributionsMonitor={snapshot.contributionsAndPayouts.contributionsMonitor}
        payoutMonitor={snapshot.contributionsAndPayouts.payoutMonitor}
        adjustmentsTableReady={snapshot.contributionsAndPayouts.adjustmentsTableReady}
        adjustments={snapshot.contributionsAndPayouts.adjustments}
        adminRole={adminRole}
        initialQuery={initialQuery}
        initialFilter={initialFilter}
      />
    );
  }

  if (
    section === 'recovery' ||
    section === 'invitations' ||
    section === 'disputes' ||
    section === 'support' ||
    section === 'notifications'
  ) {
    return (
      <TrustAndSupportSections
        section={section}
        snapshot={snapshot}
        adminRole={adminRole}
        initialQuery={initialQuery}
        initialFilter={initialFilter}
      />
    );
  }

  if (section === 'config') {
    return <PlatformConfigSection snapshot={snapshot} adminRole={adminRole} />;
  }

  if (section === 'health') {
    return <SystemHealthSection snapshot={snapshot} adminRole={adminRole} />;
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
                      {formatAdminDateTime(log.created_at)}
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
                      {formatAdminDateTime(s.created_at)}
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

  return (
    <AdminAccessSection
      snapshot={snapshot}
      adminRole={adminRole}
      currentAdminEmail={currentAdminEmail}
    />
  );
}
