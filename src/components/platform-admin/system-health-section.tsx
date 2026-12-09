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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import {
  recordOperationalErrorIncidentAction,
  runSystemHealthJobAction,
  updateSystemErrorStatusAction,
} from '@/app/platform-admin/actions';
import type { PlatformControlCentreSnapshot } from '@/lib/platform-admin/data';
import type { PlatformAdminRole } from '@/lib/platform-admin/auth';
import { formatAdminDateTime } from '@/lib/platform-admin/format';
import type {
  SystemErrorCategory,
  SystemErrorStatus,
} from '@/lib/platform-admin/system-health-ops';
import {
  ConfirmReasonActionButton,
  MigrationNotice,
} from '@/components/platform-admin/trust-and-support-sections';
import {
  Activity,
  AlertTriangle,
  Bug,
  CheckCircle2,
  Clock,
  Database,
  ExternalLink,
  KeyRound,
  Loader2,
  Lock,
  Play,
  Plus,
  ServerCrash,
  ShieldAlert,
  XCircle,
} from 'lucide-react';

interface SystemHealthSectionProps {
  snapshot: PlatformControlCentreSnapshot;
  adminRole: PlatformAdminRole;
}

function formatNaira(amount: number) {
  return `₦${Math.round(amount).toLocaleString()}`;
}

export function SystemHealthSection({
  snapshot,
  adminRole,
}: SystemHealthSectionProps) {
  const router = useRouter();
  const { toast } = useToast();
  const {
    errorEventsTableReady,
    backgroundJobsTableReady,
    availability,
    errorEvents,
    backgroundJobs,
    dbActivityOverview,
  } = snapshot.systemHealthOps;

  const canOperate = adminRole === 'super_admin' || adminRole === 'support';
  const isSuperAdmin = adminRole === 'super_admin';

  // Error filter & triage state
  const [errorFilter, setErrorFilter] = React.useState<string>('all');
  const [errorQuery, setErrorQuery] = React.useState('');
  const [showLogIncidentForm, setShowLogIncidentForm] = React.useState(false);
  const [incModule, setIncModule] = React.useState('Invitation acceptance');
  const [incCategory, setIncCategory] =
    React.useState<SystemErrorCategory>('database_operation');
  const [incSeverity, setIncSeverity] = React.useState<
    'low' | 'medium' | 'high' | 'critical'
  >('medium');
  const [incUserId, setIncUserId] = React.useState('');
  const [incMessage, setIncMessage] = React.useState('');
  const [incLogPath, setIncLogPath] = React.useState('/platform-admin?section=invitations');
  const [loggingIncident, setLoggingIncident] = React.useState(false);

  const [triageErrorId, setTriageErrorId] = React.useState<string | null>(null);
  const [triageStatus, setTriageStatus] =
    React.useState<SystemErrorStatus>('investigating');
  const [triageNotes, setTriageNotes] = React.useState('');
  const [savingTriage, setSavingTriage] = React.useState(false);

  const filteredErrors = errorEvents.filter((e) => {
    if (errorFilter !== 'all' && e.status !== errorFilter && e.errorCategory !== errorFilter) {
      return false;
    }
    const q = errorQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      e.errorReference.toLowerCase().includes(q) ||
      e.affectedModule.toLowerCase().includes(q) ||
      e.safeDiagnosticMessage.toLowerCase().includes(q) ||
      (e.userId || '').toLowerCase().includes(q)
    );
  });

  async function handleLogIncident(e: React.FormEvent) {
    e.preventDefault();
    setLoggingIncident(true);
    try {
      const res = await recordOperationalErrorIncidentAction({
        affectedModule: incModule,
        errorCategory: incCategory,
        severity: incSeverity,
        userId: incUserId,
        diagnosticMessage: incMessage,
        technicalLogPath: incLogPath,
      });
      if ('error' in res && res.error) {
        toast({ variant: 'destructive', title: 'Could not log incident', description: res.error });
        return;
      }
      toast({
        title: `Incident ${'errorReference' in res ? res.errorReference : ''} recorded`,
        description: 'Diagnostic text automatically sanitized.',
      });
      setIncMessage('');
      setIncUserId('');
      setShowLogIncidentForm(false);
      router.refresh();
    } finally {
      setLoggingIncident(false);
    }
  }

  async function handleSaveTriage(errorId: string) {
    setSavingTriage(true);
    try {
      const res = await updateSystemErrorStatusAction({
        errorId,
        nextStatus: triageStatus,
        notes: triageNotes,
      });
      if ('error' in res && res.error) {
        toast({ variant: 'destructive', title: 'Error', description: res.error });
        return;
      }
      toast({ title: `Updated error status to ${triageStatus}` });
      setTriageErrorId(null);
      setTriageNotes('');
      router.refresh();
    } finally {
      setSavingTriage(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-2xl font-bold">System Health &amp; Diagnostics</h1>
          <p className="text-sm text-muted-foreground">
            Operational toolbox for monitoring availability, application error references, background jobs, and database-backed platform activity.
          </p>
        </div>
        <Badge
          variant={
            availability.status === 'operational'
              ? 'default'
              : availability.status === 'maintenance'
                ? 'secondary'
                : 'destructive'
          }
          className="capitalize text-xs px-3 py-1"
        >
          {availability.status === 'operational'
            ? `Available (${availability.dbLatencyMs} ms)`
            : availability.status === 'maintenance'
              ? 'Maintenance Mode'
              : 'Degraded Signal Detected'}
        </Badge>
      </div>

      {(!errorEventsTableReady || !backgroundJobsTableReady) && (
        <MigrationNotice tableName="system_error_events / background_job_runs (20261209_system_health_diagnostics.sql)" />
      )}

      {/* Secret Redaction Policy Callout */}
      <Card className="border-primary/30 bg-primary/5">
        <CardContent className="p-3.5 text-xs flex items-center gap-2.5">
          <Lock className="h-4 w-4 text-primary shrink-0" />
          <span>
            <strong>Sanitized Diagnostics Policy:</strong> Error logs and environment checks redact credentials, passwords, OTP codes, recovery tokens, session tokens, full bank account numbers, and raw env secrets.
          </span>
        </CardContent>
      </Card>

      {/* A. Application Monitoring */}
      <div className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
          A. Application Monitoring
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardContent className="p-4 flex items-center justify-between">
              <div>
                <p className="text-xs text-muted-foreground">Application Availability</p>
                <p className="text-lg font-bold capitalize mt-0.5">
                  {snapshot.health.dbConnected ? availability.status : 'Offline'}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Supabase RTT: {availability.dbLatencyMs} ms
                </p>
              </div>
              {snapshot.health.dbConnected ? (
                <CheckCircle2 className="h-6 w-6 text-emerald-600" />
              ) : (
                <XCircle className="h-6 w-6 text-destructive" />
              )}
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-4 flex items-center justify-between">
              <div>
                <p className="text-xs text-muted-foreground">Server &amp; Action Errors</p>
                <p className="text-lg font-bold mt-0.5">
                  {availability.recentServerErrors + availability.failedServerActions}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {availability.recentServerErrors} server • {availability.failedServerActions} actions
                </p>
              </div>
              <ServerCrash className="h-5 w-5 text-amber-600" />
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-4 flex items-center justify-between">
              <div>
                <p className="text-xs text-muted-foreground">API &amp; DB Operation Issues</p>
                <p className="text-lg font-bold mt-0.5">
                  {availability.apiResponseIssues + availability.databaseConnectionFailures}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {availability.apiResponseIssues} API • {availability.databaseConnectionFailures} DB
                </p>
              </div>
              <Database className="h-5 w-5 text-blue-600" />
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-4 flex items-center justify-between">
              <div>
                <p className="text-xs text-muted-foreground">Auth &amp; Job Failures</p>
                <p className="text-lg font-bold mt-0.5">
                  {availability.authenticationFailures + availability.backgroundJobFailures}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {availability.authenticationFailures} auth • {availability.backgroundJobFailures} jobs
                </p>
              </div>
              <ShieldAlert className="h-5 w-5 text-destructive" />
            </CardContent>
          </Card>
        </div>

        {/* Safe Boolean Environment Key Presence */}
        <div className="grid gap-3 sm:grid-cols-3">
          <Card>
            <CardContent className="p-3.5 flex items-center justify-between text-xs">
              <span className="font-mono font-medium">SUPABASE_SERVICE_ROLE_KEY</span>
              {snapshot.health.serviceRoleConfigured ? (
                <Badge variant="outline" className="text-emerald-600 border-emerald-500/40">
                  Configured
                </Badge>
              ) : (
                <Badge variant="destructive">Missing</Badge>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-3.5 flex items-center justify-between text-xs">
              <span className="font-mono font-medium">PAYOUT_ENCRYPTION_KEY</span>
              {snapshot.health.payoutEncryptionConfigured ? (
                <Badge variant="outline" className="text-emerald-600 border-emerald-500/40">
                  Configured
                </Badge>
              ) : (
                <Badge variant="destructive">Missing</Badge>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-3.5 flex items-center justify-between text-xs">
              <span className="font-mono font-medium">PLATFORM_ADMIN_*</span>
              <Badge variant="secondary">
                {snapshot.health.envBootstrapConfigured ? 'Allowlist Active' : 'DB Admins Only'}
              </Badge>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Main Diagnostics Tabs: B. Error Monitoring, C. Background Jobs, D. DB Activity Overview, Schema */}
      <Tabs defaultValue="errors" className="space-y-4">
        <TabsList className="grid w-full grid-cols-2 lg:grid-cols-4 h-auto gap-1">
          <TabsTrigger value="errors" className="text-xs gap-1.5 py-2">
            <Bug className="h-3.5 w-3.5" />
            B. Error Monitoring ({errorEvents.length})
          </TabsTrigger>
          <TabsTrigger value="jobs" className="text-xs gap-1.5 py-2">
            <Clock className="h-3.5 w-3.5" />
            C. Background Jobs ({backgroundJobs.length})
          </TabsTrigger>
          <TabsTrigger value="activity" className="text-xs gap-1.5 py-2">
            <Activity className="h-3.5 w-3.5" />
            D. Database Activity Overview
          </TabsTrigger>
          <TabsTrigger value="schema" className="text-xs gap-1.5 py-2">
            <Database className="h-3.5 w-3.5" />
            Schema Checklist ({snapshot.tableReadiness.filter((t) => t.ready).length}/
            {snapshot.tableReadiness.length})
          </TabsTrigger>
        </TabsList>

        {/* B. Error Monitoring */}
        <TabsContent value="errors" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Input
                value={errorQuery}
                onChange={(e) => setErrorQuery(e.target.value)}
                placeholder="Search ERR ref, module, user ID, or message..."
                className="w-64 h-9"
              />
              <Select value={errorFilter} onValueChange={setErrorFilter}>
                <SelectTrigger className="w-44 h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Errors &amp; Signals</SelectItem>
                  <SelectItem value="open">Open</SelectItem>
                  <SelectItem value="investigating">Investigating</SelectItem>
                  <SelectItem value="mitigated">Mitigated</SelectItem>
                  <SelectItem value="resolved">Resolved</SelectItem>
                  <SelectItem value="authentication">Category: Auth</SelectItem>
                  <SelectItem value="database_operation">Category: Database</SelectItem>
                  <SelectItem value="api_response">Category: API Response</SelectItem>
                  <SelectItem value="server_action">Category: Server Action</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {canOperate && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setShowLogIncidentForm((v) => !v)}
              >
                <Plus className="mr-1.5 h-3.5 w-3.5" />
                Log Sanitized Incident
              </Button>
            )}
          </div>

          {showLogIncidentForm && canOperate && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Record Sanitized Operational Incident</CardTitle>
                <CardDescription className="text-xs">
                  Generates an ERR-xxxxx reference cleanly and strips any sensitive token patterns before storing.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleLogIncident} className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="space-y-1">
                      <Label className="text-xs">Affected Module</Label>
                      <Input
                        value={incModule}
                        onChange={(e) => setIncModule(e.target.value)}
                        className="h-9"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Error Category</Label>
                      <Select
                        value={incCategory}
                        onValueChange={(v) => setIncCategory(v as SystemErrorCategory)}
                      >
                        <SelectTrigger className="h-9">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="database_operation">Database operation</SelectItem>
                          <SelectItem value="server_action">Failed server action</SelectItem>
                          <SelectItem value="api_response">API response issue</SelectItem>
                          <SelectItem value="server_error">Server error</SelectItem>
                          <SelectItem value="authentication">Authentication failure</SelectItem>
                          <SelectItem value="background_job">Background job failure</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Severity</Label>
                      <Select
                        value={incSeverity}
                        onValueChange={(v) =>
                          setIncSeverity(v as 'low' | 'medium' | 'high' | 'critical')
                        }
                      >
                        <SelectTrigger className="h-9">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="low">Low</SelectItem>
                          <SelectItem value="medium">Medium</SelectItem>
                          <SelectItem value="high">High</SelectItem>
                          <SelectItem value="critical">Critical</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label className="text-xs">Internal User ID (optional)</Label>
                      <Input
                        value={incUserId}
                        onChange={(e) => setIncUserId(e.target.value)}
                        placeholder="UUID..."
                        className="h-9 font-mono text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Technical Log / View Path</Label>
                      <Input
                        value={incLogPath}
                        onChange={(e) => setIncLogPath(e.target.value)}
                        className="h-9 font-mono text-xs"
                      />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Safe Diagnostic Message</Label>
                    <Textarea
                      rows={2}
                      value={incMessage}
                      onChange={(e) => setIncMessage(e.target.value)}
                      placeholder="Describe symptom without secrets or credentials..."
                    />
                  </div>
                  <Button type="submit" size="sm" disabled={loggingIncident}>
                    {loggingIncident && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                    Save Error Reference
                  </Button>
                </form>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Error Reference</TableHead>
                    <TableHead>Affected Module &amp; Category</TableHead>
                    <TableHead>Time &amp; User Ref</TableHead>
                    <TableHead>Safe Diagnostic Message</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Technical Log &amp; Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredErrors.map((ev) => (
                    <TableRow key={ev.id}>
                      <TableCell className="font-mono text-xs font-semibold">
                        {ev.errorReference}
                      </TableCell>
                      <TableCell className="text-xs">
                        <p className="font-medium">{ev.affectedModule}</p>
                        <Badge variant="outline" className="text-[10px] mt-0.5 capitalize">
                          {ev.errorCategory.replace(/_/g, ' ')}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs">
                        <p className="text-muted-foreground">{formatAdminDateTime(ev.occurredAt)}</p>
                        {ev.userId ? (
                          <Link
                            href={`/platform-admin/users/${ev.userId}`}
                            className="font-mono text-[11px] text-primary hover:underline"
                          >
                            usr_{ev.userId.slice(0, 8)}
                          </Link>
                        ) : (
                          <span className="text-[11px] text-muted-foreground">System</span>
                        )}
                      </TableCell>
                      <TableCell className="text-xs max-w-[280px]">
                        <p>{ev.safeDiagnosticMessage}</p>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            ev.status === 'resolved'
                              ? 'secondary'
                              : ev.status === 'investigating'
                                ? 'destructive'
                                : 'outline'
                          }
                          className="capitalize"
                        >
                          {ev.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right space-y-1">
                        <div className="flex items-center justify-end gap-1.5">
                          <Button asChild size="sm" variant="outline" className="h-7 text-xs">
                            <Link href={ev.technicalLogPath}>
                              <ExternalLink className="mr-1 h-3 w-3" />
                              Inspect Log
                            </Link>
                          </Button>
                          {ev.source === 'system_log' && canOperate && (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              className="h-7 text-xs"
                              onClick={() => {
                                setTriageErrorId(ev.id);
                                setTriageStatus(ev.status);
                                setTriageNotes('');
                              }}
                            >
                              Update
                            </Button>
                          )}
                        </div>
                        {triageErrorId === ev.id && (
                          <div className="mt-2 rounded border p-2 text-left space-y-1.5 bg-muted/30">
                            <Select
                              value={triageStatus}
                              onValueChange={(v) => setTriageStatus(v as SystemErrorStatus)}
                            >
                              <SelectTrigger className="h-7 text-xs">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="open">Open</SelectItem>
                                <SelectItem value="investigating">Investigating</SelectItem>
                                <SelectItem value="mitigated">Mitigated</SelectItem>
                                <SelectItem value="resolved">Resolved</SelectItem>
                              </SelectContent>
                            </Select>
                            <Input
                              value={triageNotes}
                              onChange={(e) => setTriageNotes(e.target.value)}
                              placeholder="Resolution / triage note..."
                              className="h-7 text-xs"
                            />
                            <div className="flex gap-1">
                              <Button
                                size="sm"
                                className="h-7 text-xs"
                                disabled={savingTriage}
                                onClick={() => handleSaveTriage(ev.id)}
                              >
                                Save
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 text-xs"
                                onClick={() => setTriageErrorId(null)}
                              >
                                Cancel
                              </Button>
                            </div>
                          </div>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                  {filteredErrors.length === 0 && (
                    <TableRow>
                      <TableCell
                        colSpan={6}
                        className="text-center py-8 text-sm text-muted-foreground"
                      >
                        No system errors or warning signals matched this filter.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* C. Background Jobs */}
        <TabsContent value="jobs" className="space-y-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Scheduled Tasks &amp; Operational Sweeps</CardTitle>
              <CardDescription className="text-xs">
                Monitors recurring reminders, expiry checks, and payment reconciliation jobs. Super Admins can execute safe on-demand sweeps directly.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Job Name</TableHead>
                    <TableHead>Last Execution</TableHead>
                    <TableHead>Next Execution</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Records Processed</TableHead>
                    <TableHead>Error Reference</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {backgroundJobs.map((job) => (
                    <TableRow key={job.jobKey}>
                      <TableCell>
                        <p className="text-sm font-medium">{job.jobName}</p>
                        <p className="text-[11px] text-muted-foreground">{job.summary}</p>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {formatAdminDateTime(job.lastExecution)}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {formatAdminDateTime(job.nextExecution)}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            job.status === 'failed'
                              ? 'destructive'
                              : job.status === 'succeeded'
                                ? 'default'
                                : 'secondary'
                          }
                          className="capitalize"
                        >
                          {job.status.replace(/_/g, ' ')}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs font-semibold">
                        {job.recordsProcessed}
                      </TableCell>
                      <TableCell className="font-mono text-xs">
                        {job.errorReference || '—'}
                      </TableCell>
                      <TableCell className="text-right">
                        {isSuperAdmin && (
                          <ConfirmReasonActionButton
                            triggerLabel="Run Now"
                            variant="outline"
                            title={`Run ${job.jobName}?`}
                            description="Executes the operational check safely and logs execution metrics to background_job_runs."
                            actionLabel="Execute Sweep"
                            onConfirm={async (reason) => {
                              const res = await runSystemHealthJobAction({
                                jobKey: job.jobKey,
                                reason,
                              });
                              if ('error' in res && res.error) {
                                toast({
                                  variant: 'destructive',
                                  title: 'Job failed',
                                  description: res.error,
                                });
                              } else {
                                toast({
                                  title: `${job.jobName} completed`,
                                  description: 'summary' in res ? res.summary : undefined,
                                });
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
        </TabsContent>

        {/* D. Database Activity Overview (Safe Read-Only Operational Feeds) */}
        <TabsContent value="activity" className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* 1. Recent User Registrations */}
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Recent User Registrations</CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Member</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead>Time</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {dbActivityOverview.recentRegistrations.slice(0, 6).map((u) => (
                      <TableRow key={u.id}>
                        <TableCell className="text-xs">
                          <Link
                            href={`/platform-admin/users/${u.id}`}
                            className="font-medium hover:underline block"
                          >
                            {u.displayName}
                          </Link>
                          {u.maskedPhone && (
                            <span className="font-mono text-[10px] text-muted-foreground">
                              {u.maskedPhone}
                            </span>
                          )}
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className="text-[10px]">
                            {u.accountType}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-[11px] text-muted-foreground">
                          {formatAdminDateTime(u.createdAt)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>

            {/* 2. Recent Invitation Acceptances */}
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Recent Invitation Acceptances</CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Token &amp; Group</TableHead>
                      <TableHead>Role</TableHead>
                      <TableHead>Time</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {dbActivityOverview.recentInviteAcceptances.slice(0, 6).map((inv) => (
                      <TableRow key={inv.id}>
                        <TableCell className="text-xs">
                          <Link
                            href={`/platform-admin/invitations/${inv.id}`}
                            className="font-mono font-semibold hover:underline block"
                          >
                            {inv.token}
                          </Link>
                          <span className="text-[11px] text-muted-foreground">{inv.groupName}</span>
                        </TableCell>
                        <TableCell className="text-xs capitalize">{inv.role}</TableCell>
                        <TableCell className="text-[11px] text-muted-foreground">
                          {formatAdminDateTime(inv.createdAt)}
                        </TableCell>
                      </TableRow>
                    ))}
                    {dbActivityOverview.recentInviteAcceptances.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={3} className="text-center py-5 text-xs text-muted-foreground">
                          No recent invitation acceptances recorded.
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>

            {/* 3. Recent Payment Submissions */}
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Recent Payment Submissions</CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Group &amp; Amount</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Submitted</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {dbActivityOverview.recentPaymentSubmissions.slice(0, 6).map((p) => (
                      <TableRow key={p.id}>
                        <TableCell className="text-xs">
                          <p className="font-semibold">{formatNaira(p.amount)}</p>
                          <p className="text-[11px] text-muted-foreground">{p.groupName}</p>
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className="text-[10px] capitalize">
                            {p.status}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-[11px] text-muted-foreground">
                          {formatAdminDateTime(p.createdAt)}
                        </TableCell>
                      </TableRow>
                    ))}
                    {dbActivityOverview.recentPaymentSubmissions.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={3} className="text-center py-5 text-xs text-muted-foreground">
                          No recent payment submissions recorded.
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>

            {/* 4. Recent Contribution Confirmations */}
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Recent Contribution Confirmations</CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Group &amp; Amount</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead>Confirmed</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {dbActivityOverview.recentContributionConfirmations.slice(0, 6).map((c) => (
                      <TableRow key={c.id}>
                        <TableCell className="text-xs">
                          <p className="font-semibold">{formatNaira(c.amount)}</p>
                          <p className="text-[11px] text-muted-foreground">{c.groupName}</p>
                        </TableCell>
                        <TableCell className="text-xs">{c.source}</TableCell>
                        <TableCell className="text-[11px] text-muted-foreground">
                          {formatAdminDateTime(c.confirmedAt)}
                        </TableCell>
                      </TableRow>
                    ))}
                    {dbActivityOverview.recentContributionConfirmations.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={3} className="text-center py-5 text-xs text-muted-foreground">
                          No recent contribution confirmations recorded.
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>

            {/* 5. Failed Account Recoveries */}
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm flex items-center gap-1.5">
                  <KeyRound className="h-3.5 w-3.5 text-amber-600" />
                  Failed Account Recoveries
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Member</TableHead>
                      <TableHead>Detail</TableHead>
                      <TableHead>Time</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {dbActivityOverview.failedAccountRecoveries.slice(0, 6).map((r) => (
                      <TableRow key={r.id}>
                        <TableCell className="text-xs">
                          <Link
                            href={`/platform-admin/recovery/${r.userId}`}
                            className="font-medium hover:underline"
                          >
                            {r.memberName}
                          </Link>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">{r.reason}</TableCell>
                        <TableCell className="text-[11px] text-muted-foreground">
                          {formatAdminDateTime(r.occurredAt)}
                        </TableCell>
                      </TableRow>
                    ))}
                    {dbActivityOverview.failedAccountRecoveries.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={3} className="text-center py-5 text-xs text-muted-foreground">
                          No failed account recovery attempts recorded.
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>

            {/* 6. Failed Background Jobs */}
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm flex items-center gap-1.5">
                  <AlertTriangle className="h-3.5 w-3.5 text-destructive" />
                  Failed Background Jobs
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Job</TableHead>
                      <TableHead>Error Ref</TableHead>
                      <TableHead>Executed</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {dbActivityOverview.failedBackgroundJobs.slice(0, 6).map((j, idx) => (
                      <TableRow key={`${j.jobKey}-${idx}`}>
                        <TableCell className="text-xs">
                          <p className="font-medium">{j.jobName}</p>
                          <p className="text-[11px] text-muted-foreground">{j.summary}</p>
                        </TableCell>
                        <TableCell className="font-mono text-xs">
                          {j.errorReference || '—'}
                        </TableCell>
                        <TableCell className="text-[11px] text-muted-foreground">
                          {formatAdminDateTime(j.lastExecution)}
                        </TableCell>
                      </TableRow>
                    ))}
                    {dbActivityOverview.failedBackgroundJobs.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={3} className="text-center py-5 text-xs text-muted-foreground">
                          No failed background job runs recorded.
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* Schema Readiness Checklist */}
        <TabsContent value="schema">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Control Centre Schema Checklist</CardTitle>
              <CardDescription>
                Migrations: <code>20261208_platform_control_centre.sql</code>,{' '}
                <code>20261209_notifications_management.sql</code>, and{' '}
                <code>20261209_system_health_diagnostics.sql</code>.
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
        </TabsContent>
      </Tabs>
    </div>
  );
}
