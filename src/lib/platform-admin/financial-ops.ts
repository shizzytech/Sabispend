import { createPrivilegedServerClient } from '@/lib/supabase/admin';
import { isTableMissingError } from '@/lib/platform-admin/auth';
import { maskPhoneNumber } from '@/lib/platform-admin/format';

export type PayoutLifecycleStatus =
  | 'Scheduled'
  | 'Awaiting full funding'
  | 'Ready for authorisation'
  | 'Processing'
  | 'Awaiting recipient confirmation'
  | 'Completed'
  | 'Disputed'
  | 'Cancelled';

export interface ContributionMonitorItem {
  id: string;
  source: 'rotational' | 'savings';
  userId: string;
  memberName: string;
  groupId: string;
  groupName: string;
  cycleOrPlanId: string;
  roundOrPeriodLabel: string;
  expected: number;
  submitted: number;
  confirmed: number;
  statusLabel: string;
  latestReference: string | null;
  submittedAt: string | null;
  filterFlags: {
    pending: boolean;
    submitted: boolean;
    awaitingVerification: boolean;
    partial: boolean;
    confirmed: boolean;
    overdue: boolean;
    disputed: boolean;
  };
}

export interface PayoutMonitorItem {
  id: string;
  source: 'rotational' | 'savings';
  recipientId: string;
  recipientName: string;
  groupId: string;
  groupName: string;
  cycleOrPlanId: string;
  cycleLabel: string;
  roundLabel: string;
  expectedPayout: number;
  confirmedCollectedAmount: number;
  payoutStatus: PayoutLifecycleStatus;
  payoutReference: string | null;
  recipientConfirmation: 'Confirmed' | 'Awaiting Confirmation' | 'Not Disbursed';
  dueDate: string | null;
}

export interface FinancialAdjustmentRecord {
  id: string;
  targetType: string;
  targetId: string;
  groupId: string | null;
  userId: string | null;
  adjustmentType: string;
  amountDelta: number;
  reason: string;
  status: 'pending_approval' | 'approved' | 'rejected';
  requestedByEmail: string;
  requestedByRole: string;
  approvedByEmail: string | null;
  approvedAt: string | null;
  approvalNotes: string | null;
  createdAt: string;
}

export interface FinancialInvestigationDetail {
  source: 'rotational' | 'savings';
  contributionId: string;
  member: {
    id: string;
    displayName: string;
    maskedPhone: string | null;
    accountType: 'Registered' | 'Guest';
  };
  group: {
    id: string;
    name: string;
    groupKind: string;
  };
  responsibleAdmin: {
    id: string;
    displayName: string;
    maskedPhone: string | null;
  };
  cycleOrPlan: {
    id: string;
    description: string | null;
    frequency: string;
    status: string;
  };
  roundOrPeriod: {
    label: string;
    contributionDeadline: string | null;
    payoutDate: string | null;
    payoutStatus: string | null;
  };
  amounts: {
    expected: number;
    submitted: number;
    confirmed: number;
    outstanding: number;
  };
  status: string;
  reference: string | null;
  submittedAt: string | null;
  paymentClaims: Array<{
    id: string;
    amount: number;
    paymentMethod: string | null;
    paymentDate: string | null;
    reference: string | null;
    status: string;
    rejectionReason: string | null;
    verifierName: string | null;
    verifiedAt: string | null;
    createdAt: string;
  }>;
  openDefaults: Array<{
    id: string;
    amountOwed: number;
    lateFee: number;
    status: string;
    notes: string | null;
    createdAt: string;
  }>;
  adjustmentsTableReady: boolean;
  adjustments: FinancialAdjustmentRecord[];
  ticketsTableReady: boolean;
  supportTickets: Array<{
    id: string;
    ticketNumber: string;
    subject: string;
    status: string;
    priority: string;
    createdAt: string;
  }>;
}

export async function fetchFinancialOperationsMonitors(): Promise<{
  contributionsMonitor: ContributionMonitorItem[];
  payoutMonitor: PayoutMonitorItem[];
  adjustmentsTableReady: boolean;
  adjustments: FinancialAdjustmentRecord[];
}> {
  const db = createPrivilegedServerClient();

  const [
    usersRes,
    groupsRes,
    cyclesRes,
    roundsRes,
    rotContribsRes,
    claimsRes,
    payoutsRes,
    defaultsRes,
    savingsPlansRes,
    savingsContribsRes,
    savingsWithdrawalsRes,
    adjustmentsRes,
  ] = await Promise.all([
    db.from('users').select('id, display_name').limit(1000),
    db.from('groups').select('id, name').limit(1000),
    db.from('rotational_cycles').select('id, group_id, description, frequency, status').limit(500),
    db
      .from('rotational_rounds')
      .select(
        'id, cycle_id, group_id, round_number, recipient_user_id, expected_total, due_date, payout_status, payout_reference'
      )
      .order('due_date', { ascending: false })
      .limit(400),
    db
      .from('rotational_contributions')
      .select('id, round_id, cycle_id, group_id, user_id, amount_due, amount_paid, status, paid_at, reference')
      .limit(500),
    db
      .from('rotational_payment_claims')
      .select('id, contribution_id, round_id, group_id, user_id, amount, status, reference, created_at')
      .order('created_at', { ascending: false })
      .limit(600),
    db
      .from('rotational_payouts')
      .select('id, round_id, cycle_id, group_id, recipient_user_id, amount, status, reference, paid_at')
      .limit(400),
    db
      .from('rotational_defaults')
      .select('id, round_id, contribution_id, group_id, user_id, status')
      .neq('status', 'resolved')
      .limit(400),
    db.from('savings_plans').select('id, group_id, description, frequency, status').limit(500),
    db
      .from('savings_contributions')
      .select('id, plan_id, group_id, user_id, period_number, amount, status, note, submitted_at')
      .order('submitted_at', { ascending: false })
      .limit(400),
    db
      .from('savings_withdrawals')
      .select('id, plan_id, group_id, user_id, amount, status, requested_at')
      .order('requested_at', { ascending: false })
      .limit(200),
    db
      .from('financial_adjustments')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(200),
  ]);

  const userMap = new Map((usersRes.data || []).map((u) => [u.id, u.display_name || 'Member']));
  const groupMap = new Map((groupsRes.data || []).map((g) => [g.id, g.name]));
  const cycleMap = new Map((cyclesRes.data || []).map((c) => [c.id, c]));
  const roundMap = new Map((roundsRes.data || []).map((r) => [r.id, r]));
  const savingsPlanMap = new Map((savingsPlansRes.data || []).map((s) => [s.id, s]));

  const claimsByContribId = new Map<string, NonNullable<typeof claimsRes.data>>();
  (claimsRes.data || []).forEach((c) => {
    const arr = claimsByContribId.get(c.contribution_id) || [];
    arr.push(c);
    claimsByContribId.set(c.contribution_id, arr);
  });

  const openDefaultsByContribId = new Set(
    (defaultsRes.data || []).map((d) => d.contribution_id).filter(Boolean)
  );
  const openDefaultsByRoundId = new Set(
    (defaultsRes.data || []).map((d) => d.round_id).filter(Boolean)
  );

  // Contributions Monitor
  const rotationalMonitorItems: ContributionMonitorItem[] = (rotContribsRes.data || []).map((rc) => {
    const claims = claimsByContribId.get(rc.id) || [];
    const expected = Number(rc.amount_due || 0);
    const confirmed = Number(rc.amount_paid || 0);
    const pendingClaimsTotal = claims
      .filter((c) => c.status === 'verification_pending')
      .reduce((s, c) => s + Number(c.amount || 0), 0);
    const rejectedClaimsCount = claims.filter((c) => c.status === 'rejected').length;
    const submitted = Math.max(confirmed + pendingClaimsTotal, confirmed);
    const hasAwaitingVerification = pendingClaimsTotal > 0 || rc.status === 'verification_pending';
    const isConfirmed =
      confirmed >= expected - 0.01 || rc.status === 'confirmed' || rc.status === 'paid';
    const isPartial = !isConfirmed && confirmed > 0.01 && confirmed < expected - 0.01;
    const isOverdue = rc.status === 'overdue';
    const isDisputed = openDefaultsByContribId.has(rc.id) || rejectedClaimsCount > 0;
    const isPending = !isConfirmed && !isPartial && !hasAwaitingVerification && !isOverdue;
    const round = roundMap.get(rc.round_id);

    let statusLabel = 'Pending';
    if (isDisputed && !isConfirmed) statusLabel = 'Disputed';
    else if (hasAwaitingVerification) statusLabel = 'Awaiting Verification';
    else if (isConfirmed) statusLabel = 'Confirmed';
    else if (isPartial) statusLabel = 'Partial';
    else if (isOverdue) statusLabel = 'Overdue';
    else if (submitted > 0) statusLabel = 'Submitted';

    return {
      id: rc.id,
      source: 'rotational',
      userId: rc.user_id,
      memberName: userMap.get(rc.user_id) || 'Member',
      groupId: rc.group_id,
      groupName: groupMap.get(rc.group_id) || 'Group',
      cycleOrPlanId: rc.cycle_id,
      roundOrPeriodLabel: round ? `Round ${round.round_number}` : 'Round',
      expected,
      submitted,
      confirmed,
      statusLabel,
      latestReference: claims[0]?.reference || rc.reference || null,
      submittedAt: claims[0]?.created_at || rc.paid_at || null,
      filterFlags: {
        pending: isPending,
        submitted: submitted > 0,
        awaitingVerification: hasAwaitingVerification,
        partial: isPartial,
        confirmed: isConfirmed,
        overdue: isOverdue,
        disputed: isDisputed,
      },
    };
  });

  const savingsMonitorItems: ContributionMonitorItem[] = (savingsContribsRes.data || []).map((sc) => {
    const amt = Number(sc.amount || 0);
    const isConfirmed = sc.status === 'verified';
    const awaitingVerif = sc.status === 'verification_pending';
    const isDisputed = sc.status === 'rejected';
    return {
      id: sc.id,
      source: 'savings',
      userId: sc.user_id,
      memberName: userMap.get(sc.user_id) || 'Member',
      groupId: sc.group_id,
      groupName: groupMap.get(sc.group_id) || 'Savings Group',
      cycleOrPlanId: sc.plan_id,
      roundOrPeriodLabel: `Period ${sc.period_number}`,
      expected: amt,
      submitted: amt,
      confirmed: isConfirmed ? amt : 0,
      statusLabel: isConfirmed ? 'Confirmed' : awaitingVerif ? 'Awaiting Verification' : 'Disputed',
      latestReference: sc.note || null,
      submittedAt: sc.submitted_at,
      filterFlags: {
        pending: false,
        submitted: true,
        awaitingVerification: awaitingVerif,
        partial: false,
        confirmed: isConfirmed,
        overdue: false,
        disputed: isDisputed,
      },
    };
  });

  const contributionsMonitor = [...rotationalMonitorItems, ...savingsMonitorItems].slice(0, 250);

  // Payout Monitor (strictly distinguishes collected funds from transferred payout)
  const collectedByRoundId = new Map<string, number>();
  (rotContribsRes.data || []).forEach((rc) => {
    collectedByRoundId.set(
      rc.round_id,
      (collectedByRoundId.get(rc.round_id) || 0) + Number(rc.amount_paid || 0)
    );
  });

  const payoutByRoundId = new Map(
    (payoutsRes.data || []).map((p) => [p.round_id as string, p])
  );

  const rotationalPayoutItems: PayoutMonitorItem[] = (roundsRes.data || []).map((r) => {
    const cycle = cycleMap.get(r.cycle_id);
    const payoutRow = payoutByRoundId.get(r.id);
    const expectedPayout = Number(r.expected_total || 0);
    const confirmedCollected = collectedByRoundId.get(r.id) || 0;
    const hasRoundDispute = openDefaultsByRoundId.has(r.id);

    let payoutStatus: PayoutLifecycleStatus = 'Scheduled';
    let recipientConfirmation: PayoutMonitorItem['recipientConfirmation'] = 'Not Disbursed';

    if (cycle?.status === 'cancelled' || cycle?.status === 'canceled') {
      payoutStatus = 'Cancelled';
    } else if (hasRoundDispute && !payoutRow) {
      payoutStatus = 'Disputed';
    } else if (payoutRow?.status === 'confirmed') {
      payoutStatus = 'Completed';
      recipientConfirmation = 'Confirmed';
    } else if (payoutRow?.status === 'pending') {
      payoutStatus = 'Awaiting recipient confirmation';
      recipientConfirmation = 'Awaiting Confirmation';
    } else if (r.payout_status === 'paid_out' && !payoutRow) {
      // Never mark complete without an explicit payout transfer record
      payoutStatus = 'Awaiting recipient confirmation';
      recipientConfirmation = 'Awaiting Confirmation';
    } else if (r.payout_status === 'ready_for_payout') {
      payoutStatus = 'Ready for authorisation';
    } else if (confirmedCollected > 0 && confirmedCollected < expectedPayout - 0.01) {
      payoutStatus = 'Awaiting full funding';
    }

    return {
      id: r.id,
      source: 'rotational',
      recipientId: r.recipient_user_id,
      recipientName: userMap.get(r.recipient_user_id) || 'Recipient',
      groupId: r.group_id,
      groupName: groupMap.get(r.group_id) || 'Group',
      cycleOrPlanId: r.cycle_id,
      cycleLabel: cycle?.description || `${cycle?.frequency || 'rotational'} cycle`,
      roundLabel: `Round ${r.round_number}`,
      expectedPayout,
      confirmedCollectedAmount: confirmedCollected,
      payoutStatus,
      payoutReference: payoutRow?.reference || r.payout_reference || null,
      recipientConfirmation,
      dueDate: r.due_date,
    };
  });

  const verifiedSavingsByPlan = new Map<string, number>();
  (savingsContribsRes.data || []).forEach((sc) => {
    if (sc.status === 'verified') {
      verifiedSavingsByPlan.set(
        sc.plan_id,
        (verifiedSavingsByPlan.get(sc.plan_id) || 0) + Number(sc.amount || 0)
      );
    }
  });

  const savingsPayoutItems: PayoutMonitorItem[] = (savingsWithdrawalsRes.data || []).map((w) => {
    const plan = savingsPlanMap.get(w.plan_id);
    let payoutStatus: PayoutLifecycleStatus = 'Ready for authorisation';
    let recipientConfirmation: PayoutMonitorItem['recipientConfirmation'] = 'Not Disbursed';
    if (w.status === 'approved') {
      payoutStatus = 'Completed';
      recipientConfirmation = 'Confirmed';
    } else if (w.status === 'rejected') {
      payoutStatus = 'Cancelled';
    }

    return {
      id: w.id,
      source: 'savings',
      recipientId: w.user_id,
      recipientName: userMap.get(w.user_id) || 'Member',
      groupId: w.group_id,
      groupName: groupMap.get(w.group_id) || 'Savings Group',
      cycleOrPlanId: w.plan_id,
      cycleLabel: plan?.description || `${plan?.frequency || 'savings'} plan`,
      roundLabel: 'Withdrawal',
      expectedPayout: Number(w.amount || 0),
      confirmedCollectedAmount: verifiedSavingsByPlan.get(w.plan_id) || 0,
      payoutStatus,
      payoutReference: null,
      recipientConfirmation,
      dueDate: w.requested_at,
    };
  });

  const payoutMonitor = [...rotationalPayoutItems, ...savingsPayoutItems].slice(0, 200);

  const adjustmentsTableReady = !isTableMissingError(adjustmentsRes.error);
  const adjustments: FinancialAdjustmentRecord[] = adjustmentsTableReady
    ? (adjustmentsRes.data || []).map((a) => ({
        id: a.id,
        targetType: a.target_type,
        targetId: a.target_id,
        groupId: a.group_id,
        userId: a.user_id,
        adjustmentType: a.adjustment_type,
        amountDelta: Number(a.amount_delta || 0),
        reason: a.reason,
        status: a.status,
        requestedByEmail: a.requested_by_email,
        requestedByRole: a.requested_by_role,
        approvedByEmail: a.approved_by_email,
        approvedAt: a.approved_at,
        approvalNotes: a.approval_notes,
        createdAt: a.created_at,
      }))
    : [];

  return {
    contributionsMonitor,
    payoutMonitor,
    adjustmentsTableReady,
    adjustments,
  };
}

export async function fetchFinancialInvestigationDetail(
  source: 'rotational' | 'savings',
  id: string
): Promise<FinancialInvestigationDetail | null> {
  const db = createPrivilegedServerClient();

  if (source === 'rotational') {
    const { data: rc, error } = await db
      .from('rotational_contributions')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (error || !rc) return null;

    const [
      memberRes,
      groupRes,
      cycleRes,
      roundRes,
      claimsRes,
      defaultsRes,
      adjustmentsRes,
      ticketsRes,
    ] = await Promise.all([
      db.from('users').select('id, display_name, phone_number, auth_id').eq('id', rc.user_id).maybeSingle(),
      db.from('groups').select('id, name, group_kind, owner_id').eq('id', rc.group_id).maybeSingle(),
      db.from('rotational_cycles').select('id, description, frequency, status').eq('id', rc.cycle_id).maybeSingle(),
      db
        .from('rotational_rounds')
        .select('round_number, contribution_deadline, due_date, payout_status')
        .eq('id', rc.round_id)
        .maybeSingle(),
      db
        .from('rotational_payment_claims')
        .select('*')
        .eq('contribution_id', rc.id)
        .order('created_at', { ascending: false }),
      db
        .from('rotational_defaults')
        .select('id, amount_owed, late_fee_applied, status, notes, created_at')
        .eq('contribution_id', rc.id),
      db
        .from('financial_adjustments')
        .select('*')
        .eq('target_id', rc.id)
        .order('created_at', { ascending: false }),
      db
        .from('support_tickets')
        .select('id, ticket_number, subject, status, priority, created_at')
        .eq('user_id', rc.user_id)
        .order('created_at', { ascending: false })
        .limit(20),
    ]);

    const adminId = groupRes.data?.owner_id || rc.user_id;
    const { data: adminRow } = await db
      .from('users')
      .select('id, display_name, phone_number')
      .eq('id', adminId)
      .maybeSingle();

    const verifierIds = Array.from(
      new Set((claimsRes.data || []).map((c) => c.verified_by).filter(Boolean))
    ) as string[];
    const verifierNames = new Map<string, string>();
    if (verifierIds.length > 0) {
      const { data: verifiers } = await db
        .from('users')
        .select('id, display_name')
        .in('id', verifierIds);
      (verifiers || []).forEach((v) => verifierNames.set(v.id, v.display_name || 'Admin'));
    }

    const claims = claimsRes.data || [];
    const expected = Number(rc.amount_due || 0);
    const confirmed = Number(rc.amount_paid || 0);
    const pendingSum = claims
      .filter((c) => c.status === 'verification_pending')
      .reduce((s, c) => s + Number(c.amount || 0), 0);
    const submitted = Math.max(confirmed + pendingSum, confirmed);

    return {
      source: 'rotational',
      contributionId: rc.id,
      member: {
        id: rc.user_id,
        displayName: memberRes.data?.display_name || 'Member',
        maskedPhone: maskPhoneNumber(memberRes.data?.phone_number),
        accountType: memberRes.data?.auth_id ? 'Registered' : 'Guest',
      },
      group: {
        id: rc.group_id,
        name: groupRes.data?.name || 'Group',
        groupKind: groupRes.data?.group_kind || 'rotational',
      },
      responsibleAdmin: {
        id: adminId,
        displayName: adminRow?.display_name || 'Group Admin',
        maskedPhone: maskPhoneNumber(adminRow?.phone_number),
      },
      cycleOrPlan: {
        id: rc.cycle_id,
        description: cycleRes.data?.description ?? null,
        frequency: cycleRes.data?.frequency || 'monthly',
        status: cycleRes.data?.status || 'active',
      },
      roundOrPeriod: {
        label: roundRes.data ? `Round ${roundRes.data.round_number}` : 'Round',
        contributionDeadline: roundRes.data?.contribution_deadline ?? null,
        payoutDate: roundRes.data?.due_date ?? null,
        payoutStatus: roundRes.data?.payout_status ?? null,
      },
      amounts: {
        expected,
        submitted,
        confirmed,
        outstanding: Math.max(0, expected - confirmed),
      },
      status: rc.status,
      reference: claims[0]?.reference || rc.reference || null,
      submittedAt: claims[0]?.created_at || rc.paid_at || null,
      paymentClaims: claims.map((c) => ({
        id: c.id,
        amount: Number(c.amount || 0),
        paymentMethod: c.payment_method,
        paymentDate: c.payment_date,
        reference: c.reference,
        status: c.status,
        rejectionReason: c.rejection_reason,
        verifierName: c.verified_by ? verifierNames.get(c.verified_by) || c.verified_by : null,
        verifiedAt: c.verified_at,
        createdAt: c.created_at,
      })),
      openDefaults: (defaultsRes.data || []).map((d) => ({
        id: d.id,
        amountOwed: Number(d.amount_owed || 0),
        lateFee: Number(d.late_fee_applied || 0),
        status: d.status,
        notes: d.notes,
        createdAt: d.created_at,
      })),
      adjustmentsTableReady: !isTableMissingError(adjustmentsRes.error),
      adjustments: !isTableMissingError(adjustmentsRes.error)
        ? (adjustmentsRes.data || []).map((a) => ({
            id: a.id,
            targetType: a.target_type,
            targetId: a.target_id,
            groupId: a.group_id,
            userId: a.user_id,
            adjustmentType: a.adjustment_type,
            amountDelta: Number(a.amount_delta || 0),
            reason: a.reason,
            status: a.status,
            requestedByEmail: a.requested_by_email,
            requestedByRole: a.requested_by_role,
            approvedByEmail: a.approved_by_email,
            approvedAt: a.approved_at,
            approvalNotes: a.approval_notes,
            createdAt: a.created_at,
          }))
        : [],
      ticketsTableReady: !isTableMissingError(ticketsRes.error),
      supportTickets: !isTableMissingError(ticketsRes.error)
        ? (ticketsRes.data || []).map((t) => ({
            id: t.id,
            ticketNumber: t.ticket_number,
            subject: t.subject,
            status: t.status,
            priority: t.priority,
            createdAt: t.created_at,
          }))
        : [],
    };
  }

  // Savings contribution trace
  const { data: sc, error } = await db
    .from('savings_contributions')
    .select('*')
    .eq('id', id)
    .maybeSingle();

  if (error || !sc) return null;

  const [memberRes, groupRes, planRes, adjustmentsRes, ticketsRes] = await Promise.all([
    db.from('users').select('id, display_name, phone_number, auth_id').eq('id', sc.user_id).maybeSingle(),
    db.from('groups').select('id, name, group_kind, owner_id').eq('id', sc.group_id).maybeSingle(),
    db.from('savings_plans').select('id, description, frequency, status, maturity_date').eq('id', sc.plan_id).maybeSingle(),
    db.from('financial_adjustments').select('*').eq('target_id', sc.id).order('created_at', { ascending: false }),
    db.from('support_tickets').select('id, ticket_number, subject, status, priority, created_at').eq('user_id', sc.user_id).order('created_at', { ascending: false }).limit(20),
  ]);

  const adminId = groupRes.data?.owner_id || sc.user_id;
  const { data: adminRow } = await db
    .from('users')
    .select('id, display_name, phone_number')
    .eq('id', adminId)
    .maybeSingle();

  const amt = Number(sc.amount || 0);
  const confirmed = sc.status === 'verified' ? amt : 0;

  return {
    source: 'savings',
    contributionId: sc.id,
    member: {
      id: sc.user_id,
      displayName: memberRes.data?.display_name || 'Member',
      maskedPhone: maskPhoneNumber(memberRes.data?.phone_number),
      accountType: memberRes.data?.auth_id ? 'Registered' : 'Guest',
    },
    group: {
      id: sc.group_id,
      name: groupRes.data?.name || 'Savings Group',
      groupKind: groupRes.data?.group_kind || 'accumulated_savings',
    },
    responsibleAdmin: {
      id: adminId,
      displayName: adminRow?.display_name || 'Group Admin',
      maskedPhone: maskPhoneNumber(adminRow?.phone_number),
    },
    cycleOrPlan: {
      id: sc.plan_id,
      description: planRes.data?.description ?? null,
      frequency: planRes.data?.frequency || 'monthly',
      status: planRes.data?.status || 'active',
    },
    roundOrPeriod: {
      label: `Period ${sc.period_number}`,
      contributionDeadline: null,
      payoutDate: planRes.data?.maturity_date ?? null,
      payoutStatus: planRes.data?.status ?? null,
    },
    amounts: {
      expected: amt,
      submitted: amt,
      confirmed,
      outstanding: Math.max(0, amt - confirmed),
    },
    status: sc.status,
    reference: sc.note || null,
    submittedAt: sc.submitted_at,
    paymentClaims: [
      {
        id: sc.id,
        amount: amt,
        paymentMethod: sc.payment_method,
        paymentDate: sc.submitted_at,
        reference: sc.note,
        status: sc.status,
        rejectionReason: null,
        verifierName: sc.verified_by,
        verifiedAt: sc.verified_at,
        createdAt: sc.submitted_at,
      },
    ],
    openDefaults: [],
    adjustmentsTableReady: !isTableMissingError(adjustmentsRes.error),
    adjustments: !isTableMissingError(adjustmentsRes.error)
      ? (adjustmentsRes.data || []).map((a) => ({
          id: a.id,
          targetType: a.target_type,
          targetId: a.target_id,
          groupId: a.group_id,
          userId: a.user_id,
          adjustmentType: a.adjustment_type,
          amountDelta: Number(a.amount_delta || 0),
          reason: a.reason,
          status: a.status,
          requestedByEmail: a.requested_by_email,
          requestedByRole: a.requested_by_role,
          approvedByEmail: a.approved_by_email,
          approvedAt: a.approved_at,
          approvalNotes: a.approval_notes,
          createdAt: a.created_at,
        }))
      : [],
    ticketsTableReady: !isTableMissingError(ticketsRes.error),
    supportTickets: !isTableMissingError(ticketsRes.error)
      ? (ticketsRes.data || []).map((t) => ({
          id: t.id,
          ticketNumber: t.ticket_number,
          subject: t.subject,
          status: t.status,
          priority: t.priority,
          createdAt: t.created_at,
        }))
      : [],
  };
}

