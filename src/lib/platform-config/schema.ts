export type ConfigSectionKey =
  | 'account'
  | 'invitations'
  | 'contributions'
  | 'support'
  | 'maintenance';

export type ContributionFrequencyOption = 'daily' | 'weekly' | 'biweekly' | 'monthly';
export type SupportCategoryOption =
  | 'account'
  | 'groups'
  | 'contributions'
  | 'payouts'
  | 'technical';
export type RestrictableFeatureKey =
  | 'new_registrations'
  | 'guest_creation'
  | 'new_groups'
  | 'new_contributions'
  | 'payout_requests'
  | 'group_invitations';

export interface AccountSettingsConfig {
  guestAccountAccessEnabled: boolean;
  guestRecoveryLinksEnabled: boolean;
  guestAccountCreationEnabled: boolean;
  supabaseAuthRegistrationEnabled: boolean;
  emailVerificationEnabled: boolean;
  maxActiveGuestSessions: number;
}

export interface InvitationSettingsConfig {
  defaultExpiryDays: number;
  maxInvitationAttempts: number;
  allowReusableGroupInvitations: boolean;
  allowDirectInvitations: boolean;
  directInviteTemplate: string;
  reusableGroupInviteTemplate: string;
}

export interface ContributionSettingsConfig {
  availableFrequencies: ContributionFrequencyOption[];
  defaultGracePeriodHours: number;
  allowPartialPayments: boolean;
  payoutAuthorisation: {
    requireFullFundingBeforeAuthorisation: boolean;
    requireDualAdminApprovalAboveThreshold: boolean;
    dualApprovalThresholdAmount: number;
  };
  reminders: {
    enabled: boolean;
    hoursBeforeDue: number;
    sendOverdueNotices: boolean;
  };
  supportedCurrencies: string[];
  defaultCurrency: string;
}

export interface SupportPriorityDefinition {
  label: string;
  slaHours: number;
  description: string;
}

export interface SupportSettingsConfig {
  enabledCategories: SupportCategoryOption[];
  priorityDefinitions: {
    low: SupportPriorityDefinition;
    medium: SupportPriorityDefinition;
    high: SupportPriorityDefinition;
    urgent: SupportPriorityDefinition;
  };
  defaultAssignmentEmail: string;
  autoAcknowledgement: {
    enabled: boolean;
    messageTemplate: string;
  };
}

export interface MaintenanceSettingsConfig {
  enabled: boolean;
  message: string;
  restrictedFeatures: RestrictableFeatureKey[];
  experimentalFeatures: {
    smartReceiptOcr: boolean;
    whatsappReminderPreviews: boolean;
    autoDuplicateAccountHints: boolean;
    enhancedDisputeTimeline: boolean;
  };
}

export interface PlatformConfigState {
  account: AccountSettingsConfig;
  invitations: InvitationSettingsConfig;
  contributions: ContributionSettingsConfig;
  support: SupportSettingsConfig;
  maintenance: MaintenanceSettingsConfig;
}

export interface PlatformConfigSnapshot {
  tableReady: boolean;
  config: PlatformConfigState;
  updatedMeta: Partial<
    Record<ConfigSectionKey, { updatedBy: string | null; updatedAt: string | null }>
  >;
}

export interface CodeLockedInvariant {
  id: string;
  title: string;
  domain: string;
  description: string;
  enforcedAt: string;
}

export const LOCKED_CONFIG_KEYS = new Set<string>([
  'security.audit_logging',
  'security.auth_enforcement',
  'security.hmac_recovery_validation',
  'financial.payout_confirmation_gate',
  'financial.ledger_integrity',
  'rbac.control_centre_authorization',
]);

export const CODE_LOCKED_INVARIANTS: CodeLockedInvariant[] = [
  {
    id: 'financial_payout_gate',
    title: 'Recipient Payout Confirmation & Ledger Integrity',
    domain: 'Financial Core',
    description:
      'Rotational payouts cannot be marked completed solely because contributions were collected; recipient confirmation and immutable contribution accounting remain mandatory.',
    enforcedAt: 'Server payout & contribution actions + SQL constraints',
  },
  {
    id: 'auth_and_session_verification',
    title: 'Authentication & Cryptographic Session Enforcement',
    domain: 'Identity & Access',
    description:
      'Supabase Auth JWT verification, HMAC-hashed guest recovery validation, and platform admin allowlist verification cannot be bypassed via runtime toggles.',
    enforcedAt: 'src/lib/platform-admin/auth.ts & src/lib/auth/guest-identity.ts',
  },
  {
    id: 'mandatory_audit_logging',
    title: 'Administrative & Security Audit Logging',
    domain: 'Compliance & Forensics',
    description:
      'Recording operational mutations to platform_admin_audit_logs and member security events to security_audit_logs is permanently enforced and cannot be silenced.',
    enforcedAt: 'src/app/platform-admin/actions.ts & PostgreSQL tables',
  },
  {
    id: 'control_centre_rbac',
    title: 'Super-Admin Role Requirement for Configuration Edits',
    domain: 'Governance',
    description:
      'Platform Configuration writes strictly require an active super_admin session on the server; client requests from lower roles are rejected regardless of UI state.',
    enforcedAt: 'requireAuthorizedAdmin(["super_admin"])',
  },
];

export const CONFIG_DB_KEY_MAP: Record<ConfigSectionKey, string> = {
  account: 'config.account',
  invitations: 'config.invitations',
  contributions: 'config.contributions',
  support: 'config.support',
  maintenance: 'config.maintenance',
};

export const CONFIG_SECTION_DESCRIPTIONS: Record<ConfigSectionKey, string> = {
  account: 'Guest access, recovery credentials, auth registration, verification, and session caps.',
  invitations: 'Default invite expiry, retry caps, direct/reusable link toggles, and message templates.',
  contributions: 'Contribution frequencies, grace periods, partial payments, payout rules, reminders, and currencies.',
  support: 'Ticket categories, priority SLA definitions, default assignee, and automatic acknowledgements.',
  maintenance: 'Maintenance banner, emergency feature restrictions, and experimental feature flags.',
};

export const DEFAULT_PLATFORM_CONFIG: PlatformConfigState = {
  account: {
    guestAccountAccessEnabled: true,
    guestRecoveryLinksEnabled: true,
    guestAccountCreationEnabled: true,
    supabaseAuthRegistrationEnabled: true,
    emailVerificationEnabled: true,
    maxActiveGuestSessions: 5,
  },
  invitations: {
    defaultExpiryDays: 7,
    maxInvitationAttempts: 5,
    allowReusableGroupInvitations: true,
    allowDirectInvitations: true,
    directInviteTemplate:
      '{{inviter}} invited you to join {{group}} on SabiSpend. Open your personal invitation link to accept.',
    reusableGroupInviteTemplate:
      'Join {{group}} on SabiSpend to manage group contributions, expenses, and payouts transparently.',
  },
  contributions: {
    availableFrequencies: ['daily', 'weekly', 'biweekly', 'monthly'],
    defaultGracePeriodHours: 24,
    allowPartialPayments: true,
    payoutAuthorisation: {
      requireFullFundingBeforeAuthorisation: true,
      requireDualAdminApprovalAboveThreshold: false,
      dualApprovalThresholdAmount: 100000,
    },
    reminders: {
      enabled: true,
      hoursBeforeDue: 24,
      sendOverdueNotices: true,
    },
    supportedCurrencies: ['NGN', 'USD', 'GBP'],
    defaultCurrency: 'NGN',
  },
  support: {
    enabledCategories: ['account', 'groups', 'contributions', 'payouts', 'technical'],
    priorityDefinitions: {
      low: {
        label: 'Low',
        slaHours: 72,
        description: 'General questions, UI feedback, or non-blocking feature requests.',
      },
      medium: {
        label: 'Medium',
        slaHours: 24,
        description: 'Standard group membership, invite, or non-urgent profile help.',
      },
      high: {
        label: 'High',
        slaHours: 8,
        description: 'Locked guest access, missing contribution reflection, or broken links.',
      },
      urgent: {
        label: 'Urgent',
        slaHours: 2,
        description: 'Active payout disputes, suspected fraud, or platform-wide outages.',
      },
    },
    defaultAssignmentEmail: '',
    autoAcknowledgement: {
      enabled: true,
      messageTemplate:
        'Thank you for contacting SabiSpend Support. Reference {{ticket_number}} has been logged and will be reviewed shortly.',
    },
  },
  maintenance: {
    enabled: false,
    message:
      'SabiSpend is currently performing scheduled operational maintenance. Existing financial records remain safe.',
    restrictedFeatures: [],
    experimentalFeatures: {
      smartReceiptOcr: false,
      whatsappReminderPreviews: true,
      autoDuplicateAccountHints: true,
      enhancedDisputeTimeline: true,
    },
  },
};

function clampInt(val: unknown, fallback: number, min: number, max: number): number {
  const n = Math.round(Number(val));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function asBool(val: unknown, fallback: boolean): boolean {
  return typeof val === 'boolean' ? val : fallback;
}

function asNonEmptyString(val: unknown, fallback: string, maxLen = 500): string {
  if (typeof val !== 'string') return fallback;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed.slice(0, maxLen) : fallback;
}

export function sanitizeAccountConfig(raw: unknown): AccountSettingsConfig {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const def = DEFAULT_PLATFORM_CONFIG.account;
  return {
    guestAccountAccessEnabled: asBool(obj.guestAccountAccessEnabled, def.guestAccountAccessEnabled),
    guestRecoveryLinksEnabled: asBool(obj.guestRecoveryLinksEnabled, def.guestRecoveryLinksEnabled),
    guestAccountCreationEnabled: asBool(
      obj.guestAccountCreationEnabled,
      def.guestAccountCreationEnabled
    ),
    supabaseAuthRegistrationEnabled: asBool(
      obj.supabaseAuthRegistrationEnabled,
      def.supabaseAuthRegistrationEnabled
    ),
    emailVerificationEnabled: asBool(obj.emailVerificationEnabled, def.emailVerificationEnabled),
    maxActiveGuestSessions: clampInt(obj.maxActiveGuestSessions, def.maxActiveGuestSessions, 1, 50),
  };
}

export function sanitizeInvitationConfig(raw: unknown): InvitationSettingsConfig {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const def = DEFAULT_PLATFORM_CONFIG.invitations;
  return {
    defaultExpiryDays: clampInt(obj.defaultExpiryDays, def.defaultExpiryDays, 1, 90),
    maxInvitationAttempts: clampInt(obj.maxInvitationAttempts, def.maxInvitationAttempts, 1, 25),
    allowReusableGroupInvitations: asBool(
      obj.allowReusableGroupInvitations,
      def.allowReusableGroupInvitations
    ),
    allowDirectInvitations: asBool(obj.allowDirectInvitations, def.allowDirectInvitations),
    directInviteTemplate: asNonEmptyString(obj.directInviteTemplate, def.directInviteTemplate, 400),
    reusableGroupInviteTemplate: asNonEmptyString(
      obj.reusableGroupInviteTemplate,
      def.reusableGroupInviteTemplate,
      400
    ),
  };
}

const VALID_FREQS = new Set<ContributionFrequencyOption>([
  'daily',
  'weekly',
  'biweekly',
  'monthly',
]);

export function sanitizeContributionConfig(raw: unknown): ContributionSettingsConfig {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const def = DEFAULT_PLATFORM_CONFIG.contributions;

  const rawFreqs = Array.isArray(obj.availableFrequencies) ? obj.availableFrequencies : [];
  const filteredFreqs = Array.from(
    new Set(rawFreqs.filter((f): f is ContributionFrequencyOption => VALID_FREQS.has(f as ContributionFrequencyOption)))
  );

  const rawCurrencies = Array.isArray(obj.supportedCurrencies) ? obj.supportedCurrencies : [];
  const cleanCurrencies = Array.from(
    new Set(
      rawCurrencies
        .filter((c): c is string => typeof c === 'string')
        .map((c) => c.trim().toUpperCase())
        .filter((c) => /^[A-Z]{3}$/.test(c))
    )
  );
  const currencies = cleanCurrencies.length > 0 ? cleanCurrencies : def.supportedCurrencies;
  const candidateDefaultCurrency =
    typeof obj.defaultCurrency === 'string'
      ? obj.defaultCurrency.trim().toUpperCase()
      : def.defaultCurrency;

  const payoutRaw = (
    obj.payoutAuthorisation && typeof obj.payoutAuthorisation === 'object'
      ? obj.payoutAuthorisation
      : {}
  ) as Record<string, unknown>;
  const remindersRaw = (
    obj.reminders && typeof obj.reminders === 'object' ? obj.reminders : {}
  ) as Record<string, unknown>;

  return {
    availableFrequencies:
      filteredFreqs.length > 0 ? filteredFreqs : def.availableFrequencies,
    defaultGracePeriodHours: clampInt(obj.defaultGracePeriodHours, def.defaultGracePeriodHours, 0, 336),
    allowPartialPayments: asBool(obj.allowPartialPayments, def.allowPartialPayments),
    payoutAuthorisation: {
      requireFullFundingBeforeAuthorisation: asBool(
        payoutRaw.requireFullFundingBeforeAuthorisation,
        def.payoutAuthorisation.requireFullFundingBeforeAuthorisation
      ),
      requireDualAdminApprovalAboveThreshold: asBool(
        payoutRaw.requireDualAdminApprovalAboveThreshold,
        def.payoutAuthorisation.requireDualAdminApprovalAboveThreshold
      ),
      dualApprovalThresholdAmount: clampInt(
        payoutRaw.dualApprovalThresholdAmount,
        def.payoutAuthorisation.dualApprovalThresholdAmount,
        1000,
        100000000
      ),
    },
    reminders: {
      enabled: asBool(remindersRaw.enabled, def.reminders.enabled),
      hoursBeforeDue: clampInt(remindersRaw.hoursBeforeDue, def.reminders.hoursBeforeDue, 1, 168),
      sendOverdueNotices: asBool(
        remindersRaw.sendOverdueNotices,
        def.reminders.sendOverdueNotices
      ),
    },
    supportedCurrencies: currencies,
    defaultCurrency: currencies.includes(candidateDefaultCurrency)
      ? candidateDefaultCurrency
      : currencies[0],
  };
}

const VALID_SUPPORT_CATS = new Set<SupportCategoryOption>([
  'account',
  'groups',
  'contributions',
  'payouts',
  'technical',
]);

function sanitizePriorityDef(
  raw: unknown,
  def: SupportPriorityDefinition
): SupportPriorityDefinition {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    label: asNonEmptyString(obj.label, def.label, 30),
    slaHours: clampInt(obj.slaHours, def.slaHours, 1, 720),
    description: asNonEmptyString(obj.description, def.description, 200),
  };
}

export function sanitizeSupportConfig(raw: unknown): SupportSettingsConfig {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const def = DEFAULT_PLATFORM_CONFIG.support;

  const rawCats = Array.isArray(obj.enabledCategories) ? obj.enabledCategories : [];
  const cats = Array.from(
    new Set(
      rawCats.filter((c): c is SupportCategoryOption =>
        VALID_SUPPORT_CATS.has(c as SupportCategoryOption)
      )
    )
  );
  const pRaw = (
    obj.priorityDefinitions && typeof obj.priorityDefinitions === 'object'
      ? obj.priorityDefinitions
      : {}
  ) as Record<string, unknown>;
  const ackRaw = (
    obj.autoAcknowledgement && typeof obj.autoAcknowledgement === 'object'
      ? obj.autoAcknowledgement
      : {}
  ) as Record<string, unknown>;

  return {
    enabledCategories: cats.length > 0 ? cats : def.enabledCategories,
    priorityDefinitions: {
      low: sanitizePriorityDef(pRaw.low, def.priorityDefinitions.low),
      medium: sanitizePriorityDef(pRaw.medium, def.priorityDefinitions.medium),
      high: sanitizePriorityDef(pRaw.high, def.priorityDefinitions.high),
      urgent: sanitizePriorityDef(pRaw.urgent, def.priorityDefinitions.urgent),
    },
    defaultAssignmentEmail:
      typeof obj.defaultAssignmentEmail === 'string'
        ? obj.defaultAssignmentEmail.trim().toLowerCase().slice(0, 120)
        : def.defaultAssignmentEmail,
    autoAcknowledgement: {
      enabled: asBool(ackRaw.enabled, def.autoAcknowledgement.enabled),
      messageTemplate: asNonEmptyString(
        ackRaw.messageTemplate,
        def.autoAcknowledgement.messageTemplate,
        400
      ),
    },
  };
}

const VALID_RESTRICTIONS = new Set<RestrictableFeatureKey>([
  'new_registrations',
  'guest_creation',
  'new_groups',
  'new_contributions',
  'payout_requests',
  'group_invitations',
]);

export function sanitizeMaintenanceConfig(
  raw: unknown,
  legacyMaintenance?: unknown
): MaintenanceSettingsConfig {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const legacyObj = (
    legacyMaintenance && typeof legacyMaintenance === 'object' ? legacyMaintenance : {}
  ) as Record<string, unknown>;
  const def = DEFAULT_PLATFORM_CONFIG.maintenance;

  const rawRestricted = Array.isArray(obj.restrictedFeatures) ? obj.restrictedFeatures : [];
  const restrictedFeatures = Array.from(
    new Set(
      rawRestricted.filter((r): r is RestrictableFeatureKey =>
        VALID_RESTRICTIONS.has(r as RestrictableFeatureKey)
      )
    )
  );

  const expRaw = (
    obj.experimentalFeatures && typeof obj.experimentalFeatures === 'object'
      ? obj.experimentalFeatures
      : {}
  ) as Record<string, unknown>;

  const enabled =
    typeof obj.enabled === 'boolean'
      ? obj.enabled
      : typeof legacyObj.enabled === 'boolean'
        ? legacyObj.enabled
        : def.enabled;

  const message =
    typeof obj.message === 'string' && obj.message.trim().length > 0
      ? obj.message.trim().slice(0, 500)
      : typeof legacyObj.banner === 'string' && legacyObj.banner.trim().length > 0
        ? legacyObj.banner.trim().slice(0, 500)
        : def.message;

  return {
    enabled,
    message,
    restrictedFeatures,
    experimentalFeatures: {
      smartReceiptOcr: asBool(
        expRaw.smartReceiptOcr,
        def.experimentalFeatures.smartReceiptOcr
      ),
      whatsappReminderPreviews: asBool(
        expRaw.whatsappReminderPreviews,
        def.experimentalFeatures.whatsappReminderPreviews
      ),
      autoDuplicateAccountHints: asBool(
        expRaw.autoDuplicateAccountHints,
        def.experimentalFeatures.autoDuplicateAccountHints
      ),
      enhancedDisputeTimeline: asBool(
        expRaw.enhancedDisputeTimeline,
        def.experimentalFeatures.enhancedDisputeTimeline
      ),
    },
  };
}
