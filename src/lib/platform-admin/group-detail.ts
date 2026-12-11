import { createPrivilegedServerClient } from '@/lib/supabase/admin';
import { isTableMissingError } from '@/lib/platform-admin/auth';
import { maskPhoneNumber } from '@/lib/platform-admin/format';
import {
  canAccessFinancialInvestigation,
  type PlatformAdminRole,
} from '@/lib/platform-admin/rbac';

export interface PlatformGroupDetail {
  overview: {
    id: string;
    name: string;
    description: string | null;
    groupKind: string;
    ownerId: string;
    ownerName: string;
    ownerIsGuest: boolean;
    createdAt: string;
    totalMembers: number;
    groupStatus: 'active' | 'suspended' | 'archived' | 'restricted';
    suspiciousActivityFlagged: boolean;
    restrictedOperations: string[];
    statusReason: string | null;
    moderationTableReady: boolean;
    settingsSummary: Array<{ label: string; value: string }>;
  };
  members: Array<{
    userId: string;
    displayName: string;
    maskedPhone: string | null;
    accountType: 'Registered' | 'Guest';
    role: string;
    membershipStatus: 'active' | 'restricted' | 'suspended';
    joinedAt: string | null;
    contributedTotal: number;
    outstandingTotal: number;
    openDefaultsCount: number;
  }>;
  financialActivity: {
    accessPolicy: {
      canInspectTransactions: boolean;
      memberPrivacyMasked: boolean;
      restrictionReason: string | null;
    };
    summary: {
      expected: number;
      submittedPending: number;
      confirmed: number;
      paidOut: number;
      outstandingBalance: number;
      disputedAmount: number;
    };
    contributions: Array<{
      id: string;
      memberName: string;
      source: 'Rotational' | 'Savings';
      amountDue: number;
      amountPaid: number;
      status: string;
      date: string | null;
    }>;
    expenses: Array<{
      id: string;
      title: string;
      payerName: string;
      amount: number;
      fundingType: string;
      status: string;
      date: string;
    }>;
    payouts: Array<{
      id: string;
      recipientName: string;
      type: 'Rotational Payout' | 'Savings Withdrawal';
      amount: number;
      reference: string | null;
      status: string;
      date: string | null;
    }>;
    disputedPayments: Array<{
      id: string;
      memberName: string;
      type: 'Default' | 'Rejected Claim';
      amount: number;
      status: string;
      notes: string | null;
      date: string;
    }>;
  };
  contributionCycles: {
    currentCycles: Array<{
      id: string;
      kind: 'Rotational Cycle' | 'Savings Plan';
      status: string;
      contributionAmount: number;
      frequency: string;
      progressLabel: string;
      createdAt: string;
    }>;
    completedCycles: Array<{
      id: string;
      kind: 'Rotational Cycle' | 'Savings Plan';
      status: string;
      contributionAmount: number;
      frequency: string;
      progressLabel: string;
      createdAt: string;
    }>;
    cancelledCycles: Array<{
      id: string;
      kind: 'Rotational Cycle' | 'Savings Plan';
      status: string;
      contributionAmount: number;
      frequency: string;
      progressLabel: string;
      createdAt: string;
    }>;
    defaults: Array<{
      id: string;
      memberName: string;
      amountOwed: number;
      lateFee: number;
      status: string;
      notes: string | null;
      createdAt: string;
    }>;
    payoutSchedule: Array<{
      id: string;
      roundNumber: number;
      recipientName: string;
      expectedTotal: number;
      contributionDeadline: string | null;
      payoutDate: string | null;
      payoutStatus: string;
    }>;
  };
  groupActivity: Array<{
    id: string;
    category: 'invitation' | 'member_added' | 'member_removed' | 'settings_changed' | 'transaction' | 'governance';
    title: string;
    detail: string;
    timestamp: string;
    badge: string;
  }>;
  supportTickets: Array<{
    id: string;
    ticketNumber: string;
    subject: string;
    priority: string;
    status: string;
    createdAt: string;
  }>;
}

export async function fetchPlatformGroupDetail(
  groupId: string,
  options?: { viewerRole?: PlatformAdminRole }
): Promise<PlatformGroupDetail | null> {
  const canInspectTransactions = options?.viewerRole
    ? canAccessFinancialInvestigation(options.viewerRole)
    : false;
  const db = createPrivilegedServerClient();

  const { data: group, error } = await db
    .from('groups')
    .select('id, name, group_kind, owner_id, created_at')
    .eq('id', groupId)
    .maybeSingle();

  if (error || !group) return null;

  const [
    membersRes,
    cyclesRes,
    savingsRes,
    roundsRes,
    rotContribsRes,
    claimsRes,
    payoutsRes,
    defaultsRes,
    expensesRes,
    expenseSplitsRes,
    expensePaymentsRes,
    expenseDisbursementsRes,
    savingsContribsRes,
    savingsWithdrawalsRes,
    invitesRes,
    orderHistoryRes,
    groupModRes,
    ticketsRes,
    adminLogsRes,
  ] = await Promise.all([
    db
      .from('group_members')
      .select('role, joined_at, users (id, display_name, phone_number, auth_id)')
      .eq('group_id', groupId),
    db
      .from('rotational_cycles')
      .select(
        'id, description, status, contribution_amount, commitment_deposit_amount, protection_level, require_guarantor, grace_period_days, late_fee_amount, default_round_policy, early_slot_policy, frequency, current_round, total_rounds, created_at'
      )
      .eq('group_id', groupId)
      .order('created_at', { ascending: false }),
    db
      .from('savings_plans')
      .select(
        'id, description, status, contribution_amount, frequency, total_periods, maturity_date, custody_mode, withdrawal_rule, created_at'
      )
      .eq('group_id', groupId)
      .order('created_at', { ascending: false }),
    db
      .from('rotational_rounds')
      .select('id, round_number, recipient_user_id, expected_total, contribution_deadline, due_date, payout_status')
      .eq('group_id', groupId)
      .order('round_number', { ascending: true }),
    db
      .from('rotational_contributions')
      .select('id, user_id, amount_due, amount_paid, status, paid_at')
      .eq('group_id', groupId)
      .limit(500),
    db
      .from('rotational_payment_claims')
      .select('id, user_id, amount, payment_method, reference, status, created_at')
      .eq('group_id', groupId)
      .order('created_at', { ascending: false })
      .limit(300),
    db
      .from('rotational_payouts')
      .select('id, recipient_user_id, amount, reference, status, paid_at')
      .eq('group_id', groupId)
      .order('paid_at', { ascending: false })
      .limit(200),
    db
      .from('rotational_defaults')
      .select('id, user_id, amount_owed, late_fee_applied, status, notes, created_at')
      .eq('group_id', groupId)
      .order('created_at', { ascending: false })
      .limit(200),
    db
      .from('expenses')
      .select('id, title, description, amount, funding_type, status, paid_by_user_id, date, created_at')
      .eq('group_id', groupId)
      .order('created_at', { ascending: false })
      .limit(200),
    db
      .from('expense_splits')
      .select('id, user_id, amount, amount_paid, is_paid, expenses!inner(group_id)')
      .eq('expenses.group_id', groupId)
      .limit(500),
    db
      .from('expense_payments')
      .select('id, user_id, amount, payment_method, reference, created_at')
      .eq('group_id', groupId)
      .order('created_at', { ascending: false })
      .limit(200),
    db
      .from('expense_disbursements')
      .select('id, amount, paid_to, reference, created_at')
      .eq('group_id', groupId)
      .limit(200),
    db
      .from('savings_contributions')
      .select('id, user_id, amount, status, submitted_at')
      .eq('group_id', groupId)
      .order('submitted_at', { ascending: false })
      .limit(300),
    db
      .from('savings_withdrawals')
      .select('id, user_id, amount, status, requested_at')
      .eq('group_id', groupId)
      .order('requested_at', { ascending: false })
      .limit(200),
    db
      .from('invites')
      .select('id, token, invite_type, status, used_count, invited_phone_number, created_at')
      .eq('group_id', groupId)
      .order('created_at', { ascending: false })
      .limit(100),
    db
      .from('rotational_order_history')
      .select('id, changed_by, reason, created_at')
      .eq('group_id', groupId)
      .order('created_at', { ascending: false })
      .limit(50),
    db
      .from('group_moderation_states')
      .select('group_status, suspicious_activity_flagged, restricted_operations, status_reason')
      .eq('group_id', groupId)
      .maybeSingle(),
    db
      .from('support_tickets')
      .select('id, ticket_number, subject, priority, status, created_at')
      .eq('group_id', groupId)
      .order('created_at', { ascending: false })
      .limit(50),
    db
      .from('platform_admin_audit_logs')
      .select('id, admin_email, action, reason, target_id, metadata, created_at')
      .order('created_at', { ascending: false })
      .limit(100),
  ]);

  const rawMembers = (membersRes.data || [])
    .map((m) => {
      const u = m.users as unknown as {
        id: string;
        display_name: string | null;
        phone_number: string | null;
        auth_id: string | null;
      } | null;
      if (!u || Array.isArray(u)) return null;
      return {
        userId: u.id,
        displayName: u.display_name || 'Unnamed Member',
        maskedPhone: maskPhoneNumber(u.phone_number),
        accountType: (u.auth_id ? 'Registered' : 'Guest') as 'Registered' | 'Guest',
        role: group.owner_id === u.id || m.role === 'owner' ? 'Admin' : 'Member',
        joinedAt: (m as { joined_at?: string | null }).joined_at ?? null,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  // User moderation statuses for group members
  const memberIds = rawMembers.map((m) => m.userId);
  const memberStatusMap = new Map<string, 'active' | 'restricted' | 'suspended'>();
  if (memberIds.length > 0) {
    const userModsRes = await db
      .from('user_moderation_states')
      .select('user_id, account_status')
      .in('user_id', memberIds);
    if (!isTableMissingError(userModsRes.error)) {
      (userModsRes.data || []).forEach((um) => {
        memberStatusMap.set(
          um.user_id,
          (um.account_status as 'active' | 'restricted' | 'suspended') || 'active'
        );
      });
    }
  }

  // Name map covering current and former group participants
  const nameMap = new Map<string, string>(rawMembers.map((m) => [m.userId, m.displayName]));
  const allUserIds = new Set<string>([group.owner_id]);
  (roundsRes.data || []).forEach((r) => allUserIds.add(r.recipient_user_id));
  (rotContribsRes.data || []).forEach((c) => allUserIds.add(c.user_id));
  (claimsRes.data || []).forEach((c) => allUserIds.add(c.user_id));
  (payoutsRes.data || []).forEach((p) => allUserIds.add(p.recipient_user_id));
  (defaultsRes.data || []).forEach((d) => allUserIds.add(d.user_id));
  (expensesRes.data || []).forEach((e) => {
    if (e.paid_by_user_id) allUserIds.add(e.paid_by_user_id);
  });
  (savingsContribsRes.data || []).forEach((s) => allUserIds.add(s.user_id));
  (savingsWithdrawalsRes.data || []).forEach((w) => allUserIds.add(w.user_id));

  const missingUserIds = Array.from(allUserIds).filter((id) => !nameMap.has(id));
  if (missingUserIds.length > 0) {
    const { data: extraUsers } = await db
      .from('users')
      .select('id, display_name')
      .in('id', missingUserIds);
    (extraUsers || []).forEach((u) => nameMap.set(u.id, u.display_name || 'Former Member'));
  }

  const cycles = cyclesRes.data || [];
  const savingsPlans = savingsRes.data || [];
  const rotContribs = rotContribsRes.data || [];
  const claims = claimsRes.data || [];
  const payouts = payoutsRes.data || [];
  const defaults = defaultsRes.data || [];
  const expenses = expensesRes.data || [];
  const splits = expenseSplitsRes.data || [];
  const expPayments = expensePaymentsRes.data || [];
  const expDisbursements = expenseDisbursementsRes.data || [];
  const savContribs = savingsContribsRes.data || [];
  const savWithdrawals = savingsWithdrawalsRes.data || [];

  // Per-member contribution participation
  const paidByMember = new Map<string, number>();
  const outstandingByMember = new Map<string, number>();
  const openDefaultsByMember = new Map<string, number>();

  rotContribs.forEach((c) => {
    const paid = Number(c.amount_paid || 0);
    const rem = Math.max(0, Number(c.amount_due || 0) - paid);
    paidByMember.set(c.user_id, (paidByMember.get(c.user_id) || 0) + paid);
    outstandingByMember.set(c.user_id, (outstandingByMember.get(c.user_id) || 0) + rem);
  });
  savContribs.forEach((s) => {
    if (s.status === 'verified') {
      paidByMember.set(s.user_id, (paidByMember.get(s.user_id) || 0) + Number(s.amount || 0));
    }
  });
  expPayments.forEach((p) => {
    paidByMember.set(p.user_id, (paidByMember.get(p.user_id) || 0) + Number(p.amount || 0));
  });
  splits.forEach((s) => {
    if (!s.is_paid) {
      const rem = Math.max(0, Number(s.amount || 0) - Number(s.amount_paid || 0));
      outstandingByMember.set(s.user_id, (outstandingByMember.get(s.user_id) || 0) + rem);
    }
  });
  defaults.forEach((d) => {
    if (d.status !== 'resolved') {
      openDefaultsByMember.set(d.user_id, (openDefaultsByMember.get(d.user_id) || 0) + 1);
    }
  });

  // Financial Summary (strict separation)
  const expected =
    rotContribs.reduce((s, c) => s + Number(c.amount_due || 0), 0) +
    splits.reduce((s, sp) => s + Number(sp.amount || 0), 0);
  const submittedPending =
    claims
      .filter((c) => c.status === 'verification_pending')
      .reduce((s, c) => s + Number(c.amount || 0), 0) +
    savContribs
      .filter((c) => c.status === 'verification_pending')
      .reduce((s, c) => s + Number(c.amount || 0), 0);
  const confirmed =
    claims
      .filter((c) => c.status === 'confirmed')
      .reduce((s, c) => s + Number(c.amount || 0), 0) +
    expPayments.reduce((s, p) => s + Number(p.amount || 0), 0) +
    savContribs
      .filter((c) => c.status === 'verified')
      .reduce((s, c) => s + Number(c.amount || 0), 0);
  const paidOut =
    payouts
      .filter((p) => p.status === 'confirmed')
      .reduce((s, p) => s + Number(p.amount || 0), 0) +
    expDisbursements.reduce((s, d) => s + Number(d.amount || 0), 0);
  const outstandingBalance = Array.from(outstandingByMember.values()).reduce((a, b) => a + b, 0);
  const disputedAmount =
    defaults
      .filter((d) => d.status !== 'resolved')
      .reduce((s, d) => s + Number(d.amount_owed || 0) + Number(d.late_fee_applied || 0), 0) +
    claims
      .filter((c) => c.status === 'rejected')
      .reduce((s, c) => s + Number(c.amount || 0), 0);

  const moderationTableReady = !isTableMissingError(groupModRes.error);
  const groupMod = moderationTableReady ? groupModRes.data : null;
  const hasActiveOperationalIssue =
    Boolean(groupMod?.suspicious_activity_flagged) ||
    groupMod?.group_status === 'suspended' ||
    groupMod?.group_status === 'restricted' ||
    defaults.some((d) => d.status !== 'resolved') ||
    (!isTableMissingError(ticketsRes.error) &&
      (ticketsRes.data || []).some(
        (t) => t.status !== 'resolved' && t.status !== 'closed'
      ));
  const memberPrivacyMasked = !canInspectTransactions || !hasActiveOperationalIssue;
  const restrictionReason = !canInspectTransactions
    ? 'Line-item group transaction history is restricted to Super Admin, Finance Ops, and Read-Only Auditor roles.'
    : !hasActiveOperationalIssue
      ? 'Private member-to-member shared expense notes remain masked because no active dispute, moderation restriction, or open support ticket exists for this group.'
      : null;

  const activeCycle = cycles[0];
  const activePlan = savingsPlans[0];
  const settingsSummary: Array<{ label: string; value: string }> = [
    { label: 'Group Kind', value: group.group_kind || 'shared_expense' },
  ];
  if (activeCycle) {
    settingsSummary.push(
      { label: 'Contribution Amount', value: `₦${Number(activeCycle.contribution_amount || 0).toLocaleString()}` },
      { label: 'Frequency', value: activeCycle.frequency },
      { label: 'Protection Level', value: activeCycle.protection_level || 'family_association' },
      { label: 'Default Policy', value: activeCycle.default_round_policy || 'strict_continuous' },
      { label: 'Grace Period', value: `${activeCycle.grace_period_days ?? 3} day(s)` },
      { label: 'Early Slot Policy', value: activeCycle.early_slot_policy || 'open_to_all' },
      { label: 'Guarantor Required', value: activeCycle.require_guarantor ? 'Yes' : 'No' }
    );
  }
  if (activePlan) {
    settingsSummary.push(
      { label: 'Savings Amount', value: `₦${Number(activePlan.contribution_amount || 0).toLocaleString()}` },
      { label: 'Frequency', value: activePlan.frequency },
      { label: 'Custody Mode', value: activePlan.custody_mode },
      { label: 'Withdrawal Rule', value: activePlan.withdrawal_rule },
      { label: 'Maturity Date', value: activePlan.maturity_date }
    );
  }

  // Group Activity Timeline
  const activity: PlatformGroupDetail['groupActivity'] = [];
  (invitesRes.data || []).forEach((inv) => {
    activity.push({
      id: `inv-${inv.id}`,
      category: inv.status === 'declined' || inv.status === 'revoked' ? 'member_removed' : 'invitation',
      title: `${inv.invite_type} invitation (${inv.status})`,
      detail: `Token ${inv.token}${inv.invited_phone_number ? ` • ${maskPhoneNumber(inv.invited_phone_number)}` : ''}`,
      timestamp: inv.created_at,
      badge: inv.status,
    });
  });

  rawMembers.forEach((m) => {
    if (!m.joinedAt) return;
    activity.push({
      id: `join-${m.userId}`,
      category: 'member_added',
      title: `Member joined: ${m.displayName}`,
      detail: `Role: ${m.role} (${m.accountType})`,
      timestamp: m.joinedAt,
      badge: 'Joined',
    });
  });

  (orderHistoryRes.data || []).forEach((oh) => {
    activity.push({
      id: `order-${oh.id}`,
      category: 'settings_changed',
      title: 'Rotational payout order updated',
      detail: oh.reason || `Updated by ${nameMap.get(oh.changed_by) || 'Admin'}`,
      timestamp: oh.created_at,
      badge: 'Order Change',
    });
  });

  if (canInspectTransactions) {
    claims.slice(0, 20).forEach((c) => {
      activity.push({
        id: `claim-${c.id}`,
        category: 'transaction',
        title: `Contribution claim (${c.status})`,
        detail: `${nameMap.get(c.user_id) || 'Member'} • ₦${Number(c.amount || 0).toLocaleString()}`,
        timestamp: c.created_at,
        badge: c.status,
      });
    });

    payouts.slice(0, 15).forEach((p) => {
      if (!p.paid_at) return;
      activity.push({
        id: `payout-${p.id}`,
        category: 'transaction',
        title: `Payout ${p.status}`,
        detail: `₦${Number(p.amount || 0).toLocaleString()} to ${nameMap.get(p.recipient_user_id) || 'Member'}`,
        timestamp: p.paid_at,
        badge: 'Payout',
      });
    });

    expenses.slice(0, 15).forEach((e) => {
      activity.push({
        id: `exp-${e.id}`,
        category: 'transaction',
        title: hasActiveOperationalIssue
          ? `Expense recorded: ${e.title || e.description}`
          : 'Shared expense recorded (private note hidden)',
        detail: `₦${Number(e.amount || 0).toLocaleString()} (${e.funding_type || 'reimbursement'})`,
        timestamp: e.created_at,
        badge: e.status || 'Expense',
      });
    });
  }

  if (!isTableMissingError(adminLogsRes.error)) {
    (adminLogsRes.data || []).forEach((al) => {
      const meta = (al.metadata || {}) as Record<string, unknown>;
      if (al.target_id === groupId || meta.group_id === groupId) {
        activity.push({
          id: `gov-${al.id}`,
          category: 'governance',
          title: `Platform admin: ${al.action}`,
          detail: `${al.admin_email}${al.reason ? ` — ${al.reason}` : ''}`,
          timestamp: al.created_at,
          badge: 'Control Centre',
        });
      }
    });
  }

  activity.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

  const allCyclesCombined = [
    ...cycles.map((c) => ({
      id: c.id,
      kind: 'Rotational Cycle' as const,
      status: c.status,
      contributionAmount: Number(c.contribution_amount || 0),
      frequency: c.frequency,
      progressLabel: `Round ${c.current_round || 1} of ${c.total_rounds || '—'}`,
      createdAt: c.created_at,
    })),
    ...savingsPlans.map((s) => ({
      id: s.id,
      kind: 'Savings Plan' as const,
      status: s.status,
      contributionAmount: Number(s.contribution_amount || 0),
      frequency: s.frequency,
      progressLabel: `${s.total_periods} period(s) • ${s.custody_mode}`,
      createdAt: s.created_at,
    })),
  ];

  const ownerMember = rawMembers.find((m) => m.userId === group.owner_id);

  return {
    overview: {
      id: group.id,
      name: group.name,
      description: activeCycle?.description || activePlan?.description || null,
      groupKind: group.group_kind || 'shared_expense',
      ownerId: group.owner_id,
      ownerName: ownerMember?.displayName || nameMap.get(group.owner_id) || group.owner_id.slice(0, 8),
      ownerIsGuest: ownerMember?.accountType === 'Guest',
      createdAt: group.created_at,
      totalMembers: rawMembers.length,
      groupStatus:
        (groupMod?.group_status as 'active' | 'suspended' | 'archived' | 'restricted' | undefined) ||
        'active',
      suspiciousActivityFlagged: Boolean(groupMod?.suspicious_activity_flagged),
      restrictedOperations: Array.isArray(groupMod?.restricted_operations)
        ? (groupMod?.restricted_operations as string[])
        : [],
      statusReason: groupMod?.status_reason ?? null,
      moderationTableReady,
      settingsSummary,
    },
    members: rawMembers.map((m) => ({
      ...m,
      membershipStatus: memberStatusMap.get(m.userId) || 'active',
      contributedTotal: paidByMember.get(m.userId) || 0,
      outstandingTotal: outstandingByMember.get(m.userId) || 0,
      openDefaultsCount: openDefaultsByMember.get(m.userId) || 0,
    })),
    financialActivity: {
      accessPolicy: {
        canInspectTransactions,
        memberPrivacyMasked,
        restrictionReason,
      },
      summary: {
        expected: canInspectTransactions ? expected : 0,
        submittedPending: canInspectTransactions ? submittedPending : 0,
        confirmed: canInspectTransactions ? confirmed : 0,
        paidOut: canInspectTransactions ? paidOut : 0,
        outstandingBalance: canInspectTransactions ? outstandingBalance : 0,
        disputedAmount,
      },
      contributions: canInspectTransactions
        ? [
            ...rotContribs.map((c) => ({
              id: c.id,
              memberName: nameMap.get(c.user_id) || 'Member',
              source: 'Rotational' as const,
              amountDue: Number(c.amount_due || 0),
              amountPaid: Number(c.amount_paid || 0),
              status: c.status,
              date: c.paid_at,
            })),
            ...savContribs.map((s) => ({
              id: s.id,
              memberName: nameMap.get(s.user_id) || 'Member',
              source: 'Savings' as const,
              amountDue: Number(s.amount || 0),
              amountPaid: s.status === 'verified' ? Number(s.amount || 0) : 0,
              status: s.status,
              date: s.submitted_at,
            })),
          ]
        : [],
      expenses: canInspectTransactions
        ? expenses.map((e) => ({
            id: e.id,
            title: hasActiveOperationalIssue
              ? e.title || e.description
              : 'Shared Expense (private note hidden)',
            payerName: e.paid_by_user_id ? nameMap.get(e.paid_by_user_id) || 'Member' : 'Group Collection',
            amount: Number(e.amount || 0),
            fundingType: e.funding_type || 'reimbursement',
            status: e.status || 'pending',
            date: e.date,
          }))
        : [],
      payouts: canInspectTransactions
        ? [
            ...payouts.map((p) => ({
              id: p.id,
              recipientName: nameMap.get(p.recipient_user_id) || 'Member',
              type: 'Rotational Payout' as const,
              amount: Number(p.amount || 0),
              reference: p.reference,
              status: p.status,
              date: p.paid_at,
            })),
            ...savWithdrawals.map((w) => ({
              id: w.id,
              recipientName: nameMap.get(w.user_id) || 'Member',
              type: 'Savings Withdrawal' as const,
              amount: Number(w.amount || 0),
              reference: null,
              status: w.status,
              date: w.requested_at,
            })),
          ]
        : [],
      disputedPayments: canInspectTransactions
        ? [
            ...defaults.map((d) => ({
              id: d.id,
              memberName: nameMap.get(d.user_id) || 'Member',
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
                memberName: nameMap.get(c.user_id) || 'Member',
                type: 'Rejected Claim' as const,
                amount: Number(c.amount || 0),
                status: 'rejected',
                notes: c.reference ? `Ref: ${c.reference}` : null,
                date: c.created_at,
              })),
          ]
        : [],
    },
    contributionCycles: {
      currentCycles: allCyclesCombined.filter(
        (c) => c.status === 'active' || c.status === 'draft' || c.status === 'matured'
      ),
      completedCycles: allCyclesCombined.filter((c) => c.status === 'completed'),
      cancelledCycles: allCyclesCombined.filter(
        (c) => c.status === 'cancelled' || c.status === 'canceled'
      ),
      defaults: defaults.map((d) => ({
        id: d.id,
        memberName: nameMap.get(d.user_id) || 'Member',
        amountOwed: Number(d.amount_owed || 0),
        lateFee: Number(d.late_fee_applied || 0),
        status: d.status,
        notes: d.notes,
        createdAt: d.created_at,
      })),
      payoutSchedule: (roundsRes.data || []).map((r) => ({
        id: r.id,
        roundNumber: r.round_number,
        recipientName: nameMap.get(r.recipient_user_id) || 'Member',
        expectedTotal: Number(r.expected_total || 0),
        contributionDeadline: r.contribution_deadline,
        payoutDate: r.due_date,
        payoutStatus: r.payout_status,
      })),
    },
    groupActivity: activity.slice(0, 60),
    supportTickets: !isTableMissingError(ticketsRes.error)
      ? (ticketsRes.data || []).map((t) => ({
          id: t.id,
          ticketNumber: t.ticket_number,
          subject: t.subject,
          priority: t.priority,
          status: t.status,
          createdAt: t.created_at,
        }))
      : [],
  };
}
