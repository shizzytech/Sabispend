import { createPrivilegedServerClient } from '@/lib/supabase/admin';
import { isTableMissingError } from '@/lib/platform-admin/auth';
import { maskPhoneNumber } from '@/lib/platform-admin/format';
import { getPlatformConfig } from '@/lib/platform-config/service';

export type SystemErrorCategory =
  | 'server_error'
  | 'server_action'
  | 'api_response'
  | 'database_operation'
  | 'authentication'
  | 'background_job';

export type SystemErrorStatus = 'open' | 'investigating' | 'mitigated' | 'resolved';

export interface SystemErrorEventItem {
  id: string;
  source: 'system_log' | 'derived_signal';
  errorReference: string;
  affectedModule: string;
  errorCategory: SystemErrorCategory;
  severity: 'low' | 'medium' | 'high' | 'critical';
  status: SystemErrorStatus;
  userId: string | null;
  safeDiagnosticMessage: string;
  technicalLogPath: string;
  occurredAt: string;
}

export interface BackgroundJobStatusItem {
  jobKey: string;
  jobName: string;
  scheduleDescription: string;
  lastExecution: string | null;
  nextExecution: string | null;
  status: 'succeeded' | 'failed' | 'running' | 'skipped' | 'never_run';
  recordsProcessed: number;
  errorReference: string | null;
  summary: string;
}

export interface SystemHealthDiagnosticsData {
  errorEventsTableReady: boolean;
  backgroundJobsTableReady: boolean;
  availability: {
    status: 'operational' | 'degraded' | 'maintenance';
    maintenanceEnabled: boolean;
    dbLatencyMs: number;
    recentServerErrors: number;
    failedServerActions: number;
    apiResponseIssues: number;
    databaseConnectionFailures: number;
    authenticationFailures: number;
    backgroundJobFailures: number;
  };
  errorEvents: SystemErrorEventItem[];
  backgroundJobs: BackgroundJobStatusItem[];
  dbActivityOverview: {
    recentRegistrations: Array<{
      id: string;
      displayName: string;
      accountType: 'Registered' | 'Guest';
      maskedPhone: string | null;
      createdAt: string;
    }>;
    recentInviteAcceptances: Array<{
      id: string;
      token: string;
      groupName: string;
      role: string;
      createdAt: string;
    }>;
    recentPaymentSubmissions: Array<{
      id: string;
      groupId: string;
      groupName: string;
      amount: number;
      method: string | null;
      status: string;
      createdAt: string;
    }>;
    recentContributionConfirmations: Array<{
      id: string;
      groupId: string;
      groupName: string;
      amount: number;
      source: string;
      confirmedAt: string;
    }>;
    failedAccountRecoveries: Array<{
      id: string;
      userId: string;
      memberName: string;
      reason: string;
      occurredAt: string;
    }>;
    failedBackgroundJobs: BackgroundJobStatusItem[];
  };
}

/**
 * Redacts credentials, tokens, OTP codes, full bank numbers, and connection URLs
 * so developer diagnostics never leak sensitive secrets into UI or logs.
 */
export function sanitizeDiagnosticMessage(raw: string | null | undefined): string {
  if (!raw) return 'Diagnostic event recorded without detailed message.';
  return raw
    .replace(/postgres(?:ql)?:\/\/[^\s]+/gi, '[REDACTED_DB_URI]')
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED_TOKEN]')
    .replace(/eyJ[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+/g, '[REDACTED_JWT]')
    .replace(/\/recover\/[A-Za-z0-9\-_]+/gi, '/recover/[REDACTED_TOKEN]')
    .replace(/(password|secret|otp|token|service_role|encryption_key)\s*[:=]\s*[^\s,;]+/gi, '$1=[REDACTED]')
    .replace(/\b\d{10,16}\b/g, '[REDACTED_ACCOUNT_OR_PHONE]')
    .slice(0, 320);
}

const DEFAULT_SCHEDULED_JOBS: Array<{
  jobKey: string;
  jobName: string;
  scheduleDescription: string;
  intervalHours: number;
}> = [
  {
    jobKey: 'stale_invite_expiry_sweep',
    jobName: 'Invitation Expiry & Stale Cleanup',
    scheduleDescription: 'Marks active invitations past expires_at as expired',
    intervalHours: 6,
  },
  {
    jobKey: 'contribution_reminder_check',
    jobName: 'Contribution Due Reminder Check',
    scheduleDescription: 'Evaluates upcoming round deadlines against notification templates',
    intervalHours: 12,
  },
  {
    jobKey: 'payout_confirmation_sla_audit',
    jobName: 'Payout Confirmation SLA Check',
    scheduleDescription: 'Detects payouts awaiting recipient confirmation past SLA threshold',
    intervalHours: 24,
  },
  {
    jobKey: 'rotational_default_grace_sweep',
    jobName: 'Rotational Default & Grace Window Check',
    scheduleDescription: 'Scans overdue rotational rounds and open default disputes',
    intervalHours: 24,
  },
  {
    jobKey: 'notification_retry_queue_check',
    jobName: 'Notification Delivery Retry Scan',
    scheduleDescription: 'Monitors failed deliveries awaiting administrative retry',
    intervalHours: 4,
  },
];

export async function recordSystemErrorEvent(params: {
  affectedModule: string;
  errorCategory: SystemErrorCategory;
  severity?: 'low' | 'medium' | 'high' | 'critical';
  userId?: string | null;
  diagnosticMessage: string;
  technicalLogPath?: string;
}): Promise<string | null> {
  const db = createPrivilegedServerClient();
  const ref = `ERR-${Math.floor(10000 + Math.random() * 89999)}`;
  const { error } = await db.from('system_error_events').insert({
    error_reference: ref,
    affected_module: params.affectedModule,
    error_category: params.errorCategory,
    severity: params.severity || 'medium',
    status: 'investigating',
    user_id: params.userId || null,
    safe_diagnostic_message: sanitizeDiagnosticMessage(params.diagnosticMessage),
    technical_log_path: params.technicalLogPath || '/platform-admin?section=audit',
  });

  if (error && !isTableMissingError(error)) {
    console.warn('Could not write system_error_events:', error.message);
    return null;
  }
  return error ? null : ref;
}

export async function fetchSystemHealthDiagnostics(): Promise<SystemHealthDiagnosticsData> {
  const db = createPrivilegedServerClient();
  const startedAt = Date.now();

  const [
    configSnap,
    errorEventsRes,
    jobRunsRes,
    recentUsersRes,
    groupsRes,
    acceptedInvitesRes,
    staleExpiredInvitesRes,
    claimsRes,
    confirmedRotRes,
    confirmedSavingsRes,
    failedSecurityRes,
    failedCredsRes,
    failedDeliveriesRes,
    lockedOtpsRes,
  ] = await Promise.all([
    getPlatformConfig(),
    db
      .from('system_error_events')
      .select('*')
      .order('occurred_at', { ascending: false })
      .limit(100),
    db
      .from('background_job_runs')
      .select('*')
      .order('executed_at', { ascending: false })
      .limit(100),
    db
      .from('users')
      .select('id, auth_id, display_name, phone_number, created_at')
      .order('created_at', { ascending: false })
      .limit(12),
    db.from('groups').select('id, name').limit(1000),
    db
      .from('invites')
      .select('id, token, group_id, group_name, role, created_at')
      .eq('status', 'accepted')
      .order('created_at', { ascending: false })
      .limit(12),
    db
      .from('invites')
      .select('id, token, group_name, target_user_id, expires_at, created_at')
      .eq('status', 'active')
      .lt('expires_at', new Date().toISOString())
      .order('expires_at', { ascending: false })
      .limit(8),
    db
      .from('rotational_payment_claims')
      .select('id, group_id, amount, payment_method, status, created_at')
      .order('created_at', { ascending: false })
      .limit(12),
    db
      .from('rotational_contributions')
      .select('id, group_id, amount_paid, status, paid_at')
      .in('status', ['confirmed', 'paid'])
      .order('paid_at', { ascending: false })
      .limit(10),
    db
      .from('savings_contributions')
      .select('id, amount, status, submitted_at')
      .in('status', ['confirmed', 'verified', 'completed'])
      .order('submitted_at', { ascending: false })
      .limit(6),
    db
      .from('security_audit_logs')
      .select('id, user_id, event_type, metadata, created_at')
      .eq('event_type', 'recovery_link_failed')
      .order('created_at', { ascending: false })
      .limit(15),
    db
      .from('guest_recovery_credentials')
      .select('id, user_id, failed_attempts, last_used_at, created_at')
      .gt('failed_attempts', 0)
      .order('created_at', { ascending: false })
      .limit(10),
    db
      .from('notification_deliveries')
      .select('id, user_id, template_key, channel, error_message, created_at')
      .eq('delivery_status', 'failed')
      .order('created_at', { ascending: false })
      .limit(10),
    db
      .from('member_verification_codes')
      .select('id, user_id, purpose, created_at')
      .eq('status', 'locked')
      .order('created_at', { ascending: false })
      .limit(10),
  ]);

  const dbLatencyMs = Date.now() - startedAt;
  const groupNameMap = new Map((groupsRes.data || []).map((g) => [g.id, g.name]));
  const userNameMap = new Map(
    (recentUsersRes.data || []).map((u) => [u.id, u.display_name || 'Member'])
  );

  // Fetch any missing user display names for security logs
  const extraUserIds = Array.from(
    new Set([
      ...(failedSecurityRes.data || []).map((s) => s.user_id),
      ...(failedCredsRes.data || []).map((c) => c.user_id),
    ])
  ).filter((id) => Boolean(id) && !userNameMap.has(id));

  if (extraUserIds.length > 0) {
    const { data: extraUsers } = await db
      .from('users')
      .select('id, display_name')
      .in('id', extraUserIds);
    (extraUsers || []).forEach((u) =>
      userNameMap.set(u.id, u.display_name || 'Member')
    );
  }

  const errorEventsTableReady = !isTableMissingError(errorEventsRes.error);
  const backgroundJobsTableReady = !isTableMissingError(jobRunsRes.error);

  const errorEvents: SystemErrorEventItem[] = [];

  if (errorEventsTableReady) {
    (errorEventsRes.data || []).forEach((row) => {
      errorEvents.push({
        id: row.id,
        source: 'system_log',
        errorReference: row.error_reference,
        affectedModule: row.affected_module,
        errorCategory: row.error_category as SystemErrorCategory,
        severity: row.severity,
        status: row.status as SystemErrorStatus,
        userId: row.user_id || null,
        safeDiagnosticMessage: sanitizeDiagnosticMessage(row.safe_diagnostic_message),
        technicalLogPath: row.technical_log_path || '/platform-admin?section=audit',
        occurredAt: row.occurred_at,
      });
    });
  }

  // Synthesize safe operational anomaly signals so developers see issues immediately
  (failedSecurityRes.data || []).forEach((ev, idx) => {
    errorEvents.push({
      id: `sig-auth-${ev.id}`,
      source: 'derived_signal',
      errorReference: `SIG-AUTH-${1000 + idx}`,
      affectedModule: 'Guest recovery authentication',
      errorCategory: 'authentication',
      severity: 'medium',
      status: 'investigating',
      userId: ev.user_id,
      safeDiagnosticMessage: sanitizeDiagnosticMessage(
        'Failed guest recovery link validation attempt detected in security_audit_logs.'
      ),
      technicalLogPath: `/platform-admin/recovery/${ev.user_id}`,
      occurredAt: ev.created_at,
    });
  });

  (staleExpiredInvitesRes.data || []).forEach((inv, idx) => {
    errorEvents.push({
      id: `sig-inv-${inv.id}`,
      source: 'derived_signal',
      errorReference: `SIG-INV-${2000 + idx}`,
      affectedModule: 'Invitation acceptance',
      errorCategory: 'database_operation',
      severity: 'low',
      status: 'open',
      userId: inv.target_user_id || null,
      safeDiagnosticMessage: sanitizeDiagnosticMessage(
        `Invitation token ${inv.token} for ${inv.group_name || 'group'} remains marked active past expires_at.`
      ),
      technicalLogPath: `/platform-admin/invitations/${inv.id}`,
      occurredAt: inv.expires_at || inv.created_at,
    });
  });

  if (!isTableMissingError(failedDeliveriesRes.error)) {
    (failedDeliveriesRes.data || []).forEach((del, idx) => {
      errorEvents.push({
        id: `sig-notif-${del.id}`,
        source: 'derived_signal',
        errorReference: `SIG-MSG-${3000 + idx}`,
        affectedModule: `Notification delivery (${del.channel})`,
        errorCategory: 'api_response',
        severity: 'medium',
        status: 'investigating',
        userId: del.user_id || null,
        safeDiagnosticMessage: sanitizeDiagnosticMessage(
          del.error_message || `Dispatch failed for template ${del.template_key}.`
        ),
        technicalLogPath: `/platform-admin?section=notifications&filter=failed`,
        occurredAt: del.created_at,
      });
    });
  }

  errorEvents.sort(
    (a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime()
  );

  // Build Background Jobs status list
  const latestRunByJobKey = new Map<string, (NonNullable<typeof jobRunsRes.data>)[number]>();
  const failedJobRuns: BackgroundJobStatusItem[] = [];

  if (backgroundJobsTableReady) {
    (jobRunsRes.data || []).forEach((run) => {
      if (!latestRunByJobKey.has(run.job_key)) {
        latestRunByJobKey.set(run.job_key, run);
      }
      if (run.status === 'failed') {
        failedJobRuns.push({
          jobKey: run.job_key,
          jobName: run.job_name,
          scheduleDescription: run.summary || 'Scheduled task run',
          lastExecution: run.executed_at,
          nextExecution: run.next_execution_at || null,
          status: 'failed',
          recordsProcessed: Number(run.records_processed || 0),
          errorReference: run.error_reference || null,
          summary: sanitizeDiagnosticMessage(run.summary || 'Job failed during execution.'),
        });
      }
    });
  }

  const backgroundJobs: BackgroundJobStatusItem[] = DEFAULT_SCHEDULED_JOBS.map((def) => {
    const run = latestRunByJobKey.get(def.jobKey);
    const nextFallback = run?.next_execution_at
      ? run.next_execution_at
      : new Date(Date.now() + def.intervalHours * 3600000).toISOString();

    return {
      jobKey: def.jobKey,
      jobName: def.jobName,
      scheduleDescription: def.scheduleDescription,
      lastExecution: run?.executed_at || null,
      nextExecution: run ? run.next_execution_at || nextFallback : nextFallback,
      status: run ? (run.status as BackgroundJobStatusItem['status']) : 'never_run',
      recordsProcessed: run ? Number(run.records_processed || 0) : 0,
      errorReference: run?.error_reference || null,
      summary: run?.summary
        ? sanitizeDiagnosticMessage(run.summary)
        : 'Awaiting scheduled execution or manual health run.',
    };
  });

  // Compute Category Metrics cleanly
  const activeErrors = errorEvents.filter((e) => e.status !== 'resolved');
  const recentServerErrors = activeErrors.filter(
    (e) => e.errorCategory === 'server_error'
  ).length;
  const failedServerActions = activeErrors.filter(
    (e) => e.errorCategory === 'server_action'
  ).length;
  const apiResponseIssues = activeErrors.filter(
    (e) => e.errorCategory === 'api_response'
  ).length;
  const dbFailuresCount =
    (recentUsersRes.error ? 1 : 0) +
    activeErrors.filter((e) => e.errorCategory === 'database_operation').length;
  const authFailuresCount =
    activeErrors.filter((e) => e.errorCategory === 'authentication').length +
    (lockedOtpsRes.data || []).length;
  const backgroundJobFailures = failedJobRuns.length;

  const availabilityStatus: 'operational' | 'degraded' | 'maintenance' = configSnap
    .config.maintenance.enabled
    ? 'maintenance'
    : recentUsersRes.error || recentServerErrors > 0 || backgroundJobFailures > 0
      ? 'degraded'
      : 'operational';

  const recentConfirmations: SystemHealthDiagnosticsData['dbActivityOverview']['recentContributionConfirmations'] =
    [
      ...(confirmedRotRes.data || []).map((c) => ({
        id: `rot-${c.id}`,
        groupId: c.group_id,
        groupName: groupNameMap.get(c.group_id) || 'Group',
        amount: Number(c.amount_paid || 0),
        source: 'Rotational contribution',
        confirmedAt: c.paid_at || new Date().toISOString(),
      })),
      ...(confirmedSavingsRes.data || []).map((s) => ({
        id: `sav-${s.id}`,
        groupId: '',
        groupName: 'Personal / Group Savings',
        amount: Number(s.amount || 0),
        source: 'Savings contribution',
        confirmedAt: s.submitted_at,
      })),
    ]
      .sort(
        (a, b) =>
          new Date(b.confirmedAt).getTime() - new Date(a.confirmedAt).getTime()
      )
      .slice(0, 10);

  const failedRecoveries = [
    ...(failedSecurityRes.data || []).map((s) => ({
      id: `sec-${s.id}`,
      userId: s.user_id,
      memberName: userNameMap.get(s.user_id) || 'Member',
      reason: 'Recovery link redemption failed validation',
      occurredAt: s.created_at,
    })),
    ...(failedCredsRes.data || []).map((c) => ({
      id: `cred-${c.id}`,
      userId: c.user_id,
      memberName: userNameMap.get(c.user_id) || 'Member',
      reason: `${c.failed_attempts} failed recovery attempt(s) on credential`,
      occurredAt: c.last_used_at || c.created_at,
    })),
  ]
    .sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime())
    .slice(0, 12);

  return {
    errorEventsTableReady,
    backgroundJobsTableReady,
    availability: {
      status: availabilityStatus,
      maintenanceEnabled: configSnap.config.maintenance.enabled,
      dbLatencyMs,
      recentServerErrors,
      failedServerActions,
      apiResponseIssues,
      databaseConnectionFailures: dbFailuresCount,
      authenticationFailures: authFailuresCount,
      backgroundJobFailures,
    },
    errorEvents,
    backgroundJobs,
    dbActivityOverview: {
      recentRegistrations: (recentUsersRes.data || []).map((u) => ({
        id: u.id,
        displayName: u.display_name || 'Member',
        accountType: u.auth_id ? 'Registered' : 'Guest',
        maskedPhone: maskPhoneNumber(u.phone_number),
        createdAt: u.created_at,
      })),
      recentInviteAcceptances: (acceptedInvitesRes.data || []).map((inv) => ({
        id: inv.id,
        token: inv.token,
        groupName: inv.group_name || groupNameMap.get(inv.group_id) || 'Group',
        role: inv.role || 'member',
        createdAt: inv.created_at,
      })),
      recentPaymentSubmissions: (claimsRes.data || []).map((p) => ({
        id: p.id,
        groupId: p.group_id,
        groupName: groupNameMap.get(p.group_id) || 'Group',
        amount: Number(p.amount || 0),
        method: p.payment_method || null,
        status: p.status,
        createdAt: p.created_at,
      })),
      recentContributionConfirmations: recentConfirmations,
      failedAccountRecoveries: failedRecoveries,
      failedBackgroundJobs: failedJobRuns,
    },
  };
}
