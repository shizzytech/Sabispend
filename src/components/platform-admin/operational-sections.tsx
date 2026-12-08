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
import {
  grantPlatformAdminAction,
  togglePlatformAdminActiveAction,
  updatePlatformSettingAction,
} from '@/app/platform-admin/actions';
import type {
  ControlCentreSection,
  PlatformControlCentreSnapshot,
} from '@/lib/platform-admin/data';
import type { PlatformAdminRole } from '@/lib/platform-admin/auth';
import { FinancialOperationsSection } from '@/components/platform-admin/financial-operations-section';
import {
  MigrationNotice,
  TrustAndSupportSections,
} from '@/components/platform-admin/trust-and-support-sections';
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
  initialQuery?: string;
  initialFilter?: string;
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
