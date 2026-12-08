import { createPrivilegedServerClient } from '@/lib/supabase/admin';
import { isTableMissingError } from '@/lib/platform-admin/auth';
import { maskPhoneNumber } from '@/lib/platform-admin/format';

export interface IdentityReconciliationCaseItem {
  id: string;
  caseNumber: string;
  primaryUserId: string;
  primaryMemberName: string;
  secondaryUserIds: string[];
  caseType:
    | 'recovery_assistance'
    | 'duplicate_investigation'
    | 'controlled_linking'
    | 'ownership_escalation';
  status:
    | 'investigating'
    | 'ownership_verified'
    | 'pending_approval'
    | 'approved'
    | 'rejected'
    | 'resolved';
  reconciliationChecklist: {
    ownershipConfirmed?: boolean;
    obligationsReviewed?: boolean;
    payoutsChecked?: boolean;
    notes?: string;
  };
  reason: string;
  requestedByEmail: string;
  approvedByEmail: string | null;
  approvedAt: string | null;
  approvalNotes: string | null;
  createdAt: string;
}

export interface DuplicateAccountComparisonCard {
  userId: string;
  displayName: string;
  maskedPhone: string | null;
  accountType: 'Registered' | 'Guest';
  authId: string | null;
  phoneVerified: boolean;
  accountStatus: 'active' | 'restricted' | 'suspended';
  createdAt: string;
  hasActiveRecoveryKey: boolean;
  activeSessionsCount: number;
  failedRecoveryAttempts: number;
  groups: Array<{
    groupId: string;
    name: string;
    groupKind: string;
    role: string;
  }>;
  transactionsCount: number;
  confirmedContributionsTotal: number;
  outstandingObligationsTotal: number;
  payoutsReceivedTotal: number;
  openDefaultsCount: number;
}

export interface IdentityRecoveryInvestigationDetail {
  primaryUser: DuplicateAccountComparisonCard;
  comparisonAccounts: DuplicateAccountComparisonCard[];
  diagnosis: {
    classification:
      | 'authentication_issue'
      | 'duplicate_split'
      | 'credential_locked'
      | 'healthy';
    headline: string;
    explanation: string;
    recommendedProcedure: string;
  };
  recoveryCredentials: Array<{
    id: string;
    tokenPrefix: string;
    failedAttempts: number;
    lastUsedAt: string | null;
    revokedAt: string | null;
    createdAt: string;
  }>;
  activeSessions: Array<{
    id: string;
    deviceLabel: string | null;
    recoverySource: string | null;
    lastSeenAt: string | null;
    expiresAt: string;
  }>;
  verificationCodes: Array<{
    id: string;
    purpose: string;
    deliveryChannel: string;
    status: string;
    attempts: number;
    createdAt: string;
  }>;
  securityEvents: Array<{
    id: string;
    eventType: string;
    createdAt: string;
  }>;
  reconciliationTableReady: boolean;
  reconciliationCases: IdentityReconciliationCaseItem[];
}

async function buildAccountComparisonCard(
  userId: string
): Promise<DuplicateAccountComparisonCard | null> {
  const db = createPrivilegedServerClient();
  const nowIso = new Date().toISOString();

  const { data: u, error } = await db
    .from('users')
    .select('id, auth_id, display_name, phone_number, phone_verified, created_at')
    .eq('id', userId)
    .maybeSingle();

  if (error || !u) return null;

  const [
    membershipsRes,
    rotContribsRes,
    claimsRes,
    expSplitsRes,
    expPaymentsRes,
    payoutsRes,
    defaultsRes,
    savContribsRes,
    credsRes,
    sessionsRes,
    modRes,
  ] = await Promise.all([
    db
      .from('group_members')
      .select('role, groups (id, name, group_kind, owner_id)')
      .eq('user_id', userId),
    db
      .from('rotational_contributions')
      .select('amount_due, amount_paid')
      .eq('user_id', userId),
    db
      .from('rotational_payment_claims')
      .select('id, amount, status')
      .eq('user_id', userId),
    db
      .from('expense_splits')
      .select('amount, amount_paid, is_paid')
      .eq('user_id', userId),
    db
      .from('expense_payments')
      .select('id, amount')
      .eq('user_id', userId),
    db
      .from('rotational_payouts')
      .select('amount, status')
      .eq('recipient_user_id', userId),
    db
      .from('rotational_defaults')
      .select('id, status')
      .eq('user_id', userId)
      .neq('status', 'resolved'),
    db
      .from('savings_contributions')
      .select('id, amount, status')
      .eq('user_id', userId),
    db
      .from('guest_recovery_credentials')
      .select('id, failed_attempts, revoked_at')
      .eq('user_id', userId),
    db
      .from('guest_sessions')
      .select('id')
      .eq('user_id', userId)
      .is('revoked_at', null)
      .gt('expires_at', nowIso),
    db
      .from('user_moderation_states')
      .select('account_status')
      .eq('user_id', userId)
      .maybeSingle(),
  ]);

  const groups = (membershipsRes.data || [])
    .map((m) => {
      const g = m.groups as unknown as {
        id: string;
        name: string;
        group_kind?: string | null;
        owner_id?: string | null;
      } | null;
      if (!g || Array.isArray(g)) return null;
      return {
        groupId: g.id,
        name: g.name,
        groupKind: g.group_kind || 'shared_expense',
        role: g.owner_id === userId || m.role === 'owner' ? 'Admin' : 'Member',
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const rotContribs = rotContribsRes.data || [];
  const claims = claimsRes.data || [];
  const splits = expSplitsRes.data || [];
  const expPayments = expPaymentsRes.data || [];
  const payouts = payoutsRes.data || [];
  const savContribs = savContribsRes.data || [];
  const creds = credsRes.data || [];

  const confirmedContributionsTotal =
    claims
      .filter((c) => c.status === 'confirmed')
      .reduce((s, c) => s + Number(c.amount || 0), 0) +
    expPayments.reduce((s, p) => s + Number(p.amount || 0), 0) +
    savContribs
      .filter((sc) => sc.status === 'verified')
      .reduce((s, sc) => s + Number(sc.amount || 0), 0);

  const outstandingObligationsTotal =
    rotContribs.reduce(
      (s, c) => s + Math.max(0, Number(c.amount_due || 0) - Number(c.amount_paid || 0)),
      0
    ) +
    splits.reduce(
      (s, sp) =>
        sp.is_paid
          ? s
          : s + Math.max(0, Number(sp.amount || 0) - Number(sp.amount_paid || 0)),
      0
    );

  const payoutsReceivedTotal = payouts
    .filter((p) => p.status === 'confirmed')
    .reduce((s, p) => s + Number(p.amount || 0), 0);

  const modReady = !isTableMissingError(modRes.error);

  return {
    userId: u.id,
    displayName: u.display_name || 'Unnamed Member',
    maskedPhone: maskPhoneNumber(u.phone_number),
    accountType: u.auth_id ? 'Registered' : 'Guest',
    authId: u.auth_id,
    phoneVerified: Boolean(u.phone_verified),
    accountStatus:
      modReady && modRes.data?.account_status
        ? (modRes.data.account_status as 'active' | 'restricted' | 'suspended')
        : 'active',
    createdAt: u.created_at,
    hasActiveRecoveryKey: creds.some((c) => !c.revoked_at),
    activeSessionsCount: (sessionsRes.data || []).length,
    failedRecoveryAttempts: creds.reduce(
      (s, c) => s + Number(c.failed_attempts || 0),
      0
    ),
    groups,
    transactionsCount: claims.length + expPayments.length + savContribs.length + payouts.length,
    confirmedContributionsTotal,
    outstandingObligationsTotal,
    payoutsReceivedTotal,
    openDefaultsCount: (defaultsRes.data || []).length,
  };
}

export async function fetchIdentityRecoveryInvestigation(
  userId: string
): Promise<IdentityRecoveryInvestigationDetail | null> {
  const db = createPrivilegedServerClient();
  const nowIso = new Date().toISOString();

  const primaryCard = await buildAccountComparisonCard(userId);
  if (!primaryCard) return null;

  const { data: rawUser } = await db
    .from('users')
    .select('phone_number')
    .eq('id', userId)
    .maybeSingle();

  const phoneDigits = (rawUser?.phone_number || '').replace(/\D/g, '');
  let siblingIds: string[] = [];
  if (phoneDigits.length >= 7) {
    const suffix = phoneDigits.slice(-7);
    const { data: candidates } = await db
      .from('users')
      .select('id, phone_number')
      .ilike('phone_number', `%${suffix}`)
      .neq('id', userId)
      .limit(10);

    siblingIds = (candidates || [])
      .filter(
        (c) => (c.phone_number || '').replace(/\D/g, '').slice(-10) === phoneDigits.slice(-10)
      )
      .map((c) => c.id);
  }

  const [
    siblingCardsRaw,
    credsRes,
    sessionsRes,
    verifCodesRes,
    secLogsRes,
    recCasesRes,
  ] = await Promise.all([
    Promise.all(siblingIds.map((id) => buildAccountComparisonCard(id))),
    db
      .from('guest_recovery_credentials')
      .select('id, token_prefix, failed_attempts, last_used_at, revoked_at, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false }),
    db
      .from('guest_sessions')
      .select('id, device_label, recovery_source, last_seen_at, expires_at')
      .eq('user_id', userId)
      .is('revoked_at', null)
      .gt('expires_at', nowIso)
      .order('created_at', { ascending: false }),
    db
      .from('member_verification_codes')
      .select('id, purpose, delivery_channel, status, attempts, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(20),
    db
      .from('security_audit_logs')
      .select('id, event_type, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(25),
    db
      .from('identity_reconciliation_cases')
      .select('*')
      .eq('primary_user_id', userId)
      .order('created_at', { ascending: false }),
  ]);

  const siblingCards = siblingCardsRaw.filter(
    (c): c is DuplicateAccountComparisonCard => c !== null
  );
  const comparisonAccounts = [primaryCard, ...siblingCards];

  const creds = credsRes.data || [];
  const sessions = sessionsRes.data || [];
  const codes = verifCodesRes.data || [];
  const hasLockedOtp = codes.some((c) => c.status === 'locked');
  const hasFailedCred = creds.some((c) => !c.revoked_at && (c.failed_attempts || 0) >= 3);

  let diagnosis: IdentityRecoveryInvestigationDetail['diagnosis'];
  if (siblingCards.length > 0) {
    diagnosis = {
      classification: 'duplicate_split',
      headline: `Possible Duplicate Identity (${comparisonAccounts.length} matching records)`,
      explanation: `Multiple profiles share the same normalized phone digits. Compare group memberships and financial obligations side-by-side below before initiating a controlled linking case.`,
      recommendedProcedure:
        'Verify ownership across matching accounts, review obligations/payouts, and open a Controlled Account Linking request for Super Admin approval.',
    };
  } else if (hasLockedOtp || hasFailedCred) {
    diagnosis = {
      classification: 'credential_locked',
      headline: 'Authentication Issue — Recovery Credential or OTP Rate-Limited',
      explanation:
        'Underlying group and financial data remain intact. Access is blocked due to failed recovery attempts or a locked verification challenge.',
      recommendedProcedure:
        'Verify member ownership out-of-band, clear lockout / supersede OTP challenge, or issue controlled recovery assistance.',
    };
  } else if (primaryCard.accountType === 'Guest' && sessions.length === 0 && primaryCard.groups.length > 0) {
    diagnosis = {
      classification: 'authentication_issue',
      headline: 'Authentication Issue — Device Session Unavailable (Group Data Intact)',
      explanation: `This guest member belongs to ${primaryCard.groups.length} group(s) with records intact, but currently holds 0 active browser sessions (typical after changing phones or clearing cookies).`,
      recommendedProcedure: primaryCard.hasActiveRecoveryKey
        ? 'Guide the member to redeem their saved /recover/<key> link at /login?mode=recover, or initiate controlled account recovery if lost.'
        : 'Member has no active recovery credential; initiate controlled ownership verification before restoring session access or linking a registered account.',
    };
  } else {
    diagnosis = {
      classification: 'healthy',
      headline: 'Identity Healthy — No Structural Access Anomaly Detected',
      explanation:
        'Groups, memberships, and active authentication/session records appear aligned.',
      recommendedProcedure:
        'If member reports missing data, check whether they accidentally signed in with another email/device.',
    };
  }

  const reconciliationTableReady = !isTableMissingError(recCasesRes.error);

  return {
    primaryUser: primaryCard,
    comparisonAccounts,
    diagnosis,
    recoveryCredentials: creds.map((c) => ({
      id: c.id,
      tokenPrefix: c.token_prefix,
      failedAttempts: Number(c.failed_attempts || 0),
      lastUsedAt: c.last_used_at,
      revokedAt: c.revoked_at,
      createdAt: c.created_at,
    })),
    activeSessions: sessions.map((s) => ({
      id: s.id,
      deviceLabel: s.device_label,
      recoverySource: s.recovery_source,
      lastSeenAt: s.last_seen_at,
      expiresAt: s.expires_at,
    })),
    verificationCodes: codes.map((v) => ({
      id: v.id,
      purpose: v.purpose,
      deliveryChannel: v.delivery_channel,
      status: v.status,
      attempts: Number(v.attempts || 0),
      createdAt: v.created_at,
    })),
    securityEvents: (secLogsRes.data || []).map((l) => ({
      id: l.id,
      eventType: l.event_type,
      createdAt: l.created_at,
    })),
    reconciliationTableReady,
    reconciliationCases: reconciliationTableReady
      ? (recCasesRes.data || []).map((r) => ({
          id: r.id,
          caseNumber: r.case_number,
          primaryUserId: r.primary_user_id,
          primaryMemberName: primaryCard.displayName,
          secondaryUserIds: Array.isArray(r.secondary_user_ids) ? r.secondary_user_ids : [],
          caseType: r.case_type,
          status: r.status,
          reconciliationChecklist: (r.reconciliation_checklist || {}) as IdentityReconciliationCaseItem['reconciliationChecklist'],
          reason: r.reason,
          requestedByEmail: r.requested_by_email,
          approvedByEmail: r.approved_by_email,
          approvedAt: r.approved_at,
          approvalNotes: r.approval_notes,
          createdAt: r.created_at,
        }))
      : [],
  };
}
