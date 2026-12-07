export type DefaultRoundPolicy =
  | 'strict_continuous'
  | 'hold_until_resolved'
  | 'use_deposit_reserve'
  | 'allow_partial_payout';

export type DefaultRecordStatus =
  | 'recorded'
  | 'defaulted'
  | 'group_notified'
  | 'dispute_resolution'
  | 'recovery_in_progress'
  | 'formal_recovery'
  | 'resolved';

export type DefaultStageNumber = 1 | 2 | 3 | 4 | 5 | 6;

export interface DefaultStageInfo {
  stage: DefaultStageNumber;
  situation: string;
  systemAction: string;
  badgeLabel: string;
  lateFeeApplies: boolean;
}

export const SIX_DEFAULT_STAGES: DefaultStageInfo[] = [
  {
    stage: 1,
    situation: 'Payment due',
    systemAction: 'Send payment reminder',
    badgeLabel: 'Stage 1 · Payment Due',
    lateFeeApplies: false,
  },
  {
    stage: 2,
    situation: 'Payment deadline missed',
    systemAction: 'Mark as Overdue (Grace period active)',
    badgeLabel: 'Stage 2 · Overdue',
    lateFeeApplies: false,
  },
  {
    stage: 3,
    situation: 'Grace period expires',
    systemAction: 'Mark as Defaulted',
    badgeLabel: 'Stage 3 · Defaulted',
    lateFeeApplies: true,
  },
  {
    stage: 4,
    situation: 'Default continues',
    systemAction: 'Notify Admin and group',
    badgeLabel: 'Stage 4 · Group Notified',
    lateFeeApplies: true,
  },
  {
    stage: 5,
    situation: 'No resolution',
    systemAction: 'Escalate to group dispute resolution',
    badgeLabel: 'Stage 5 · Dispute Resolution',
    lateFeeApplies: true,
  },
  {
    stage: 6,
    situation: 'Member refuses to pay',
    systemAction: 'Record outstanding obligation and formal recovery status',
    badgeLabel: 'Stage 6 · Formal Recovery',
    lateFeeApplies: true,
  },
];

export function deriveDefaultStage(params: {
  remainingAmount: number;
  daysPastDeadline: number;
  gracePeriodDays: number;
  isPastDeadline: boolean;
  defaultStatus?: DefaultRecordStatus | string | null;
}): DefaultStageInfo {
  const { remainingAmount, daysPastDeadline, gracePeriodDays, isPastDeadline, defaultStatus } =
    params;

  if (remainingAmount <= 0.01 || defaultStatus === 'resolved') {
    return {
      stage: 1,
      situation: 'Settled',
      systemAction: 'Contribution obligation completed',
      badgeLabel: 'Settled',
      lateFeeApplies: false,
    };
  }

  if (defaultStatus === 'formal_recovery') return SIX_DEFAULT_STAGES[5];
  if (defaultStatus === 'dispute_resolution' || defaultStatus === 'recovery_in_progress') {
    return SIX_DEFAULT_STAGES[4];
  }
  if (defaultStatus === 'group_notified') return SIX_DEFAULT_STAGES[3];
  if (defaultStatus === 'defaulted' || defaultStatus === 'recorded') {
    return SIX_DEFAULT_STAGES[2];
  }

  if (isPastDeadline) {
    if (daysPastDeadline > Math.max(0, gracePeriodDays)) {
      return SIX_DEFAULT_STAGES[2];
    }
    return SIX_DEFAULT_STAGES[1];
  }

  return SIX_DEFAULT_STAGES[0];
}

export function getDefaultPolicyDescription(policy?: DefaultRoundPolicy | null): {
  title: string;
  description: string;
} {
  switch (policy) {
    case 'allow_partial_payout':
      return {
        title: 'Release Collected Pool & Keep Arrears Open',
        description:
          'Allows releasing collected funds while keeping the defaulter’s debt permanently recorded.',
      };
    case 'use_deposit_reserve':
      return {
        title: 'Apply Verified Commitment Deposit & Recover Arrears',
        description:
          'Uses held member commitment deposits (if verified) to cushion arrears while pursuing recovery.',
      };
    case 'hold_until_resolved':
      return {
        title: 'Hold Payout Until Default Resolved',
        description:
          'Blocks payout until the missing contribution is paid or resolved.',
      };
    case 'strict_continuous':
    default:
      return {
        title: 'Strict Rotation with Continuous Collection',
        description:
          'No reserve fund. Subsequent contribution rounds stay open, while any underfunded payout stays strictly blocked until 100% of funds are collected.',
      };
  }
}

export function isStrictPayoutBlocked(params: {
  policy?: DefaultRoundPolicy | null;
  requireFullCollection?: boolean | null;
  expectedTotal: number;
  collectedTotal: number;
}): boolean {
  const mustBeFull =
    params.policy === 'strict_continuous' ||
    params.policy === 'hold_until_resolved' ||
    params.requireFullCollection !== false;
  if (!mustBeFull) return false;
  return params.collectedTotal < params.expectedTotal - 0.01;
}

export interface ResolutionTimelineMilestone {
  key:
    | 'deadline'
    | 'grace'
    | 'default_recorded'
    | 'admin_contact'
    | 'formal_resolution'
    | 'escalation';
  periodLabel: string;
  action: string;
  startDay: number;
  endDay: number | null;
  isActive: boolean;
  isCompleted: boolean;
}

export function buildResolutionTimeline(params: {
  gracePeriodDays?: number | null;
  contactWindowDays?: number | null;
  daysPastDeadline?: number;
}): {
  milestones: ResolutionTimelineMilestone[];
  currentDayNumber: number;
  currentMilestone: ResolutionTimelineMilestone;
} {
  const graceDays = Math.max(1, Math.round(Number(params.gracePeriodDays ?? 3)));
  const contactDays = Math.max(1, Math.round(Number(params.contactWindowDays ?? 3)));
  const daysPast = Math.max(0, Math.round(Number(params.daysPastDeadline ?? 0)));
  const currentDayNumber = daysPast + 1;

  const graceStart = 2;
  const graceEnd = 1 + graceDays;
  const defaultDay = graceEnd + 1;
  const contactEnd = defaultDay + contactDays - 1;
  const resolutionDay = contactEnd + 1;
  const escalationDay = resolutionDay + 1;

  const raw: Array<Omit<ResolutionTimelineMilestone, 'isActive' | 'isCompleted'>> = [
    {
      key: 'deadline',
      periodLabel: 'Day 1',
      action: 'Payment deadline',
      startDay: 1,
      endDay: 1,
    },
    {
      key: 'grace',
      periodLabel: graceStart === graceEnd ? `Day ${graceStart}` : `Day ${graceStart}–${graceEnd}`,
      action: 'Grace period',
      startDay: graceStart,
      endDay: graceEnd,
    },
    {
      key: 'default_recorded',
      periodLabel: `Day ${defaultDay}`,
      action: 'Default officially recorded',
      startDay: defaultDay,
      endDay: defaultDay,
    },
    {
      key: 'admin_contact',
      periodLabel:
        defaultDay === contactEnd ? `Day ${defaultDay}` : `Day ${defaultDay}–${contactEnd}`,
      action: 'Admin contacts defaulting member',
      startDay: defaultDay,
      endDay: contactEnd,
    },
    {
      key: 'formal_resolution',
      periodLabel: `Day ${resolutionDay}`,
      action: 'Formal group resolution',
      startDay: resolutionDay,
      endDay: resolutionDay,
    },
    {
      key: 'escalation',
      periodLabel: `Day ${escalationDay} onward`,
      action: 'Escalation according to the agreed rules',
      startDay: escalationDay,
      endDay: null,
    },
  ];

  const milestones: ResolutionTimelineMilestone[] = raw.map((item) => {
    const isActive =
      item.endDay === null
        ? currentDayNumber >= item.startDay
        : currentDayNumber >= item.startDay && currentDayNumber <= item.endDay;
    const isCompleted = item.endDay !== null && currentDayNumber > item.endDay;
    return {
      ...item,
      isActive,
      isCompleted,
    };
  });

  const currentMilestone =
    milestones.find((m) => m.isActive && m.key !== 'default_recorded') ||
    milestones.find((m) => m.isActive) ||
    milestones[milestones.length - 1];

  return {
    milestones,
    currentDayNumber,
    currentMilestone,
  };
}
