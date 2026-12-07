export type EarlySlotPolicy =
  | 'open_to_all'
  | 'require_verified_history'
  | 'require_guarantor_early'
  | 'require_history_or_guarantor';

export const EARLY_SLOT_POLICY_OPTIONS: Array<{
  value: EarlySlotPolicy;
  label: string;
  description: string;
}> = [
  {
    value: 'open_to_all',
    label: 'Open to Everyone',
    description: 'Any joined member can be placed in early collection rounds (#1, #2, #3...).',
  },
  {
    value: 'require_history_or_guarantor',
    label: 'Verified History or Confirmed Guarantor (Recommended)',
    description:
      'Members in early positions must either have 1+ completed clean cycle(s) OR nominate a confirmed guarantor. Later positions have no extra requirement.',
  },
  {
    value: 'require_verified_history',
    label: 'Verified Clean History Only',
    description:
      'Early positions are reserved strictly for members with at least 1 completed rotational cycle and zero defaults.',
  },
  {
    value: 'require_guarantor_early',
    label: 'Confirmed Guarantor Required for Early Positions',
    description:
      'Any member placed in early positions must have a confirmed guarantor before activation, without forcing later collectors to add guarantors.',
  },
];

export function normalizeEarlySlotCutoff(
  cutoff?: number | null,
  totalMembers = 10
): number {
  const safeTotal = Math.max(2, totalMembers);
  const defaultCutoff = Math.min(3, Math.max(1, Math.floor(safeTotal / 3)));
  if (!cutoff || Number(cutoff) < 1) {
    return defaultCutoff;
  }
  return Math.min(safeTotal - 1, Math.max(1, Math.round(Number(cutoff))));
}

export function getEarlySlotPolicyInfo(
  policy?: EarlySlotPolicy | null,
  cutoff?: number | null,
  totalMembers = 10
) {
  const activePolicy: EarlySlotPolicy = policy || 'open_to_all';
  const activeCutoff = normalizeEarlySlotCutoff(cutoff, totalMembers);
  const found =
    EARLY_SLOT_POLICY_OPTIONS.find((opt) => opt.value === activePolicy) ||
    EARLY_SLOT_POLICY_OPTIONS[0];

  if (activePolicy === 'open_to_all') {
    return {
      policy: activePolicy,
      cutoff: activeCutoff,
      label: found.label,
      shortLabel: 'Open to Everyone',
      description: found.description,
    };
  }

  return {
    policy: activePolicy,
    cutoff: activeCutoff,
    label: `${found.label} (Positions #1–#${activeCutoff})`,
    shortLabel:
      activePolicy === 'require_verified_history'
        ? `History Required (#1–#${activeCutoff})`
        : activePolicy === 'require_guarantor_early'
          ? `Guarantor Required (#1–#${activeCutoff})`
          : `History or Guarantor (#1–#${activeCutoff})`,
    description: found.description,
  };
}

export function evaluateEarlySlotEligibility(params: {
  policy?: EarlySlotPolicy | null;
  cutoff?: number | null;
  totalMembers?: number;
  slotOrder: number;
  completedCycles?: number;
  defaultedCycles?: number;
  guarantorStatus?: string | null;
}): {
  isEarlySlot: boolean;
  eligible: boolean;
  reason: string;
  needsGuarantorToQualify: boolean;
} {
  const activePolicy: EarlySlotPolicy = params.policy || 'open_to_all';
  const cutoff = normalizeEarlySlotCutoff(params.cutoff, params.totalMembers || 10);
  const isEarlySlot = params.slotOrder <= cutoff;

  if (activePolicy === 'open_to_all' || !isEarlySlot) {
    return {
      isEarlySlot,
      eligible: true,
      reason: '',
      needsGuarantorToQualify: false,
    };
  }

  const completed = Number(params.completedCycles || 0);
  const defaulted = Number(params.defaultedCycles || 0);
  const hasCleanHistory = completed >= 1 && defaulted === 0;
  const hasConfirmedGuarantor = params.guarantorStatus === 'confirmed';

  if (activePolicy === 'require_verified_history') {
    return {
      isEarlySlot: true,
      eligible: hasCleanHistory,
      reason: hasCleanHistory
        ? 'Eligible (verified completed cycle history).'
        : `Positions #1–#${cutoff} require at least 1 completed cycle with zero defaults.`,
      needsGuarantorToQualify: false,
    };
  }

  if (activePolicy === 'require_guarantor_early') {
    return {
      isEarlySlot: true,
      eligible: hasConfirmedGuarantor,
      reason: hasConfirmedGuarantor
        ? 'Eligible (confirmed guarantor on file).'
        : `Positions #1–#${cutoff} require a confirmed guarantor before cycle activation.`,
      needsGuarantorToQualify: !hasConfirmedGuarantor,
    };
  }

  const eligible = hasCleanHistory || hasConfirmedGuarantor;
  return {
    isEarlySlot: true,
    eligible,
    reason: hasCleanHistory
      ? 'Eligible (verified cycle history).'
      : hasConfirmedGuarantor
        ? 'Eligible (confirmed guarantor).'
        : `Positions #1–#${cutoff} require verified clean history or a confirmed guarantor.`,
    needsGuarantorToQualify: !hasCleanHistory && !hasConfirmedGuarantor,
  };
}
