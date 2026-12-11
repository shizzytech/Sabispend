'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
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
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import {
  endAssistedReproductionSessionAction,
  startAssistedReproductionSessionAction,
} from '@/app/platform-admin/actions';
import type { UserExperienceDiagnostics } from '@/lib/platform-admin/assisted-support';
import type { PlatformAdminRole } from '@/lib/platform-admin/auth';
import { formatAdminDate, formatAdminDateTime } from '@/lib/platform-admin/format';
import { MigrationNotice } from '@/components/platform-admin/trust-and-support-sections';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Ban,
  Bug,
  CheckCircle2,
  Clock,
  Eye,
  KeyRound,
  Layers,
  Loader2,
  Lock,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';

interface UserExperienceViewProps {
  diagnostics: UserExperienceDiagnostics;
  adminRole: PlatformAdminRole;
}

function formatNaira(amount: number) {
  return `₦${Math.round(amount).toLocaleString()}`;
}

export function UserExperienceView({
  diagnostics,
  adminRole,
}: UserExperienceViewProps) {
  const router = useRouter();
  const { toast } = useToast();

  const canStartReproduction =
    adminRole === 'super_admin' || adminRole === 'platform_admin';

  const [durationMinutes, setDurationMinutes] = React.useState('10');
  const [reason, setReason] = React.useState('');
  const [confirmed, setConfirmed] = React.useState(false);
  const [starting, setStarting] = React.useState(false);
  const [ending, setEnding] = React.useState(false);

  const activeSession = diagnostics.activeReproductionSession;

  async function handleStartSession(e: React.FormEvent) {
    e.preventDefault();
    setStarting(true);
    try {
      const res = await startAssistedReproductionSessionAction({
        targetUserId: diagnostics.identity.userId,
        durationMinutes: Number(durationMinutes) || 10,
        reason,
        confirmationChecked: confirmed,
      });
      if ('error' in res && res.error) {
        toast({
          variant: 'destructive',
          title: 'Could not start reproduction mode',
          description: res.error,
        });
        return;
      }
      toast({
        title: 'Time-boxed read-only reproduction active',
        description: `Scoped for ${durationMinutes} minutes and audit-logged.`,
      });
      setReason('');
      setConfirmed(false);
      router.refresh();
    } finally {
      setStarting(false);
    }
  }

  async function handleEndSession() {
    if (!activeSession) return;
    setEnding(true);
    try {
      const res = await endAssistedReproductionSessionAction({
        sessionId: activeSession.id,
        targetUserId: diagnostics.identity.userId,
      });
      if ('error' in res && res.error) {
        toast({ variant: 'destructive', title: 'Error', description: res.error });
        return;
      }
      toast({ title: 'Assisted reproduction session ended' });
      router.refresh();
    } finally {
      setEnding(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Visible Active Reproduction Indicator Banner */}
      {activeSession && (
        <Card className="border-amber-500 bg-amber-500/10">
          <CardContent className="p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="destructive" className="uppercase tracking-wide">
                  <Eye className="mr-1 h-3 w-3" />
                  Assisted Support Reproduction Active
                </Badge>
                <span className="text-sm font-semibold">
                  Inspecting experience for {diagnostics.identity.displayName}
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                Expires {formatAdminDateTime(activeSession.expiresAt)} • Reason:{' '}
                <span className="text-foreground font-medium">{activeSession.reason}</span>
              </p>
              <p className="text-[11px] font-medium text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                <Lock className="h-3.5 w-3.5" />
                Restricted Sandbox: Bank credentials, recovery secrets, payment submissions, and financial record edits are blocked.
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="destructive"
              disabled={ending}
              onClick={handleEndSession}
            >
              {ending && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
              End Reproduction Session
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <Link
            href={`/platform-admin/users/${diagnostics.identity.userId}`}
            className="inline-flex items-center text-xs text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="mr-1 h-3.5 w-3.5" />
            Back to {diagnostics.identity.displayName} Profile
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-headline text-2xl font-bold">
              Assisted Support Mode: {diagnostics.identity.displayName}
            </h1>
            <Badge variant="outline">
              {activeSession ? 'Read-Only + Reproduction Sandbox' : 'Read-Only Diagnostics (Default)'}
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            Investigate account visibility, group memberships, session state, permissions, and application events without taking ownership of the member&apos;s account.
          </p>
        </div>

        <Button asChild variant="outline" size="sm">
          <Link href={`/platform-admin/recovery/${diagnostics.identity.userId}`}>
            <KeyRound className="mr-1.5 h-3.5 w-3.5" />
            Account Recovery Investigation
          </Link>
        </Button>
      </div>

      {!diagnostics.sessionsTableReady && (
        <MigrationNotice tableName="assisted_support_sessions (20261209_assisted_support_sessions.sql)" />
      )}

      {/* Root-Cause Diagnostic Findings */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-primary" />
            Diagnostic Findings Summary
          </CardTitle>
          <CardDescription className="text-xs">
            Automated checks across membership, identity duplicates, guest sessions, permissions, group status, and errors.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          {diagnostics.diagnosticFindings.map((f) => (
            <div
              key={f.id}
              className={`rounded-lg border p-3 space-y-1 ${
                f.severity === 'issue'
                  ? 'border-destructive/50 bg-destructive/5'
                  : f.severity === 'warning'
                    ? 'border-amber-500/50 bg-amber-50/40 dark:bg-amber-950/15'
                    : 'bg-muted/30'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold flex items-center gap-1.5">
                  {f.severity === 'ok' ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                  ) : f.severity === 'warning' ? (
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                  ) : (
                    <ShieldAlert className="h-3.5 w-3.5 text-destructive shrink-0" />
                  )}
                  {f.label}
                </span>
                <Badge
                  variant={
                    f.severity === 'issue'
                      ? 'destructive'
                      : f.severity === 'warning'
                        ? 'outline'
                        : 'secondary'
                  }
                  className="text-[10px] capitalize"
                >
                  {f.severity}
                </Badge>
              </div>
              <p className="text-muted-foreground">{f.detail}</p>
            </div>
          ))}
        </CardContent>
      </Card>

      {/* Core 6 Lenses Grid: Identity, Permissions, Sessions */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* 1. Account Identity */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-1.5">
              <UserCheck className="h-4 w-4 text-primary" />
              1. Account Identity
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Account Type:</span>
              <Badge variant={diagnostics.identity.accountType === 'Registered' ? 'default' : 'secondary'}>
                {diagnostics.identity.accountType}
              </Badge>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Masked Phone:</span>
              <span className="font-mono">{diagnostics.identity.maskedPhone || 'None'}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Phone Verified:</span>
              <span>{diagnostics.identity.phoneVerified ? 'Verified' : 'Unverified'}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Email:</span>
              <span className="truncate max-w-[160px]">{diagnostics.identity.email || 'Guest (None)'}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Created:</span>
              <span>{formatAdminDate(diagnostics.identity.createdAt)}</span>
            </div>
            {diagnostics.identity.duplicateMatches.length > 0 && (
              <div className="pt-2 border-t space-y-1">
                <p className="font-semibold text-amber-600">Matching Phone Profiles:</p>
                {diagnostics.identity.duplicateMatches.map((dup) => (
                  <Link
                    key={dup.id}
                    href={`/platform-admin/users/${dup.id}/experience`}
                    className="block rounded border p-1.5 hover:bg-muted/50"
                  >
                    <span className="font-medium">{dup.displayName}</span> ({dup.accountType}) •{' '}
                    {dup.groupCount} group(s)
                  </Link>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* 3. Account Permissions */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-1.5">
              <Lock className="h-4 w-4 text-primary" />
              2. Account Permissions
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Effective Access:</span>
              <Badge
                variant={
                  diagnostics.permissions.accountStatus === 'active'
                    ? 'default'
                    : 'destructive'
                }
              >
                {diagnostics.permissions.effectiveAccessSummary}
              </Badge>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Account Moderation:</span>
              <span className="capitalize font-medium">{diagnostics.permissions.accountStatus}</span>
            </div>
            {diagnostics.permissions.statusReason && (
              <p className="text-muted-foreground bg-muted/40 rounded p-2">
                Note: {diagnostics.permissions.statusReason}
              </p>
            )}
            <div className="flex justify-between">
              <span className="text-muted-foreground">Global Guest Access:</span>
              <span>
                {diagnostics.permissions.guestAccessGlobalEnabled ? 'Enabled' : 'Disabled'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Global Recovery Links:</span>
              <span>
                {diagnostics.permissions.guestRecoveryGlobalEnabled ? 'Enabled' : 'Disabled'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Maintenance Mode:</span>
              <span>{diagnostics.permissions.maintenanceModeEnabled ? 'Active' : 'Off'}</span>
            </div>
          </CardContent>
        </Card>

        {/* 4. Recent Session Status */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-1.5">
              <Clock className="h-4 w-4 text-primary" />
              3. Recent Session Status
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Active Guest Sessions:</span>
              <Badge variant={diagnostics.recentSessions.activeCount > 0 ? 'default' : 'secondary'}>
                {diagnostics.recentSessions.activeCount} / {diagnostics.recentSessions.totalRecorded}
              </Badge>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Recovery Credential:</span>
              <span>
                {diagnostics.recentSessions.hasActiveRecoveryCredential
                  ? 'Active (Secret Masked)'
                  : 'None Active'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Failed Recovery Attempts:</span>
              <span>{diagnostics.recentSessions.recoveryFailedAttempts}</span>
            </div>
            {diagnostics.recentSessions.sessions.slice(0, 3).map((s) => (
              <div key={s.id} className="rounded border p-2 space-y-0.5 bg-muted/20">
                <div className="flex justify-between">
                  <span className="font-medium truncate">{s.deviceLabel}</span>
                  <Badge variant="outline" className="text-[10px] capitalize">
                    {s.status}
                  </Badge>
                </div>
                <p className="text-[10px] text-muted-foreground">
                  Last seen: {formatAdminDateTime(s.lastSeenAt || s.createdAt)}
                </p>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      {/* Group Membership Records & Pending Invites */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-1.5">
              <Layers className="h-4 w-4 text-primary" />
              4. Group Membership Records ({diagnostics.memberships.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Group</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Group Status</TableHead>
                  <TableHead>Dashboard Visibility</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {diagnostics.memberships.map((m) => (
                  <TableRow key={m.groupId}>
                    <TableCell className="text-xs">
                      <Link
                        href={`/platform-admin/groups/${m.groupId}`}
                        className="font-medium hover:underline block"
                      >
                        {m.groupName}
                      </Link>
                      <span className="text-[10px] text-muted-foreground capitalize">
                        {m.groupKind}
                      </span>
                    </TableCell>
                    <TableCell className="text-xs capitalize">{m.memberRole}</TableCell>
                    <TableCell>
                      <Badge
                        variant={m.isArchivedOrSuspended ? 'destructive' : 'outline'}
                        className="text-[10px] capitalize"
                      >
                        {m.groupStatus}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs">
                      {m.visibleInDashboard ? (
                        <span className="text-emerald-600 font-medium">Visible</span>
                      ) : (
                        <span className="text-destructive font-medium">Hidden ({m.groupStatus})</span>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
                {diagnostics.memberships.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={4} className="text-center py-6 text-xs text-muted-foreground">
                      No group_members records linked to this account.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Invitations Targeted to This Member / Phone</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Token &amp; Group</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Inspect</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {diagnostics.pendingInvitesForMember.map((inv) => (
                  <TableRow key={inv.id}>
                    <TableCell className="text-xs">
                      <span className="font-mono font-semibold block">{inv.token}</span>
                      <span className="text-muted-foreground">{inv.groupName}</span>
                    </TableCell>
                    <TableCell className="text-xs capitalize">{inv.inviteType}</TableCell>
                    <TableCell>
                      <Badge variant="outline" className="text-[10px] capitalize">
                        {inv.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button asChild size="sm" variant="ghost" className="h-7 text-xs">
                        <Link href={`/platform-admin/invitations/${inv.id}`}>View</Link>
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
                {diagnostics.pendingInvitesForMember.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={4} className="text-center py-6 text-xs text-muted-foreground">
                      No direct invitations recorded for this member.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>

      {/* 5. Relevant Errors & 6. Application Events */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-1.5">
              <Bug className="h-4 w-4 text-amber-600" />
              5. Relevant Errors ({diagnostics.relevantErrors.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Ref &amp; Module</TableHead>
                  <TableHead>Diagnostic Message</TableHead>
                  <TableHead>Time</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {diagnostics.relevantErrors.map((err) => (
                  <TableRow key={err.id}>
                    <TableCell className="text-xs">
                      <span className="font-mono font-semibold block">{err.errorReference}</span>
                      <span className="text-muted-foreground">{err.affectedModule}</span>
                    </TableCell>
                    <TableCell className="text-xs">{err.safeDiagnosticMessage}</TableCell>
                    <TableCell className="text-[11px] text-muted-foreground">
                      {formatAdminDateTime(err.occurredAt)}
                    </TableCell>
                  </TableRow>
                ))}
                {diagnostics.relevantErrors.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={3} className="text-center py-6 text-xs text-muted-foreground">
                      No system error events recorded for this user.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-1.5">
              <Activity className="h-4 w-4 text-primary" />
              6. Relevant Application Events ({diagnostics.applicationEvents.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="max-h-72 overflow-y-auto space-y-2.5 text-xs">
            {diagnostics.applicationEvents.map((ev) => (
              <div key={ev.id} className="rounded border p-2.5 space-y-0.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium capitalize">{ev.title}</span>
                  <Badge variant="outline" className="text-[10px] uppercase">
                    {ev.source}
                  </Badge>
                </div>
                <p className="text-muted-foreground">{ev.detail}</p>
                <p className="text-[10px] text-muted-foreground">
                  {formatAdminDateTime(ev.timestamp)}
                </p>
              </div>
            ))}
            {diagnostics.applicationEvents.length === 0 && (
              <p className="text-muted-foreground py-4 text-center">
                No recent application events recorded.
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Restricted Time-Boxed Experience Reproduction */}
      <Card className="border-slate-300 dark:border-slate-700">
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <Eye className="h-4 w-4 text-primary" />
            Restricted Read-Only Experience Reproduction
          </CardTitle>
          <CardDescription className="text-xs">
            Avoids unrestricted impersonation. When needed to reproduce a visibility bug, authorized leads can start a short-lived, read-only mirror sandbox with mandatory reason, full audit trail, and strict blocks on bank credentials, recovery secrets, and financial submissions.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {activeSession ? (
            <div className="space-y-4">
              <div className="rounded-lg border p-4 bg-muted/20 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold">
                    Member Dashboard Mirror (Read-Only View for {diagnostics.identity.displayName})
                  </p>
                  <Badge variant="outline">
                    Open Invites: {diagnostics.appMirrorSnapshot.openInvitationsCount}
                  </Badge>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  {diagnostics.appMirrorSnapshot.visibleGroups.map((vg) => (
                    <div key={vg.groupId} className="rounded border bg-background p-3 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-sm">{vg.name}</span>
                        <Badge variant="secondary" className="capitalize">
                          {vg.role}
                        </Badge>
                      </div>
                      <p className="text-muted-foreground capitalize">
                        Type: {vg.groupKind} • Cycle: {vg.cycleStatus || 'None'}
                      </p>
                      <p>
                        Pending Contribution Due:{' '}
                        <span className="font-semibold">
                          {formatNaira(vg.pendingContributionTotal)}
                        </span>
                      </p>
                    </div>
                  ))}
                  {diagnostics.appMirrorSnapshot.visibleGroups.length === 0 && (
                    <div className="rounded border p-3 text-muted-foreground col-span-2">
                      This member currently sees <strong>0 active groups</strong> on their SabiSpend dashboard.
                    </div>
                  )}
                </div>

                {diagnostics.appMirrorSnapshot.hiddenOrArchivedGroups.length > 0 && (
                  <div className="rounded border border-amber-500/40 bg-amber-50/40 dark:bg-amber-950/15 p-3 text-xs space-y-1">
                    <p className="font-semibold">Excluded / Non-Active Groups:</p>
                    {diagnostics.appMirrorSnapshot.hiddenOrArchivedGroups.map((hg) => (
                      <p key={hg.groupId}>
                        • <strong>{hg.name}</strong> — {hg.reason}
                      </p>
                    ))}
                  </div>
                )}

                {/* Explicitly Disabled Sensitive Operations */}
                <div className="pt-3 border-t flex flex-wrap items-center gap-2 text-xs">
                  <Button type="button" size="sm" variant="outline" disabled>
                    <Ban className="mr-1.5 h-3.5 w-3.5" />
                    Submit Payment (Blocked)
                  </Button>
                  <Button type="button" size="sm" variant="outline" disabled>
                    <Ban className="mr-1.5 h-3.5 w-3.5" />
                    Edit Financial Records (Blocked)
                  </Button>
                  <Button type="button" size="sm" variant="outline" disabled>
                    <Ban className="mr-1.5 h-3.5 w-3.5" />
                    View Bank Credentials (Blocked)
                  </Button>
                  <Button type="button" size="sm" variant="outline" disabled>
                    <Ban className="mr-1.5 h-3.5 w-3.5" />
                    View Recovery Secret (Blocked)
                  </Button>
                </div>
              </div>
            </div>
          ) : canStartReproduction ? (
            <form onSubmit={handleStartSession} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs">Short Session Duration</Label>
                  <Select value={durationMinutes} onValueChange={setDurationMinutes}>
                    <SelectTrigger className="h-9">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="5">5 minutes</SelectItem>
                      <SelectItem value="10">10 minutes (Recommended)</SelectItem>
                      <SelectItem value="15">15 minutes</SelectItem>
                      <SelectItem value="30">30 minutes (Max)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="sm:col-span-2 space-y-1.5">
                  <Label className="text-xs">Explicit Reason for Access (min 10 chars)</Label>
                  <Textarea
                    rows={2}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="e.g., Ticket #1009 — reproducing missing Family Ajo dashboard visibility..."
                  />
                </div>
              </div>

              <label className="flex items-start gap-2 text-xs cursor-pointer">
                <Checkbox
                  checked={confirmed}
                  onCheckedChange={(v) => setConfirmed(Boolean(v))}
                  className="mt-0.5"
                />
                <span>
                  I understand this session is strictly read-only, expires automatically, logs to both admin and member security audit trails, and blocks bank credentials, recovery secrets, and financial mutations.
                </span>
              </label>

              <Button
                type="submit"
                size="sm"
                disabled={starting || !confirmed || reason.trim().length < 10}
              >
                {starting && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                Start Time-Boxed Read-Only Reproduction
              </Button>
            </form>
          ) : (
            <div className="rounded-lg border p-3 text-xs text-muted-foreground flex items-center gap-2">
              <Lock className="h-4 w-4 shrink-0" />
              Read-only diagnostic mode is active by default for role &ldquo;{adminRole}&rdquo;. Time-boxed experience reproduction sessions require Super Admin or Platform Admin authorization.
            </div>
          )}

          {/* Assisted Support Reproduction History */}
          {diagnostics.reproductionHistory.length > 0 && (
            <div className="pt-2">
              <p className="text-xs font-semibold mb-2">
                Past Assisted Reproduction Sessions ({diagnostics.reproductionHistory.length})
              </p>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Admin</TableHead>
                    <TableHead>Reason</TableHead>
                    <TableHead>Duration</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Started</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {diagnostics.reproductionHistory.map((h) => (
                    <TableRow key={h.id}>
                      <TableCell className="text-xs">{h.adminEmail}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">{h.reason}</TableCell>
                      <TableCell className="text-xs">{h.durationMinutes}m</TableCell>
                      <TableCell>
                        <Badge variant="outline" className="text-[10px] capitalize">
                          {h.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {formatAdminDateTime(h.startedAt)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
