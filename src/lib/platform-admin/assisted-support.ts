import { createPrivilegedServerClient } from '@/lib/supabase/admin';
import { isTableMissingError } from '@/lib/platform-admin/auth';
import { maskPhoneNumber } from '@/lib/platform-admin/format';
import { sanitizeDiagnosticMessage } from '@/lib/platform-admin/system-health-ops';
import { getPlatformConfig } from '@/lib/platform-config/service';

export interface DiagnosticCheckFinding {
  id: string;
  label: string;
  severity: 'ok' | 'warning' | 'issue';
  detail: string;
}

export interface ActiveAssistedReproductionSession {
  id: string;
  targetUserId: string;
  adminEmail: string;
  reason: string;
  durationMinutes: number;
  startedAt: string;
  expiresAt: string;
}

export interface UserExperienceDiagnostics {
  sessionsTableReady: boolean;
  identity: {
    userId: string;
    displayName: string;
    accountType: 'Registered' | 'Guest';
    authIdPresent: boolean;
    maskedPhone: string | null;
    phoneVerified: boolean;
    email: string | null;
    createdAt: string;
    duplicateMatches: Array<{
      id: string;
      displayName: string;
      accountType: 'Registered' | 'Guest';
      maskedPhone: string | null;
      groupCount: number;
    }>;
  };
  memberships: Array<{
    groupId: string;
    groupName: string;
    groupKind: string;
    memberRole: string;
    groupStatus: string;
    isArchivedOrSuspended: boolean;
    joinedAt: string | null;
    visibleInDashboard: boolean;
  }>;
  pendingInvitesForMember: Array<{
    id: string;
    token: string;
    groupId: string;
    groupName: string;
    inviteType: string;
    status: string;
    expiresAt: string | null;
    createdAt: string;
  }>;
  permissions: {
    accountStatus: 'active' | 'restricted' | 'suspended';
    statusReason: string | null;
    guestAccessGlobalEnabled: boolean;
    guestRecoveryGlobalEnabled: boolean;
    maintenanceModeEnabled: boolean;
    restrictedGroupOperationsCount: number;
    effectiveAccessSummary: string;
  };
  recentSessions: {
    activeCount: number;
    totalRecorded: number;
    hasActiveRecoveryCredential: boolean;
    recoveryFailedAttempts: number;
    sessions: Array<{
      id: string;
      deviceLabel: string | null;
      recoverySource: string | null;
      status: 'active' | 'expired' | 'revoked';
      lastSeenAt: string | null;
      expiresAt: string;
      createdAt: string;
    }>;
  };
  relevantErrors: Array<{
    id: string;
    errorReference: string;
    affectedModule: string;
    errorCategory: string;
    status: string;
    safeDiagnosticMessage: string;
    occurredAt: string;
  }>;
  applicationEvents: Array<{
    id: string;
    source: 'security' | 'invite' | 'support' | 'admin';
    title: string;
    detail: string;
    timestamp: string;
  }>;
  diagnosticFindings: DiagnosticCheckFinding[];
  activeReproductionSession: ActiveAssistedReproductionSession | null;
  reproductionHistory: Array<{
    id: string;
    adminEmail: string;
    reason: string;
    durationMinutes: number;
    status: string;
    startedAt: string;
    expiresAt: string;
  }>;
  appMirrorSnapshot: {
    visibleGroups: Array<{
      groupId: string;
      name: string;
      groupKind: string;
      role: string;
      cycleStatus: string | null;
      pendingContributionTotal: number;
    }>;
    hiddenOrArchivedGroups: Array<{
      groupId: string;
      name: string;
      reason: string;
    }>;
    openInvitationsCount: number;
  };
}

function normalizePhoneTail(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, '');
  return digits.length >= 7 ? digits.slice(-10) : null;
}

export async function fetchUserExperienceDiagnostics(params: {
  targetUserId: string;
  adminAuthId: string;
}): Promise<UserExperienceDiagnostics | null> {
  const db = createPrivilegedServerClient();
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  const { data: userRow } = await db
    .from('users')
    .select('id, auth_id, display_name, phone_number, phone_verified, created_at')
    .eq('id', params.targetUserId)
    .maybeSingle();

  if (!userRow) return null;

  const [
    configSnap,
    allUsersRes,
    membershipsRes,
    groupsRes,
    groupModRes,
    userModRes,
    invitesRes,
    sessionsRes,
    recoveryCredsRes,
    secLogsRes,
    ticketsRes,
    adminLogsRes,
    errorEventsRes,
    cyclesRes,
    rotContribsRes,
    assistedSessionsRes,
  ] = await Promise.all([
    getPlatformConfig(),
    db.from('users').select('id, auth_id, display_name, phone_number').limit(1500),
    db
      .from('group_members')
      .select('group_id, user_id, role, joined_at')
      .eq('user_id', params.targetUserId),
    db.from('groups').select('id, name, group_kind, owner_id').limit(1000),
    db.from('group_moderation_states').select('group_id, group_status, restricted_operations'),
    db
      .from('user_moderation_states')
      .select('user_id, account_status, status_reason')
      .eq('user_id', params.targetUserId)
      .maybeSingle(),
    db
      .from('invites')
      .select('id, token, group_id, group_name, invite_type, status, target_user_id, invited_phone_number, expires_at, created_at')
      .order('created_at', { ascending: false })
      .limit(250),
    db
      .from('guest_sessions')
      .select('id, device_label, recovery_source, last_seen_at, expires_at, revoked_at, created_at')
      .eq('user_id', params.targetUserId)
      .order('created_at', { ascending: false })
      .limit(20),
    db
      .from('guest_recovery_credentials')
      .select('id, failed_attempts, revoked_at')
      .eq('user_id', params.targetUserId),
    db
      .from('security_audit_logs')
      .select('id, event_type, created_at')
      .eq('user_id', params.targetUserId)
      .order('created_at', { ascending: false })
      .limit(20),
    db
      .from('support_tickets')
      .select('id, ticket_number, subject, status, created_at')
      .eq('user_id', params.targetUserId)
      .order('created_at', { ascending: false })
      .limit(10),
    db
      .from('platform_admin_audit_logs')
      .select('id, admin_email, action, target_id, reason, metadata, created_at')
      .order('created_at', { ascending: false })
      .limit(80),
    db
      .from('system_error_events')
      .select('*')
      .eq('user_id', params.targetUserId)
      .order('occurred_at', { ascending: false })
      .limit(20),
    db.from('rotational_cycles').select('group_id, status').limit(500),
    db
      .from('rotational_contributions')
      .select('group_id, amount_due, amount_paid, status')
      .eq('user_id', params.targetUserId),
    db
      .from('assisted_support_sessions')
      .select('*')
      .eq('target_user_id', params.targetUserId)
      .order('started_at', { ascending: false })
      .limit(20),
  ]);

  let email: string | null = null;
  if (userRow.auth_id) {
    try {
      const { data: authRes } = await db.auth.admin.getUserById(userRow.auth_id);
      email = authRes?.user?.email || null;
    } catch {
      email = null;
    }
  }

  // Duplicate phone detection
  const targetTail = normalizePhoneTail(userRow.phone_number);
  const { data: allMemberCountsRaw } = await db
    .from('group_members')
    .select('user_id')
    .limit(2000);
  const groupCountByUser = new Map<string, number>();
  (allMemberCountsRaw || []).forEach((m) => {
    groupCountByUser.set(m.user_id, (groupCountByUser.get(m.user_id) || 0) + 1);
  });

  const duplicateMatches = targetTail
    ? (allUsersRes.data || [])
        .filter((u) => u.id !== userRow.id && normalizePhoneTail(u.phone_number) === targetTail)
        .map((u) => ({
          id: u.id,
          displayName: u.display_name || 'Member',
          accountType: (u.auth_id ? 'Registered' : 'Guest') as 'Registered' | 'Guest',
          maskedPhone: maskPhoneNumber(u.phone_number),
          groupCount: groupCountByUser.get(u.id) || 0,
        }))
    : [];

  const groupById = new Map((groupsRes.data || []).map((g) => [g.id, g]));
  const groupModMap = new Map(
    (isTableMissingError(groupModRes.error) ? [] : groupModRes.data || []).map((gm) => [
      gm.group_id as string,
      {
        status: (gm.group_status as string) || 'active',
        restrictedOps: Array.isArray(gm.restricted_operations) ? gm.restricted_operations : [],
      },
    ])
  );

  let restrictedGroupOpsCount = 0;
  const memberships = (membershipsRes.data || []).map((m) => {
    const grp = groupById.get(m.group_id);
    const mod = groupModMap.get(m.group_id);
    const groupStatus = mod?.status || 'active';
    const isArchivedOrSuspended =
      groupStatus === 'archived' || groupStatus === 'suspended';
    if ((mod?.restrictedOps.length || 0) > 0) {
      restrictedGroupOpsCount += 1;
    }
    return {
      groupId: m.group_id,
      groupName: grp?.name || 'Unknown Group',
      groupKind: grp?.group_kind || 'shared_expense',
      memberRole: m.role || 'member',
      groupStatus,
      isArchivedOrSuspended,
      joinedAt: m.joined_at || null,
      visibleInDashboard: !isArchivedOrSuspended,
    };
  });

  const pendingInvitesForMember = (invitesRes.data || [])
    .filter((inv) => {
      const invTail = normalizePhoneTail(inv.invited_phone_number);
      const matchesTarget = inv.target_user_id === params.targetUserId;
      const matchesPhone = Boolean(targetTail && invTail && invTail === targetTail);
      return matchesTarget || matchesPhone;
    })
    .slice(0, 12)
    .map((inv) => ({
      id: inv.id,
      token: inv.token,
      groupId: inv.group_id,
      groupName: inv.group_name || groupById.get(inv.group_id)?.name || 'Group',
      inviteType: inv.invite_type,
      status: inv.status,
      expiresAt: inv.expires_at || null,
      createdAt: inv.created_at,
    }));

  const accountStatus = (
    !isTableMissingError(userModRes.error) && userModRes.data?.account_status
      ? userModRes.data.account_status
      : 'active'
  ) as 'active' | 'restricted' | 'suspended';
  const statusReason = !isTableMissingError(userModRes.error)
    ? userModRes.data?.status_reason || null
    : null;

  const isGuest = !userRow.auth_id;
  const guestAccessGlobalEnabled = configSnap.config.account.guestAccountAccessEnabled;
  const guestRecoveryGlobalEnabled = configSnap.config.account.guestRecoveryLinksEnabled;
  const maintenanceModeEnabled = configSnap.config.maintenance.enabled;

  // Sessions & Recovery State
  const mappedSessions = (sessionsRes.data || []).map((s) => {
    const expired = new Date(s.expires_at).getTime() < nowMs;
    const status: 'active' | 'expired' | 'revoked' = s.revoked_at
      ? 'revoked'
      : expired
        ? 'expired'
        : 'active';
    return {
      id: s.id,
      deviceLabel: s.device_label || 'Browser Session',
      recoverySource: s.recovery_source || null,
      status,
      lastSeenAt: s.last_seen_at || null,
      expiresAt: s.expires_at,
      createdAt: s.created_at,
    };
  });
  const activeSessionsCount = mappedSessions.filter((s) => s.status === 'active').length;
  const activeCreds = (recoveryCredsRes.data || []).filter((c) => !c.revoked_at);
  const recoveryFailedAttempts = (recoveryCredsRes.data || []).reduce(
    (sum, c) => sum + Number(c.failed_attempts || 0),
    0
  );

  // Relevant Errors
  const relevantErrors = isTableMissingError(errorEventsRes.error)
    ? []
    : (errorEventsRes.data || []).map((e) => ({
        id: e.id,
        errorReference: e.error_reference,
        affectedModule: e.affected_module,
        errorCategory: e.error_category,
        status: e.status,
        safeDiagnosticMessage: sanitizeDiagnosticMessage(e.safe_diagnostic_message),
        occurredAt: e.occurred_at,
      }));

  // Application Events Timeline
  const applicationEvents: UserExperienceDiagnostics['applicationEvents'] = [];

  (secLogsRes.data || []).forEach((s) => {
    applicationEvents.push({
      id: `sec-${s.id}`,
      source: 'security',
      title: s.event_type.replace(/_/g, ' '),
      detail: 'Member security event',
      timestamp: s.created_at,
    });
  });

  pendingInvitesForMember.forEach((inv) => {
    applicationEvents.push({
      id: `inv-${inv.id}`,
      source: 'invite',
      title: `Invitation (${inv.status}): ${inv.groupName}`,
      detail: `Token ${inv.token} (${inv.inviteType})`,
      timestamp: inv.createdAt,
    });
  });

  if (!isTableMissingError(ticketsRes.error)) {
    (ticketsRes.data || []).forEach((t) => {
      applicationEvents.push({
        id: `tkt-${t.id}`,
        source: 'support',
        title: `Ticket ${t.ticket_number}: ${t.subject}`,
        detail: `Status: ${t.status}`,
        timestamp: t.created_at,
      });
    });
  }

  if (!isTableMissingError(adminLogsRes.error)) {
    (adminLogsRes.data || [])
      .filter((a) => {
        const meta = (a.metadata || {}) as Record<string, unknown>;
        return a.target_id === params.targetUserId || meta.user_id === params.targetUserId;
      })
      .slice(0, 12)
      .forEach((a) => {
        applicationEvents.push({
          id: `adm-${a.id}`,
          source: 'admin',
          title: `Admin: ${a.action.replace(/_/g, ' ')}`,
          detail: `${a.admin_email}${a.reason ? ` — ${a.reason}` : ''}`,
          timestamp: a.created_at,
        });
      });
  }

  applicationEvents.sort(
    (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
  );

  // Diagnostic Findings answering "Why can't John see his group?"
  const diagnosticFindings: DiagnosticCheckFinding[] = [];

  if (memberships.length === 0) {
    const activeInv = pendingInvitesForMember.find((i) => i.status === 'active');
    diagnosticFindings.push({
      id: 'membership_missing',
      label: 'Group Membership Check',
      severity: 'issue',
      detail: activeInv
        ? `No group_members row exists yet, but an active invitation (${activeInv.token}) for "${activeInv.groupName}" is awaiting acceptance.`
        : 'This account has 0 group memberships. Check duplicate accounts or send/replace a group invitation.',
    });
  } else {
    diagnosticFindings.push({
      id: 'membership_ok',
      label: 'Group Membership Check',
      severity: 'ok',
      detail: `Found ${memberships.length} group membership record(s) linked directly to this user ID.`,
    });
  }

  if (duplicateMatches.length > 0) {
    diagnosticFindings.push({
      id: 'duplicate_account',
      label: 'Wrong Account / Duplicate Identity Risk',
      severity: 'warning',
      detail: `${duplicateMatches.length} other profile(s) share the same normalized phone number (e.g. holding ${duplicateMatches
        .map((d) => `${d.groupCount} group(s)`)
        .join(', ')}). Member may be signed into the wrong profile.`,
    });
  } else {
    diagnosticFindings.push({
      id: 'duplicate_ok',
      label: 'Account Identity Uniqueness',
      severity: 'ok',
      detail: 'No competing accounts detected with matching phone number.',
    });
  }

  if (isGuest && activeSessionsCount === 0) {
    diagnosticFindings.push({
      id: 'guest_session_invalid',
      label: 'Guest Session Check',
      severity: 'issue',
      detail:
        activeCreds.length > 0
          ? 'All guest device sessions are expired or revoked. Member needs to redeem their Guest Recovery Credential on the current device.'
          : 'No active guest device sessions and no active recovery credential found. Initiate controlled account recovery assistance.',
    });
  } else {
    diagnosticFindings.push({
      id: 'session_ok',
      label: isGuest ? 'Guest Session Check' : 'Supabase Auth Identity Check',
      severity: 'ok',
      detail: isGuest
        ? `${activeSessionsCount} active guest browser session(s) present.`
        : 'Linked to registered Supabase Auth identity.',
    });
  }

  if (
    accountStatus !== 'active' ||
    (isGuest && !guestAccessGlobalEnabled) ||
    maintenanceModeEnabled
  ) {
    diagnosticFindings.push({
      id: 'permission_check',
      label: 'Permissions & Platform Access',
      severity: 'issue',
      detail:
        accountStatus !== 'active'
          ? `Account moderation status is "${accountStatus}" (${statusReason || 'No reason noted'}).`
          : !guestAccessGlobalEnabled && isGuest
            ? 'Global Guest Account Access is currently disabled in Platform Configuration.'
            : 'Maintenance mode is currently enabled.',
    });
  } else {
    diagnosticFindings.push({
      id: 'permission_ok',
      label: 'Permissions & Platform Access',
      severity: 'ok',
      detail: 'Account status is active and permitted under current Platform Configuration.',
    });
  }

  const archivedGroups = memberships.filter((m) => m.isArchivedOrSuspended);
  if (archivedGroups.length > 0) {
    diagnosticFindings.push({
      id: 'archived_groups',
      label: 'Archived / Suspended Groups',
      severity: 'warning',
      detail: `${archivedGroups.length} group(s) (${archivedGroups
        .map((g) => g.groupName)
        .join(', ')}) are currently archived or suspended.`,
    });
  }

  if (relevantErrors.some((e) => e.status !== 'resolved')) {
    diagnosticFindings.push({
      id: 'app_errors',
      label: 'Application Errors Detected',
      severity: 'warning',
      detail: `${relevantErrors.filter((e) => e.status !== 'resolved').length} unresolved error event(s) linked to this user.`,
    });
  }

  // Assisted Reproduction Sessions
  const sessionsTableReady = !isTableMissingError(assistedSessionsRes.error);
  const rawAssisted = sessionsTableReady ? assistedSessionsRes.data || [] : [];

  const activeRow = rawAssisted.find(
    (s) =>
      s.admin_auth_id === params.adminAuthId &&
      s.status === 'active' &&
      new Date(s.expires_at).getTime() > nowMs
  );

  // App Mirror Snapshot (Read-Only Dashboard Preview)
  const cycleStatusByGroup = new Map<string, string>();
  (cyclesRes.data || []).forEach((c) => {
    if (!cycleStatusByGroup.has(c.group_id) || c.status === 'active') {
      cycleStatusByGroup.set(c.group_id, c.status);
    }
  });
  const pendingAmtByGroup = new Map<string, number>();
  (rotContribsRes.data || []).forEach((c) => {
    if (c.status !== 'confirmed' && c.status !== 'paid') {
      const rem = Math.max(0, Number(c.amount_due || 0) - Number(c.amount_paid || 0));
      pendingAmtByGroup.set(c.group_id, (pendingAmtByGroup.get(c.group_id) || 0) + rem);
    }
  });

  return {
    sessionsTableReady,
    identity: {
      userId: userRow.id,
      displayName: userRow.display_name || 'Member',
      accountType: isGuest ? 'Guest' : 'Registered',
      authIdPresent: Boolean(userRow.auth_id),
      maskedPhone: maskPhoneNumber(userRow.phone_number),
      phoneVerified: Boolean(userRow.phone_verified),
      email,
      createdAt: userRow.created_at,
      duplicateMatches,
    },
    memberships,
    pendingInvitesForMember,
    permissions: {
      accountStatus,
      statusReason,
      guestAccessGlobalEnabled,
      guestRecoveryGlobalEnabled,
      maintenanceModeEnabled,
      restrictedGroupOperationsCount: restrictedGroupOpsCount,
      effectiveAccessSummary:
        accountStatus === 'suspended'
          ? 'Blocked (Account Suspended)'
          : accountStatus === 'restricted'
            ? 'Limited (Account Restricted)'
            : isGuest && !guestAccessGlobalEnabled
              ? 'Blocked (Guest Access Disabled Globally)'
              : 'Normal Access Allowed',
    },
    recentSessions: {
      activeCount: activeSessionsCount,
      totalRecorded: mappedSessions.length,
      hasActiveRecoveryCredential: activeCreds.length > 0,
      recoveryFailedAttempts,
      sessions: mappedSessions,
    },
    relevantErrors,
    applicationEvents: applicationEvents.slice(0, 25),
    diagnosticFindings,
    activeReproductionSession: activeRow
      ? {
          id: activeRow.id,
          targetUserId: activeRow.target_user_id,
          adminEmail: activeRow.admin_email,
          reason: activeRow.reason,
          durationMinutes: Number(activeRow.duration_minutes || 10),
          startedAt: activeRow.started_at,
          expiresAt: activeRow.expires_at,
        }
      : null,
    reproductionHistory: rawAssisted.map((s) => ({
      id: s.id,
      adminEmail: s.admin_email,
      reason: s.reason,
      durationMinutes: Number(s.duration_minutes || 10),
      status:
        s.status === 'active' && new Date(s.expires_at).getTime() <= nowMs
          ? 'expired'
          : s.status,
      startedAt: s.started_at,
      expiresAt: s.expires_at,
    })),
    appMirrorSnapshot: {
      visibleGroups: memberships
        .filter((m) => m.visibleInDashboard)
        .map((m) => ({
          groupId: m.groupId,
          name: m.groupName,
          groupKind: m.groupKind,
          role: m.memberRole,
          cycleStatus: cycleStatusByGroup.get(m.groupId) || null,
          pendingContributionTotal: pendingAmtByGroup.get(m.groupId) || 0,
        })),
      hiddenOrArchivedGroups: memberships
        .filter((m) => !m.visibleInDashboard)
        .map((m) => ({
          groupId: m.groupId,
          name: m.groupName,
          reason: `Group status is "${m.groupStatus}"`,
        })),
      openInvitationsCount: pendingInvitesForMember.filter(
        (i) =>
          i.status === 'active' &&
          (!i.expiresAt || i.expiresAt > nowIso)
      ).length,
    },
  };
}
