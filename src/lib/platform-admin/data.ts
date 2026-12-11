import { createPrivilegedServerClient } from '@/lib/supabase/admin';
import { isTableMissingError, type PlatformAdminRole } from '@/lib/platform-admin/auth';
import { maskPhoneNumber } from '@/lib/platform-admin/format';
import {
  fetchFinancialOperationsMonitors,
  type ContributionMonitorItem,
  type FinancialAdjustmentRecord,
  type PayoutMonitorItem,
} from '@/lib/platform-admin/financial-ops';
import type { IdentityReconciliationCaseItem } from '@/lib/platform-admin/identity-recovery';
import {
  fetchDisputesDashboardData,
  type DisputeDashboardItem,
} from '@/lib/platform-admin/disputes-ops';
import {
  fetchInvitationDashboardData,
  type InvitationDashboardItem,
  type InvitationDashboardStats,
} from '@/lib/platform-admin/invites-ops';
import {
  getPlatformConfig,
  type PlatformConfigSnapshot,
} from '@/lib/platform-config/service';
import {
  fetchNotificationsDashboardData,
  type NotificationsDashboardData,
} from '@/lib/platform-admin/notifications-ops';
import {
  fetchSystemHealthDiagnostics,
  type SystemHealthDiagnosticsData,
} from '@/lib/platform-admin/system-health-ops';
import {
  buildPlatformActivityMap,
  type PlatformActivityMapData,
} from '@/lib/platform-admin/activity-map';
import {
  FEATURE_ROLLOUTS_SETTINGS_KEY,
  mergeStoredFeatureRollouts,
  type FeatureRolloutFlag,
} from '@/lib/platform-config/rollouts';
import {
  PENDING_SUPER_ADMIN_REQUESTS_KEY,
  type PendingSuperAdminRequest,
} from '@/lib/platform-admin/boundaries';

export type ControlCentreSection =
  | 'overview'
  | 'users'
  | 'groups'
  | 'contributions'
  | 'support'
  | 'recovery'
  | 'invitations'
  | 'disputes'
  | 'notifications'
  | 'config'
  | 'health'
  | 'audit'
  | 'access';

export const CONTROL_CENTRE_SECTIONS: ControlCentreSection[] = [
  'overview',
  'users',
  'groups',
  'contributions',
  'support',
  'recovery',
  'invitations',
  'disputes',
  'notifications',
  'config',
  'health',
  'audit',
  'access',
];

export interface OperationalAlertItem {
  id: string;
  severity: 'critical' | 'warning' | 'info';
  title: string;
  description: string;
  count: number;
  href: string;
}

export interface ActivityTimelineItem {
  id: string;
  type:
    | 'member_joined'
    | 'group_created'
    | 'guest_recovery'
    | 'contribution_recorded'
    | 'payout_confirmed'
    | 'support_ticket'
    | 'admin_action';
  title: string;
  detail: string;
  timestamp: string;
  badge: string;
}

export interface OverviewMetrics {
  totalMembers: number;
  activeMembers30d: number;
  guestMembers: number;
  registeredMembers: number;
  totalGroups: number;
  activeContributionCycles: number;
  activeSavingsPlans: number;
  pendingContributionsCount: number;
  pendingPayoutsCount: number;
  openSupportTicketsCount: number;
  unresolvedDisputesCount: number;
  financials: {
    moneyExpected: number;
    moneySubmitted: number;
    moneyConfirmed: number;
    moneyPaidOut: number;
    moneyDisputed: number;
  };
}

export interface PlatformTableReadiness {
  table: string;
  ready: boolean;
  requiredFor: string;
}

export interface PlatformControlCentreSnapshot {
  overview: OverviewMetrics;
  alerts: OperationalAlertItem[];
  recentActivity: ActivityTimelineItem[];
  tableReadiness: PlatformTableReadiness[];
  users: Array<{
    id: string;
    auth_id: string | null;
    display_name: string | null;
    avatar_url: string | null;
    phone_number: string | null;
    maskedPhone: string | null;
    phone_verified: boolean;
    created_at: string;
    groupCount: number;
    hasActiveRecoveryKey: boolean;
    activeSessionsCount: number;
    isDuplicatePhone: boolean;
    accountStatus: 'active' | 'restricted' | 'suspended';
    pendingVerification: boolean;
    hasRecoveryProblems: boolean;
    isRecentlyJoined: boolean;
  }>;
  groups: Array<{
    id: string;
    name: string;
    group_kind: string;
    owner_id: string;
    ownerName: string;
    ownerIsGuest: boolean;
    memberCount: number;
    created_at: string;
    activeCyclesCount: number;
    cycleStatus: string | null;
    savingsStatus: string | null;
    groupStatus: 'active' | 'suspended' | 'archived' | 'restricted';
    suspiciousFlagged: boolean;
    openDisputesCount: number;
    overdueContributionsCount: number;
    pendingPayoutsCount: number;
    hasInactiveAdmin: boolean;
    suspectedFraud: boolean;
  }>;
  contributionsAndPayouts: {
    claims: Array<{
      id: string;
      group_id: string;
      groupName: string;
      user_id: string;
      memberName: string;
      amount: number;
      status: string;
      payment_method: string | null;
      reference: string | null;
      created_at: string;
    }>;
    payouts: Array<{
      id: string;
      group_id: string;
      groupName: string;
      recipient_user_id: string;
      recipientName: string;
      amount: number;
      status: string;
      reference: string | null;
      paid_at: string | null;
    }>;
    readyRounds: Array<{
      id: string;
      group_id: string;
      groupName: string;
      round_number: number;
      recipientName: string;
      expected_total: number;
      payout_status: string;
      due_date: string | null;
    }>;
    contributionsMonitor: ContributionMonitorItem[];
    payoutMonitor: PayoutMonitorItem[];
    adjustmentsTableReady: boolean;
    adjustments: FinancialAdjustmentRecord[];
  };
  recovery: {
    stats: {
      guestAccounts: number;
      registeredAccounts: number;
      guestsWithRecoveryCredentials: number;
      accountsWithoutRecoveryCredentials: number;
      failedRecoveryAttempts: number;
      revokedRecoveryCredentials: number;
      possibleDuplicateAccounts: number;
      unresolvedIdentityDisputes: number;
    };
    reconciliationTableReady: boolean;
    reconciliationCases: IdentityReconciliationCaseItem[];
    duplicatePhoneClusters: Array<{
      phoneSuffix: string;
      users: Array<{ id: string; display_name: string | null; phone_number: string | null; auth_id: string | null }>;
    }>;
    credentials: Array<{
      id: string;
      user_id: string;
      memberName: string;
      token_prefix: string;
      failed_attempts: number;
      last_used_at: string | null;
      revoked_at: string | null;
      created_at: string;
    }>;
    activeSessions: Array<{
      id: string;
      user_id: string;
      memberName: string;
      device_label: string | null;
      recovery_source: string | null;
      last_seen_at: string | null;
      expires_at: string;
    }>;
    verificationCodes: Array<{
      id: string;
      user_id: string;
      memberName: string;
      purpose: string;
      delivery_channel: string;
      status: string;
      attempts: number;
      created_at: string;
      expires_at: string;
    }>;
  };
  invitations: Array<{
    id: string;
    token: string;
    group_id: string;
    group_name: string | null;
    inviter_name: string | null;
    invite_type: string;
    status: string;
    used_count: number;
    max_uses: number | null;
    invited_phone_number: string | null;
    expires_at: string | null;
    created_at: string;
  }>;
  disputes: Array<{
    id: string;
    group_id: string;
    groupName: string;
    user_id: string;
    memberName: string;
    amount_owed: number;
    late_fee_applied: number;
    status: string;
    notes: string | null;
    created_at: string;
  }>;
  disputesOps: {
    disputeCasesTableReady: boolean;
    timelineTableReady: boolean;
    items: DisputeDashboardItem[];
  };
  invitesOps: {
    stats: InvitationDashboardStats;
    items: InvitationDashboardItem[];
  };
  supportTickets: {
    tableReady: boolean;
    messagesTableReady: boolean;
    items: Array<{
      id: string;
      ticket_number: string;
      user_id: string | null;
      memberName: string | null;
      group_id: string | null;
      groupName: string | null;
      category: string;
      subcategory: string | null;
      priority: string;
      status: string;
      subject: string;
      description: string | null;
      assigned_admin_email: string | null;
      created_at: string;
      updated_at: string;
    }>;
  };
  platformSettings: {
    tableReady: boolean;
    items: Array<{
      key: string;
      value: unknown;
      description: string | null;
      updated_by: string | null;
      updated_at: string;
    }>;
  };
  platformConfig: PlatformConfigSnapshot;
  featureRollouts: FeatureRolloutFlag[];
  notificationsOps: NotificationsDashboardData;
  systemHealthOps: SystemHealthDiagnosticsData;
  activityMap: PlatformActivityMapData;
  auditLogs: {
    adminAuditReady: boolean;
    adminLogs: Array<{
      id: string;
      admin_email: string;
      admin_role: string;
      action: string;
      target_type: string | null;
      target_id: string | null;
      reason: string | null;
      created_at: string;
    }>;
    securityLogs: Array<{
      id: string;
      user_id: string;
      memberName: string;
      event_type: string;
      created_at: string;
    }>;
  };
  adminAccess: {
    tableReady: boolean;
    envEmailsCount: number;
    envAuthIdsCount: number;
    dbAdmins: Array<{
      id: string;
      auth_user_id: string | null;
      email: string;
      display_name: string | null;
      role: PlatformAdminRole;
      is_active: boolean;
      granted_by: string | null;
      require_mfa: boolean;
      max_session_hours: number;
      session_revoked_after: string | null;
      last_active_at: string | null;
      last_aal: string | null;
      created_at: string;
    }>;
    pendingSuperAdminRequests: PendingSuperAdminRequest[];
  };
  health: {
    dbConnected: boolean;
    dbLatencyMs: number;
    serviceRoleConfigured: boolean;
    payoutEncryptionConfigured: boolean;
    envBootstrapConfigured: boolean;
  };
}

function normalizeDigitsSuffix(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 7) return null;
  return digits.slice(-10);
}

export async function fetchPlatformControlCentreSnapshot(): Promise<PlatformControlCentreSnapshot> {
  const db = createPrivilegedServerClient();
  const startedAt = Date.now();
  const nowIso = new Date().toISOString();
  const thirtyDaysAgoIso = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();

  const [
    usersRes,
    groupsRes,
    membershipsRes,
    cyclesRes,
    savingsPlansRes,
    rotContribsRes,
    expenseSplitsRes,
    expensePaymentsRes,
    expenseDisbursementsRes,
    claimsRes,
    payoutsRes,
    roundsRes,
    savingsContribsRes,
    savingsWithdrawalsRes,
    defaultsRes,
    invitesRes,
    guestSessionsRes,
    recoveryCredsRes,
    verifCodesRes,
    securityLogsRes,
    supportTicketsRes,
    platformSettingsRes,
    adminAuditRes,
    platformAdminsRes,
    moderationStatesRes,
    groupModerationStatesRes,
    supportMessagesCheckRes,
    reconciliationCasesRes,
    financialMonitors,
    disputesOps,
    invitesOps,
    platformConfig,
    notificationsOps,
    systemHealthOps,
  ] = await Promise.all([
    db
      .from('users')
      .select('id, auth_id, display_name, avatar_url, phone_number, phone_verified, created_at')
      .order('created_at', { ascending: false })
      .limit(500),
    db
      .from('groups')
      .select('id, name, group_kind, owner_id, created_at')
      .order('created_at', { ascending: false })
      .limit(500),
    db.from('group_members').select('group_id, user_id').limit(2000),
    db.from('rotational_cycles').select('id, group_id, status, contribution_amount, description').limit(500),
    db.from('savings_plans').select('id, group_id, status').limit(500),
    db.from('rotational_contributions').select('group_id, amount_due, amount_paid, status').limit(2000),
    db.from('expense_splits').select('amount, amount_paid, is_paid').limit(2000),
    db.from('expense_payments').select('id, group_id, user_id, amount, reference, payment_date, created_at').order('created_at', { ascending: false }).limit(500),
    db.from('expense_disbursements').select('amount').limit(1000),
    db.from('rotational_payment_claims').select('id, group_id, user_id, amount, status, payment_method, reference, created_at').order('created_at', { ascending: false }).limit(500),
    db.from('rotational_payouts').select('id, group_id, recipient_user_id, amount, status, reference, paid_at').order('paid_at', { ascending: false }).limit(500),
    db.from('rotational_rounds').select('id, group_id, round_number, recipient_user_id, expected_total, payout_status, paid_out_amount, due_date').limit(500),
    db.from('savings_contributions').select('id, user_id, amount, status, submitted_at').limit(1000),
    db.from('savings_withdrawals').select('id, group_id, user_id, amount, status, requested_at').limit(500),
    db.from('rotational_defaults').select('id, group_id, user_id, amount_owed, late_fee_applied, status, notes, created_at').order('created_at', { ascending: false }).limit(500),
    db.from('invites').select('id, token, group_id, group_name, inviter_name, invite_type, status, used_count, max_uses, invited_phone_number, expires_at, created_at').order('created_at', { ascending: false }).limit(500),
    db.from('guest_sessions').select('id, user_id, device_label, recovery_source, last_seen_at, expires_at, revoked_at, created_at').is('revoked_at', null).gt('expires_at', nowIso).order('created_at', { ascending: false }).limit(500),
    db.from('guest_recovery_credentials').select('id, user_id, token_prefix, failed_attempts, last_used_at, revoked_at, created_at').order('created_at', { ascending: false }).limit(500),
    db.from('member_verification_codes').select('id, user_id, purpose, delivery_channel, status, attempts, created_at, expires_at').order('created_at', { ascending: false }).limit(200),
    db.from('security_audit_logs').select('id, user_id, event_type, created_at').order('created_at', { ascending: false }).limit(100),
    db.from('support_tickets').select('*').order('created_at', { ascending: false }).limit(200),
    db.from('platform_settings').select('key, value, description, updated_by, updated_at').order('key', { ascending: true }),
    db.from('platform_admin_audit_logs').select('id, admin_email, admin_role, action, target_type, target_id, reason, created_at').order('created_at', { ascending: false }).limit(100),
    db.from('platform_admins').select('*').order('created_at', { ascending: false }),
    db.from('user_moderation_states').select('user_id, account_status, duplicate_flagged'),
    db.from('group_moderation_states').select('group_id, group_status, suspicious_activity_flagged'),
    db.from('support_ticket_messages').select('id').limit(1),
    db.from('identity_reconciliation_cases').select('*').order('created_at', { ascending: false }).limit(100),
    fetchFinancialOperationsMonitors(),
    fetchDisputesDashboardData(),
    fetchInvitationDashboardData(),
    getPlatformConfig(),
    fetchNotificationsDashboardData(),
    fetchSystemHealthDiagnostics(),
  ]);

  const dbLatencyMs = Date.now() - startedAt;

  const usersRaw = usersRes.data || [];
  const groupsRaw = groupsRes.data || [];
  const membershipsRaw = membershipsRes.data || [];
  const cyclesRaw = cyclesRes.data || [];
  const savingsPlansRaw = savingsPlansRes.data || [];
  const rotContribsRaw = rotContribsRes.data || [];
  const expenseSplitsRaw = expenseSplitsRes.data || [];
  const expensePaymentsRaw = expensePaymentsRes.data || [];
  const expenseDisbursementsRaw = expenseDisbursementsRes.data || [];
  const claimsRaw = claimsRes.data || [];
  const payoutsRaw = payoutsRes.data || [];
  const roundsRaw = roundsRes.data || [];
  const savingsContribsRaw = savingsContribsRes.data || [];
  const savingsWithdrawalsRaw = savingsWithdrawalsRes.data || [];
  const defaultsRaw = defaultsRes.data || [];
  const invitesRaw = invitesRes.data || [];
  const guestSessionsRaw = guestSessionsRes.data || [];
  const recoveryCredsRaw = recoveryCredsRes.data || [];
  const verifCodesRaw = verifCodesRes.data || [];
  const securityLogsRaw = securityLogsRes.data || [];

  const supportTableReady = !isTableMissingError(supportTicketsRes.error);
  const supportMessagesReady = !isTableMissingError(supportMessagesCheckRes.error);
  const reconciliationTableReady = !isTableMissingError(reconciliationCasesRes.error);
  const settingsTableReady = !isTableMissingError(platformSettingsRes.error);
  const adminAuditReady = !isTableMissingError(adminAuditRes.error);
  const platformAdminsReady = !isTableMissingError(platformAdminsRes.error);
  const moderationTableReady = !isTableMissingError(moderationStatesRes.error);
  const groupModerationReady = !isTableMissingError(groupModerationStatesRes.error);

  const supportTicketsRaw = supportTableReady ? supportTicketsRes.data || [] : [];
  const platformSettingsRaw = settingsTableReady ? platformSettingsRes.data || [] : [];
  const adminAuditRaw = adminAuditReady ? adminAuditRes.data || [] : [];
  const platformAdminsRaw = platformAdminsReady ? platformAdminsRes.data || [] : [];
  const moderationRowsRaw = moderationTableReady ? moderationStatesRes.data || [] : [];
  const groupModRowsRaw = groupModerationReady ? groupModerationStatesRes.data || [] : [];
  const moderationByUserId = new Map(
    moderationRowsRaw.map((m) => [
      m.user_id as string,
      {
        accountStatus: (m.account_status as 'active' | 'restricted' | 'suspended') || 'active',
        duplicateFlagged: Boolean(m.duplicate_flagged),
      },
    ])
  );
  const moderationByGroupId = new Map(
    groupModRowsRaw.map((m) => [
      m.group_id as string,
      {
        groupStatus:
          (m.group_status as 'active' | 'suspended' | 'archived' | 'restricted') || 'active',
        suspiciousFlagged: Boolean(m.suspicious_activity_flagged),
      },
    ])
  );

  const userById = new Map(usersRaw.map((u) => [u.id, u]));
  const groupById = new Map(groupsRaw.map((g) => [g.id, g]));

  // Group counts & duplicate phone detection
  const groupCountByUser = new Map<string, number>();
  const memberCountByGroup = new Map<string, number>();
  membershipsRaw.forEach((m) => {
    groupCountByUser.set(m.user_id, (groupCountByUser.get(m.user_id) || 0) + 1);
    memberCountByGroup.set(m.group_id, (memberCountByGroup.get(m.group_id) || 0) + 1);
  });

  const usersByPhoneSuffix = new Map<string, typeof usersRaw>();
  usersRaw.forEach((u) => {
    const suffix = normalizeDigitsSuffix(u.phone_number);
    if (!suffix) return;
    const arr = usersByPhoneSuffix.get(suffix) || [];
    arr.push(u);
    usersByPhoneSuffix.set(suffix, arr);
  });

  const duplicatePhoneClusters = Array.from(usersByPhoneSuffix.entries())
    .filter(([, list]) => list.length > 1)
    .map(([phoneSuffix, list]) => ({
      phoneSuffix,
      users: list.map((u) => ({
        id: u.id,
        display_name: u.display_name,
        phone_number: u.phone_number,
        auth_id: u.auth_id,
      })),
    }));

  const duplicateUserIds = new Set(
    duplicatePhoneClusters.flatMap((c) => c.users.map((u) => u.id))
  );

  const activeRecoveryUserIds = new Set(
    recoveryCredsRaw.filter((r) => !r.revoked_at).map((r) => r.user_id)
  );
  const activeSessionsByUser = new Map<string, number>();
  guestSessionsRaw.forEach((s) => {
    activeSessionsByUser.set(s.user_id, (activeSessionsByUser.get(s.user_id) || 0) + 1);
  });

  // 30-day active users across sessions, contributions, payments, security logs
  const activeMemberIds = new Set<string>();
  guestSessionsRaw.forEach((s) => {
    const seen = s.last_seen_at || s.created_at;
    if (seen && seen >= thirtyDaysAgoIso) activeMemberIds.add(s.user_id);
  });
  expensePaymentsRaw.forEach((p) => {
    if (p.created_at && p.created_at >= thirtyDaysAgoIso) activeMemberIds.add(p.user_id);
  });
  claimsRaw.forEach((c) => {
    if (c.created_at && c.created_at >= thirtyDaysAgoIso) activeMemberIds.add(c.user_id);
  });
  savingsContribsRaw.forEach((c) => {
    if (c.submitted_at && c.submitted_at >= thirtyDaysAgoIso) activeMemberIds.add(c.user_id);
  });
  securityLogsRaw.forEach((l) => {
    if (l.created_at && l.created_at >= thirtyDaysAgoIso) activeMemberIds.add(l.user_id);
  });

  const guestMembers = usersRaw.filter((u) => !u.auth_id).length;
  const registeredMembers = usersRaw.filter((u) => Boolean(u.auth_id)).length;

  // Financial Metrics (strictly separated)
  const expectedRotational = rotContribsRaw.reduce((sum, c) => sum + Number(c.amount_due || 0), 0);
  const expectedSplits = expenseSplitsRaw.reduce((sum, s) => sum + Number(s.amount || 0), 0);
  const moneyExpected = expectedRotational + expectedSplits;

  const pendingRotationalClaims = claimsRaw.filter((c) => c.status === 'verification_pending');
  const pendingSavingsContribs = savingsContribsRaw.filter((c) => c.status === 'verification_pending');
  const moneySubmitted =
    pendingRotationalClaims.reduce((sum, c) => sum + Number(c.amount || 0), 0) +
    pendingSavingsContribs.reduce((sum, c) => sum + Number(c.amount || 0), 0);

  const confirmedRotationalClaims = claimsRaw.filter((c) => c.status === 'confirmed');
  const verifiedSavingsContribs = savingsContribsRaw.filter((c) => c.status === 'verified');
  const moneyConfirmed =
    confirmedRotationalClaims.reduce((sum, c) => sum + Number(c.amount || 0), 0) +
    expensePaymentsRaw.reduce((sum, p) => sum + Number(p.amount || 0), 0) +
    verifiedSavingsContribs.reduce((sum, c) => sum + Number(c.amount || 0), 0);

  const moneyPaidOut =
    payoutsRaw
      .filter((p) => p.status === 'confirmed')
      .reduce((sum, p) => sum + Number(p.amount || 0), 0) +
    expenseDisbursementsRaw.reduce((sum, d) => sum + Number(d.amount || 0), 0);

  const openDefaults = defaultsRaw.filter((d) => d.status !== 'resolved');
  const rejectedClaims = claimsRaw.filter((c) => c.status === 'rejected');
  const moneyDisputed =
    openDefaults.reduce(
      (sum, d) => sum + Number(d.amount_owed || 0) + Number(d.late_fee_applied || 0),
      0
    ) + rejectedClaims.reduce((sum, c) => sum + Number(c.amount || 0), 0);

  const pendingPayoutRounds = roundsRaw.filter((r) => r.payout_status === 'ready_for_payout');
  const pendingWithdrawals = savingsWithdrawalsRaw.filter((w) => w.status === 'pending');
  const pendingPayoutsCount = pendingPayoutRounds.length + pendingWithdrawals.length;

  const openSupportTicketsCount = supportTicketsRaw.filter(
    (t) => t.status !== 'resolved' && t.status !== 'closed'
  ).length;

  // Clickable Operational Alerts
  const alerts: OperationalAlertItem[] = [];

  const failedRecoveryCreds = recoveryCredsRaw.filter((c) => (c.failed_attempts || 0) > 0 && !c.revoked_at);
  const lockedOtps = verifCodesRaw.filter((v) => v.status === 'locked' || v.status === 'pending_admin_dispatch');
  if (failedRecoveryCreds.length > 0 || lockedOtps.length > 0) {
    alerts.push({
      id: 'alert-recovery-issues',
      severity: lockedOtps.some((o) => o.status === 'locked') ? 'critical' : 'warning',
      title: `${failedRecoveryCreds.length + lockedOtps.length} account recovery / verification alerts need review`,
      description: `${failedRecoveryCreds.length} credential(s) with failed attempts and ${lockedOtps.length} OTP request(s) pending or locked.`,
      count: failedRecoveryCreds.length + lockedOtps.length,
      href: '/platform-admin?section=recovery',
    });
  }

  if (pendingPayoutsCount > 0) {
    alerts.push({
      id: 'alert-pending-payouts',
      severity: 'warning',
      title: `${pendingPayoutsCount} contribution payout(s) / withdrawals awaiting completion`,
      description: `${pendingPayoutRounds.length} rotational round(s) ready for payout and ${pendingWithdrawals.length} pending savings withdrawal(s).`,
      count: pendingPayoutsCount,
      href: '/platform-admin?section=contributions&filter=payouts',
    });
  }

  const pendingContribCount = pendingRotationalClaims.length + pendingSavingsContribs.length;
  if (pendingContribCount > 0) {
    alerts.push({
      id: 'alert-pending-contribs',
      severity: 'info',
      title: `${pendingContribCount} submitted contribution(s) awaiting confirmation`,
      description: `₦${moneySubmitted.toLocaleString()} submitted by members pending verification.`,
      count: pendingContribCount,
      href: '/platform-admin?section=contributions&filter=pending',
    });
  }

  if (openDefaults.length > 0) {
    alerts.push({
      id: 'alert-disputes-defaults',
      severity: 'critical',
      title: `${openDefaults.length} unresolved default / dispute record(s)`,
      description: `Total unresolved value: ₦${openDefaults.reduce((s, d) => s + Number(d.amount_owed || 0), 0).toLocaleString()}.`,
      count: openDefaults.length,
      href: '/platform-admin?section=disputes',
    });
  }

  const expiredOrStaleInvites = invitesRaw.filter(
    (inv) =>
      inv.status === 'expired' ||
      (inv.status === 'active' && inv.expires_at && inv.expires_at < nowIso)
  );
  if (expiredOrStaleInvites.length > 0) {
    alerts.push({
      id: 'alert-expired-invites',
      severity: 'info',
      title: `${expiredOrStaleInvites.length} invitation(s) have expired`,
      description: 'Review expired direct or community group links.',
      count: expiredOrStaleInvites.length,
      href: '/platform-admin?section=invitations&filter=expired',
    });
  }

  if (duplicatePhoneClusters.length > 0) {
    alerts.push({
      id: 'alert-duplicate-guests',
      severity: 'warning',
      title: `${duplicatePhoneClusters.length} phone number(s) match multiple member profiles`,
      description: 'Potential duplicate guest/user identities detected across phone variants.',
      count: duplicatePhoneClusters.length,
      href: '/platform-admin?section=recovery&filter=duplicates',
    });
  }

  if (openSupportTicketsCount > 0) {
    alerts.push({
      id: 'alert-support-tickets',
      severity: 'warning',
      title: `${openSupportTicketsCount} open support ticket(s) waiting for response`,
      description: 'Click to inspect member complaints and support requests.',
      count: openSupportTicketsCount,
      href: '/platform-admin?section=support',
    });
  }

  // Overdue Support Tickets (exceeding priority SLA window)
  const overdueTickets = supportTicketsRaw.filter((t) => {
    if (t.status === 'resolved' || t.status === 'closed') return false;
    const ageHours = (Date.now() - new Date(t.created_at).getTime()) / 3600000;
    const prio = (t.priority || 'medium').toLowerCase();
    const slaHours =
      prio === 'urgent' ? 2 : prio === 'high' ? 8 : prio === 'low' ? 72 : 24;
    return ageHours > slaHours;
  });
  if (overdueTickets.length > 0) {
    alerts.push({
      id: 'alert-overdue-support',
      severity: 'critical',
      title: `${overdueTickets.length} overdue support ticket(s) past target SLA`,
      description: 'High/urgent or aging support requests require immediate triage.',
      count: overdueTickets.length,
      href: '/platform-admin?section=support',
    });
  }

  // Suspicious / High-Failure Invitation Activity
  const declinedInvitesCount = invitesRaw.filter((i) => i.status === 'declined').length;
  const failedInvitesByGroup = new Map<string, number>();
  invitesRaw.forEach((inv) => {
    const isFailed =
      inv.status === 'declined' ||
      inv.status === 'revoked' ||
      (inv.status === 'active' && inv.expires_at && inv.expires_at < nowIso);
    if (isFailed) {
      failedInvitesByGroup.set(
        inv.group_id,
        (failedInvitesByGroup.get(inv.group_id) || 0) + 1
      );
    }
  });
  const suspiciousInviteGroupsCount = Array.from(failedInvitesByGroup.values()).filter(
    (cnt) => cnt >= 3
  ).length;
  if (declinedInvitesCount > 0 || suspiciousInviteGroupsCount > 0) {
    alerts.push({
      id: 'alert-suspicious-invites',
      severity: suspiciousInviteGroupsCount > 0 ? 'critical' : 'warning',
      title: `${declinedInvitesCount + suspiciousInviteGroupsCount} suspicious or declined invitation signal(s)`,
      description:
        suspiciousInviteGroupsCount > 0
          ? `${suspiciousInviteGroupsCount} group(s) with repeated failed/expired invite churn and ${declinedInvitesCount} declined invite(s).`
          : `${declinedInvitesCount} declined invitation(s) flagged for review.`,
      count: declinedInvitesCount + suspiciousInviteGroupsCount,
      href: '/platform-admin?section=invitations&filter=failed',
    });
  }

  // Failed Payment Verifications
  const failedClaims = claimsRaw.filter(
    (c) => c.status === 'rejected' || c.status === 'failed'
  );
  if (failedClaims.length > 0) {
    alerts.push({
      id: 'alert-failed-payments',
      severity: 'critical',
      title: `${failedClaims.length} failed / rejected payment verification(s)`,
      description: `₦${failedClaims
        .reduce((sum, c) => sum + Number(c.amount || 0), 0)
        .toLocaleString()} in member payment claims rejected or failed verification.`,
      count: failedClaims.length,
      href: '/platform-admin?section=contributions&filter=failed',
    });
  }

  const tableReadiness: PlatformTableReadiness[] = [
    {
      table: 'platform_admins',
      ready: platformAdminsReady,
      requiredFor: 'Database-backed admin RBAC & role management',
    },
    {
      table: 'support_tickets',
      ready: supportTableReady,
      requiredFor: 'Support Centre tickets & escalation queue',
    },
    {
      table: 'platform_settings',
      ready: settingsTableReady,
      requiredFor: 'Live platform configuration settings',
    },
    {
      table: 'platform_admin_audit_logs',
      ready: adminAuditReady,
      requiredFor: 'Control Centre administrative audit trail',
    },
    {
      table: 'user_moderation_states',
      ready: moderationTableReady,
      requiredFor: 'Member restriction/suspension status & duplicate flags',
    },
    {
      table: 'group_moderation_states',
      ready: groupModerationReady,
      requiredFor: 'Group suspend/archive/restrict & suspicious activity flags',
    },
    {
      table: 'financial_adjustments',
      ready: financialMonitors.adjustmentsTableReady,
      requiredFor: 'Controlled financial corrections, reversals & approval log',
    },
    {
      table: 'support_ticket_messages',
      ready: supportMessagesReady,
      requiredFor: 'Support Desk internal notes vs member-visible responses',
    },
    {
      table: 'identity_reconciliation_cases',
      ready: reconciliationTableReady,
      requiredFor: 'Controlled account linking & duplicate reconciliation approvals',
    },
    {
      table: 'dispute_cases',
      ready: disputesOps.disputeCasesTableReady,
      requiredFor: 'Control Centre dispute recordkeeping & status tracking',
    },
    {
      table: 'dispute_timeline_entries',
      ready: disputesOps.timelineTableReady,
      requiredFor: 'Dispute investigation & documented resolution log',
    },
    {
      table: 'broadcast_announcements',
      ready: notificationsOps.broadcastsTableReady,
      requiredFor: 'Safeguarded platform broadcast announcements',
    },
    {
      table: 'notification_deliveries',
      ready: notificationsOps.deliveriesTableReady,
      requiredFor: 'Notification delivery tracking & retries',
    },
    {
      table: 'system_error_events',
      ready: systemHealthOps.errorEventsTableReady,
      requiredFor: 'Structured application error reference & investigation log',
    },
    {
      table: 'background_job_runs',
      ready: systemHealthOps.backgroundJobsTableReady,
      requiredFor: 'Scheduled task monitoring & execution history',
    },
  ];

  const missingControlTables = tableReadiness.filter((t) => !t.ready);
  if (missingControlTables.length > 0) {
    alerts.push({
      id: 'alert-migration-pending',
      severity: 'info',
      title: `${missingControlTables.length} Control Centre schema table(s) awaiting Supabase migration`,
      description: `Missing: ${missingControlTables.map((t) => t.table).join(', ')}. Core telemetry is active; run the migration for Support & Config writes.`,
      count: missingControlTables.length,
      href: '/platform-admin?section=health',
    });
  }

  // Recent Platform Activity Timeline
  const timeline: ActivityTimelineItem[] = [];

  usersRaw.slice(0, 8).forEach((u) => {
    timeline.push({
      id: `user-${u.id}`,
      type: 'member_joined',
      title: u.auth_id ? 'Registered member joined' : 'Guest member record created',
      detail: `${u.display_name || 'Unnamed Member'}${u.phone_number ? ` (${u.phone_number})` : ''}`,
      timestamp: u.created_at,
      badge: u.auth_id ? 'Registered' : 'Guest',
    });
  });

  groupsRaw.slice(0, 8).forEach((g) => {
    const owner = userById.get(g.owner_id);
    timeline.push({
      id: `group-${g.id}`,
      type: 'group_created',
      title: `New ${g.group_kind || 'shared_expense'} group created`,
      detail: `${g.name} • Owner: ${owner?.display_name || g.owner_id.slice(0, 8)}`,
      timestamp: g.created_at,
      badge: g.group_kind || 'group',
    });
  });

  claimsRaw.slice(0, 8).forEach((c) => {
    const grp = groupById.get(c.group_id);
    const usr = userById.get(c.user_id);
    timeline.push({
      id: `claim-${c.id}`,
      type: 'contribution_recorded',
      title: `Contribution claim (${c.status})`,
      detail: `${usr?.display_name || 'Member'} submitted ₦${Number(c.amount || 0).toLocaleString()} in ${grp?.name || 'Group'}`,
      timestamp: c.created_at,
      badge: c.status,
    });
  });

  payoutsRaw.slice(0, 6).forEach((p) => {
    if (!p.paid_at) return;
    const grp = groupById.get(p.group_id);
    const usr = userById.get(p.recipient_user_id);
    timeline.push({
      id: `payout-${p.id}`,
      type: 'payout_confirmed',
      title: `Payout ${p.status}`,
      detail: `₦${Number(p.amount || 0).toLocaleString()} to ${usr?.display_name || 'Member'} (${grp?.name || 'Group'})`,
      timestamp: p.paid_at,
      badge: p.status,
    });
  });

  securityLogsRaw.slice(0, 8).forEach((l) => {
    const usr = userById.get(l.user_id);
    timeline.push({
      id: `sec-${l.id}`,
      type: 'guest_recovery',
      title: `Security event: ${l.event_type.replace(/_/g, ' ')}`,
      detail: `${usr?.display_name || l.user_id.slice(0, 8)}`,
      timestamp: l.created_at,
      badge: 'Security',
    });
  });

  supportTicketsRaw.slice(0, 6).forEach((t) => {
    timeline.push({
      id: `ticket-${t.id}`,
      type: 'support_ticket',
      title: `Support ticket ${t.ticket_number}`,
      detail: `${t.subject} (${t.priority})`,
      timestamp: t.created_at,
      badge: t.status,
    });
  });

  adminAuditRaw.slice(0, 6).forEach((a) => {
    timeline.push({
      id: `admin-${a.id}`,
      type: 'admin_action',
      title: `Admin action: ${a.action}`,
      detail: `${a.admin_email} (${a.admin_role})${a.target_type ? ` on ${a.target_type}` : ''}`,
      timestamp: a.created_at,
      badge: a.admin_role,
    });
  });

  timeline.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

  const cycleByGroup = new Map(cyclesRaw.map((c) => [c.group_id, c]));
  const savingsByGroup = new Map(savingsPlansRaw.map((s) => [s.group_id, s]));

  const envEmailsCount = (process.env.PLATFORM_ADMIN_EMAILS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean).length;
  const envAuthIdsCount = (process.env.PLATFORM_ADMIN_AUTH_IDS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean).length;

  return {
    overview: {
      totalMembers: usersRaw.length,
      activeMembers30d: activeMemberIds.size,
      guestMembers,
      registeredMembers,
      totalGroups: groupsRaw.length,
      activeContributionCycles: cyclesRaw.filter((c) => c.status === 'active').length,
      activeSavingsPlans: savingsPlansRaw.filter((s) => s.status === 'active').length,
      pendingContributionsCount: pendingContribCount,
      pendingPayoutsCount,
      openSupportTicketsCount,
      unresolvedDisputesCount: openDefaults.length,
      financials: {
        moneyExpected,
        moneySubmitted,
        moneyConfirmed,
        moneyPaidOut,
        moneyDisputed,
      },
    },
    alerts,
    recentActivity: timeline.slice(0, 20),
    tableReadiness,
    users: usersRaw.slice(0, 150).map((u) => {
      const mod = moderationByUserId.get(u.id);
      const userCreds = recoveryCredsRaw.filter((c) => c.user_id === u.id);
      const userOtps = verifCodesRaw.filter((v) => v.user_id === u.id);
      const hasFailedCred = userCreds.some((c) => (c.failed_attempts || 0) > 0 && !c.revoked_at);
      const hasLockedOrPendingOtp = userOtps.some(
        (v) => v.status === 'locked' || v.status === 'pending_admin_dispatch'
      );
      const pendingVerification = !u.phone_verified || hasLockedOrPendingOtp;
      const hasRecoveryProblems =
        hasFailedCred ||
        hasLockedOrPendingOtp ||
        (!u.auth_id && (groupCountByUser.get(u.id) || 0) > 0 && !activeRecoveryUserIds.has(u.id));
      const fourteenDaysAgoIso = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString();
      const accountStatus: 'active' | 'restricted' | 'suspended' =
        mod?.accountStatus || (hasLockedOrPendingOtp ? 'restricted' : 'active');

      return {
        id: u.id,
        auth_id: u.auth_id,
        display_name: u.display_name,
        avatar_url: u.avatar_url ?? null,
        phone_number: u.phone_number,
        maskedPhone: maskPhoneNumber(u.phone_number),
        phone_verified: Boolean(u.phone_verified),
        created_at: u.created_at,
        groupCount: groupCountByUser.get(u.id) || 0,
        hasActiveRecoveryKey: activeRecoveryUserIds.has(u.id),
        activeSessionsCount: activeSessionsByUser.get(u.id) || 0,
        isDuplicatePhone: duplicateUserIds.has(u.id) || Boolean(mod?.duplicateFlagged),
        accountStatus,
        pendingVerification,
        hasRecoveryProblems,
        isRecentlyJoined: Boolean(u.created_at && u.created_at >= fourteenDaysAgoIso),
      };
    }),
    groups: groupsRaw.slice(0, 150).map((g) => {
      const owner = userById.get(g.owner_id);
      const groupMod = moderationByGroupId.get(g.id);
      const ownerMod = moderationByUserId.get(g.owner_id);
      const activeCyclesCount =
        cyclesRaw.filter((c) => c.group_id === g.id && c.status === 'active').length +
        savingsPlansRaw.filter((s) => s.group_id === g.id && s.status === 'active').length;
      const openDisputesCount =
        defaultsRaw.filter((d) => d.group_id === g.id && d.status !== 'resolved').length +
        claimsRaw.filter((c) => c.group_id === g.id && c.status === 'rejected').length;
      const overdueContributionsCount = rotContribsRaw.filter(
        (c) =>
          (c as { group_id?: string }).group_id === g.id &&
          (c.status === 'overdue' ||
            Math.max(0, Number(c.amount_due || 0) - Number(c.amount_paid || 0)) > 0.01 &&
              c.status === 'pending')
      ).length;
      const pendingPayoutsCountForGroup =
        roundsRaw.filter((r) => r.group_id === g.id && r.payout_status === 'ready_for_payout')
          .length +
        savingsWithdrawalsRaw.filter((w) => w.group_id === g.id && w.status === 'pending').length;
      const hasInactiveAdmin =
        !activeMemberIds.has(g.owner_id) || ownerMod?.accountStatus === 'suspended';
      const rejectedInGroup = claimsRaw.filter(
        (c) => c.group_id === g.id && c.status === 'rejected'
      ).length;
      const suspectedFraud =
        Boolean(groupMod?.suspiciousFlagged) ||
        rejectedInGroup >= 2 ||
        (!owner?.auth_id && openDisputesCount > 0);

      return {
        id: g.id,
        name: g.name,
        group_kind: g.group_kind || 'shared_expense',
        owner_id: g.owner_id,
        ownerName: owner?.display_name || g.owner_id.slice(0, 8),
        ownerIsGuest: !owner?.auth_id,
        memberCount: memberCountByGroup.get(g.id) || 0,
        created_at: g.created_at,
        activeCyclesCount,
        cycleStatus: cycleByGroup.get(g.id)?.status ?? null,
        savingsStatus: savingsByGroup.get(g.id)?.status ?? null,
        groupStatus: groupMod?.groupStatus || 'active',
        suspiciousFlagged: Boolean(groupMod?.suspiciousFlagged),
        openDisputesCount,
        overdueContributionsCount,
        pendingPayoutsCount: pendingPayoutsCountForGroup,
        hasInactiveAdmin,
        suspectedFraud,
      };
    }),
    contributionsAndPayouts: {
      claims: claimsRaw.slice(0, 100).map((c) => ({
        id: c.id,
        group_id: c.group_id,
        groupName: groupById.get(c.group_id)?.name || 'Unknown Group',
        user_id: c.user_id,
        memberName: userById.get(c.user_id)?.display_name || 'Member',
        amount: Number(c.amount || 0),
        status: c.status,
        payment_method: c.payment_method,
        reference: c.reference,
        created_at: c.created_at,
      })),
      payouts: payoutsRaw.slice(0, 100).map((p) => ({
        id: p.id,
        group_id: p.group_id,
        groupName: groupById.get(p.group_id)?.name || 'Unknown Group',
        recipient_user_id: p.recipient_user_id,
        recipientName: userById.get(p.recipient_user_id)?.display_name || 'Member',
        amount: Number(p.amount || 0),
        status: p.status,
        reference: p.reference,
        paid_at: p.paid_at,
      })),
      readyRounds: pendingPayoutRounds.map((r) => ({
        id: r.id,
        group_id: r.group_id,
        groupName: groupById.get(r.group_id)?.name || 'Unknown Group',
        round_number: r.round_number,
        recipientName: userById.get(r.recipient_user_id)?.display_name || 'Member',
        expected_total: Number(r.expected_total || 0),
        payout_status: r.payout_status,
        due_date: r.due_date,
      })),
      contributionsMonitor: financialMonitors.contributionsMonitor,
      payoutMonitor: financialMonitors.payoutMonitor,
      adjustmentsTableReady: financialMonitors.adjustmentsTableReady,
      adjustments: financialMonitors.adjustments,
    },
    recovery: {
      stats: {
        guestAccounts: guestMembers,
        registeredAccounts: registeredMembers,
        guestsWithRecoveryCredentials: usersRaw.filter(
          (u) => !u.auth_id && activeRecoveryUserIds.has(u.id)
        ).length,
        accountsWithoutRecoveryCredentials: usersRaw.filter(
          (u) => !u.auth_id && !activeRecoveryUserIds.has(u.id)
        ).length,
        failedRecoveryAttempts: recoveryCredsRaw.reduce(
          (s, r) => s + Number(r.failed_attempts || 0),
          0
        ),
        revokedRecoveryCredentials: recoveryCredsRaw.filter((r) => Boolean(r.revoked_at)).length,
        possibleDuplicateAccounts: duplicatePhoneClusters.length,
        unresolvedIdentityDisputes:
          supportTicketsRaw.filter(
            (t) =>
              ['account', 'account_recovery'].includes((t.category || '').toLowerCase()) &&
              t.status !== 'resolved' &&
              t.status !== 'closed'
          ).length +
          verifCodesRaw.filter((v) => v.status === 'locked').length +
          (reconciliationTableReady
            ? (reconciliationCasesRes.data || []).filter(
                (r) => r.status !== 'resolved' && r.status !== 'approved' && r.status !== 'rejected'
              ).length
            : 0),
      },
      reconciliationTableReady,
      reconciliationCases: reconciliationTableReady
        ? (reconciliationCasesRes.data || []).map((r) => ({
            id: r.id,
            caseNumber: r.case_number,
            primaryUserId: r.primary_user_id,
            primaryMemberName: userById.get(r.primary_user_id)?.display_name || 'Member',
            secondaryUserIds: Array.isArray(r.secondary_user_ids) ? r.secondary_user_ids : [],
            caseType: r.case_type,
            status: r.status,
            reconciliationChecklist: (r.reconciliation_checklist || {}) as IdentityReconciliationCaseItem['reconciliationChecklist'],
            reason: r.reason,
            requestedByEmail: r.requested_by_email,
            approvedByEmail: r.approved_by_email,
            approvedAt: r.approved_at,
            approvalNotes: r.approval_notes,
            createdAt: r.created_at,
          }))
        : [],
      duplicatePhoneClusters,
      credentials: recoveryCredsRaw.slice(0, 100).map((r) => ({
        id: r.id,
        user_id: r.user_id,
        memberName: userById.get(r.user_id)?.display_name || 'Member',
        token_prefix: r.token_prefix,
        failed_attempts: Number(r.failed_attempts || 0),
        last_used_at: r.last_used_at,
        revoked_at: r.revoked_at,
        created_at: r.created_at,
      })),
      activeSessions: guestSessionsRaw.slice(0, 100).map((s) => ({
        id: s.id,
        user_id: s.user_id,
        memberName: userById.get(s.user_id)?.display_name || 'Member',
        device_label: s.device_label,
        recovery_source: s.recovery_source,
        last_seen_at: s.last_seen_at,
        expires_at: s.expires_at,
      })),
      verificationCodes: verifCodesRaw.slice(0, 100).map((v) => ({
        id: v.id,
        user_id: v.user_id,
        memberName: userById.get(v.user_id)?.display_name || 'Member',
        purpose: v.purpose,
        delivery_channel: v.delivery_channel,
        status: v.status,
        attempts: Number(v.attempts || 0),
        created_at: v.created_at,
        expires_at: v.expires_at,
      })),
    },
    invitations: invitesRaw.slice(0, 150),
    disputes: defaultsRaw.slice(0, 100).map((d) => ({
      id: d.id,
      group_id: d.group_id,
      groupName: groupById.get(d.group_id)?.name || 'Unknown Group',
      user_id: d.user_id,
      memberName: userById.get(d.user_id)?.display_name || 'Member',
      amount_owed: Number(d.amount_owed || 0),
      late_fee_applied: Number(d.late_fee_applied || 0),
      status: d.status,
      notes: d.notes,
      created_at: d.created_at,
    })),
    disputesOps,
    invitesOps,
    supportTickets: {
      tableReady: supportTableReady,
      messagesTableReady: supportMessagesReady,
      items: supportTicketsRaw.map((t) => ({
        id: t.id,
        ticket_number: t.ticket_number,
        user_id: t.user_id ?? null,
        memberName: t.user_id ? userById.get(t.user_id)?.display_name || 'Member' : null,
        group_id: t.group_id ?? null,
        groupName: t.group_id ? groupById.get(t.group_id)?.name || 'Group' : null,
        category: t.category || 'general',
        subcategory: (t as { subcategory?: string | null }).subcategory ?? null,
        priority: t.priority || 'medium',
        status: t.status || 'new',
        subject: t.subject,
        description: t.description ?? null,
        assigned_admin_email: t.assigned_admin_email ?? null,
        created_at: t.created_at,
        updated_at: (t as { updated_at?: string | null }).updated_at || t.created_at,
      })),
    },
    platformSettings: {
      tableReady: settingsTableReady,
      items: platformSettingsRaw,
    },
    platformConfig,
    featureRollouts: mergeStoredFeatureRollouts(
      platformSettingsRaw.find((s) => s.key === FEATURE_ROLLOUTS_SETTINGS_KEY)?.value
    ),
    notificationsOps,
    systemHealthOps,
    activityMap: buildPlatformActivityMap({
      windowDays: 14,
      users: usersRaw,
      groups: groupsRaw,
      claims: claimsRaw,
      savingsContribs: savingsContribsRaw,
      expensePayments: expensePaymentsRaw,
      payouts: payoutsRaw,
      withdrawals: savingsWithdrawalsRaw,
      supportTickets: supportTicketsRaw,
      securityLogs: securityLogsRaw,
    }),
    auditLogs: {
      adminAuditReady,
      adminLogs: adminAuditRaw,
      securityLogs: securityLogsRaw.slice(0, 100).map((l) => ({
        id: l.id,
        user_id: l.user_id,
        memberName: userById.get(l.user_id)?.display_name || 'Member',
        event_type: l.event_type,
        created_at: l.created_at,
      })),
    },
    adminAccess: {
      tableReady: platformAdminsReady,
      envEmailsCount,
      envAuthIdsCount,
      dbAdmins: platformAdminsRaw.map((row) => ({
        id: row.id as string,
        auth_user_id: (row.auth_user_id as string | null) ?? null,
        email: row.email as string,
        display_name: (row.display_name as string | null) ?? null,
        role: row.role as PlatformAdminRole,
        is_active: Boolean(row.is_active),
        granted_by: (row.granted_by as string | null) ?? null,
        require_mfa: Boolean((row as { require_mfa?: boolean | null }).require_mfa),
        max_session_hours: Number(
          (row as { max_session_hours?: number | null }).max_session_hours || 12
        ),
        session_revoked_after:
          ((row as { session_revoked_after?: string | null }).session_revoked_after) ?? null,
        last_active_at:
          ((row as { last_active_at?: string | null }).last_active_at) ?? null,
        last_aal: ((row as { last_aal?: string | null }).last_aal) ?? null,
        created_at: row.created_at as string,
      })),
      pendingSuperAdminRequests: Array.isArray(
        platformSettingsRaw.find((s) => s.key === PENDING_SUPER_ADMIN_REQUESTS_KEY)?.value
      )
        ? (platformSettingsRaw.find((s) => s.key === PENDING_SUPER_ADMIN_REQUESTS_KEY)!
            .value as PendingSuperAdminRequest[])
        : [],
    },
    health: {
      dbConnected: !usersRes.error,
      dbLatencyMs,
      serviceRoleConfigured: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY),
      payoutEncryptionConfigured: Boolean(process.env.PAYOUT_ENCRYPTION_KEY),
      envBootstrapConfigured: envEmailsCount > 0 || envAuthIdsCount > 0,
    },
  };
}
