import { createPrivilegedServerClient } from '@/lib/supabase/admin';
import { isTableMissingError } from '@/lib/platform-admin/auth';
import { maskPhoneNumber } from '@/lib/platform-admin/format';

export type DisputeNormalizedStatus =
  | 'under_review'
  | 'overdue'
  | 'awaiting_info'
  | 'partially_resolved'
  | 'escalated'
  | 'resolved';

export interface DisputeDashboardItem {
  id: string;
  kind: 'default' | 'case';
  referenceCode: string;
  userId: string;
  memberName: string;
  groupId: string;
  groupName: string;
  amountOutstanding: number;
  lateFee: number;
  disputeType: string;
  normalizedStatus: DisputeNormalizedStatus;
  statusLabel: string;
  createdAt: string;
}

export interface DisputeInvestigationDetail {
  kind: 'default' | 'case';
  targetId: string;
  defaultId: string | null;
  disputeCaseId: string | null;
  referenceCode: string;
  statusNormalized: DisputeNormalizedStatus;
  statusLabel: string;
  disputeType: string;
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
    moderationStatus: string;
  };
  obligation: {
    originalAmountDue: number;
    amountPaid: number;
    amountOutstanding: number;
    lateFeeApplied: number;
    alreadyCollectedPayout: boolean;
    collectedAt: string | null;
    cycleFrequency: string | null;
  };
  schedule: {
    roundNumber: number | null;
    contributionDeadline: string | null;
    graceDeadline: string | null;
    extendedDeadline: string | null;
    payoutDueDate: string | null;
  };
  paymentHistory: Array<{
    id: string;
    amount: number;
    method: string | null;
    reference: string | null;
    status: string;
    createdAt: string;
  }>;
  payoutHistory: Array<{
    id: string;
    amount: number;
    reference: string | null;
    status: string;
    paidAt: string | null;
  }>;
  memberExplanations: Array<{
    id: string;
    source: string;
    text: string;
    actor: string;
    createdAt: string;
  }>;
  groupAdminActions: {
    recordedByAdminId: string | null;
    recordedByAdminName: string | null;
    defaultNotes: string | null;
    adminSummary: string;
  };
  previousResolutions: Array<{
    id: string;
    resolutionType: string;
    amountResolved: number;
    approvedByName: string | null;
    resolutionDate: string;
    notes: string | null;
  }>;
  timelineTableReady: boolean;
  disputeCasesTableReady: boolean;
  timelineEntries: Array<{
    id: string;
    entryType: string;
    actorEmail: string;
    actorRole: string;
    notes: string;
    createdAt: string;
  }>;
  resolutionSummary: string | null;
}

function mapDefaultStageToStatus(
  rawStatus: string,
  hasPartialResolution: boolean,
  linkedCaseStatus?: string | null
): { normalized: DisputeNormalizedStatus; label: string } {
  if (linkedCaseStatus === 'resolved' || rawStatus === 'resolved') {
    return { normalized: 'resolved', label: 'Resolved' };
  }
  if (linkedCaseStatus === 'escalated' || rawStatus === 'formal_recovery' || rawStatus === 'recovery_in_progress') {
    return { normalized: 'escalated', label: 'Escalated' };
  }
  if (linkedCaseStatus === 'partially_resolved' || hasPartialResolution) {
    return { normalized: 'partially_resolved', label: 'Partially Resolved' };
  }
  if (linkedCaseStatus === 'awaiting_info') {
    return { normalized: 'awaiting_info', label: 'Awaiting Info' };
  }
  if (linkedCaseStatus === 'overdue' || rawStatus === 'defaulted' || rawStatus === 'recorded') {
    return { normalized: 'overdue', label: 'Overdue' };
  }
  return { normalized: 'under_review', label: 'Under Review' };
}

export async function fetchDisputesDashboardData(): Promise<{
  disputeCasesTableReady: boolean;
  timelineTableReady: boolean;
  items: DisputeDashboardItem[];
}> {
  const db = createPrivilegedServerClient();

  const [defaultsRes, resolutionsRes, casesRes, timelineCheckRes, usersRes, groupsRes] =
    await Promise.all([
      db
        .from('rotational_defaults')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(300),
      db.from('default_resolutions').select('default_id, amount_resolved').limit(500),
      db
        .from('dispute_cases')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(300),
      db.from('dispute_timeline_entries').select('id').limit(1),
      db.from('users').select('id, display_name').limit(1000),
      db.from('groups').select('id, name').limit(1000),
    ]);

  const userMap = new Map((usersRes.data || []).map((u) => [u.id, u.display_name || 'Member']));
  const groupMap = new Map((groupsRes.data || []).map((g) => [g.id, g.name]));
  const disputeCasesTableReady = !isTableMissingError(casesRes.error);
  const timelineTableReady = !isTableMissingError(timelineCheckRes.error);

  const resolvedSumByDefault = new Map<string, number>();
  (resolutionsRes.data || []).forEach((r) => {
    resolvedSumByDefault.set(
      r.default_id,
      (resolvedSumByDefault.get(r.default_id) || 0) + Number(r.amount_resolved || 0)
    );
  });

  const casesRaw = disputeCasesTableReady ? casesRes.data || [] : [];
  const caseByDefaultId = new Map<string, (typeof casesRaw)[number]>();
  casesRaw.forEach((c) => {
    if (c.default_id) caseByDefaultId.set(c.default_id, c);
  });

  const items: DisputeDashboardItem[] = [];

  (defaultsRes.data || []).forEach((d) => {
    const linkedCase = caseByDefaultId.get(d.id);
    const resolvedSum = resolvedSumByDefault.get(d.id) || 0;
    const mapped = mapDefaultStageToStatus(
      d.status,
      resolvedSum > 0 && d.status !== 'resolved',
      linkedCase?.status
    );
    const outstanding = Math.max(
      0,
      Number(d.amount_owed || 0) - resolvedSum
    );

    items.push({
      id: d.id,
      kind: 'default',
      referenceCode: linkedCase?.case_number || `DEF-${d.id.slice(0, 6).toUpperCase()}`,
      userId: d.user_id,
      memberName: userMap.get(d.user_id) || 'Member',
      groupId: d.group_id,
      groupName: groupMap.get(d.group_id) || 'Group',
      amountOutstanding: d.status === 'resolved' ? 0 : outstanding,
      lateFee: Number(d.late_fee_applied || 0),
      disputeType: linkedCase?.dispute_type || 'default_dispute',
      normalizedStatus: mapped.normalized,
      statusLabel: mapped.label,
      createdAt: d.created_at,
    });
  });

  // Standalone dispute cases (not backed by a rotational_defaults row)
  casesRaw
    .filter((c) => !c.default_id)
    .forEach((c) => {
      const mapped = mapDefaultStageToStatus(c.status, false, c.status);
      items.push({
        id: c.id,
        kind: 'case',
        referenceCode: c.case_number,
        userId: c.user_id || '',
        memberName: c.user_id ? userMap.get(c.user_id) || 'Member' : 'Member',
        groupId: c.group_id || '',
        groupName: c.group_id ? groupMap.get(c.group_id) || 'Group' : 'Group',
        amountOutstanding: Number(c.amount_outstanding || 0),
        lateFee: 0,
        disputeType: c.dispute_type,
        normalizedStatus: mapped.normalized,
        statusLabel: mapped.label,
        createdAt: c.created_at,
      });
    });

  items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  return {
    disputeCasesTableReady,
    timelineTableReady,
    items,
  };
}

export async function fetchDisputeInvestigationDetail(
  kind: 'default' | 'case',
  id: string
): Promise<DisputeInvestigationDetail | null> {
  const db = createPrivilegedServerClient();

  let defaultRow: Record<string, unknown> | null = null;
  let caseRow: Record<string, unknown> | null = null;

  if (kind === 'default') {
    const { data: d } = await db
      .from('rotational_defaults')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (!d) return null;
    defaultRow = d;

    const cRes = await db
      .from('dispute_cases')
      .select('*')
      .eq('default_id', id)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!isTableMissingError(cRes.error) && cRes.data) {
      caseRow = cRes.data;
    }
  } else {
    const cRes = await db
      .from('dispute_cases')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (isTableMissingError(cRes.error) || !cRes.data) return null;
    caseRow = cRes.data;

    if (cRes.data.default_id) {
      const { data: d } = await db
        .from('rotational_defaults')
        .select('*')
        .eq('id', cRes.data.default_id)
        .maybeSingle();
      if (d) defaultRow = d;
    }
  }

  const userId = (defaultRow?.user_id || caseRow?.user_id) as string | undefined;
  const groupId = (defaultRow?.group_id || caseRow?.group_id) as string | undefined;
  if (!userId || !groupId) return null;

  const cycleId = (defaultRow?.cycle_id || caseRow?.cycle_id) as string | undefined;
  const roundId = (defaultRow?.round_id || caseRow?.round_id) as string | undefined;
  const contributionId = (defaultRow?.contribution_id || caseRow?.contribution_id) as
    | string
    | undefined;
  const defaultId = (defaultRow?.id as string | undefined) || null;
  const disputeCaseId = (caseRow?.id as string | undefined) || null;

  const [
    memberRes,
    groupRes,
    groupModRes,
    contribRes,
    roundRes,
    cycleRes,
    slotRes,
    claimsRes,
    payoutsRes,
    resolutionsRes,
    timelineRes,
    recordedByRes,
  ] = await Promise.all([
    db.from('users').select('id, display_name, phone_number, auth_id').eq('id', userId).maybeSingle(),
    db.from('groups').select('id, name, group_kind, owner_id').eq('id', groupId).maybeSingle(),
    db.from('group_moderation_states').select('group_status').eq('group_id', groupId).maybeSingle(),
    contributionId
      ? db.from('rotational_contributions').select('*').eq('id', contributionId).maybeSingle()
      : Promise.resolve({ data: null }),
    roundId
      ? db.from('rotational_rounds').select('*').eq('id', roundId).maybeSingle()
      : Promise.resolve({ data: null }),
    cycleId
      ? db.from('rotational_cycles').select('*').eq('id', cycleId).maybeSingle()
      : Promise.resolve({ data: null }),
    cycleId
      ? db
          .from('rotational_slots')
          .select('has_collected, collected_at')
          .eq('cycle_id', cycleId)
          .eq('user_id', userId)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    db
      .from('rotational_payment_claims')
      .select('id, amount, payment_method, reference, status, created_at')
      .eq('group_id', groupId)
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(30),
    db
      .from('rotational_payouts')
      .select('id, amount, reference, status, paid_at')
      .eq('group_id', groupId)
      .eq('recipient_user_id', userId)
      .order('paid_at', { ascending: false })
      .limit(20),
    defaultId
      ? db
          .from('default_resolutions')
          .select('*')
          .eq('default_id', defaultId)
          .order('created_at', { ascending: false })
      : Promise.resolve({ data: [] }),
    defaultId || disputeCaseId
      ? db
          .from('dispute_timeline_entries')
          .select('*')
          .or(
            [
              disputeCaseId ? `dispute_case_id.eq.${disputeCaseId}` : null,
              defaultId ? `default_id.eq.${defaultId}` : null,
            ]
              .filter(Boolean)
              .join(',')
          )
          .order('created_at', { ascending: false })
      : Promise.resolve({ data: [], error: null }),
    defaultRow?.recorded_by
      ? db
          .from('users')
          .select('id, display_name')
          .eq('id', defaultRow.recorded_by as string)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const timelineTableReady = !isTableMissingError(
    (timelineRes as { error?: { code?: string; message?: string } | null }).error || null
  );
  const timelineRaw = timelineTableReady
    ? ((timelineRes as { data?: Array<Record<string, unknown>> | null }).data || [])
    : [];

  const resolutions = (resolutionsRes.data || []) as Array<Record<string, unknown>>;
  const resolvedSum = resolutions.reduce((s, r) => s + Number(r.amount_resolved || 0), 0);

  const mappedStatus = mapDefaultStageToStatus(
    (defaultRow?.status as string) || (caseRow?.status as string) || 'under_review',
    resolvedSum > 0 && defaultRow?.status !== 'resolved',
    caseRow?.status as string | undefined
  );

  const memberExplanations: DisputeInvestigationDetail['memberExplanations'] = [];
  if (caseRow?.member_explanation) {
    memberExplanations.push({
      id: `case-exp-${caseRow.id}`,
      source: 'Initial Dispute Record',
      text: caseRow.member_explanation as string,
      actor: (caseRow.created_by_email as string) || 'Admin',
      createdAt: (caseRow.created_at as string) || new Date().toISOString(),
    });
  }
  timelineRaw
    .filter((t) => t.entry_type === 'member_explanation' || t.entry_type === 'request_info')
    .forEach((t) => {
      memberExplanations.push({
        id: t.id as string,
        source: t.entry_type === 'member_explanation' ? 'Member Explanation' : 'Info Requested',
        text: t.notes as string,
        actor: t.actor_email as string,
        createdAt: t.created_at as string,
      });
    });

  const amountOwed = defaultRow
    ? Number(defaultRow.amount_owed || 0)
    : Number(caseRow?.amount_outstanding || 0);
  const originalDue = contribRes.data
    ? Number(contribRes.data.amount_due || amountOwed)
    : amountOwed;
  const amountPaid = contribRes.data ? Number(contribRes.data.amount_paid || 0) : 0;

  return {
    kind,
    targetId: id,
    defaultId,
    disputeCaseId,
    referenceCode:
      (caseRow?.case_number as string) || `DEF-${id.slice(0, 6).toUpperCase()}`,
    statusNormalized: mappedStatus.normalized,
    statusLabel: mappedStatus.label,
    disputeType: (caseRow?.dispute_type as string) || 'default_dispute',
    member: {
      id: userId,
      displayName: memberRes.data?.display_name || 'Member',
      maskedPhone: maskPhoneNumber(memberRes.data?.phone_number),
      accountType: memberRes.data?.auth_id ? 'Registered' : 'Guest',
    },
    group: {
      id: groupId,
      name: groupRes.data?.name || 'Group',
      groupKind: groupRes.data?.group_kind || 'rotational',
      moderationStatus:
        !isTableMissingError(groupModRes.error) && groupModRes.data?.group_status
          ? groupModRes.data.group_status
          : 'active',
    },
    obligation: {
      originalAmountDue: originalDue,
      amountPaid,
      amountOutstanding:
        mappedStatus.normalized === 'resolved'
          ? 0
          : Math.max(0, amountOwed - resolvedSum),
      lateFeeApplied: Number(defaultRow?.late_fee_applied || 0),
      alreadyCollectedPayout: Boolean(slotRes.data?.has_collected),
      collectedAt: slotRes.data?.collected_at ?? null,
      cycleFrequency: cycleRes.data?.frequency ?? null,
    },
    schedule: {
      roundNumber: roundRes.data?.round_number ?? null,
      contributionDeadline: roundRes.data?.contribution_deadline ?? null,
      graceDeadline: (defaultRow?.grace_deadline as string | null) ?? null,
      extendedDeadline: contribRes.data?.extended_deadline ?? null,
      payoutDueDate: roundRes.data?.due_date ?? null,
    },
    paymentHistory: (claimsRes.data || []).map((c) => ({
      id: c.id,
      amount: Number(c.amount || 0),
      method: c.payment_method,
      reference: c.reference,
      status: c.status,
      createdAt: c.created_at,
    })),
    payoutHistory: (payoutsRes.data || []).map((p) => ({
      id: p.id,
      amount: Number(p.amount || 0),
      reference: p.reference,
      status: p.status,
      paidAt: p.paid_at,
    })),
    memberExplanations,
    groupAdminActions: {
      recordedByAdminId: (defaultRow?.recorded_by as string | null) ?? groupRes.data?.owner_id ?? null,
      recordedByAdminName: recordedByRes.data?.display_name ?? null,
      defaultNotes: (defaultRow?.notes as string | null) ?? null,
      adminSummary: defaultRow
        ? `Default stage recorded by group admin (${defaultRow.status}).`
        : 'Reported via Control Centre dispute intake.',
    },
    previousResolutions: resolutions.map((r) => ({
      id: r.id as string,
      resolutionType: r.resolution_type as string,
      amountResolved: Number(r.amount_resolved || 0),
      approvedByName: (r.approved_by as string | null) ?? null,
      resolutionDate: (r.resolution_date as string) || (r.created_at as string),
      notes: (r.notes as string | null) ?? null,
    })),
    timelineTableReady,
    disputeCasesTableReady: disputeCaseId !== null || timelineTableReady,
    timelineEntries: timelineRaw.map((t) => ({
      id: t.id as string,
      entryType: t.entry_type as string,
      actorEmail: t.actor_email as string,
      actorRole: t.actor_role as string,
      notes: t.notes as string,
      createdAt: t.created_at as string,
    })),
    resolutionSummary: (caseRow?.resolution_summary as string | null) ?? null,
  };
}
