export type FeatureRolloutStrategy =
  | 'disabled'
  | 'internal_testers'
  | 'selected_groups'
  | 'percentage'
  | 'everyone';

export interface FeatureRolloutFlag {
  key: string;
  name: string;
  description: string;
  strategy: FeatureRolloutStrategy;
  percentage: number; // 0-100 when strategy === 'percentage'
  targetGroupIds: string[]; // when strategy === 'selected_groups'
  testerEmails: string[]; // when strategy === 'internal_testers'
  updatedBy: string | null;
  updatedAt: string | null;
}

export const FEATURE_ROLLOUTS_SETTINGS_KEY = 'config.feature_rollouts';

/**
 * Security Guardrail:
 * Feature rollout flags may NEVER be used to bypass authentication, RBAC, audit logging,
 * MFA verification, or financial payout confirmation integrity.
 */
export const FORBIDDEN_SECURITY_FLAG_PATTERNS = [
  /^auth[._-]/i,
  /^security[._-]/i,
  /^rbac[._-]/i,
  /^audit[._-]/i,
  /^bypass[._-]/i,
  /skip.*mfa/i,
  /disable.*audit/i,
  /skip.*payout.*confirmation/i,
];

export function isForbiddenSecurityFlagKey(key: string): boolean {
  return FORBIDDEN_SECURITY_FLAG_PATTERNS.some((re) => re.test(key.trim()));
}

export const DEFAULT_FEATURE_ROLLOUTS: FeatureRolloutFlag[] = [
  {
    key: 'smart_receipt_ocr',
    name: 'Smart Receipt Reference OCR',
    description: 'Suggests bank transaction references from uploaded contribution receipts.',
    strategy: 'internal_testers',
    percentage: 10,
    targetGroupIds: [],
    testerEmails: [],
    updatedBy: null,
    updatedAt: null,
  },
  {
    key: 'whatsapp_reminder_cards',
    name: 'Interactive WhatsApp Reminder Previews',
    description: 'Renders formatted WhatsApp nudge previews inside rotational cycles.',
    strategy: 'everyone',
    percentage: 100,
    targetGroupIds: [],
    testerEmails: [],
    updatedBy: null,
    updatedAt: null,
  },
  {
    key: 'group_health_digest',
    name: 'Automated Cycle Health Digest',
    description: 'Weekly cycle funding & payout readiness digest for group admins.',
    strategy: 'percentage',
    percentage: 25,
    targetGroupIds: [],
    testerEmails: [],
    updatedBy: null,
    updatedAt: null,
  },
  {
    key: 'instant_split_settlement_v2',
    name: 'Shared Expense Split Settlement v2',
    description: 'Streamlined multi-expense settlement view for large shared expense groups.',
    strategy: 'selected_groups',
    percentage: 0,
    targetGroupIds: [],
    testerEmails: [],
    updatedBy: null,
    updatedAt: null,
  },
];

export function mergeStoredFeatureRollouts(rawStored: unknown): FeatureRolloutFlag[] {
  const byKey = new Map<string, Record<string, unknown>>();
  if (Array.isArray(rawStored)) {
    rawStored.forEach((item) => {
      if (item && typeof item === 'object' && typeof (item as { key?: unknown }).key === 'string') {
        const key = (item as { key: string }).key;
        if (!isForbiddenSecurityFlagKey(key)) {
          byKey.set(key, item as Record<string, unknown>);
        }
      }
    });
  }

  const mergedDefaults = DEFAULT_FEATURE_ROLLOUTS.map((def) => {
    const ov = byKey.get(def.key);
    if (!ov) return def;
    byKey.delete(def.key);
    return sanitizeSingleFeatureRollout(def.key, ov, def);
  });

  // Preserve any custom non-security flags added later
  byKey.forEach((raw, key) => {
    if (!isForbiddenSecurityFlagKey(key)) {
      mergedDefaults.push(
        sanitizeSingleFeatureRollout(key, raw, {
          key,
          name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : key,
          description:
            typeof raw.description === 'string' ? raw.description.trim() : 'Custom feature flag.',
          strategy: 'disabled',
          percentage: 0,
          targetGroupIds: [],
          testerEmails: [],
          updatedBy: null,
          updatedAt: null,
        })
      );
    }
  });

  return mergedDefaults;
}

export function sanitizeSingleFeatureRollout(
  key: string,
  raw: Record<string, unknown>,
  fallback: FeatureRolloutFlag
): FeatureRolloutFlag {
  const strat = raw.strategy;
  const strategy: FeatureRolloutStrategy =
    strat === 'disabled' ||
    strat === 'internal_testers' ||
    strat === 'selected_groups' ||
    strat === 'percentage' ||
    strat === 'everyone'
      ? strat
      : fallback.strategy;

  const pct = Math.max(
    0,
    Math.min(100, Math.round(Number(raw.percentage ?? fallback.percentage)))
  );

  const targetGroupIds = Array.isArray(raw.targetGroupIds)
    ? Array.from(
        new Set(
          raw.targetGroupIds.filter((g): g is string => typeof g === 'string' && g.trim().length > 0)
        )
      )
    : fallback.targetGroupIds;

  const testerEmails = Array.isArray(raw.testerEmails)
    ? Array.from(
        new Set(
          raw.testerEmails
            .filter((e): e is string => typeof e === 'string' && e.trim().length > 0)
            .map((e) => e.trim().toLowerCase())
        )
      )
    : fallback.testerEmails;

  return {
    key,
    name:
      typeof raw.name === 'string' && raw.name.trim().length > 0
        ? raw.name.trim().slice(0, 80)
        : fallback.name,
    description:
      typeof raw.description === 'string' && raw.description.trim().length > 0
        ? raw.description.trim().slice(0, 240)
        : fallback.description,
    strategy,
    percentage: strategy === 'everyone' ? 100 : strategy === 'disabled' ? 0 : pct,
    targetGroupIds,
    testerEmails,
    updatedBy: typeof raw.updatedBy === 'string' ? raw.updatedBy : fallback.updatedBy,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : fallback.updatedAt,
  };
}

/**
 * Pure deterministic hash bucket (0..99) so percentage rollouts behave identically on server and client.
 */
export function computeDeterministicBucket(flagKey: string, userId: string): number {
  const input = `${flagKey}:${userId}`;
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % 100;
}

export function evaluateFeatureRolloutFlag(
  flag: FeatureRolloutFlag,
  context: {
    userId?: string | null;
    email?: string | null;
    groupIds?: string[];
    isPlatformAdmin?: boolean;
  }
): { enabled: boolean; reason: string } {
  if (isForbiddenSecurityFlagKey(flag.key)) {
    return {
      enabled: false,
      reason: 'Blocked: Feature flags cannot control or bypass security checks.',
    };
  }

  if (flag.strategy === 'disabled') {
    return { enabled: false, reason: 'Strategy is disabled (0%).' };
  }

  if (flag.strategy === 'everyone') {
    return { enabled: true, reason: 'Enabled for everyone (100%).' };
  }

  if (flag.strategy === 'internal_testers') {
    if (context.isPlatformAdmin) {
      return { enabled: true, reason: 'Enabled: user is an authorized internal platform tester.' };
    }
    const cleanEmail = (context.email || '').trim().toLowerCase();
    if (cleanEmail && flag.testerEmails.includes(cleanEmail)) {
      return { enabled: true, reason: 'Enabled: email matches internal tester allowlist.' };
    }
    return { enabled: false, reason: 'Not in internal testers list.' };
  }

  if (flag.strategy === 'selected_groups') {
    const userGroups = new Set(context.groupIds || []);
    const matched = flag.targetGroupIds.find((gid) => userGroups.has(gid));
    if (matched) {
      return { enabled: true, reason: `Enabled via target group (${matched.slice(0, 8)}...).` };
    }
    return { enabled: false, reason: 'Member does not belong to any selected rollout group.' };
  }

  // Percentage rollout
  if (!context.userId) {
    return { enabled: false, reason: 'No user ID provided for percentage bucket calculation.' };
  }
  const bucket = computeDeterministicBucket(flag.key, context.userId);
  const enabled = bucket < flag.percentage;
  return {
    enabled,
    reason: `Deterministic bucket ${bucket}/99 ${enabled ? '<' : '>='} ${flag.percentage}% threshold.`,
  };
}
