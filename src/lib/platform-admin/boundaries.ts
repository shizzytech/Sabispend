export type BoundaryEnforcementLevel =
  | 'role_gated'
  | 'restricted'
  | 'prohibited'
  | 'controlled_approval'
  | 'strong_approval';

export interface PlatformBoundaryPolicy {
  operation: string;
  recommendedPolicy: string;
  level: BoundaryEnforcementLevel;
  enforcedControl: string;
}

export const PENDING_SUPER_ADMIN_REQUESTS_KEY = 'security.pending_super_admin_requests';

export interface PendingSuperAdminRequest {
  id: string;
  targetEmail: string;
  displayName: string | null;
  requireMfa: boolean;
  maxSessionHours: number;
  requestedByEmail: string;
  reason: string;
  createdAt: string;
}

export const PLATFORM_BOUNDARY_POLICIES: PlatformBoundaryPolicy[] = [
  {
    operation: 'View user profile',
    recommendedPolicy: 'Permitted with appropriate role',
    level: 'role_gated',
    enforcedControl: 'requirePlatformAdminPageAccess("users") blocks tech_admin',
  },
  {
    operation: 'View group information',
    recommendedPolicy: 'Permitted with appropriate role',
    level: 'role_gated',
    enforcedControl: 'requirePlatformAdminPageAccess("groups") blocks tech_admin',
  },
  {
    operation: 'Inspect transaction history',
    recommendedPolicy: 'Permitted with appropriate role',
    level: 'role_gated',
    enforcedControl:
      'Restricted to super_admin, finance_ops, and auditor across Contributions Monitor, Member & Group Financial tabs; private expense notes masked unless under active ticket/dispute',
  },
  {
    operation: 'View full bank account numbers',
    recommendedPolicy: 'Restricted; not ordinary admin access',
    level: 'restricted',
    enforcedControl: 'Control Centre never exposes decrypted member_payout_accounts numbers',
  },
  {
    operation: 'View recovery secrets',
    recommendedPolicy: 'Never permitted',
    level: 'prohibited',
    enforcedControl: 'Only token_prefix & status shown; HMAC secrets never persisted/returned',
  },
  {
    operation: "Reset another user's password directly",
    recommendedPolicy: 'Use authorised recovery process',
    level: 'prohibited',
    enforcedControl: 'No direct password overwrite API; uses controlled recovery/OTP flows',
  },
  {
    operation: 'Delete contribution history',
    recommendedPolicy: 'Prohibited through normal administration',
    level: 'prohibited',
    enforcedControl: 'Zero delete mutations on contribution, claim, or payout tables',
  },
  {
    operation: 'Mark unpaid contribution as paid',
    recommendedPolicy: 'Prohibited without verified payment & controlled correction',
    level: 'controlled_approval',
    enforcedControl: 'Uses immutable financial_adjustments + dual-control approval workflow',
  },
  {
    operation: 'Manufacture payout completion',
    recommendedPolicy: 'Prohibited',
    level: 'prohibited',
    enforcedControl: 'Payout completion requires verified payout transfer & recipient confirmation',
  },
  {
    operation: 'Merge duplicate financial identities',
    recommendedPolicy: 'Controlled reconciliation and approval',
    level: 'controlled_approval',
    enforcedControl: 'Requires identity_reconciliation_cases checklist & Super Admin approval',
  },
  {
    operation: 'Suspend a user',
    recommendedPolicy: 'Reason and audit trail required',
    level: 'role_gated',
    enforcedControl: 'Safe Action Centre + mandatory reason logged to platform_admin_audit_logs',
  },
  {
    operation: 'Revoke guest sessions',
    recommendedPolicy: 'Permitted to authorised support/security roles',
    level: 'role_gated',
    enforcedControl: 'Audited revocation by super_admin, platform_admin, or support',
  },
  {
    operation: 'Modify platform security settings',
    recommendedPolicy: 'Super Admin or designated security role',
    level: 'role_gated',
    enforcedControl: 'Locked core invariants cannot be toggled; runtime config requires super_admin',
  },
  {
    operation: 'Create another Super Admin',
    recommendedPolicy: 'Strong additional approval required',
    level: 'strong_approval',
    enforcedControl: 'Requires confirmation phrase, MFA AAL2 (when enrolled), and second Super Admin approval when >= 2 exist',
  },
];
