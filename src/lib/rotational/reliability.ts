export type ReliabilityLabel =
  | 'New Member'
  | 'Active Contributor'
  | 'Consistent Contributor'
  | 'Completed Contributor'
  | 'Has Unresolved Contributions';

export type MemberReliabilityRecord = {
  userId: string;
  completedCycles: number;
  totalContributions: number;
  onTimePayments: number;
  latePayments: number;
  unresolvedDefaults: number;
  defaultedCycles: number;
  currentOutstanding: number;
  label: ReliabilityLabel;
};

export function classifyReliabilityLabel(params: {
  completedCycles: number;
  totalContributions: number;
  onTimePayments: number;
  latePayments: number;
  unresolvedDefaults?: number;
  defaultedCycles: number;
  currentOutstanding: number;
  hasOverdueUnpaid?: boolean;
}): ReliabilityLabel {
  const {
    completedCycles,
    totalContributions,
    onTimePayments,
    latePayments,
    unresolvedDefaults = 0,
    defaultedCycles,
    currentOutstanding,
    hasOverdueUnpaid = false,
  } = params;
  const totalPayments = onTimePayments + latePayments;
  const onTimeRate = totalPayments > 0 ? onTimePayments / totalPayments : 0;

  if (completedCycles === 0 && totalPayments === 0 && totalContributions <= 0) {
    return 'New Member';
  }
  if (unresolvedDefaults > 0 || defaultedCycles > 0 || (hasOverdueUnpaid && currentOutstanding > 0.01)) {
    return 'Has Unresolved Contributions';
  }
  if (completedCycles >= 1 && totalPayments >= 6 && onTimeRate >= 0.85 && currentOutstanding <= 0.01) {
    return 'Consistent Contributor';
  }
  if (completedCycles >= 1 && currentOutstanding <= 0.01) {
    return 'Completed Contributor';
  }
  if (totalPayments >= 4 && onTimeRate >= 0.85) {
    return 'Consistent Contributor';
  }
  return 'Active Contributor';
}

export type ReliabilityCycleInput = {
  id: string;
  status: string;
};

export type ReliabilitySlotInput = {
  cycle_id: string;
  user_id: string;
  deposit_applied?: number | null;
};

export type ReliabilityRoundInput = {
  id: string;
  cycle_id: string;
  contribution_deadline?: string | null;
  due_date: string;
};

export type ReliabilityContributionInput = {
  id: string;
  cycle_id: string;
  round_id: string;
  user_id: string;
  amount_due: number;
  amount_paid: number;
  status: string;
  paid_at?: string | null;
};

export type ReliabilityClaimInput = {
  contribution_id: string;
  payment_date: string;
  payment_method?: string | null;
  status: string;
};

export type ReliabilityDefaultInput = {
  cycle_id: string;
  user_id: string;
  status: string;
  amount_owed: number;
};

export function computeMemberReliabilityRecords(params: {
  memberIds: string[];
  cycles: ReliabilityCycleInput[];
  slots: ReliabilitySlotInput[];
  rounds: ReliabilityRoundInput[];
  contributions: ReliabilityContributionInput[];
  claims: ReliabilityClaimInput[];
  defaults?: ReliabilityDefaultInput[];
  todayISO?: string;
}): Record<string, MemberReliabilityRecord> {
  const {
    memberIds,
    cycles,
    slots,
    rounds,
    contributions,
    claims,
    defaults = [],
    todayISO = new Date().toISOString().split('T')[0],
  } = params;

  const cycleStatusById = new Map(cycles.map((c) => [c.id, c.status]));
  const roundById = new Map(rounds.map((r) => [r.id, r]));

  const latestConfirmedDateByContrib = new Map<string, string>();
  const usedDefaultRecoveryByContrib = new Set<string>();
  claims.forEach((cl) => {
    if (cl.status !== 'confirmed') return;
    if (cl.payment_method === 'commitment_deposit') {
      usedDefaultRecoveryByContrib.add(cl.contribution_id);
    }
    const datePart = cl.payment_date.split('T')[0];
    const prev = latestConfirmedDateByContrib.get(cl.contribution_id);
    if (!prev || datePart > prev) {
      latestConfirmedDateByContrib.set(cl.contribution_id, datePart);
    }
  });

  const result: Record<string, MemberReliabilityRecord> = {};

  for (const userId of memberIds) {
    const userSlots = slots.filter((s) => s.user_id === userId);
    const userContribs = contributions.filter((c) => c.user_id === userId);

    let totalContributions = 0;
    let onTimePayments = 0;
    let latePayments = 0;
    let currentOutstanding = 0;
    let hasOverdueUnpaid = false;

    const unpaidCycleIds = new Set<string>();
    const defaultRecoveryCycleIds = new Set<string>();
    const unresolvedDefaultRows = defaults.filter(
      (d) => d.user_id === userId && d.status !== 'resolved' && Number(d.amount_owed || 0) > 0.01
    );

    userSlots.forEach((s) => {
      if (Number(s.deposit_applied || 0) > 0) {
        defaultRecoveryCycleIds.add(s.cycle_id);
      }
    });

    for (const c of userContribs) {
      const due = Number(c.amount_due || 0);
      const paid = Number(c.amount_paid || 0);
      const rem = Math.max(0, due - paid);
      totalContributions += paid;

      const cycleStatus = cycleStatusById.get(c.cycle_id);
      if (rem > 0.01) {
        unpaidCycleIds.add(c.cycle_id);
        if (cycleStatus === 'active') {
          currentOutstanding += rem;
        }
      }

      const round = roundById.get(c.round_id);
      const deadline = (round?.contribution_deadline || round?.due_date || '').split('T')[0];

      if (usedDefaultRecoveryByContrib.has(c.id)) {
        defaultRecoveryCycleIds.add(c.cycle_id);
      }

      const isPaid = rem <= 0.01 || c.status === 'confirmed' || c.status === 'paid';
      if (isPaid) {
        const paidDate =
          latestConfirmedDateByContrib.get(c.id) ||
          (c.paid_at ? c.paid_at.split('T')[0] : deadline);
        if (deadline && paidDate && paidDate > deadline) {
          latePayments += 1;
        } else {
          onTimePayments += 1;
        }
      } else if (deadline && todayISO > deadline) {
        // Past-deadline unpaid obligation counts factually
        hasOverdueUnpaid = true;
        latePayments += 1;
        if (cycleStatus === 'completed') {
          defaultRecoveryCycleIds.add(c.cycle_id);
        }
      }
    }

    unresolvedDefaultRows.forEach((d) => {
      defaultRecoveryCycleIds.add(d.cycle_id);
    });

    const completedCycles = userSlots.filter(
      (s) =>
        cycleStatusById.get(s.cycle_id) === 'completed' &&
        !unpaidCycleIds.has(s.cycle_id) &&
        !defaultRecoveryCycleIds.has(s.cycle_id)
    ).length;

    const defaultedCycles = defaultRecoveryCycleIds.size;
    const unresolvedDefaults = Math.max(unresolvedDefaultRows.length, defaultedCycles);

    const label = classifyReliabilityLabel({
      completedCycles,
      totalContributions,
      onTimePayments,
      latePayments,
      unresolvedDefaults,
      defaultedCycles,
      currentOutstanding,
      hasOverdueUnpaid,
    });

    result[userId] = {
      userId,
      completedCycles,
      totalContributions: Math.round(totalContributions * 100) / 100,
      onTimePayments,
      latePayments,
      unresolvedDefaults,
      defaultedCycles,
      currentOutstanding: Math.round(currentOutstanding * 100) / 100,
      label,
    };
  }

  return result;
}
