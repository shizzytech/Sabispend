export type PlatformAdminRole =
  | 'super_admin'
  | 'platform_admin'
  | 'support'
  | 'finance_ops'
  | 'tech_admin'
  | 'auditor';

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

export interface RolePermissionMeta {
  id: PlatformAdminRole;
  label: string;
  shortLabel: string;
  description: string;
  allowedSections: ControlCentreSection[];
  capabilities: string[];
  restrictions: string[];
  mfaRecommended: boolean;
}

export const ALL_PLATFORM_ADMIN_ROLES: PlatformAdminRole[] = [
  'super_admin',
  'platform_admin',
  'support',
  'finance_ops',
  'tech_admin',
  'auditor',
];

export const PLATFORM_ADMIN_ROLE_META: Record<PlatformAdminRole, RolePermissionMeta> = {
  super_admin: {
    id: 'super_admin',
    label: 'Super Admin',
    shortLabel: 'Super Admin',
    description: 'Full platform administration across all operational, financial, technical, and security modules.',
    allowedSections: [
      'overview',
      'users',
      'groups',
      'contributions',
      'disputes',
      'support',
      'recovery',
      'invitations',
      'notifications',
      'config',
      'health',
      'audit',
      'access',
    ],
    capabilities: [
      'All modules and financial adjustments/approvals',
      'Manage platform configuration & maintenance mode',
      'Create, modify, suspend, and revoke platform administrators',
    ],
    restrictions: ['All actions remain logged to platform_admin_audit_logs'],
    mfaRecommended: true,
  },
  platform_admin: {
    id: 'platform_admin',
    label: 'Platform Admin',
    shortLabel: 'Platform Admin',
    description: 'General platform management across users, groups, invitations, disputes, support, and communications.',
    allowedSections: [
      'overview',
      'users',
      'groups',
      'disputes',
      'support',
      'recovery',
      'invitations',
      'notifications',
      'audit',
    ],
    capabilities: [
      'Manage user & group moderation and invitations',
      'Handle support tickets, disputes, and recovery assistance',
      'Review notifications and audit trail',
    ],
    restrictions: [
      'Cannot alter Platform Configuration or security settings',
      'Cannot create, edit, or revoke platform administrators',
      'Cannot approve financial corrections or reveal payout bank details',
    ],
    mfaRecommended: true,
  },
  support: {
    id: 'support',
    label: 'Support Admin',
    shortLabel: 'Support Admin',
    description: 'User accounts, support tickets, invitations, and account recovery assistance.',
    allowedSections: [
      'overview',
      'users',
      'groups',
      'support',
      'recovery',
      'invitations',
      'notifications',
    ],
    capabilities: [
      'Inspect user account status, groups, and recovery history',
      'Respond to support tickets and log internal notes',
      'Resend, extend, revoke, or replace eligible invitations',
    ],
    restrictions: [
      'Cannot view Contributions & Payouts Monitor or member bank details',
      'Cannot modify contribution or payout amounts',
      'Cannot change security settings or manage platform administrators',
    ],
    mfaRecommended: false,
  },
  finance_ops: {
    id: 'finance_ops',
    label: 'Financial Operations Admin',
    shortLabel: 'Financial Ops',
    description: 'Financial investigation, contributions & payouts oversight, disputes, and approved corrections.',
    allowedSections: [
      'overview',
      'contributions',
      'disputes',
      'groups',
      'users',
      'audit',
    ],
    capabilities: [
      'Inspect Contributions Monitor, Payout Monitor, and payment claims',
      'Investigate defaults/disputes and propose/approve financial corrections',
      'View member and group financial context',
    ],
    restrictions: [
      'Cannot access Support Desk, Account Recovery keys, or Invitations',
      'Cannot modify Platform Configuration or System Health jobs',
      'Cannot create or revoke platform administrators',
    ],
    mfaRecommended: true,
  },
  tech_admin: {
    id: 'tech_admin',
    label: 'Technical Admin',
    shortLabel: 'Technical Admin',
    description: 'Diagnostics, system health monitoring, technical error triage, and technical configuration.',
    allowedSections: [
      'overview',
      'health',
      'config',
      'notifications',
      'audit',
    ],
    capabilities: [
      'Monitor application availability, ERR-xxxxx incidents, and background jobs',
      'Inspect technical platform configuration & notification delivery logs',
      'Review technical & security audit records',
    ],
    restrictions: [
      'Cannot view individual member profiles, bank details, or payout records',
      'Cannot access Support tickets, Contributions, or Admin Access management',
      'Cannot alter user accounts, group finances, or security configuration',
    ],
    mfaRecommended: true,
  },
  auditor: {
    id: 'auditor',
    label: 'Read-only Auditor',
    shortLabel: 'Auditor (Read-Only)',
    description: 'View permitted platform oversight summaries and compliance audit records with zero mutation rights.',
    allowedSections: [
      'overview',
      'users',
      'groups',
      'contributions',
      'disputes',
      'invitations',
      'health',
      'audit',
    ],
    capabilities: [
      'Read-only inspection of platform directories, financial summaries, and audit trails',
    ],
    restrictions: [
      'Strictly read-only: all mutations, admin invites, and sensitive edits are rejected server-side',
      'Cannot reveal unmasked member payout bank details',
    ],
    mfaRecommended: false,
  },
};

export function isValidPlatformAdminRole(raw: string): raw is PlatformAdminRole {
  return ALL_PLATFORM_ADMIN_ROLES.includes(raw as PlatformAdminRole);
}

export function getAllowedSections(role: PlatformAdminRole): ControlCentreSection[] {
  return PLATFORM_ADMIN_ROLE_META[role]?.allowedSections || ['overview'];
}

export function canAccessSection(
  role: PlatformAdminRole,
  section: ControlCentreSection
): boolean {
  return getAllowedSections(role).includes(section);
}

export function getAllowedSearchCategories(
  role: PlatformAdminRole
): Array<'member' | 'group' | 'cycle' | 'transaction' | 'invite' | 'ticket'> {
  switch (role) {
    case 'super_admin':
      return ['member', 'group', 'cycle', 'transaction', 'invite', 'ticket'];
    case 'platform_admin':
      return ['member', 'group', 'cycle', 'invite', 'ticket'];
    case 'support':
      return ['member', 'group', 'invite', 'ticket'];
    case 'finance_ops':
      return ['member', 'group', 'cycle', 'transaction'];
    case 'tech_admin':
      return ['group'];
    case 'auditor':
      return ['member', 'group', 'cycle', 'transaction', 'invite'];
    default:
      return [];
  }
}

export function canAccessFinancialInvestigation(role: PlatformAdminRole): boolean {
  return role === 'super_admin' || role === 'finance_ops' || role === 'auditor';
}

export function canViewBankDetails(role: PlatformAdminRole): boolean {
  return role === 'super_admin' || role === 'finance_ops';
}
