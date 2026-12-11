import { createPrivilegedServerClient } from '@/lib/supabase/admin';
import { isTableMissingError } from '@/lib/platform-admin/auth';
import { maskPhoneNumber } from '@/lib/platform-admin/format';
import {
  canAccessFinancialInvestigation,
  type PlatformAdminRole,
} from '@/lib/platform-admin/rbac';

export interface MemberJourneyEvent {
  id: string;
  category: 'account' | 'group' | 'financial' | 'security' | 'support';
  title: string;
  detail: string;
  badge: string;
  timestamp: string;
}

export interface PlatformMemberDetail {
  overview: {
    id: string;
    displayName: string;
    avatarUrl: string | null;
    maskedPhone: string | null;
    rawPhoneNumber: string | null;
    email: string | null;
    accountType: 'Registered' | 'Guest';
    authId: string | null;
    authProvider: string | null;
    emailConfirmedAt: string | null;
    createdAt: string;
    accountStatus: 'active' | 'restricted' | 'suspended';
    statusReason: string | null;
    duplicateFlagged: boolean;
    lastActiveAt: string | null;
    phoneVerified: boolean;
    verificationLabel: 'Verified' | 'Pending Verification' | 'Unverified';
    groupCount: number;
    contributionCycleCount: number;
  };
  groups: Array<{
    groupId: string;
    name: string;
    groupKind: string;
    role: string;
    status: string;
    joinedAt: string | null;
  }>;
  financialActivity: {
    accessPolicy: {
      canInspectTransactions: boolean;
      memberPrivacyMasked: boolean;
      restrictionReason: string | null;
    };
    summary: {
      confirmedContributions: number;
      submittedClaimsPending: number;
      payoutsReceived: number;
      outstandingObligations: number;
      disputedAmount: number;
    };
    contributionPayments: Array<{
      id: string;
      groupName: string;
      source: 'Rotational' | 'Savings';
      amountDue: number;
      amountPaid: number;
      status: string;
      date: string | null;
    }>;
    sharedExpenses: Array<{
      id: string;
      groupName: string;
      title: string;
      shareAmount: number;
      amountPaid: number;
      isPaid: boolean;
      date: string | null;
    }>;
    paymentConfirmations: Array<{
      id: string;
      groupName: string;
      amount: number;
      method: string | null;
      reference: string | null;
      status: string;
      createdAt: string;
    }>;
    payoutRecords: Array<{
      id: string;
      groupName: string;
      type: 'Rotational Payout' | 'Savings Withdrawal';
      amount: number;
      reference: string | null;
      status: string;
      date: string | null;
    }>;
    disputedTransactions: Array<{
      id: string;
      groupName: string;
      type: 'Default' | 'Rejected Claim';
      amount: number;
      status: string;
      notes: string | null;
      date: string;
    }>;
  };
  accountSecurity: {
    hasAuthLink: boolean;
    authId: string | null;
    phoneVerified: boolean;
    recoveryCredentials: Array<{
      id: string;
      tokenPrefix: string;
      failedAttempts: number;
      lastUsedAt: string | null;
      revokedAt: string | null;
      createdAt: string;
    }>;
    activeSessions: Array<{
      id: string;
      deviceLabel: string | null;
      recoverySource: string | null;
      lastSeenAt: string | null;
      expiresAt: string;
      createdAt: string;
    }>;
    verificationCodes: Array<{
      id: string;
      purpose: string;
      deliveryChannel: string;
      status: string;
      attempts: number;
      createdAt: string;
      expiresAt: string;
    }>;
    securityEvents: Array<{
      id: string;
      eventType: string;
      createdAt: string;
    }>;
    duplicateSiblings: Array<{
      id: string;
      displayName: string | null;
      maskedPhone: string | null;
      authId: string | null;
      createdAt: string;
    }>;
  };
  supportHistory: {
    ticketsReady: boolean;
    tickets: Array<{
      id: string;
      ticketNumber: string;
      category: string;
      priority: string;
      status: string;
      subject: string;
      description: string | null;
      resolutionNotes: string | null;
      assignedAdminEmail: string | null;
      createdAt: string;
    }>;
    adminActions: Array<{
      id: string;
      adminEmail: string;
      adminRole: string;
      action: string;
      reason: string | null;
      createdAt: string;
    }>;
  };
  assistContext: {
    moderationTableReady: boolean;
    groupInvites: Array<{
      id: string;
      token: string;
      groupId: string;
      groupName: string;
      inviteType: string;
      status: string;
    }>;
  };
  journeyTimeline: MemberJourneyEvent[];
}

export async function fetchPlatformMemberDetail(
  userId: string,
  options?: { viewerRole?: PlatformAdminRole }
): Promise<PlatformMemberDetail | null> {
  const canInspectTransactions = options?.viewerRole
    ? canAccessFinancialInvestigation(options.viewerRole)
    : false;
  const db = createPrivilegedServerClient();

  const { data: userRow, error: userErr } = await db
    .from('users')
    .select('id, auth_id, display_name, avatar_url, phone_number, phone_verified, created_at')
    .eq('id', userId)
    .maybeSingle();

  if (userErr || !userRow) {
    return null;
  }

  let authEmail: string | null = null;
  let authProvider: string | null = null;
  let emailConfirmedAt: string | null = null;
  let authLastSignInAt: string | null = null;

  if (userRow.auth_id) {
    try {
      const { data: authData } = await db.auth.admin.getUserById(userRow.auth_id);
      if (authData?.user) {
        authEmail = authData.user.email ?? null;
        authProvider =
          (authData.user.app_metadata?.provider as string | undefined) || 'email';
        emailConfirmedAt = authData.user.email_confirmed_at ?? null;
        authLastSignInAt = authData.user.last_sign_in_at ?? null;
      }
    } catch {
      // Best-effort auth lookup
    }
  }

  const nowIso = new Date().toISOString();
  const [
    membershipsRes,
    rotContribsRes,
    savingsContribsRes,
    expenseSplitsRes,
    expensePaymentsRes,
    claimsRes,
    payoutsRes,
    withdrawalsRes,
    defaultsRes,
    recoveryCredsRes,
    activeSessionsRes,
    verifCodesRes,
    securityLogsRes,
    ticketsRes,
    adminLogsRes,
    modStateRes,
    directInvitesRes,
    allSessionsRes,
  ] = await Promise.all([
    db
      .from('group_members')
      .select('group_id, role, joined_at, groups (id, name, group_kind, owner_id)')
      .eq('user_id', userId),
    db
      .from('rotational_contributions')
      .select('id, cycle_id, group_id, amount_due, amount_paid, status, paid_at')
      .eq('user_id', userId)
      .limit(200),
    db
      .from('savings_contributions')
      .select('id, plan_id, group_id, amount, status, submitted_at')
      .eq('user_id', userId)
      .limit(200),
    db
      .from('expense_splits')
      .select('id, amount, amount_paid, is_paid, paid_at, expenses (id, title, description, date, group_id)')
      .eq('user_id', userId)
      .limit(200),
    db
      .from('expense_payments')
      .select('id, group_id, amount, payment_method, reference, payment_date, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(100),
    db
      .from('rotational_payment_claims')
      .select('id, group_id, amount, payment_method, reference, status, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(150),
    db
      .from('rotational_payouts')
      .select('id, group_id, amount, reference, status, paid_at')
      .eq('recipient_user_id', userId)
      .order('paid_at', { ascending: false })
      .limit(100),
    db
      .from('savings_withdrawals')
      .select('id, group_id, amount, status, requested_at')
      .eq('user_id', userId)
      .order('requested_at', { ascending: false })
      .limit(100),
    db
      .from('rotational_defaults')
      .select('id, group_id, amount_owed, late_fee_applied, status, notes, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(100),
    db
      .from('guest_recovery_credentials')
      .select('id, token_prefix, failed_attempts, last_used_at, revoked_at, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false }),
    db
      .from('guest_sessions')
      .select('id, device_label, recovery_source, last_seen_at, expires_at, created_at')
      .eq('user_id', userId)
      .is('revoked_at', null)
      .gt('expires_at', nowIso)
      .order('created_at', { ascending: false }),
    db
      .from('member_verification_codes')
      .select('id, purpose, delivery_channel, status, attempts, created_at, expires_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(30),
    db
      .from('security_audit_logs')
      .select('id, event_type, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(40),
    db
      .from('support_tickets')
      .select('id, ticket_number, category, priority, status, subject, description, resolution_notes, assigned_admin_email, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false }),
    db
      .from('platform_admin_audit_logs')
      .select('id, admin_email, admin_role, action, reason, created_at, metadata, target_id')
      .order('created_at', { ascending: false })
      .limit(100),
    db
      .from('user_moderation_states')
      .select('account_status, duplicate_flagged, status_reason')
      .eq('user_id', userId)
      .maybeSingle(),
    db
      .from('invites')
      .select('id, token, group_id, group_name, invite_type, status, created_at')
      .eq('target_user_id', userId)
      .order('created_at', { ascending: false })
      .limit(30),
    db
      .from('guest_sessions')
      .select('id, device_label, recovery_source, revoked_at, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(30),
  ]);

  const groupRows = (membershipsRes.data || [])
    .map((m) => {
      const g = m.groups as unknown as {
        id: string;
        name: string;
        group_kind?: string | null;
        owner_id?: string | null;
      } | null;
      if (!g || Array.isArray(g)) return null;
  return {
        groupId: g.id,
        name: g.name,
        groupKind: g.group_kind || 'shared_expense',
        role: g.owner_id === userId || m.role === 'owner' ? 'Admin' : 'Member',
        joinedAt: (m as { joined_at?: string | null }).joined_at ?? null,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const memberGroupIds = groupRows.map((g) => g.groupId);

  const [cyclesRes, savingsRes, groupInvitesRes] =
    memberGroupIds.length > 0
      ? await Promise.all([
          db
            .from('rotational_cycles')
            .select('id, group_id, status')
            .in('group_id', memberGroupIds),
          db
            .from('savings_plans')
            .select('id, group_id, status')
            .in('group_id', memberGroupIds),
          db
            .from('invites')
            .select('id, token, group_id, group_name, invite_type, status')
            .in('group_id', memberGroupIds)
            .order('created_at', { ascending: false })
            .limit(30),
        ])
      : [{ data: [] }, { data: [] }, { data: [] }];

  const cycleByGroup = new Map(
    (cyclesRes.data || []).map((c) => [c.group_id as string, c.status as string])
  );
  const savingsByGroup = new Map(
    (savingsRes.data || []).map((s) => [s.group_id as string, s.status as string])
  );

  // Build unified group name map for financial tables
  const allReferencedGroupIds = new Set<string>(memberGroupIds);
  (rotContribsRes.data || []).forEach((r) => allReferencedGroupIds.add(r.group_id));
  (claimsRes.data || []).forEach((c) => allReferencedGroupIds.add(c.group_id));
  (payoutsRes.data || []).forEach((p) => allReferencedGroupIds.add(p.group_id));
  (defaultsRes.data || []).forEach((d) => allReferencedGroupIds.add(d.group_id));

  const groupNameMap = new Map<string, string>(groupRows.map((g) => [g.groupId, g.name]));
  const missingGroupIds = Array.from(allReferencedGroupIds).filter((id) => !groupNameMap.has(id));
  if (missingGroupIds.length > 0) {
    const { data: extraGroups } = await db
      .from('groups')
      .select('id, name')
      .in('id', missingGroupIds);
    (extraGroups || []).forEach((g) => groupNameMap.set(g.id, g.name));
  }

  // Find potential duplicate siblings by trailing 10 digits
  const phoneDigits = (userRow.phone_number || '').replace(/\D/g, '');
  let duplicateSiblings: PlatformMemberDetail['accountSecurity']['duplicateSiblings'] = [];
  if (phoneDigits.length >= 7) {
    const suffix = phoneDigits.slice(-7);
    const { data: potentialMatches } = await db
      .from('users')
      .select('id, display_name, phone_number, auth_id, created_at')
      .ilike('phone_number', `%${suffix}`)
      .neq('id', userId)
      .limit(10);
    duplicateSiblings = (potentialMatches || [])
      .filter((m) => (m.phone_number || '').replace(/\D/g, '').slice(-10) === phoneDigits.slice(-10))
      .map((m) => ({
        id: m.id,
        displayName: m.display_name,
        maskedPhone: maskPhoneNumber(m.phone_number),
        authId: m.auth_id,
        createdAt: m.created_at,
      }));
  }

  const verifCodes = verifCodesRes.data || [];
  const hasLockedOrPendingOtp = verifCodes.some(
    (v) => v.status === 'locked' || v.status === 'pending_admin_dispatch'
  );
  const moderationTableReady = !isTableMissingError(modStateRes.error);
  const modRow = moderationTableReady ? modStateRes.data : null;
  const accountStatus =
    (modRow?.account_status as 'active' | 'restricted' | 'suspended' | undefined) ||
    (hasLockedOrPendingOtp ? 'restricted' : 'active');

  const activityTimestamps = [
    authLastSignInAt,
    ...(activeSessionsRes.data || []).map((s) => s.last_seen_at || s.created_at),
    ...(securityLogsRes.data || []).map((l) => l.created_at),
    ...(claimsRes.data || []).map((c) => c.created_at),
    ...(expensePaymentsRes.data || []).map((p) => p.created_at),
  ]
    .filter((t): t is string => Boolean(t))
    .sort((a, b) => new Date(b).getTime() - new Date(a).getTime());

  const rotContribs = rotContribsRes.data || [];
  const savContribs = savingsContribsRes.data || [];
  const splits = expenseSplitsRes.data || [];
  const claims = claimsRes.data || [];
  const payouts = payoutsRes.data || [];
  const defaults = defaultsRes.data || [];
  const expPayments = expensePaymentsRes.data || [];

  const confirmedContributions =
    claims
      .filter((c) => c.status === 'confirmed')
      .reduce((sum, c) => sum + Number(c.amount || 0), 0) +
    expPayments.reduce((sum, p) => sum + Number(p.amount || 0), 0) +
    savContribs
      .filter((s) => s.status === 'verified')
      .reduce((sum, s) => sum + Number(s.amount || 0), 0);

  const submittedClaimsPending =
    claims
      .filter((c) => c.status === 'verification_pending')
      .reduce((sum, c) => sum + Number(c.amount || 0), 0) +
    savContribs
      .filter((s) => s.status === 'verification_pending')
      .reduce((sum, s) => sum + Number(s.amount || 0), 0);

  const payoutsReceived = payouts
    .filter((p) => p.status === 'confirmed')
    .reduce((sum, p) => sum + Number(p.amount || 0), 0);

  const outstandingObligations =
    rotContribs.reduce(
      (sum, c) => sum + Math.max(0, Number(c.amount_due || 0) - Number(c.amount_paid || 0)),
      0
    ) +
    splits.reduce(
      (sum, s) =>
        s.is_paid
          ? sum
          : sum + Math.max(0, Number(s.amount || 0) - Number(s.amount_paid || 0)),
      0
    );

  const disputedAmount =
    defaults
      .filter((d) => d.status !== 'resolved')
      .reduce(
        (sum, d) => sum + Number(d.amount_owed || 0) + Number(d.late_fee_applied || 0),
        0
      ) +
    claims
      .filter((c) => c.status === 'rejected')
      .reduce((sum, c) => sum + Number(c.amount || 0), 0);

  const ticketsReady = !isTableMissingError(ticketsRes.error);
  const hasActiveOperationalIssue =
    (ticketsReady &&
      (ticketsRes.data || []).some(
        (t) => t.status !== 'resolved' && t.status !== 'closed'
      )) ||
    defaults.some((d) => d.status !== 'resolved') ||
    claims.some((c) => c.status === 'rejected');
  const memberPrivacyMasked = !canInspectTransactions || !hasActiveOperationalIssue;
  const restrictionReason = !canInspectTransactions
    ? 'Transaction history is restricted to Super Admin, Finance Ops, and Read-Only Auditor roles.'
    : !hasActiveOperationalIssue
      ? 'Private member-to-member shared expense notes remain masked because there is no open support ticket or unresolved financial dispute.'
      : null;
  const adminLogsReady = !isTableMissingError(adminLogsRes.error);
  const filteredAdminLogs = adminLogsReady
    ? (adminLogsRes.data || []).filter((log) => {
        const meta = (log.metadata || {}) as Record<string, unknown>;
        return log.target_id === userId || meta.user_id === userId;
      })
    : [];

  const journeyTimeline: MemberJourneyEvent[] = [
    {
      id: `join-app-${userRow.id}`,
      category: 'account',
      title: 'Joined SabiSpend',
      detail: `Created ${userRow.auth_id ? 'Registered' : 'Guest'} member profile`,
      badge: userRow.auth_id ? 'Registered' : 'Guest',
      timestamp: userRow.created_at,
    },
  ];

  (directInvitesRes.data || []).forEach((inv) => {
    const gName = inv.group_name || groupNameMap.get(inv.group_id) || 'Group';
    const verb =
      inv.status === 'accepted'
        ? `Accepted ${gName} invitation`
        : inv.status === 'declined'
          ? `Declined ${gName} invitation`
          : `Invited to ${gName}`;
    journeyTimeline.push({
      id: `inv-${inv.id}`,
      category: 'group',
      title: verb,
      detail: `Token ${inv.token} (${inv.invite_type})`,
      badge: inv.status,
      timestamp: inv.created_at,
    });
  });

  groupRows.forEach((g) => {
    if (!g.joinedAt) return;
    journeyTimeline.push({
      id: `grp-join-${g.groupId}`,
      category: 'group',
      title: `Joined ${g.name}`,
      detail: `Role: ${g.role} • ${g.groupKind}`,
      badge: g.role,
      timestamp: g.joinedAt,
    });
  });

  // Identify chronological first contribution submission cleanly
  const chronologicalSubmissions = [
    ...claims.map((c) => ({
      id: `claim-${c.id}`,
      amount: Number(c.amount || 0),
      groupName: groupNameMap.get(c.group_id) || 'Group',
      status: c.status,
      timestamp: c.created_at,
    })),
    ...(savingsContribsRes.data || []).map((s) => ({
      id: `sav-${s.id}`,
      amount: Number(s.amount || 0),
      groupName: groupNameMap.get(s.group_id) || 'Savings',
      status: s.status,
      timestamp: s.submitted_at,
    })),
  ].sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

  if (canInspectTransactions) {
    chronologicalSubmissions.forEach((sub, idx) => {
      journeyTimeline.push({
        id: `sub-${sub.id}`,
        category: 'financial',
        title: idx === 0 ? 'First contribution submitted' : 'Contribution submitted',
        detail: `₦${sub.amount.toLocaleString()} for ${sub.groupName}`,
        badge: sub.status,
        timestamp: sub.timestamp,
      });
    });

    rotContribs
      .filter((rc) => (rc.status === 'confirmed' || rc.status === 'paid') && rc.paid_at)
      .forEach((rc) => {
        journeyTimeline.push({
          id: `conf-rot-${rc.id}`,
          category: 'financial',
          title: 'Contribution confirmed',
          detail: `₦${Number(rc.amount_paid || 0).toLocaleString()} in ${groupNameMap.get(rc.group_id) || 'Group'}`,
          badge: 'Confirmed',
          timestamp: rc.paid_at as string,
        });
      });

    payouts.forEach((p) => {
      if (!p.paid_at) return;
      journeyTimeline.push({
        id: `payout-${p.id}`,
        category: 'financial',
        title: `Payout ${p.status}`,
        detail: `₦${Number(p.amount || 0).toLocaleString()} from ${groupNameMap.get(p.group_id) || 'Group'}`,
        badge: p.status,
        timestamp: p.paid_at,
      });
    });
  }

  (recoveryCredsRes.data || []).forEach((cred) => {
    journeyTimeline.push({
      id: `cred-gen-${cred.id}`,
      category: 'security',
      title: 'Account recovery link generated',
      detail: `Credential prefix ${cred.token_prefix}••••`,
      badge: 'Recovery',
      timestamp: cred.created_at,
    });
    if (cred.revoked_at) {
      journeyTimeline.push({
        id: `cred-rev-${cred.id}`,
        category: 'security',
        title: 'Account recovery credential revoked',
        detail: `Credential prefix ${cred.token_prefix}•••• deactivated`,
        badge: 'Revoked',
        timestamp: cred.revoked_at,
      });
    }
  });

  (allSessionsRes.data || []).forEach((sess) => {
    journeyTimeline.push({
      id: `sess-${sess.id}`,
      category: 'security',
      title: 'New device session created',
      detail: `${sess.device_label || 'Browser Session'} (${sess.recovery_source || 'invite'})`,
      badge: sess.revoked_at ? 'Revoked' : 'Session',
      timestamp: sess.created_at,
    });
  });

  (securityLogsRes.data || []).forEach((ev) => {
    if (ev.event_type === 'recovery_credential_generated') return;
    journeyTimeline.push({
      id: `sec-${ev.id}`,
      category: 'security',
      title: ev.event_type.replace(/_/g, ' '),
      detail: 'Recorded security event',
      badge: 'Security',
      timestamp: ev.created_at,
    });
  });

  if (ticketsReady) {
    (ticketsRes.data || []).forEach((t) => {
      journeyTimeline.push({
        id: `tkt-${t.id}`,
        category: 'support',
        title: `Support ticket ${t.ticket_number} opened`,
        detail: `${t.subject} (${t.priority})`,
        badge: t.status,
        timestamp: t.created_at,
      });
    });
  }

  filteredAdminLogs.forEach((a) => {
    journeyTimeline.push({
      id: `adm-${a.id}`,
      category: 'support',
      title: `Admin: ${a.action.replace(/_/g, ' ')}`,
      detail: `${a.admin_email}${a.reason ? ` — ${a.reason}` : ''}`,
      badge: a.admin_role,
      timestamp: a.created_at,
    });
  });

  journeyTimeline.sort(
    (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
  );

  return {
    overview: {
      id: userRow.id,
      displayName: userRow.display_name || 'Unnamed Member',
      avatarUrl: userRow.avatar_url ?? null,
      maskedPhone: maskPhoneNumber(userRow.phone_number),
      rawPhoneNumber: userRow.phone_number ?? null,
      email: authEmail,
      accountType: userRow.auth_id ? 'Registered' : 'Guest',
      authId: userRow.auth_id,
      authProvider,
      emailConfirmedAt,
      createdAt: userRow.created_at,
      accountStatus,
      statusReason: modRow?.status_reason ?? null,
      duplicateFlagged: Boolean(modRow?.duplicate_flagged) || duplicateSiblings.length > 0,
      lastActiveAt: activityTimestamps[0] || userRow.created_at,
      phoneVerified: Boolean(userRow.phone_verified),
      verificationLabel: userRow.phone_verified
        ? 'Verified'
        : hasLockedOrPendingOtp
        ? 'Pending Verification'
        : 'Unverified',
      groupCount: groupRows.length,
      contributionCycleCount:
        new Set([
          ...rotContribs.map((c) => c.cycle_id),
          ...savContribs.map((s) => s.plan_id),
        ]).size,
    },
    groups: groupRows.map((g) => ({
      groupId: g.groupId,
      name: g.name,
      groupKind: g.groupKind,
      role: g.role,
      status: cycleByGroup.get(g.groupId) || savingsByGroup.get(g.groupId) || 'Active',
      joinedAt: g.joinedAt,
    })),
    financialActivity: {
      accessPolicy: {
        canInspectTransactions,
        memberPrivacyMasked,
        restrictionReason,
      },
      summary: {
        confirmedContributions: canInspectTransactions ? confirmedContributions : 0,
        submittedClaimsPending: canInspectTransactions ? submittedClaimsPending : 0,
        payoutsReceived: canInspectTransactions ? payoutsReceived : 0,
        outstandingObligations: canInspectTransactions ? outstandingObligations : 0,
        disputedAmount,
      },
      contributionPayments: canInspectTransactions
        ? [
            ...rotContribs.map((c) => ({
              id: c.id,
              groupName: groupNameMap.get(c.group_id) || 'Group',
              source: 'Rotational' as const,
              amountDue: Number(c.amount_due || 0),
              amountPaid: Number(c.amount_paid || 0),
              status: c.status,
              date: c.paid_at,
            })),
            ...savContribs.map((s) => ({
              id: s.id,
              groupName: groupNameMap.get(s.group_id) || 'Group',
              source: 'Savings' as const,
              amountDue: Number(s.amount || 0),
              amountPaid: s.status === 'verified' ? Number(s.amount || 0) : 0,
              status: s.status,
              date: s.submitted_at,
            })),
          ]
        : [],
      sharedExpenses: canInspectTransactions
        ? splits.map((s) => {
            const exp = s.expenses as unknown as {
              title?: string | null;
              description?: string | null;
              date?: string | null;
              group_id?: string | null;
            } | null;
            return {
              id: s.id,
              groupName: (exp?.group_id && groupNameMap.get(exp.group_id)) || 'Shared Group',
              title: hasActiveOperationalIssue
                ? exp?.title || exp?.description || 'Shared Expense'
                : 'Shared Expense (private note hidden)',
              shareAmount: Number(s.amount || 0),
              amountPaid: Number(s.amount_paid || 0),
              isPaid: Boolean(s.is_paid),
              date: s.paid_at || exp?.date || null,
            };
          })
        : [],
      paymentConfirmations: canInspectTransactions
        ? [
            ...claims.map((c) => ({
              id: c.id,
              groupName: groupNameMap.get(c.group_id) || 'Group',
              amount: Number(c.amount || 0),
              method: c.payment_method,
              reference: c.reference,
              status: c.status,
              createdAt: c.created_at,
            })),
            ...expPayments.map((p) => ({
              id: p.id,
              groupName: groupNameMap.get(p.group_id) || 'Shared Group',
              amount: Number(p.amount || 0),
              method: p.payment_method,
              reference: p.reference,
              status: 'paid',
              createdAt: p.created_at,
            })),
          ]
        : [],
      payoutRecords: canInspectTransactions
        ? [
            ...payouts.map((p) => ({
              id: p.id,
              groupName: groupNameMap.get(p.group_id) || 'Group',
              type: 'Rotational Payout' as const,
              amount: Number(p.amount || 0),
              reference: p.reference,
              status: p.status,
              date: p.paid_at,
            })),
            ...(withdrawalsRes.data || []).map((w) => ({
              id: w.id,
              groupName: groupNameMap.get(w.group_id) || 'Group',
              type: 'Savings Withdrawal' as const,
              amount: Number(w.amount || 0),
              reference: null,
              status: w.status,
              date: w.requested_at,
            })),
          ]
        : [],
      disputedTransactions: canInspectTransactions
        ? [
            ...defaults.map((d) => ({
              id: d.id,
              groupName: groupNameMap.get(d.group_id) || 'Group',
              type: 'Default' as const,
              amount: Number(d.amount_owed || 0) + Number(d.late_fee_applied || 0),
              status: d.status,
              notes: hasActiveOperationalIssue ? d.notes : null,
              date: d.created_at,
            })),
            ...claims
              .filter((c) => c.status === 'rejected')
              .map((c) => ({
                id: `rej-${c.id}`,
                groupName: groupNameMap.get(c.group_id) || 'Group',
                type: 'Rejected Claim' as const,
                amount: Number(c.amount || 0),
                status: 'rejected',
                notes: c.reference ? `Ref: ${c.reference}` : null,
                date: c.created_at,
              })),
          ]
        : [],
    },
    accountSecurity: {
      hasAuthLink: Boolean(userRow.auth_id),
      authId: userRow.auth_id,
      phoneVerified: Boolean(userRow.phone_verified),
      recoveryCredentials: (recoveryCredsRes.data || []).map((r) => ({
        id: r.id,
        tokenPrefix: r.token_prefix,
        failedAttempts: Number(r.failed_attempts || 0),
        lastUsedAt: r.last_used_at,
        revokedAt: r.revoked_at,
        createdAt: r.created_at,
      })),
      activeSessions: (activeSessionsRes.data || []).map((s) => ({
        id: s.id,
        deviceLabel: s.device_label,
        recoverySource: s.recovery_source,
        lastSeenAt: s.last_seen_at,
        expiresAt: s.expires_at,
        createdAt: s.created_at,
      })),
      verificationCodes: verifCodes.map((v) => ({
        id: v.id,
        purpose: v.purpose,
        deliveryChannel: v.delivery_channel,
        status: v.status,
        attempts: Number(v.attempts || 0),
        createdAt: v.created_at,
        expiresAt: v.expires_at,
      })),
      securityEvents: (securityLogsRes.data || []).map((l) => ({
        id: l.id,
        eventType: l.event_type,
        createdAt: l.created_at,
      })),
      duplicateSiblings,
    },
    supportHistory: {
      ticketsReady,
      tickets: ticketsReady
        ? (ticketsRes.data || []).map((t) => ({
            id: t.id,
            ticketNumber: t.ticket_number,
            category: t.category,
            priority: t.priority,
            status: t.status,
            subject: t.subject,
            description: t.description,
            resolutionNotes: t.resolution_notes,
            assignedAdminEmail: t.assigned_admin_email,
            createdAt: t.created_at,
          }))
        : [],
      adminActions: filteredAdminLogs.map((a) => ({
        id: a.id,
        adminEmail: a.admin_email,
        adminRole: a.admin_role,
        action: a.action,
        reason: a.reason,
        createdAt: a.created_at,
      })),
    },
    assistContext: {
      moderationTableReady,
      groupInvites: (groupInvitesRes.data || []).map((inv) => ({
        id: inv.id,
        token: inv.token,
        groupId: inv.group_id,
        groupName: inv.group_name || groupNameMap.get(inv.group_id) || 'Group',
        inviteType: inv.invite_type,
        status: inv.status,
      })),
    },
    journeyTimeline,
  };
}
