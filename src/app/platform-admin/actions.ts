'use server';

import { randomBytes } from 'crypto';
import { revalidatePath } from 'next/cache';
import { createPrivilegedServerClient } from '@/lib/supabase/admin';
import {
  getPlatformAdminSession,
  isTableMissingError,
  recordPlatformAdminAuditLog,
  type PlatformAdminRole,
} from '@/lib/platform-admin/auth';
import { isValidPlatformAdminRole } from '@/lib/platform-admin/rbac';
import {
  CONFIG_DB_KEY_MAP,
  CONFIG_SECTION_DESCRIPTIONS,
  LOCKED_CONFIG_KEYS,
  getPlatformConfig,
  sanitizeAccountConfig,
  sanitizeContributionConfig,
  sanitizeInvitationConfig,
  sanitizeMaintenanceConfig,
  sanitizeSupportConfig,
  type ConfigSectionKey,
} from '@/lib/platform-config/service';
import {
  DEFAULT_NOTIFICATION_TEMPLATES,
  NOTIFICATION_TEMPLATES_SETTINGS_KEY,
  mergeStoredNotificationTemplates,
  renderNotificationTemplate,
  resolveBroadcastAudience,
  type AffectedCriteriaOption,
  type BroadcastAudienceType,
  type BroadcastCategory,
  type NotificationChannel,
} from '@/lib/platform-admin/notifications-ops';
import {
  sanitizeDiagnosticMessage,
  type SystemErrorCategory,
  type SystemErrorStatus,
} from '@/lib/platform-admin/system-health-ops';
import {
  FEATURE_ROLLOUTS_SETTINGS_KEY,
  isForbiddenSecurityFlagKey,
  mergeStoredFeatureRollouts,
  sanitizeSingleFeatureRollout,
  type FeatureRolloutStrategy,
} from '@/lib/platform-config/rollouts';
import {
  PENDING_SUPER_ADMIN_REQUESTS_KEY,
  type PendingSuperAdminRequest,
} from '@/lib/platform-admin/boundaries';

async function requireAuthorizedAdmin(allowedRoles?: PlatformAdminRole[]) {
  const session = await getPlatformAdminSession();
  if (session.status !== 'authorized') {
    return { error: 'Unauthorized: Platform Control Centre privileges required.' as const };
  }
  if (allowedRoles && !allowedRoles.includes(session.admin.role)) {
    return {
      error: `Forbidden: Requires ${allowedRoles.join(' or ')} role.` as const,
    };
  }
  return { admin: session.admin };
}

export async function revokePlatformInviteAction(inviteId: string, reason: string) {
  const auth = await requireAuthorizedAdmin(['super_admin', 'support']);
  if ('error' in auth) return { error: auth.error };

  const cleanReason = reason.trim();
  if (cleanReason.length < 3) {
    return { error: 'Please provide an operational reason for audit logging.' };
  }

  const db = createPrivilegedServerClient();
  const { error } = await db
    .from('invites')
    .update({ status: 'revoked' })
    .eq('id', inviteId);

  if (error) {
    return { error: error.message };
  }

  await recordPlatformAdminAuditLog({
    admin: auth.admin,
    action: 'invite_revoked',
    targetType: 'invite',
    targetId: inviteId,
    reason: cleanReason,
  });

  revalidatePath('/platform-admin');
  revalidatePath(`/platform-admin/invitations/${inviteId}`);
  return { success: true };
}

export async function revokeGuestSessionAdminAction(
  sessionId: string,
  userId: string,
  reason: string
) {
  const auth = await requireAuthorizedAdmin(['super_admin', 'support']);
  if ('error' in auth) return { error: auth.error };

  const cleanReason = reason.trim();
  if (cleanReason.length < 3) {
    return { error: 'Please provide an operational reason for audit logging.' };
  }

  const db = createPrivilegedServerClient();
  const { error } = await db
    .from('guest_sessions')
    .update({ revoked_at: new Date().toISOString() })
    .eq('id', sessionId)
    .eq('user_id', userId);

  if (error) {
    return { error: error.message };
  }

  await recordPlatformAdminAuditLog({
    admin: auth.admin,
    action: 'guest_session_revoked',
    targetType: 'guest_session',
    targetId: sessionId,
    reason: cleanReason,
    metadata: { user_id: userId },
  });

  revalidatePath('/platform-admin');
  return { success: true };
}

export async function revokeRecoveryCredentialAdminAction(
  credentialId: string,
  userId: string,
  reason: string
) {
  const auth = await requireAuthorizedAdmin(['super_admin', 'support']);
  if ('error' in auth) return { error: auth.error };

  const cleanReason = reason.trim();
  if (cleanReason.length < 3) {
    return { error: 'Please provide an operational reason for audit logging.' };
  }

  const db = createPrivilegedServerClient();
  const now = new Date().toISOString();
  const { error } = await db
    .from('guest_recovery_credentials')
    .update({ revoked_at: now, updated_at: now })
    .eq('id', credentialId)
    .eq('user_id', userId);

  if (error) {
    return { error: error.message };
  }

  await recordPlatformAdminAuditLog({
    admin: auth.admin,
    action: 'recovery_credential_revoked',
    targetType: 'guest_recovery_credential',
    targetId: credentialId,
    reason: cleanReason,
    metadata: { user_id: userId },
  });

  revalidatePath('/platform-admin');
  return { success: true };
}

export async function createSupportTicketAction(input: {
  subject: string;
  category: string;
  subcategory?: string;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  description?: string;
  userId?: string;
  groupId?: string;
  assignedAdminEmail?: string;
  attachments?: Array<{ name: string; url: string }>;
}) {
  const auth = await requireAuthorizedAdmin(['super_admin', 'support', 'finance_ops']);
  if ('error' in auth) return { error: auth.error };

  const subject = input.subject.trim();
  if (subject.length < 3) {
    return { error: 'Ticket subject must be at least 3 characters.' };
  }

  const db = createPrivilegedServerClient();
  const [{ count: ticketCount }, { config: platformCfg }] = await Promise.all([
    db.from('support_tickets').select('id', { count: 'exact', head: true }),
    getPlatformConfig(),
  ]);
  const seqNum = 1001 + (ticketCount || 0);
  const ticketNumber = `#${seqNum}-${Math.floor(10 + Math.random() * 89)}`;
  const configuredDefaultAssignee = platformCfg.support.defaultAssignmentEmail.trim();
  const assignedEmail =
    input.assignedAdminEmail?.trim() || configuredDefaultAssignee || auth.admin.email;
  const initialStatus =
    input.assignedAdminEmail?.trim() || configuredDefaultAssignee ? 'assigned' : 'new';

  const insertPayload: Record<string, unknown> = {
    ticket_number: ticketNumber,
    user_id: input.userId?.trim() || null,
    group_id: input.groupId?.trim() || null,
    category: input.category,
    subcategory: input.subcategory?.trim() || null,
    priority: input.priority,
    status: initialStatus,
    subject,
    description: input.description?.trim() || null,
    attachments: input.attachments || [],
    assigned_admin_email: assignedEmail,
  };

  let { data: createdTicket, error } = await db
    .from('support_tickets')
    .insert(insertPayload)
    .select('id, ticket_number')
    .maybeSingle();

  // Fallback if optional extended columns (subcategory/attachments) or status check aren't migrated yet
  if (error && !isTableMissingError(error)) {
    const legacyCategory = ['account_recovery', 'contribution_dispute', 'payout_issue', 'invite_problem', 'general'].includes(
      input.category
    )
      ? input.category
      : input.category === 'account'
      ? 'account_recovery'
      : input.category === 'groups'
      ? 'invite_problem'
      : input.category === 'contributions'
      ? 'contribution_dispute'
      : input.category === 'payouts'
      ? 'payout_issue'
      : 'general';

    const retry = await db
      .from('support_tickets')
      .insert({
        ticket_number: ticketNumber,
        user_id: input.userId?.trim() || null,
        group_id: input.groupId?.trim() || null,
        category: legacyCategory,
        priority: input.priority,
        status: 'open',
        subject,
        description: input.description?.trim() || null,
        assigned_admin_email: assignedEmail,
      })
      .select('id, ticket_number')
      .maybeSingle();
    createdTicket = retry.data;
    error = retry.error;
  }

  if (error) {
    if (isTableMissingError(error)) {
      return {
        error:
          'support_tickets table is not migrated yet. Run the Platform Control Centre SQL migration first.',
      };
    }
    return { error: error.message };
  }

  await recordPlatformAdminAuditLog({
    admin: auth.admin,
    action: 'support_ticket_created',
    targetType: 'support_ticket',
    targetId: createdTicket?.id || ticketNumber,
    metadata: {
      ticket_number: ticketNumber,
      category: input.category,
      subcategory: input.subcategory || null,
      priority: input.priority,
    },
  });

  revalidatePath('/platform-admin');
  return { success: true, ticketNumber, ticketId: createdTicket?.id };
}

export async function updateSupportTicketStatusAction(
  ticketId: string,
  status: string,
  resolutionSummary?: string,
  options?: {
    priority?: 'low' | 'medium' | 'high' | 'urgent';
    assignedAdminEmail?: string | null;
  }
) {
  const auth = await requireAuthorizedAdmin(['super_admin', 'support', 'finance_ops']);
  if ('error' in auth) return { error: auth.error };

  const db = createPrivilegedServerClient();
  const now = new Date().toISOString();
  const isFinal = status === 'resolved' || status === 'closed';
  const summaryText = resolutionSummary?.trim() || null;

  const updatePayload: Record<string, unknown> = {
    status,
    resolution_summary: summaryText,
    resolution_notes: summaryText,
    updated_at: now,
    resolved_at: isFinal ? now : null,
  };

  if (options?.priority) {
    updatePayload.priority = options.priority;
  }
  if (options?.assignedAdminEmail !== undefined) {
    updatePayload.assigned_admin_email = options.assignedAdminEmail?.trim() || null;
  }

  let { error } = await db
    .from('support_tickets')
    .update(updatePayload)
    .eq('id', ticketId);

  if (error && !isTableMissingError(error)) {
    const legacyStatus =
      status === 'new'
        ? 'open'
        : status === 'assigned' || status === 'investigating'
        ? 'in_progress'
        : status === 'awaiting_member'
        ? 'waiting_on_user'
        : status;

    const retry = await db
      .from('support_tickets')
      .update({
        status: legacyStatus,
        resolution_notes: summaryText,
        updated_at: now,
        resolved_at: isFinal ? now : null,
        ...(options?.priority ? { priority: options.priority } : {}),
        ...(options?.assignedAdminEmail !== undefined
          ? { assigned_admin_email: options.assignedAdminEmail?.trim() || null }
          : {}),
      })
      .eq('id', ticketId);
    error = retry.error;
  }

  if (error) {
    return { error: error.message };
  }

  await recordPlatformAdminAuditLog({
    admin: auth.admin,
    action: `support_ticket_${status}`,
    targetType: 'support_ticket',
    targetId: ticketId,
    reason: summaryText || undefined,
  });

  revalidatePath('/platform-admin');
  revalidatePath(`/platform-admin/support/${ticketId}`);
  return { success: true };
}

export async function addSupportTicketMessageAction(input: {
  ticketId: string;
  visibility: 'internal' | 'member_visible';
  message: string;
  attachmentUrl?: string;
  attachmentName?: string;
}) {
  const auth = await requireAuthorizedAdmin(['super_admin', 'support', 'finance_ops']);
  if ('error' in auth) return { error: auth.error };

  const cleanMessage = input.message.trim();
  if (cleanMessage.length < 2) {
    return { error: 'Message cannot be empty.' };
  }

  const attachments =
    input.attachmentUrl && input.attachmentUrl.trim()
      ? [
          {
            name: input.attachmentName?.trim() || input.attachmentUrl.trim(),
            url: input.attachmentUrl.trim(),
          },
        ]
      : [];

  const db = createPrivilegedServerClient();
  const now = new Date().toISOString();

  const { error } = await db.from('support_ticket_messages').insert({
    ticket_id: input.ticketId,
    author_type: 'admin',
    author_email: auth.admin.email,
    author_name: auth.admin.displayName,
    visibility: input.visibility,
    message: cleanMessage,
    attachment_urls: attachments,
  });

  if (error) {
    if (isTableMissingError(error)) {
      return {
        error:
          'support_ticket_messages table is not migrated yet. Run supabase/migrations/20261208_platform_control_centre.sql first.',
      };
    }
    return { error: error.message };
  }

  await db
    .from('support_tickets')
    .update({ updated_at: now })
    .eq('id', input.ticketId);

  await recordPlatformAdminAuditLog({
    admin: auth.admin,
    action:
      input.visibility === 'internal'
        ? 'support_internal_note_added'
        : 'support_member_response_added',
    targetType: 'support_ticket',
    targetId: input.ticketId,
    reason: input.visibility === 'internal' ? 'Internal note logged' : 'Member response sent',
  });

  revalidatePath('/platform-admin');
  revalidatePath(`/platform-admin/support/${input.ticketId}`);
  return { success: true };
}

export async function updatePlatformSettingAction(
  key: string,
  valueRaw: string,
  reason: string
) {
  const auth = await requireAuthorizedAdmin(['super_admin']);
  if ('error' in auth) return { error: auth.error };

  if (LOCKED_CONFIG_KEYS.has(key)) {
    return {
      error:
        'Security invariant: locked core financial, authentication, and audit rules cannot be altered via Platform Configuration.',
    };
  }

  let parsedValue: unknown;
  try {
    parsedValue = JSON.parse(valueRaw);
  } catch {
    return { error: 'Setting value must be valid JSON.' };
  }

  const db = createPrivilegedServerClient();
  const { error } = await db
    .from('platform_settings')
    .update({
      value: parsedValue,
      updated_by: auth.admin.email,
      updated_at: new Date().toISOString(),
    })
    .eq('key', key);

  if (error) {
    if (isTableMissingError(error)) {
      return { error: 'platform_settings table is not migrated yet.' };
    }
    return { error: error.message };
  }

  await recordPlatformAdminAuditLog({
    admin: auth.admin,
    action: 'platform_setting_updated',
    targetType: 'platform_setting',
    targetId: key,
    reason: reason.trim() || 'Updated via Control Centre',
  });

  revalidatePath('/platform-admin');
  return { success: true };
}

export async function grantPlatformAdminAction(input: {
  email: string;
  role: PlatformAdminRole;
  displayName?: string;
  requireMfa?: boolean;
  maxSessionHours?: number;
  reason?: string;
  confirmationPhrase?: string;
}) {
  const auth = await requireAuthorizedAdmin(['super_admin']);
  if ('error' in auth) return { error: auth.error };

  const email = input.email.trim().toLowerCase();
  if (!email || !email.includes('@')) {
    return { error: 'Enter a valid Supabase Auth email address.' };
  }
  if (!isValidPlatformAdminRole(input.role)) {
    return { error: 'Invalid administrator role selected.' };
  }

  const maxSessionHours = Math.max(
    1,
    Math.min(72, Math.round(Number(input.maxSessionHours || 12)))
  );
  const requireMfa = input.role === 'super_admin' ? true : Boolean(input.requireMfa);
  const cleanReason =
    input.reason?.trim() || `Assigned role ${input.role} via Admin Access Management`;

  const db = createPrivilegedServerClient();
  const nowIso = new Date().toISOString();

  if (input.role === 'super_admin') {
    const expectedPhrase = `GRANT SUPER ADMIN ${email.toUpperCase()}`;
    if ((input.confirmationPhrase || '').trim().toUpperCase() !== expectedPhrase) {
      return {
        error: `Strong approval required: type "${expectedPhrase}" to authorize creating another Super Admin.`,
      };
    }
    if (cleanReason.length < 10) {
      return {
        error: 'Super Admin creation requires an explicit justification (at least 10 characters).',
      };
    }
    if (auth.admin.mfaEnrolled && !auth.admin.mfaVerified) {
      return {
        error: 'MFA verification (AAL2) is required before granting Super Admin privileges.',
      };
    }

    const { data: activeSupers } = await db
      .from('platform_admins')
      .select('id, email, auth_user_id')
      .eq('role', 'super_admin')
      .eq('is_active', true);

    const otherActiveSupers = (activeSupers || []).filter(
      (s) =>
        s.email?.toLowerCase() !== auth.admin.email &&
        s.auth_user_id !== auth.admin.authUser.id &&
        s.email?.toLowerCase() !== email
    );

    // If another active Super Admin exists, require second Super Admin sign-off
    if (otherActiveSupers.length > 0) {
      const { data: existingRow } = await db
        .from('platform_settings')
        .select('value')
        .eq('key', PENDING_SUPER_ADMIN_REQUESTS_KEY)
        .maybeSingle();

      const currentQueue = Array.isArray(existingRow?.value)
        ? (existingRow.value as PendingSuperAdminRequest[])
        : [];
      const reqId = `sup-${Date.now().toString(36)}`;
      const nextQueue: PendingSuperAdminRequest[] = [
        ...currentQueue.filter((q) => q.targetEmail !== email),
        {
          id: reqId,
          targetEmail: email,
          displayName: input.displayName?.trim() || null,
          requireMfa: true,
          maxSessionHours,
          requestedByEmail: auth.admin.email,
          reason: cleanReason,
          createdAt: nowIso,
        },
      ];

      await db.from('platform_settings').upsert(
        {
          key: PENDING_SUPER_ADMIN_REQUESTS_KEY,
          value: nextQueue,
          description: 'Pending Super Admin elevation requests requiring second Super Admin approval.',
          updated_by: auth.admin.email,
          updated_at: nowIso,
        },
        { onConflict: 'key' }
      );

      await recordPlatformAdminAuditLog({
        admin: auth.admin,
        action: 'super_admin_elevation_requested',
        targetType: 'platform_admin',
        targetId: email,
        reason: cleanReason,
        metadata: { request_id: reqId, awaits_second_super_admin: true },
      });

      revalidatePath('/platform-admin');
      return {
        success: true,
        pendingSecondApproval: true,
        message: `Super Admin elevation queued for ${email}. A second active Super Admin must approve before access is activated.`,
      };
    }
  }

  let { error } = await db.from('platform_admins').upsert(
    {
      email,
      display_name: input.displayName?.trim() || null,
      role: input.role,
      is_active: true,
      granted_by: auth.admin.email,
      require_mfa: requireMfa,
      max_session_hours: maxSessionHours,
      updated_at: nowIso,
    },
    { onConflict: 'email' }
  );

  // Fallback if 20261209_admin_rbac_security.sql columns aren't applied yet
  if (error && !isTableMissingError(error)) {
    const retry = await db.from('platform_admins').upsert(
      {
        email,
        display_name: input.displayName?.trim() || null,
        role: input.role,
        is_active: true,
        granted_by: auth.admin.email,
        updated_at: nowIso,
      },
      { onConflict: 'email' }
    );
    error = retry.error;
  }

  if (error) {
    if (isTableMissingError(error)) {
      return {
        error:
          'platform_admins table is not migrated yet. Run the Platform Control Centre SQL migration first.',
      };
    }
    return { error: error.message };
  }

  await recordPlatformAdminAuditLog({
    admin: auth.admin,
    action:
      input.role === 'super_admin'
        ? 'super_admin_privilege_granted'
        : 'platform_admin_granted',
    targetType: 'platform_admin',
    targetId: email,
    reason: cleanReason,
    metadata: {
      role: input.role,
      require_mfa: requireMfa,
      max_session_hours: maxSessionHours,
    },
  });

  revalidatePath('/platform-admin');
  return { success: true };
}

export async function reviewPendingSuperAdminAction(input: {
  requestId: string;
  decision: 'approved' | 'rejected';
  reason: string;
}) {
  const auth = await requireAuthorizedAdmin(['super_admin']);
  if ('error' in auth) return { error: auth.error };

  const cleanReason = input.reason.trim();
  if (cleanReason.length < 5) {
    return { error: 'Approval or rejection reason (at least 5 characters) is required.' };
  }

  if (auth.admin.mfaEnrolled && !auth.admin.mfaVerified) {
    return { error: 'MFA verification (AAL2) required to approve Super Admin elevations.' };
  }

  const db = createPrivilegedServerClient();
  const { data: row } = await db
    .from('platform_settings')
    .select('value')
    .eq('key', PENDING_SUPER_ADMIN_REQUESTS_KEY)
    .maybeSingle();

  const queue = Array.isArray(row?.value)
    ? (row.value as PendingSuperAdminRequest[])
    : [];
  const targetReq = queue.find((r) => r.id === input.requestId);
  if (!targetReq) {
    return { error: 'Pending Super Admin request not found or already resolved.' };
  }

  if (targetReq.requestedByEmail.toLowerCase() === auth.admin.email) {
    return {
      error: 'Dual-control rule: a different Super Admin must approve this elevation request.',
    };
  }

  const nowIso = new Date().toISOString();
  if (input.decision === 'approved') {
    const { error: upsertErr } = await db.from('platform_admins').upsert(
      {
        email: targetReq.targetEmail,
        display_name: targetReq.displayName,
        role: 'super_admin',
        is_active: true,
        granted_by: `${targetReq.requestedByEmail} + ${auth.admin.email}`,
        require_mfa: true,
        max_session_hours: targetReq.maxSessionHours,
        updated_at: nowIso,
      },
      { onConflict: 'email' }
    );
    if (upsertErr) return { error: upsertErr.message };
  }

  const remaining = queue.filter((r) => r.id !== input.requestId);
  await db.from('platform_settings').upsert(
    {
      key: PENDING_SUPER_ADMIN_REQUESTS_KEY,
      value: remaining,
      description: 'Pending Super Admin elevation requests requiring second Super Admin approval.',
      updated_by: auth.admin.email,
      updated_at: nowIso,
    },
    { onConflict: 'key' }
  );

  await recordPlatformAdminAuditLog({
    admin: auth.admin,
    action: `super_admin_elevation_${input.decision}`,
    targetType: 'platform_admin',
    targetId: targetReq.targetEmail,
    reason: cleanReason,
    metadata: {
      request_id: input.requestId,
      requested_by: targetReq.requestedByEmail,
    },
  });

  revalidatePath('/platform-admin');
  return { success: true };
}

export async function togglePlatformAdminActiveAction(
  adminId: string,
  nextActive: boolean,
  reason?: string
) {
  const auth = await requireAuthorizedAdmin(['super_admin']);
  if ('error' in auth) return { error: auth.error };

  const db = createPrivilegedServerClient();
  const { data: targetRow } = await db
    .from('platform_admins')
    .select('id, email, auth_user_id')
    .eq('id', adminId)
    .maybeSingle();

  if (
    !nextActive &&
    targetRow &&
    (targetRow.email?.toLowerCase() === auth.admin.email ||
      targetRow.auth_user_id === auth.admin.authUser.id)
  ) {
    return { error: 'You cannot suspend your own active Super Admin account.' };
  }

  const { error } = await db
    .from('platform_admins')
    .update({ is_active: nextActive, updated_at: new Date().toISOString() })
    .eq('id', adminId);

  if (error) {
    return { error: error.message };
  }

  await recordPlatformAdminAuditLog({
    admin: auth.admin,
    action: nextActive ? 'platform_admin_reactivated' : 'platform_admin_suspended',
    targetType: 'platform_admin',
    targetId: adminId,
    reason: reason?.trim() || (nextActive ? 'Reactivated admin access' : 'Suspended admin access'),
  });

  revalidatePath('/platform-admin');
  return { success: true };
}

export async function updatePlatformAdminPolicyAction(input: {
  adminId: string;
  role: PlatformAdminRole;
  requireMfa: boolean;
  maxSessionHours: number;
  reason: string;
}) {
  const auth = await requireAuthorizedAdmin(['super_admin']);
  if ('error' in auth) return { error: auth.error };

  const cleanReason = input.reason.trim();
  if (cleanReason.length < 3) {
    return { error: 'Operational confirmation reason is required to modify admin privileges.' };
  }
  if (!isValidPlatformAdminRole(input.role)) {
    return { error: 'Invalid role selected.' };
  }

  const db = createPrivilegedServerClient();
  const { data: targetRow } = await db
    .from('platform_admins')
    .select('id, email, auth_user_id, role')
    .eq('id', input.adminId)
    .maybeSingle();

  if (!targetRow) {
    return { error: 'Administrator record not found.' };
  }

  if (targetRow.role !== 'super_admin' && input.role === 'super_admin') {
    return {
      error:
        'Elevating an administrator to Super Admin requires strong additional approval via the Grant / Elevation workflow (typed confirmation, MFA AAL2, and peer Super Admin sign-off where applicable).',
    };
  }

  if (
    (targetRow.email?.toLowerCase() === auth.admin.email ||
      targetRow.auth_user_id === auth.admin.authUser.id) &&
    input.role !== 'super_admin'
  ) {
    return { error: 'Self-demotion from Super Admin is blocked to prevent platform lockout.' };
  }

  const hours = Math.max(1, Math.min(72, Math.round(Number(input.maxSessionHours || 12))));
  const { error } = await db
    .from('platform_admins')
    .update({
      role: input.role,
      require_mfa: Boolean(input.requireMfa),
      max_session_hours: hours,
      updated_at: new Date().toISOString(),
    })
    .eq('id', input.adminId);

  if (error) {
    return { error: error.message };
  }

  await recordPlatformAdminAuditLog({
    admin: auth.admin,
    action: 'platform_admin_policy_updated',
    targetType: 'platform_admin',
    targetId: input.adminId,
    reason: cleanReason,
    metadata: {
      target_email: targetRow.email,
      previous_role: targetRow.role,
      new_role: input.role,
      require_mfa: Boolean(input.requireMfa),
      max_session_hours: hours,
    },
  });

  revalidatePath('/platform-admin');
  return { success: true };
}

export async function revokePlatformAdminSessionsAction(input: {
  adminId: string;
  reason: string;
}) {
  const auth = await requireAuthorizedAdmin(['super_admin']);
  if ('error' in auth) return { error: auth.error };

  const cleanReason = input.reason.trim();
  if (cleanReason.length < 3) {
    return { error: 'Audit reason is required before revoking administrator sessions.' };
  }

  const db = createPrivilegedServerClient();
  const { data: targetRow } = await db
    .from('platform_admins')
    .select('id, email, auth_user_id')
    .eq('id', input.adminId)
    .maybeSingle();

  if (!targetRow) {
    return { error: 'Administrator record not found.' };
  }

  const nowIso = new Date().toISOString();
  const { error } = await db
    .from('platform_admins')
    .update({
      session_revoked_after: nowIso,
      updated_at: nowIso,
    })
    .eq('id', input.adminId);

  if (error) {
    return { error: error.message };
  }

  // Also attempt Supabase Auth global sign-out for the admin user
  if (targetRow.auth_user_id) {
    try {
      await db.auth.admin.signOut(targetRow.auth_user_id, 'global');
    } catch {
      // session_revoked_after still invalidates active sessions on next server check
    }
  }

  await recordPlatformAdminAuditLog({
    admin: auth.admin,
    action: 'platform_admin_sessions_revoked',
    targetType: 'platform_admin',
    targetId: input.adminId,
    reason: cleanReason,
    metadata: {
      target_email: targetRow.email,
      revoked_after: nowIso,
    },
  });

  revalidatePath('/platform-admin');
  return { success: true };
}

export async function revokeAllGuestSessionsAdminAction(userId: string, reason: string) {
  const auth = await requireAuthorizedAdmin(['super_admin', 'support']);
  if ('error' in auth) return { error: auth.error };

  const cleanReason = reason.trim();
  if (cleanReason.length < 3) {
    return { error: 'Please provide an operational reason for audit logging.' };
  }

  const db = createPrivilegedServerClient();
  const now = new Date().toISOString();
  const { error } = await db
    .from('guest_sessions')
    .update({ revoked_at: now })
    .eq('user_id', userId)
    .is('revoked_at', null);

  if (error) {
    return { error: error.message };
  }

  await db.from('security_audit_logs').insert({
    user_id: userId,
    event_type: 'admin_revoked_all_sessions',
    metadata: { admin_email: auth.admin.email, reason: cleanReason },
  });

  await recordPlatformAdminAuditLog({
    admin: auth.admin,
    action: 'all_guest_sessions_revoked',
    targetType: 'user',
    targetId: userId,
    reason: cleanReason,
  });

  revalidatePath('/platform-admin');
  revalidatePath(`/platform-admin/users/${userId}`);
  return { success: true };
}

export async function initiateRecoveryAssistanceAdminAction(input: {
  userId: string;
  mode: 'send_instructions' | 'resolve_access_issue' | 'escalate_ownership';
  reason: string;
}) {
  const auth = await requireAuthorizedAdmin(['super_admin', 'support']);
  if ('error' in auth) return { error: auth.error };

  const cleanReason = input.reason.trim();
  if (cleanReason.length < 3) {
    return { error: 'Please provide operational notes for this recovery assistance action.' };
  }

  const db = createPrivilegedServerClient();
  const now = new Date().toISOString();

  if (input.mode === 'resolve_access_issue') {
    await db
      .from('member_verification_codes')
      .update({ status: 'superseded' })
      .eq('user_id', input.userId)
      .in('status', ['locked', 'pending_admin_dispatch']);

    await db
      .from('guest_recovery_credentials')
      .update({ failed_attempts: 0, updated_at: now })
      .eq('user_id', input.userId)
      .is('revoked_at', null);
  }

  const ticketNumber = `TKT-${Date.now().toString(36).toUpperCase()}`;
  const subjectByMode = {
    send_instructions: 'Guided guest account recovery instructions issued',
    resolve_access_issue: 'Controlled account access & recovery resolution initiated',
    escalate_ownership: 'Escalated account ownership verification required',
  };
  const priorityByMode = {
    send_instructions: 'medium',
    resolve_access_issue: 'high',
    escalate_ownership: 'urgent',
  } as const;

  const { error: ticketErr } = await db.from('support_tickets').insert({
    ticket_number: ticketNumber,
    user_id: input.userId,
    category: 'account_recovery',
    priority: priorityByMode[input.mode],
    status: input.mode === 'send_instructions' ? 'waiting_on_user' : 'in_progress',
    subject: subjectByMode[input.mode],
    description: cleanReason,
    assigned_admin_email: auth.admin.email,
  });

  await db.from('security_audit_logs').insert({
    user_id: input.userId,
    event_type: `admin_recovery_${input.mode}`,
    metadata: { admin_email: auth.admin.email, reason: cleanReason },
  });

  await recordPlatformAdminAuditLog({
    admin: auth.admin,
    action: `recovery_${input.mode}`,
    targetType: 'user',
    targetId: input.userId,
    reason: cleanReason,
  });

  revalidatePath('/platform-admin');
  revalidatePath(`/platform-admin/users/${input.userId}`);

  if (ticketErr && isTableMissingError(ticketErr)) {
    return {
      success: true,
      note: 'Recovery action recorded in security logs (support_tickets table pending migration).',
    };
  }

  return {
    success: true,
    ticketNumber: !ticketErr ? ticketNumber : undefined,
    note:
      input.mode === 'send_instructions'
        ? 'Member should use their saved /recover/<key> link or go to /login?mode=recover (admins never view existing secrets).'
        : undefined,
  };
}

export async function resendGroupInviteAdminAction(input: {
  userId: string;
  groupId: string;
  reason: string;
}) {
  const auth = await requireAuthorizedAdmin(['super_admin', 'support']);
  if ('error' in auth) return { error: auth.error };

  const cleanReason = input.reason.trim();
  if (cleanReason.length < 3) {
    return { error: 'Please provide an operational reason.' };
  }

  const db = createPrivilegedServerClient();
  const [{ data: group }, { data: targetUser }, { data: existingActive }] = await Promise.all([
    db.from('groups').select('id, name, owner_id').eq('id', input.groupId).maybeSingle(),
    db.from('users').select('id, display_name, phone_number').eq('id', input.userId).maybeSingle(),
    db
      .from('invites')
      .select('id, token, invite_type')
      .eq('group_id', input.groupId)
      .eq('status', 'active')
      .or(`target_user_id.eq.${input.userId},invite_type.eq.group`)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  if (!group || !targetUser) {
    return { error: 'Group or target member not found.' };
  }

  let token = existingActive?.token;
  if (!token) {
    token = Math.random().toString(36).substring(2, 10);
    const { error: insertErr } = await db.from('invites').insert({
      token,
      group_id: group.id,
      invited_by: group.owner_id,
      group_name: group.name,
      inviter_name: 'SabiSpend Support',
      invite_type: 'direct',
      target_user_id: targetUser.id,
      invited_phone_number: targetUser.phone_number,
      role: 'member',
      max_uses: 1,
      status: 'active',
    });

    if (insertErr) {
      return { error: insertErr.message };
    }
  }

  await recordPlatformAdminAuditLog({
    admin: auth.admin,
    action: 'invite_resent_by_admin',
    targetType: 'user',
    targetId: input.userId,
    reason: cleanReason,
    metadata: { group_id: group.id, token },
  });

  revalidatePath('/platform-admin');
  revalidatePath(`/platform-admin/users/${input.userId}`);
  return { success: true, invitePath: `/i/${token}` };
}

export async function investigateDuplicateAccountAction(input: {
  userId: string;
  flagDuplicate: boolean;
  notes: string;
}) {
  const auth = await requireAuthorizedAdmin(['super_admin', 'support']);
  if ('error' in auth) return { error: auth.error };

  const cleanNotes = input.notes.trim();
  if (cleanNotes.length < 3) {
    return { error: 'Please include investigation notes.' };
  }

  const db = createPrivilegedServerClient();
  const now = new Date().toISOString();

  const { error: modErr } = await db.from('user_moderation_states').upsert(
    {
      user_id: input.userId,
      duplicate_flagged: input.flagDuplicate,
      status_reason: cleanNotes,
      updated_by: auth.admin.email,
      updated_at: now,
    },
    { onConflict: 'user_id' }
  );

  if (modErr && !isTableMissingError(modErr)) {
    return { error: modErr.message };
  }

  await recordPlatformAdminAuditLog({
    admin: auth.admin,
    action: input.flagDuplicate ? 'duplicate_account_flagged' : 'duplicate_flag_cleared',
    targetType: 'user',
    targetId: input.userId,
    reason: cleanNotes,
  });

  revalidatePath('/platform-admin');
  revalidatePath(`/platform-admin/users/${input.userId}`);
  return { success: true };
}

export async function updateMemberModerationProfileAction(input: {
  userId: string;
  displayName?: string;
  accountStatus: 'active' | 'restricted' | 'suspended';
  reason: string;
}) {
  const auth = await requireAuthorizedAdmin(['super_admin', 'support']);
  if ('error' in auth) return { error: auth.error };

  const cleanReason = input.reason.trim();
  if (cleanReason.length < 3) {
    return { error: 'An operational reason is required for profile or status updates.' };
  }

  const db = createPrivilegedServerClient();
  const now = new Date().toISOString();

  if (input.displayName && input.displayName.trim().length >= 2) {
    const { error: userErr } = await db
      .from('users')
      .update({ display_name: input.displayName.trim() })
      .eq('id', input.userId);
    if (userErr) return { error: userErr.message };
  }

  const { error: modErr } = await db.from('user_moderation_states').upsert(
    {
      user_id: input.userId,
      account_status: input.accountStatus,
      status_reason: cleanReason,
      updated_by: auth.admin.email,
      updated_at: now,
    },
    { onConflict: 'user_id' }
  );

  if (modErr && !isTableMissingError(modErr)) {
    return { error: modErr.message };
  }

  await recordPlatformAdminAuditLog({
    admin: auth.admin,
    action: 'member_profile_or_status_updated',
    targetType: 'user',
    targetId: input.userId,
    reason: cleanReason,
    metadata: {
      account_status: input.accountStatus,
      display_name_updated: Boolean(input.displayName?.trim()),
    },
  });

  revalidatePath('/platform-admin');
  revalidatePath(`/platform-admin/users/${input.userId}`);
  return {
    success: true,
    note:
      modErr && isTableMissingError(modErr)
        ? 'Name correction saved; run Control Centre SQL migration to persist account_status states.'
        : undefined,
  };
}

export async function manageGroupGovernanceAction(input: {
  groupId: string;
  mode: 'suspend' | 'archive' | 'restore' | 'restrict' | 'flag_suspicious' | 'clear_suspicious';
  restrictedOperations?: string[];
  reason: string;
}) {
  const auth = await requireAuthorizedAdmin([
    'super_admin',
    'platform_admin',
    'support',
    'finance_ops',
  ]);
  if ('error' in auth) return { error: auth.error };

  const cleanReason = input.reason.trim();
  if (cleanReason.length < 3) {
    return { error: 'Please provide an operational audit reason.' };
  }

  const db = createPrivilegedServerClient();
  const now = new Date().toISOString();

  const { data: existingMod, error: existingErr } = await db
    .from('group_moderation_states')
    .select('group_status, suspicious_activity_flagged, restricted_operations')
    .eq('group_id', input.groupId)
    .maybeSingle();

  if (existingErr && isTableMissingError(existingErr)) {
    return {
      error:
        'group_moderation_states table is not migrated yet. Run supabase/migrations/20261208_platform_control_centre.sql first.',
    };
  }

  let nextStatus = existingMod?.group_status || 'active';
  let nextSuspicious = Boolean(existingMod?.suspicious_activity_flagged);
  let nextRestricted = Array.isArray(existingMod?.restricted_operations)
    ? (existingMod.restricted_operations as string[])
    : [];

  if (input.mode === 'suspend') nextStatus = 'suspended';
  if (input.mode === 'archive') nextStatus = 'archived';
  if (input.mode === 'restore') {
    nextStatus = 'active';
    nextRestricted = [];
  }
  if (input.mode === 'restrict') {
    nextStatus = 'restricted';
    nextRestricted = input.restrictedOperations || [];
  }
  if (input.mode === 'flag_suspicious') nextSuspicious = true;
  if (input.mode === 'clear_suspicious') nextSuspicious = false;

  const { error } = await db.from('group_moderation_states').upsert(
    {
      group_id: input.groupId,
      group_status: nextStatus,
      suspicious_activity_flagged: nextSuspicious,
      restricted_operations: nextRestricted,
      status_reason: cleanReason,
      updated_by: auth.admin.email,
      updated_at: now,
    },
    { onConflict: 'group_id' }
  );

  if (error) {
    return { error: error.message };
  }

  await recordPlatformAdminAuditLog({
    admin: auth.admin,
    action: `group_${input.mode}`,
    targetType: 'group',
    targetId: input.groupId,
    reason: cleanReason,
    metadata: {
      group_id: input.groupId,
      group_status: nextStatus,
      suspicious_activity_flagged: nextSuspicious,
      restricted_operations: nextRestricted,
    },
  });

  revalidatePath('/platform-admin');
  revalidatePath(`/platform-admin/groups/${input.groupId}`);
  return { success: true };
}

export async function investigateOrEscalateGroupAction(input: {
  groupId: string;
  mode: 'investigate_complaint' | 'escalate_dispute';
  subject: string;
  reason: string;
}) {
  const auth = await requireAuthorizedAdmin(['super_admin', 'support', 'finance_ops']);
  if ('error' in auth) return { error: auth.error };

  const cleanSubject = input.subject.trim();
  const cleanReason = input.reason.trim();
  if (cleanSubject.length < 3 || cleanReason.length < 3) {
    return { error: 'Please provide both a subject and detailed investigation notes.' };
  }

  const db = createPrivilegedServerClient();
  const ticketNumber = `TKT-${Date.now().toString(36).toUpperCase()}`;

  const { error: ticketErr } = await db.from('support_tickets').insert({
    ticket_number: ticketNumber,
    group_id: input.groupId,
    category: input.mode === 'escalate_dispute' ? 'contribution_dispute' : 'general',
    priority: input.mode === 'escalate_dispute' ? 'urgent' : 'high',
    status: 'open',
    subject: cleanSubject,
    description: cleanReason,
    assigned_admin_email: auth.admin.email,
  });

  if (ticketErr && isTableMissingError(ticketErr)) {
    return {
      error:
        'support_tickets table is not migrated yet. Run supabase/migrations/20261208_platform_control_centre.sql first.',
    };
  }

  if (ticketErr) {
    return { error: ticketErr.message };
  }

  await recordPlatformAdminAuditLog({
    admin: auth.admin,
    action: `group_${input.mode}`,
    targetType: 'group',
    targetId: input.groupId,
    reason: cleanReason,
    metadata: { group_id: input.groupId, ticket_number: ticketNumber },
  });

  revalidatePath('/platform-admin');
  revalidatePath(`/platform-admin/groups/${input.groupId}`);
  return { success: true, ticketNumber };
}

export async function createFinancialInvestigationAction(input: {
  source: 'rotational' | 'savings';
  contributionId: string;
  userId: string;
  groupId: string;
  subject: string;
  notes: string;
  markResolved?: boolean;
}) {
  const auth = await requireAuthorizedAdmin(['super_admin', 'finance_ops']);
  if ('error' in auth) return { error: auth.error };

  const cleanSubject = input.subject.trim();
  const cleanNotes = input.notes.trim();
  if (cleanSubject.length < 3 || cleanNotes.length < 3) {
    return { error: 'Subject and investigation notes are required.' };
  }

  const db = createPrivilegedServerClient();
  const now = new Date().toISOString();
  const ticketNumber = `FIN-${Date.now().toString(36).toUpperCase()}`;

  const { error: ticketErr } = await db.from('support_tickets').insert({
    ticket_number: ticketNumber,
    user_id: input.userId,
    group_id: input.groupId,
    category: 'contribution_dispute',
    priority: 'high',
    status: input.markResolved ? 'resolved' : 'in_progress',
    subject: cleanSubject,
    description: `[${input.source}:${input.contributionId}] ${cleanNotes}`,
    resolution_notes: input.markResolved ? cleanNotes : null,
    assigned_admin_email: auth.admin.email,
    resolved_at: input.markResolved ? now : null,
  });

  if (ticketErr && isTableMissingError(ticketErr)) {
    return {
      error:
        'support_tickets table is not migrated yet. Run supabase/migrations/20261208_platform_control_centre.sql first.',
    };
  }

  if (ticketErr) {
    return { error: ticketErr.message };
  }

  await recordPlatformAdminAuditLog({
    admin: auth.admin,
    action: input.markResolved
      ? 'financial_investigation_resolved'
      : 'financial_investigation_opened',
    targetType: `${input.source}_contribution`,
    targetId: input.contributionId,
    reason: cleanNotes,
    metadata: {
      user_id: input.userId,
      group_id: input.groupId,
      ticket_number: ticketNumber,
    },
  });

  revalidatePath('/platform-admin');
  revalidatePath(`/platform-admin/contributions/${input.source}/${input.contributionId}`);
  return { success: true, ticketNumber };
}

export async function requestFinancialAdjustmentAction(input: {
  source: 'rotational' | 'savings';
  targetId: string;
  userId: string;
  groupId: string;
  adjustmentType: 'correction' | 'reversal' | 'dispute_hold' | 'reconciliation_note';
  amountDelta: number;
  reason: string;
}) {
  const auth = await requireAuthorizedAdmin(['super_admin', 'finance_ops']);
  if ('error' in auth) return { error: auth.error };

  const cleanReason = input.reason.trim();
  if (cleanReason.length < 5) {
    return { error: 'Provide a clear audit reason (at least 5 characters) for this adjustment record.' };
  }

  const targetType =
    input.source === 'rotational' ? 'rotational_contribution' : 'savings_contribution';
  const db = createPrivilegedServerClient();

  const { error } = await db.from('financial_adjustments').insert({
    target_type: targetType,
    target_id: input.targetId,
    group_id: input.groupId,
    user_id: input.userId,
    adjustment_type: input.adjustmentType,
    amount_delta: Number(input.amountDelta || 0),
    reason: cleanReason,
    status: 'pending_approval',
    requested_by_email: auth.admin.email,
    requested_by_role: auth.admin.role,
  });

  if (error) {
    if (isTableMissingError(error)) {
      return {
        error:
          'financial_adjustments table is not migrated yet. Run supabase/migrations/20261208_platform_control_centre.sql first.',
      };
    }
    return { error: error.message };
  }

  await recordPlatformAdminAuditLog({
    admin: auth.admin,
    action: 'financial_adjustment_requested',
    targetType,
    targetId: input.targetId,
    reason: cleanReason,
    metadata: {
      adjustment_type: input.adjustmentType,
      amount_delta: Number(input.amountDelta || 0),
      user_id: input.userId,
      group_id: input.groupId,
    },
  });

  revalidatePath('/platform-admin');
  revalidatePath(`/platform-admin/contributions/${input.source}/${input.targetId}`);
  return { success: true };
}

export async function reviewFinancialAdjustmentAction(input: {
  adjustmentId: string;
  decision: 'approved' | 'rejected';
  notes: string;
  source?: 'rotational' | 'savings';
  targetId?: string;
}) {
  const auth = await requireAuthorizedAdmin(['super_admin', 'finance_ops']);
  if ('error' in auth) return { error: auth.error };

  const cleanNotes = input.notes.trim();
  if (cleanNotes.length < 3) {
    return { error: 'Approval or rejection notes are required.' };
  }

  const db = createPrivilegedServerClient();
  const { data: adjRow } = await db
    .from('financial_adjustments')
    .select('id, requested_by_email')
    .eq('id', input.adjustmentId)
    .maybeSingle();

  if (
    adjRow &&
    input.decision === 'approved' &&
    adjRow.requested_by_email?.toLowerCase() === auth.admin.email
  ) {
    const { data: otherApprovers } = await db
      .from('platform_admins')
      .select('id, email')
      .in('role', ['super_admin', 'finance_ops'])
      .eq('is_active', true);

    const hasSecondApprover = (otherApprovers || []).some(
      (a) => a.email?.toLowerCase() !== auth.admin.email
    );
    if (hasSecondApprover) {
      return {
        error:
          'Dual-control policy: a second Finance Ops or Super Admin must approve adjustments you requested.',
      };
    }
  }

  const { error } = await db
    .from('financial_adjustments')
    .update({
      status: input.decision,
      approved_by_email: auth.admin.email,
      approved_at: new Date().toISOString(),
      approval_notes: cleanNotes,
    })
    .eq('id', input.adjustmentId)
    .eq('status', 'pending_approval');

  if (error) {
    return { error: error.message };
  }

  await recordPlatformAdminAuditLog({
    admin: auth.admin,
    action: `financial_adjustment_${input.decision}`,
    targetType: 'financial_adjustment',
    targetId: input.adjustmentId,
    reason: cleanNotes,
  });

  revalidatePath('/platform-admin');
  if (input.source && input.targetId) {
    revalidatePath(`/platform-admin/contributions/${input.source}/${input.targetId}`);
  }
  return { success: true };
}

export async function resetRecoveryLockoutAdminAction(
  credentialId: string,
  userId: string,
  reason: string
) {
  const auth = await requireAuthorizedAdmin(['super_admin', 'support']);
  if ('error' in auth) return { error: auth.error };

  const cleanReason = reason.trim();
  if (cleanReason.length < 3) {
    return { error: 'Please provide an operational audit reason.' };
  }

  const db = createPrivilegedServerClient();
  const { error } = await db
    .from('guest_recovery_credentials')
    .update({ failed_attempts: 0, updated_at: new Date().toISOString() })
    .eq('id', credentialId)
    .eq('user_id', userId);

  if (error) {
    return { error: error.message };
  }

  await db.from('security_audit_logs').insert({
    user_id: userId,
    event_type: 'admin_cleared_recovery_lockout',
    metadata: { admin_email: auth.admin.email, credential_id: credentialId, reason: cleanReason },
  });

  await recordPlatformAdminAuditLog({
    admin: auth.admin,
    action: 'recovery_lockout_cleared',
    targetType: 'guest_recovery_credential',
    targetId: credentialId,
    reason: cleanReason,
    metadata: { user_id: userId },
  });

  revalidatePath('/platform-admin');
  revalidatePath(`/platform-admin/users/${userId}`);
  return { success: true };
}

export async function manageVerificationCodeAdminAction(input: {
  codeId: string;
  userId: string;
  nextStatus: 'sent' | 'superseded';
  reason: string;
}) {
  const auth = await requireAuthorizedAdmin(['super_admin', 'support']);
  if ('error' in auth) return { error: auth.error };

  const cleanReason = input.reason.trim();
  if (cleanReason.length < 3) {
    return { error: 'Please provide an operational audit reason.' };
  }

  const db = createPrivilegedServerClient();
  const { error } = await db
    .from('member_verification_codes')
    .update({ status: input.nextStatus })
    .eq('id', input.codeId)
    .eq('user_id', input.userId);

  if (error) {
    return { error: error.message };
  }

  await recordPlatformAdminAuditLog({
    admin: auth.admin,
    action: `verification_code_marked_${input.nextStatus}`,
    targetType: 'member_verification_code',
    targetId: input.codeId,
    reason: cleanReason,
    metadata: { user_id: input.userId },
  });

  revalidatePath('/platform-admin');
  return { success: true };
}

export async function cleanupExpiredInvitesAdminAction(reason: string) {
  const auth = await requireAuthorizedAdmin(['super_admin', 'support']);
  if ('error' in auth) return { error: auth.error };

  const cleanReason = reason.trim();
  if (cleanReason.length < 3) {
    return { error: 'Please provide an operational audit reason.' };
  }

  const db = createPrivilegedServerClient();
  const nowIso = new Date().toISOString();
  const { data: updatedRows, error } = await db
    .from('invites')
    .update({ status: 'expired' })
    .eq('status', 'active')
    .lt('expires_at', nowIso)
    .select('id');

  if (error) {
    return { error: error.message };
  }

  const count = (updatedRows || []).length;
  await recordPlatformAdminAuditLog({
    admin: auth.admin,
    action: 'stale_invites_marked_expired',
    targetType: 'invites',
    targetId: `${count}_rows`,
    reason: cleanReason,
    metadata: { updated_count: count },
  });

  revalidatePath('/platform-admin');
  return { success: true, count };
}

export async function escalateDefaultDisputeAction(input: {
  defaultId: string;
  groupId: string;
  userId: string;
  memberName: string;
  groupName: string;
  amountOwed: number;
  reason: string;
}) {
  const auth = await requireAuthorizedAdmin(['super_admin', 'support', 'finance_ops']);
  if ('error' in auth) return { error: auth.error };

  const cleanReason = input.reason.trim();
  if (cleanReason.length < 3) {
    return { error: 'Escalation notes are required.' };
  }

  const db = createPrivilegedServerClient();
  const ticketNumber = `DSP-${Date.now().toString(36).toUpperCase()}`;

  const { error: ticketErr } = await db.from('support_tickets').insert({
    ticket_number: ticketNumber,
    user_id: input.userId,
    group_id: input.groupId,
    category: 'contribution_dispute',
    priority: 'urgent',
    status: 'open',
    subject: `Escalated default dispute: ${input.memberName} in ${input.groupName} (₦${input.amountOwed.toLocaleString()})`,
    description: `[default:${input.defaultId}] ${cleanReason}`,
    assigned_admin_email: auth.admin.email,
  });

  if (ticketErr && isTableMissingError(ticketErr)) {
    return {
      error:
        'support_tickets table is not migrated yet. Run supabase/migrations/20261208_platform_control_centre.sql first.',
    };
  }
  if (ticketErr) {
    return { error: ticketErr.message };
  }

  await recordPlatformAdminAuditLog({
    admin: auth.admin,
    action: 'default_dispute_escalated',
    targetType: 'rotational_default',
    targetId: input.defaultId,
    reason: cleanReason,
    metadata: { user_id: input.userId, group_id: input.groupId, ticket_number: ticketNumber },
  });

  revalidatePath('/platform-admin');
  return { success: true, ticketNumber };
}

export async function createIdentityReconciliationAction(input: {
  primaryUserId: string;
  secondaryUserIds: string[];
  caseType:
    | 'recovery_assistance'
    | 'duplicate_investigation'
    | 'controlled_linking'
    | 'ownership_escalation';
  checklist: {
    ownershipConfirmed: boolean;
    obligationsReviewed: boolean;
    payoutsChecked: boolean;
    notes?: string;
  };
  reason: string;
}) {
  const auth = await requireAuthorizedAdmin(['super_admin', 'support', 'finance_ops']);
  if ('error' in auth) return { error: auth.error };

  const cleanReason = input.reason.trim();
  if (cleanReason.length < 5) {
    return { error: 'Please provide detailed reconciliation justification (min 5 chars).' };
  }

  if (
    input.caseType === 'controlled_linking' &&
    (!input.checklist.ownershipConfirmed ||
      !input.checklist.obligationsReviewed ||
      !input.checklist.payoutsChecked)
  ) {
    return {
      error:
        'All three reconciliation checks (ownership, obligations, and payouts) must be verified before requesting controlled account linking.',
    };
  }

  const db = createPrivilegedServerClient();
  const { count } = await db
    .from('identity_reconciliation_cases')
    .select('id', { count: 'exact', head: true });
  const caseNumber = `REC-${1001 + (count || 0)}-${Math.floor(10 + Math.random() * 89)}`;

  const status =
    input.caseType === 'controlled_linking'
      ? 'pending_approval'
      : input.checklist.ownershipConfirmed
      ? 'ownership_verified'
      : 'investigating';

  const { error } = await db.from('identity_reconciliation_cases').insert({
    case_number: caseNumber,
    primary_user_id: input.primaryUserId,
    secondary_user_ids: input.secondaryUserIds,
    case_type: input.caseType,
    status,
    reconciliation_checklist: input.checklist,
    reason: cleanReason,
    requested_by_email: auth.admin.email,
  });

  if (error) {
    if (isTableMissingError(error)) {
      return {
        error:
          'identity_reconciliation_cases table is not migrated yet. Run supabase/migrations/20261208_platform_control_centre.sql first.',
      };
    }
    return { error: error.message };
  }

  await db.from('security_audit_logs').insert({
    user_id: input.primaryUserId,
    event_type: `admin_${input.caseType}_opened`,
    metadata: {
      case_number: caseNumber,
      secondary_user_ids: input.secondaryUserIds,
      admin_email: auth.admin.email,
    },
  });

  await recordPlatformAdminAuditLog({
    admin: auth.admin,
    action: `identity_case_${input.caseType}`,
    targetType: 'user',
    targetId: input.primaryUserId,
    reason: cleanReason,
    metadata: {
      case_number: caseNumber,
      secondary_user_ids: input.secondaryUserIds,
      status,
    },
  });

  revalidatePath('/platform-admin');
  revalidatePath(`/platform-admin/recovery/${input.primaryUserId}`);
  return { success: true, caseNumber };
}

export async function reviewIdentityReconciliationAction(input: {
  caseId: string;
  decision: 'approved' | 'rejected' | 'resolved';
  approvalNotes: string;
  primaryUserId?: string;
}) {
  const auth = await requireAuthorizedAdmin(['super_admin']);
  if ('error' in auth) return { error: auth.error };

  const cleanNotes = input.approvalNotes.trim();
  if (cleanNotes.length < 3) {
    return { error: 'Approval/resolution notes are required for audit trail.' };
  }

  const db = createPrivilegedServerClient();
  const now = new Date().toISOString();

  const { error } = await db
    .from('identity_reconciliation_cases')
    .update({
      status: input.decision,
      approved_by_email: auth.admin.email,
      approved_at: now,
      approval_notes: cleanNotes,
      updated_at: now,
    })
    .eq('id', input.caseId);

  if (error) {
    return { error: error.message };
  }

  await recordPlatformAdminAuditLog({
    admin: auth.admin,
    action: `identity_reconciliation_${input.decision}`,
    targetType: 'identity_reconciliation_case',
    targetId: input.caseId,
    reason: cleanNotes,
  });

  revalidatePath('/platform-admin');
  if (input.primaryUserId) {
    revalidatePath(`/platform-admin/recovery/${input.primaryUserId}`);
  }
  return { success: true };
}

export async function recordPlatformDisputeAction(input: {
  userId: string;
  groupId: string;
  disputeType: 'default_dispute' | 'missing_payment' | 'payout_dispute' | 'admin_conduct' | 'other';
  amountOutstanding: number;
  memberExplanation: string;
}) {
  const auth = await requireAuthorizedAdmin(['super_admin', 'support', 'finance_ops']);
  if ('error' in auth) return { error: auth.error };

  const cleanNotes = input.memberExplanation.trim();
  if (cleanNotes.length < 5) {
    return { error: 'Please record a clear explanation or dispute summary.' };
  }

  const db = createPrivilegedServerClient();
  const { count } = await db.from('dispute_cases').select('id', { count: 'exact', head: true });
  const caseNumber = `DSP-${1001 + (count || 0)}-${Math.floor(10 + Math.random() * 89)}`;

  const { data: created, error } = await db
    .from('dispute_cases')
    .insert({
      case_number: caseNumber,
      group_id: input.groupId,
      user_id: input.userId,
      dispute_type: input.disputeType,
      amount_outstanding: Math.max(0, Number(input.amountOutstanding || 0)),
      status: 'under_review',
      member_explanation: cleanNotes,
      created_by_email: auth.admin.email,
    })
    .select('id')
    .maybeSingle();

  if (error) {
    if (isTableMissingError(error)) {
      return {
        error:
          'dispute_cases table is not migrated yet. Run supabase/migrations/20261208_platform_control_centre.sql first.',
      };
    }
    return { error: error.message };
  }

  if (created?.id) {
    await db.from('dispute_timeline_entries').insert({
      dispute_case_id: created.id,
      entry_type: 'member_explanation',
      actor_email: auth.admin.email,
      actor_role: auth.admin.role,
      notes: cleanNotes,
    });
  }

  await recordPlatformAdminAuditLog({
    admin: auth.admin,
    action: 'dispute_recorded',
    targetType: 'dispute_case',
    targetId: created?.id || caseNumber,
    reason: cleanNotes,
    metadata: { user_id: input.userId, group_id: input.groupId },
  });

  revalidatePath('/platform-admin');
  return { success: true, caseNumber, caseId: created?.id };
}

export async function performDisputeWorkflowAction(input: {
  kind: 'default' | 'case';
  targetId: string;
  defaultId: string | null;
  disputeCaseId: string | null;
  userId: string;
  groupId: string;
  actionType:
    | 'open_investigation'
    | 'request_info'
    | 'member_explanation'
    | 'escalate'
    | 'documented_resolution_partial'
    | 'documented_resolution_full'
    | 'restrict_operations';
  notes: string;
  restrictedOperations?: string[];
  restrictMemberAccount?: boolean;
}) {
  const auth = await requireAuthorizedAdmin(['super_admin', 'support', 'finance_ops']);
  if ('error' in auth) return { error: auth.error };

  const cleanNotes = input.notes.trim();
  if (cleanNotes.length < 3) {
    return { error: 'Operational notes / audit justification are required.' };
  }

  const db = createPrivilegedServerClient();
  const now = new Date().toISOString();
  let activeCaseId = input.disputeCaseId;

  const statusMap: Record<typeof input.actionType, string> = {
    open_investigation: 'under_review',
    request_info: 'awaiting_info',
    member_explanation: 'under_review',
    escalate: 'escalated',
    documented_resolution_partial: 'partially_resolved',
    documented_resolution_full: 'resolved',
    restrict_operations: 'under_review',
  };

  // Ensure a dispute_cases record exists when operating on a rotational_defaults row
  if (!activeCaseId && input.defaultId) {
    const { data: defRow } = await db
      .from('rotational_defaults')
      .select('cycle_id, round_id, contribution_id, amount_owed')
      .eq('id', input.defaultId)
      .maybeSingle();

    const { count } = await db
      .from('dispute_cases')
      .select('id', { count: 'exact', head: true });
    const caseNumber = `DSP-${1001 + (count || 0)}-${Math.floor(10 + Math.random() * 89)}`;

    const { data: createdCase, error: createCaseErr } = await db
      .from('dispute_cases')
      .insert({
        case_number: caseNumber,
        default_id: input.defaultId,
        group_id: input.groupId,
        user_id: input.userId,
        cycle_id: defRow?.cycle_id ?? null,
        round_id: defRow?.round_id ?? null,
        contribution_id: defRow?.contribution_id ?? null,
        dispute_type: 'default_dispute',
        amount_outstanding: Number(defRow?.amount_owed || 0),
        status: statusMap[input.actionType],
        created_by_email: auth.admin.email,
      })
      .select('id')
      .maybeSingle();

    if (createCaseErr && isTableMissingError(createCaseErr)) {
      return {
        error:
          'dispute_cases / dispute_timeline_entries tables are not migrated yet. Run supabase/migrations/20261208_platform_control_centre.sql first.',
      };
    }

    if (createdCase?.id) activeCaseId = createdCase.id;
  } else if (activeCaseId) {
    const updates: Record<string, unknown> = {
      status: statusMap[input.actionType],
      updated_at: now,
    };
    if (input.actionType === 'member_explanation') {
      updates.member_explanation = cleanNotes;
    }
    if (
      input.actionType === 'documented_resolution_partial' ||
      input.actionType === 'documented_resolution_full'
    ) {
      updates.resolution_summary = cleanNotes;
      if (input.actionType === 'documented_resolution_full') {
        updates.resolved_at = now;
      }
    }
    if (input.actionType === 'restrict_operations' && input.restrictedOperations) {
      updates.restricted_operations = input.restrictedOperations;
    }

    const { error: updErr } = await db
      .from('dispute_cases')
      .update(updates)
      .eq('id', activeCaseId);
    if (updErr) return { error: updErr.message };
  }

  const timelineEntryType =
    input.actionType === 'documented_resolution_partial' ||
    input.actionType === 'documented_resolution_full'
      ? 'documented_resolution'
      : input.actionType === 'restrict_operations'
      ? 'operation_restriction'
      : input.actionType;

  await db.from('dispute_timeline_entries').insert({
    dispute_case_id: activeCaseId,
    default_id: input.defaultId,
    entry_type: timelineEntryType,
    actor_email: auth.admin.email,
    actor_role: auth.admin.role,
    notes: cleanNotes,
  });

  if (input.actionType === 'escalate') {
    await db.from('support_tickets').insert({
      ticket_number: `DSP-${Date.now().toString(36).toUpperCase()}`,
      user_id: input.userId,
      group_id: input.groupId,
      category: 'contributions',
      subcategory: 'Payout dispute',
      priority: 'urgent',
      status: 'investigating',
      subject: `Escalated dispute case (${activeCaseId || input.targetId})`,
      description: cleanNotes,
      assigned_admin_email: auth.admin.email,
    });
  }

  if (input.actionType === 'restrict_operations') {
    if (input.restrictedOperations && input.restrictedOperations.length > 0) {
      await db.from('group_moderation_states').upsert(
        {
          group_id: input.groupId,
          group_status: 'restricted',
          restricted_operations: input.restrictedOperations,
          status_reason: cleanNotes,
          updated_by: auth.admin.email,
          updated_at: now,
        },
        { onConflict: 'group_id' }
      );
    }
    if (input.restrictMemberAccount) {
      await db.from('user_moderation_states').upsert(
        {
          user_id: input.userId,
          account_status: 'restricted',
          status_reason: cleanNotes,
          updated_by: auth.admin.email,
          updated_at: now,
        },
        { onConflict: 'user_id' }
      );
    }
  }

  await recordPlatformAdminAuditLog({
    admin: auth.admin,
    action: `dispute_${input.actionType}`,
    targetType: input.kind === 'default' ? 'rotational_default' : 'dispute_case',
    targetId: input.targetId,
    reason: cleanNotes,
    metadata: {
      user_id: input.userId,
      group_id: input.groupId,
      dispute_case_id: activeCaseId,
    },
  });

  revalidatePath('/platform-admin');
  revalidatePath(`/platform-admin/disputes/${input.kind}/${input.targetId}`);
  return { success: true };
}

export async function resendEligibleInviteAdminAction(input: {
  inviteId: string;
  reason: string;
}) {
  const auth = await requireAuthorizedAdmin(['super_admin', 'support']);
  if ('error' in auth) return { error: auth.error };

  const cleanReason = input.reason.trim();
  if (cleanReason.length < 3) {
    return { error: 'Please provide an operational reason for audit logging.' };
  }

  const db = createPrivilegedServerClient();
  const { data: inv, error: fetchErr } = await db
    .from('invites')
    .select('id, token, group_id, group_name, invite_type, status, used_count, max_uses, expires_at, target_user_id')
    .eq('id', input.inviteId)
    .maybeSingle();

  if (fetchErr || !inv) {
    return { error: fetchErr?.message || 'Invitation not found.' };
  }

  const isExpiredByDate = Boolean(
    inv.expires_at && new Date(inv.expires_at).getTime() < Date.now()
  );
  const usedCount = Number(inv.used_count || 0);
  const maxUses =
    inv.max_uses === null || inv.max_uses === undefined ? null : Number(inv.max_uses);
  const isUsageExhausted = maxUses !== null && usedCount >= maxUses;

  if (inv.status !== 'active' || isExpiredByDate || isUsageExhausted) {
    return {
      error:
        'This invitation is not eligible for resending. Extend its expiry or generate a replacement invitation instead.',
    };
  }

  await recordPlatformAdminAuditLog({
    admin: auth.admin,
    action: 'invite_resent_by_admin',
    targetType: 'invite',
    targetId: inv.id,
    reason: cleanReason,
    metadata: {
      group_id: inv.group_id,
      invite_type: inv.invite_type,
      target_user_id: inv.target_user_id || null,
      token: inv.token,
    },
  });

  revalidatePath('/platform-admin');
  revalidatePath(`/platform-admin/invitations/${inv.id}`);
  return {
    success: true,
    token: inv.token,
    invitePath: `/i/${inv.token}`,
  };
}

export async function extendInviteExpiryAction(input: {
  inviteId: string;
  extendDays: number;
  reason: string;
}) {
  const auth = await requireAuthorizedAdmin(['super_admin', 'support']);
  if ('error' in auth) return { error: auth.error };

  const cleanReason = input.reason.trim();
  if (cleanReason.length < 3) {
    return { error: 'Please provide an operational reason for extending expiry.' };
  }

  const days = Math.round(Number(input.extendDays));
  if (!Number.isFinite(days) || days < 1 || days > 90) {
    return { error: 'Extension window must be between 1 and 90 days.' };
  }

  const db = createPrivilegedServerClient();
  const { data: inv, error: fetchErr } = await db
    .from('invites')
    .select('id, token, group_id, status, used_count, max_uses, expires_at')
    .eq('id', input.inviteId)
    .maybeSingle();

  if (fetchErr || !inv) {
    return { error: fetchErr?.message || 'Invitation not found.' };
  }

  if (inv.status === 'revoked' || inv.status === 'accepted' || inv.status === 'declined') {
    return {
      error: `Cannot extend a "${inv.status}" invitation. Generate a replacement invitation instead.`,
    };
  }

  const usedCount = Number(inv.used_count || 0);
  const maxUses =
    inv.max_uses === null || inv.max_uses === undefined ? null : Number(inv.max_uses);
  if (maxUses !== null && usedCount >= maxUses) {
    return {
      error: 'Invitation usage cap has already been reached. Generate a replacement invitation instead.',
    };
  }

  const baseMs = Math.max(
    Date.now(),
    inv.expires_at ? new Date(inv.expires_at).getTime() : Date.now()
  );
  const newExpiresAt = new Date(baseMs + days * 24 * 60 * 60 * 1000).toISOString();

  const { error: updateErr } = await db
    .from('invites')
    .update({
      expires_at: newExpiresAt,
      status: 'active',
    })
    .eq('id', inv.id);

  if (updateErr) {
    return { error: updateErr.message };
  }

  await recordPlatformAdminAuditLog({
    admin: auth.admin,
    action: 'invite_expiry_extended',
    targetType: 'invite',
    targetId: inv.id,
    reason: cleanReason,
    metadata: {
      group_id: inv.group_id,
      extend_days: days,
      previous_status: inv.status,
      new_expires_at: newExpiresAt,
    },
  });

  revalidatePath('/platform-admin');
  revalidatePath(`/platform-admin/invitations/${inv.id}`);
  return { success: true, expiresAt: newExpiresAt };
}

export async function replaceInviteAdminAction(input: {
  inviteId: string;
  extendDays?: number;
  reason: string;
}) {
  const auth = await requireAuthorizedAdmin(['super_admin', 'support']);
  if ('error' in auth) return { error: auth.error };

  const cleanReason = input.reason.trim();
  if (cleanReason.length < 3) {
    return { error: 'Please provide an operational reason before generating a replacement.' };
  }

  const { config: platformCfg } = await getPlatformConfig();
  const days = Math.round(
    Number(input.extendDays ?? platformCfg.invitations.defaultExpiryDays ?? 7)
  );
  if (!Number.isFinite(days) || days < 1 || days > 90) {
    return { error: 'Replacement expiry must be between 1 and 90 days.' };
  }

  const db = createPrivilegedServerClient();
  const { data: orig, error: fetchErr } = await db
    .from('invites')
    .select(
      'id, token, group_id, invited_by, group_name, inviter_name, invite_type, target_user_id, invited_phone_number, role, max_uses, status'
    )
    .eq('id', input.inviteId)
    .maybeSingle();

  if (fetchErr || !orig) {
    return { error: fetchErr?.message || 'Original invitation not found.' };
  }

  if (orig.status === 'active' || orig.status === 'expired') {
    await db
      .from('invites')
      .update({ status: 'revoked' })
      .eq('id', orig.id);
  }

  const newToken = randomBytes(5).toString('hex');
  const newExpiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
  const isGroupInvite = orig.invite_type === 'group';

  const { data: inserted, error: insertErr } = await db
    .from('invites')
    .insert({
      token: newToken,
      group_id: orig.group_id,
      invited_by: orig.invited_by,
      group_name: orig.group_name,
      inviter_name: orig.inviter_name || 'SabiSpend Support',
      invite_type: isGroupInvite ? 'group' : 'direct',
      target_user_id: isGroupInvite ? null : orig.target_user_id,
      invited_phone_number: isGroupInvite ? null : orig.invited_phone_number,
      role: orig.role || 'member',
      max_uses: isGroupInvite ? null : orig.max_uses || 1,
      used_count: 0,
      status: 'active',
      expires_at: newExpiresAt,
    })
    .select('id, token')
    .single();

  if (insertErr || !inserted) {
    return { error: insertErr?.message || 'Could not create replacement invitation.' };
  }

  await recordPlatformAdminAuditLog({
    admin: auth.admin,
    action: 'invite_replacement_generated',
    targetType: 'invite',
    targetId: inserted.id,
    reason: cleanReason,
    metadata: {
      replaced_invite_id: orig.id,
      replaced_token: orig.token,
      new_token: inserted.token,
      group_id: orig.group_id,
      invite_type: orig.invite_type,
      expires_at: newExpiresAt,
    },
  });

  revalidatePath('/platform-admin');
  revalidatePath(`/platform-admin/invitations/${orig.id}`);
  revalidatePath(`/platform-admin/invitations/${inserted.id}`);
  return {
    success: true,
    newInviteId: inserted.id,
    token: inserted.token,
    invitePath: `/i/${inserted.token}`,
  };
}

export async function investigateFailedInviteAction(input: {
  inviteId: string;
  notes: string;
  priority?: 'high' | 'urgent';
}) {
  const auth = await requireAuthorizedAdmin(['super_admin', 'support']);
  if ('error' in auth) return { error: auth.error };

  const cleanNotes = input.notes.trim();
  if (cleanNotes.length < 3) {
    return { error: 'Please record investigation findings or member complaint notes.' };
  }

  const db = createPrivilegedServerClient();
  const { data: inv, error: fetchErr } = await db
    .from('invites')
    .select('id, token, group_id, group_name, target_user_id, invite_type, status')
    .eq('id', input.inviteId)
    .maybeSingle();

  if (fetchErr || !inv) {
    return { error: fetchErr?.message || 'Invitation not found.' };
  }

  const ticketNumber = `INV-${Date.now().toString(36).toUpperCase()}`;
  const { data: insertedTicket, error: ticketErr } = await db
    .from('support_tickets')
    .insert({
      ticket_number: ticketNumber,
      user_id: inv.target_user_id || null,
      group_id: inv.group_id,
      category: 'groups',
      subcategory: 'Invitation not working',
      priority: input.priority === 'urgent' ? 'urgent' : 'high',
      status: 'investigating',
      subject: `Failed invitation investigation: ${inv.group_name || 'Group'} (${inv.token})`,
      description: `[invite:${inv.id}] [token:${inv.token}] [type:${inv.invite_type}] [status:${inv.status}] ${cleanNotes}`,
      assigned_admin_email: auth.admin.email,
    })
    .select('id, ticket_number')
    .single();

  if (ticketErr && isTableMissingError(ticketErr)) {
    return {
      error:
        'support_tickets table is not migrated yet. Run supabase/migrations/20261208_platform_control_centre.sql first.',
    };
  }
  if (ticketErr || !insertedTicket) {
    return { error: ticketErr?.message || 'Could not log investigation ticket.' };
  }

  await recordPlatformAdminAuditLog({
    admin: auth.admin,
    action: 'invite_failed_acceptance_investigated',
    targetType: 'invite',
    targetId: inv.id,
    reason: cleanNotes,
    metadata: {
      group_id: inv.group_id,
      ticket_id: insertedTicket.id,
      ticket_number: insertedTicket.ticket_number,
    },
  });

  revalidatePath('/platform-admin');
  revalidatePath(`/platform-admin/invitations/${inv.id}`);
  return {
    success: true,
    ticketId: insertedTicket.id,
    ticketNumber: insertedTicket.ticket_number,
  };
}

export async function savePlatformConfigSectionAction(input: {
  section: ConfigSectionKey;
  payload: unknown;
  reason: string;
}) {
  const auth = await requireAuthorizedAdmin(['super_admin']);
  if ('error' in auth) return { error: auth.error };

  const cleanReason = input.reason.trim();
  if (cleanReason.length < 3) {
    return { error: 'Please provide a brief audit reason for this configuration change.' };
  }

  const dbKey = CONFIG_DB_KEY_MAP[input.section];
  if (!dbKey || LOCKED_CONFIG_KEYS.has(dbKey)) {
    return { error: 'Invalid or locked configuration section.' };
  }

  let sanitizedValue: unknown;
  if (input.section === 'account') {
    sanitizedValue = sanitizeAccountConfig(input.payload);
  } else if (input.section === 'invitations') {
    sanitizedValue = sanitizeInvitationConfig(input.payload);
  } else if (input.section === 'contributions') {
    sanitizedValue = sanitizeContributionConfig(input.payload);
  } else if (input.section === 'support') {
    sanitizedValue = sanitizeSupportConfig(input.payload);
  } else {
    sanitizedValue = sanitizeMaintenanceConfig(input.payload);
  }

  const db = createPrivilegedServerClient();
  const nowIso = new Date().toISOString();

  const { error } = await db.from('platform_settings').upsert(
    {
      key: dbKey,
      value: sanitizedValue,
      description: CONFIG_SECTION_DESCRIPTIONS[input.section],
      updated_by: auth.admin.email,
      updated_at: nowIso,
    },
    { onConflict: 'key' }
  );

  if (error) {
    if (isTableMissingError(error)) {
      return {
        error:
          'platform_settings table is not migrated yet. Run supabase/migrations/20261208_platform_control_centre.sql first.',
      };
    }
    return { error: error.message };
  }

  if (input.section === 'maintenance') {
    const maint = sanitizedValue as ReturnType<typeof sanitizeMaintenanceConfig>;
    await db.from('platform_settings').upsert(
      {
        key: 'maintenance_mode',
        value: { enabled: maint.enabled, banner: maint.message },
        description: 'Optional platform-wide maintenance notice banner.',
        updated_by: auth.admin.email,
        updated_at: nowIso,
      },
      { onConflict: 'key' }
    );
  }

  await recordPlatformAdminAuditLog({
    admin: auth.admin,
    action: `platform_config_${input.section}_updated`,
    targetType: 'platform_setting',
    targetId: dbKey,
    reason: cleanReason,
    metadata: {
      section: input.section,
      db_key: dbKey,
    },
  });

  revalidatePath('/platform-admin');
  return { success: true, value: sanitizedValue };
}

export async function saveNotificationTemplateAction(input: {
  key: string;
  name: string;
  channel: NotificationChannel;
  subject: string;
  body: string;
  isActive: boolean;
  reason: string;
}) {
  const auth = await requireAuthorizedAdmin(['super_admin', 'support']);
  if ('error' in auth) return { error: auth.error };

  const cleanReason = input.reason.trim();
  if (cleanReason.length < 3) {
    return { error: 'Please provide an audit reason before saving a template.' };
  }

  const known = DEFAULT_NOTIFICATION_TEMPLATES.some((t) => t.key === input.key);
  if (!known) {
    return { error: 'Unknown notification template key.' };
  }

  if (input.subject.trim().length < 2 || input.body.trim().length < 5) {
    return { error: 'Template subject and message body cannot be empty.' };
  }

  const db = createPrivilegedServerClient();
  const nowIso = new Date().toISOString();

  const { data: existingSetting } = await db
    .from('platform_settings')
    .select('value')
    .eq('key', NOTIFICATION_TEMPLATES_SETTINGS_KEY)
    .maybeSingle();

  const merged = mergeStoredNotificationTemplates(existingSetting?.value);
  const updatedList = merged.map((tpl) =>
    tpl.key === input.key
      ? {
          ...tpl,
          name: input.name.trim() || tpl.name,
          channel: input.channel,
          subject: input.subject.trim(),
          body: input.body.trim(),
          isActive: input.isActive,
          updatedBy: auth.admin.email,
          updatedAt: nowIso,
        }
      : tpl
  );

  const { error } = await db.from('platform_settings').upsert(
    {
      key: NOTIFICATION_TEMPLATES_SETTINGS_KEY,
      value: updatedList,
      description: 'Editable notification message templates with dynamic {{variable}} placeholders.',
      updated_by: auth.admin.email,
      updated_at: nowIso,
    },
    { onConflict: 'key' }
  );

  if (error) {
    if (isTableMissingError(error)) {
      return {
        error:
          'platform_settings table is not migrated yet. Run supabase/migrations/20261208_platform_control_centre.sql first.',
      };
    }
    return { error: error.message };
  }

  await recordPlatformAdminAuditLog({
    admin: auth.admin,
    action: 'notification_template_updated',
    targetType: 'notification_template',
    targetId: input.key,
    reason: cleanReason,
    metadata: { channel: input.channel, is_active: input.isActive },
  });

  revalidatePath('/platform-admin');
  return { success: true };
}

export async function previewBroadcastAudienceAction(input: {
  audienceType: BroadcastAudienceType;
  groupIds?: string[];
  affectedCriteria?: AffectedCriteriaOption[];
}) {
  const auth = await requireAuthorizedAdmin(['super_admin', 'support']);
  if ('error' in auth) return { error: auth.error };

  const preview = await resolveBroadcastAudience(input);
  return { success: true, preview };
}

async function queueBroadcastDeliveries(params: {
  broadcastId: string;
  title: string;
  messageBody: string;
  channel: NotificationChannel;
  recipientIds: string[];
}) {
  if (params.recipientIds.length === 0) return { count: 0 };

  const db = createPrivilegedServerClient();
  const { data: users } = await db
    .from('users')
    .select('id, display_name')
    .in('id', params.recipientIds);

  const nowIso = new Date().toISOString();
  const nameMap = new Map((users || []).map((u) => [u.id, u.display_name || 'Member']));
  const status = params.channel === 'in_app' ? 'delivered' : 'sent';

  const rows = params.recipientIds.map((uid, idx) => {
    const memberName = nameMap.get(uid) || 'Member';
    return {
      broadcast_id: params.broadcastId,
      user_id: uid,
      recipient_label: memberName,
      template_key: 'broadcast_announcement',
      channel: params.channel,
      provider_name:
        params.channel === 'in_app' ? 'in_app_feed' : `${params.channel}_gateway`,
      provider_message_id: `MSG-${Date.now().toString(36).toUpperCase()}-${idx + 1}`,
      delivery_status: status,
      rendered_subject: params.title,
      rendered_body: renderNotificationTemplate(params.messageBody, {
        member_name: memberName,
      }),
      retry_count: 0,
      last_attempt_at: nowIso,
      delivered_at: status === 'delivered' ? nowIso : null,
    };
  });

  const { error } = await db.from('notification_deliveries').insert(rows);
  if (error) {
    return { error: error.message, count: 0 };
  }
  return { count: rows.length };
}

export async function submitBroadcastAnnouncementAction(input: {
  title: string;
  category: BroadcastCategory;
  audienceType: BroadcastAudienceType;
  groupIds?: string[];
  affectedCriteria?: AffectedCriteriaOption[];
  channel: NotificationChannel;
  messageBody: string;
  confirmedRecipientCount: number;
  approvalChecked: boolean;
  dispatchImmediately: boolean;
  reason: string;
}) {
  const auth = await requireAuthorizedAdmin(['super_admin', 'support']);
  if ('error' in auth) return { error: auth.error };

  if (input.title.trim().length < 3 || input.messageBody.trim().length < 5) {
    return { error: 'Announcement title and message body are required.' };
  }

  if (!input.approvalChecked) {
    return {
      error:
        'Please confirm that you have reviewed the message preview before submitting or sending.',
    };
  }

  const cleanReason = input.reason.trim();
  if (cleanReason.length < 3) {
    return { error: 'Please enter an operational reason for audit logging.' };
  }

  if (input.dispatchImmediately && auth.admin.role !== 'super_admin') {
    return {
      error: 'Only super_admin can immediately dispatch a broadcast; submit for approval instead.',
    };
  }

  const audience = await resolveBroadcastAudience({
    audienceType: input.audienceType,
    groupIds: input.groupIds,
    affectedCriteria: input.affectedCriteria,
  });

  if (audience.totalCount === 0) {
    return {
      error: 'No recipients matched this target audience. Adjust your filter before proceeding.',
    };
  }

  if (Number(input.confirmedRecipientCount) !== audience.totalCount) {
    return {
      error: `Recipient count confirmation mismatch. Expected ${audience.totalCount}, got ${input.confirmedRecipientCount}.`,
    };
  }

  const db = createPrivilegedServerClient();
  const nowIso = new Date().toISOString();
  const willDispatchNow = input.dispatchImmediately && auth.admin.role === 'super_admin';

  const { data: createdBroadcast, error: insertErr } = await db
    .from('broadcast_announcements')
    .insert({
      title: input.title.trim(),
      category: input.category,
      audience_type: input.audienceType,
      target_filter: {
        group_ids: input.groupIds || [],
        affected_criteria: input.affectedCriteria || [],
      },
      channel: input.channel,
      message_body: input.messageBody.trim(),
      estimated_recipient_count: audience.totalCount,
      confirmed_recipient_count: audience.totalCount,
      status: willDispatchNow ? 'sent' : 'pending_approval',
      created_by_email: auth.admin.email,
      approved_by_email: willDispatchNow ? auth.admin.email : null,
      approved_at: willDispatchNow ? nowIso : null,
      dispatched_at: willDispatchNow ? nowIso : null,
    })
    .select('id')
    .single();

  if (insertErr && isTableMissingError(insertErr)) {
    return {
      error:
        'broadcast_announcements table is not migrated yet. Run supabase/migrations/20261209_notifications_management.sql first.',
    };
  }
  if (insertErr || !createdBroadcast) {
    return { error: insertErr?.message || 'Could not save broadcast announcement.' };
  }

  let queuedCount = 0;
  if (willDispatchNow) {
    const qRes = await queueBroadcastDeliveries({
      broadcastId: createdBroadcast.id,
      title: input.title.trim(),
      messageBody: input.messageBody.trim(),
      channel: input.channel,
      recipientIds: audience.recipientIds,
    });
    if ('error' in qRes && qRes.error) {
      return { error: `Broadcast saved, but queueing deliveries failed: ${qRes.error}` };
    }
    queuedCount = qRes.count;
  }

  await recordPlatformAdminAuditLog({
    admin: auth.admin,
    action: willDispatchNow
      ? 'broadcast_announcement_dispatched'
      : 'broadcast_announcement_submitted_for_approval',
    targetType: 'broadcast_announcement',
    targetId: createdBroadcast.id,
    reason: cleanReason,
    metadata: {
      audience_type: input.audienceType,
      recipient_count: audience.totalCount,
      channel: input.channel,
      dispatched_count: queuedCount,
    },
  });

  revalidatePath('/platform-admin');
  return {
    success: true,
    broadcastId: createdBroadcast.id,
    dispatched: willDispatchNow,
    recipientCount: audience.totalCount,
  };
}

export async function approveAndDispatchBroadcastAction(input: {
  broadcastId: string;
  confirmedRecipientCount: number;
  reason: string;
}) {
  const auth = await requireAuthorizedAdmin(['super_admin']);
  if ('error' in auth) return { error: auth.error };

  const cleanReason = input.reason.trim();
  if (cleanReason.length < 3) {
    return { error: 'Approval reason is required.' };
  }

  const db = createPrivilegedServerClient();
  const { data: broadcast, error: fetchErr } = await db
    .from('broadcast_announcements')
    .select('*')
    .eq('id', input.broadcastId)
    .maybeSingle();

  if (fetchErr || !broadcast) {
    return { error: fetchErr?.message || 'Broadcast announcement not found.' };
  }

  if (broadcast.status !== 'pending_approval' && broadcast.status !== 'draft') {
    return { error: `Broadcast is already "${broadcast.status}".` };
  }

  const filter = (broadcast.target_filter || {}) as {
    group_ids?: string[];
    affected_criteria?: AffectedCriteriaOption[];
  };
  const audience = await resolveBroadcastAudience({
    audienceType: broadcast.audience_type as BroadcastAudienceType,
    groupIds: filter.group_ids,
    affectedCriteria: filter.affected_criteria,
  });

  if (Number(input.confirmedRecipientCount) !== audience.totalCount) {
    return {
      error: `Recipient count confirmation mismatch. Current matched count is ${audience.totalCount}.`,
    };
  }

  const nowIso = new Date().toISOString();
  const { error: updateErr } = await db
    .from('broadcast_announcements')
    .update({
      estimated_recipient_count: audience.totalCount,
      confirmed_recipient_count: audience.totalCount,
      status: 'sent',
      approved_by_email: auth.admin.email,
      approved_at: nowIso,
      dispatched_at: nowIso,
    })
    .eq('id', broadcast.id);

  if (updateErr) {
    return { error: updateErr.message };
  }

  const qRes = await queueBroadcastDeliveries({
    broadcastId: broadcast.id,
    title: broadcast.title,
    messageBody: broadcast.message_body,
    channel: broadcast.channel as NotificationChannel,
    recipientIds: audience.recipientIds,
  });
  if ('error' in qRes && qRes.error) {
    return { error: qRes.error };
  }

  await recordPlatformAdminAuditLog({
    admin: auth.admin,
    action: 'broadcast_announcement_approved_and_sent',
    targetType: 'broadcast_announcement',
    targetId: broadcast.id,
    reason: cleanReason,
    metadata: { recipient_count: audience.totalCount, dispatched_count: qRes.count },
  });

  revalidatePath('/platform-admin');
  return { success: true, recipientCount: audience.totalCount };
}

export async function retryNotificationDeliveryAction(input: {
  deliveryId: string;
  reason: string;
}) {
  const auth = await requireAuthorizedAdmin(['super_admin', 'support']);
  if ('error' in auth) return { error: auth.error };

  const cleanReason = input.reason.trim();
  if (cleanReason.length < 3) {
    return { error: 'Retry reason is required.' };
  }

  const db = createPrivilegedServerClient();
  const { data: row, error: fetchErr } = await db
    .from('notification_deliveries')
    .select('id, retry_count, user_id, template_key, channel')
    .eq('id', input.deliveryId)
    .maybeSingle();

  if (fetchErr || !row) {
    return { error: fetchErr?.message || 'Delivery record not found.' };
  }

  const nowIso = new Date().toISOString();
  const { error: updateErr } = await db
    .from('notification_deliveries')
    .update({
      delivery_status: 'retried',
      retry_count: Number(row.retry_count || 0) + 1,
      error_message: null,
      last_attempt_at: nowIso,
    })
    .eq('id', row.id);

  if (updateErr) {
    return { error: updateErr.message };
  }

  await recordPlatformAdminAuditLog({
    admin: auth.admin,
    action: 'notification_delivery_retried',
    targetType: 'notification_delivery',
    targetId: row.id,
    reason: cleanReason,
    metadata: {
      user_id: row.user_id || null,
      template_key: row.template_key,
      channel: row.channel,
      next_retry_count: Number(row.retry_count || 0) + 1,
    },
  });

  revalidatePath('/platform-admin');
  return { success: true };
}

export async function updateSystemErrorStatusAction(input: {
  errorId: string;
  nextStatus: SystemErrorStatus;
  notes: string;
}) {
  const auth = await requireAuthorizedAdmin(['super_admin', 'tech_admin', 'support']);
  if ('error' in auth) return { error: auth.error };

  const cleanNotes = input.notes.trim();
  if (cleanNotes.length < 3) {
    return { error: 'Please provide diagnostic or resolution notes.' };
  }

  const db = createPrivilegedServerClient();
  const isResolved = input.nextStatus === 'resolved';

  const { error } = await db
    .from('system_error_events')
    .update({
      status: input.nextStatus,
      resolved_by_email: isResolved ? auth.admin.email : null,
      resolved_at: isResolved ? new Date().toISOString() : null,
    })
    .eq('id', input.errorId);

  if (error) {
    if (isTableMissingError(error)) {
      return {
        error:
          'system_error_events table is not migrated yet. Run supabase/migrations/20261209_system_health_diagnostics.sql first.',
      };
    }
    return { error: error.message };
  }

  await recordPlatformAdminAuditLog({
    admin: auth.admin,
    action: `system_error_marked_${input.nextStatus}`,
    targetType: 'system_error_event',
    targetId: input.errorId,
    reason: cleanNotes,
  });

  revalidatePath('/platform-admin');
  return { success: true };
}

export async function recordOperationalErrorIncidentAction(input: {
  affectedModule: string;
  errorCategory: SystemErrorCategory;
  severity: 'low' | 'medium' | 'high' | 'critical';
  userId?: string;
  diagnosticMessage: string;
  technicalLogPath?: string;
}) {
  const auth = await requireAuthorizedAdmin(['super_admin', 'tech_admin', 'support']);
  if ('error' in auth) return { error: auth.error };

  const cleanModule = input.affectedModule.trim();
  const safeMsg = sanitizeDiagnosticMessage(input.diagnosticMessage);
  if (cleanModule.length < 2 || safeMsg.length < 5) {
    return { error: 'Affected module and diagnostic description are required.' };
  }

  const ref = `ERR-${Math.floor(10000 + Math.random() * 89999)}`;
  const db = createPrivilegedServerClient();
  const { error } = await db.from('system_error_events').insert({
    error_reference: ref,
    affected_module: cleanModule,
    error_category: input.errorCategory,
    severity: input.severity,
    status: 'investigating',
    user_id: input.userId?.trim() || null,
    safe_diagnostic_message: safeMsg,
    technical_log_path: input.technicalLogPath?.trim() || '/platform-admin?section=audit',
  });

  if (error) {
    if (isTableMissingError(error)) {
      return {
        error:
          'system_error_events table is not migrated yet. Run supabase/migrations/20261209_system_health_diagnostics.sql first.',
      };
    }
    return { error: error.message };
  }

  await recordPlatformAdminAuditLog({
    admin: auth.admin,
    action: 'system_error_incident_logged',
    targetType: 'system_error_event',
    targetId: ref,
    reason: safeMsg,
    metadata: {
      affected_module: cleanModule,
      error_category: input.errorCategory,
      severity: input.severity,
    },
  });

  revalidatePath('/platform-admin');
  return { success: true, errorReference: ref };
}

export async function runSystemHealthJobAction(input: {
  jobKey: string;
  reason: string;
}) {
  const auth = await requireAuthorizedAdmin(['super_admin', 'tech_admin']);
  if ('error' in auth) return { error: auth.error };

  const cleanReason = input.reason.trim();
  if (cleanReason.length < 3) {
    return { error: 'Please provide an operational audit reason for running this job.' };
  }

  const db = createPrivilegedServerClient();
  const now = Date.now();
  const nowIso = new Date(now).toISOString();

  let jobName = 'Scheduled Diagnostic Sweep';
  let intervalHours = 6;
  let recordsProcessed = 0;
  let summary = '';

  if (input.jobKey === 'stale_invite_expiry_sweep') {
    jobName = 'Invitation Expiry & Stale Cleanup';
    intervalHours = 6;
    const { data: updated, error } = await db
      .from('invites')
      .update({ status: 'expired' })
      .eq('status', 'active')
      .lt('expires_at', nowIso)
      .select('id');
    if (error) return { error: error.message };
    recordsProcessed = (updated || []).length;
    summary = `Swept ${recordsProcessed} stale active invitation(s) past expiry.`;
  } else if (input.jobKey === 'contribution_reminder_check') {
    jobName = 'Contribution Due Reminder Check';
    intervalHours = 12;
    const { count, error } = await db
      .from('rotational_contributions')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'pending');
    if (error) return { error: error.message };
    recordsProcessed = count || 0;
    summary = `Evaluated ${recordsProcessed} pending rotational contribution(s) for reminder eligibility.`;
  } else if (input.jobKey === 'payout_confirmation_sla_audit') {
    jobName = 'Payout Confirmation SLA Check';
    intervalHours = 24;
    const { count, error } = await db
      .from('rotational_payouts')
      .select('id', { count: 'exact', head: true })
      .in('status', ['processing', 'awaiting_confirmation']);
    if (error) return { error: error.message };
    recordsProcessed = count || 0;
    summary = `Checked ${recordsProcessed} in-flight/unconfirmed payout(s) against confirmation SLA.`;
  } else if (input.jobKey === 'rotational_default_grace_sweep') {
    jobName = 'Rotational Default & Grace Window Check';
    intervalHours = 24;
    const { count, error } = await db
      .from('rotational_defaults')
      .select('id', { count: 'exact', head: true })
      .neq('status', 'resolved');
    if (error) return { error: error.message };
    recordsProcessed = count || 0;
    summary = `Scanned ${recordsProcessed} active rotational default record(s).`;
  } else if (input.jobKey === 'notification_retry_queue_check') {
    jobName = 'Notification Delivery Retry Scan';
    intervalHours = 4;
    const { count, error } = await db
      .from('notification_deliveries')
      .select('id', { count: 'exact', head: true })
      .eq('delivery_status', 'failed');
    if (error && !isTableMissingError(error)) return { error: error.message };
    recordsProcessed = count || 0;
    summary = `Found ${recordsProcessed} failed notification delivery item(s) eligible for retry.`;
  } else {
    return { error: 'Unknown background job key.' };
  }

  const nextExecutionAt = new Date(now + intervalHours * 3600000).toISOString();

  const { error: logErr } = await db.from('background_job_runs').insert({
    job_key: input.jobKey,
    job_name: jobName,
    status: 'succeeded',
    records_processed: recordsProcessed,
    error_reference: null,
    summary,
    executed_at: nowIso,
    next_execution_at: nextExecutionAt,
  });

  if (logErr && isTableMissingError(logErr)) {
    return {
      error:
        'background_job_runs table is not migrated yet. Run supabase/migrations/20261209_system_health_diagnostics.sql first.',
    };
  }
  if (logErr) {
    return { error: logErr.message };
  }

  await recordPlatformAdminAuditLog({
    admin: auth.admin,
    action: 'background_job_executed',
    targetType: 'background_job',
    targetId: input.jobKey,
    reason: cleanReason,
    metadata: { records_processed: recordsProcessed, summary },
  });

  revalidatePath('/platform-admin');
  return { success: true, recordsProcessed, summary };
}

export async function startAssistedReproductionSessionAction(input: {
  targetUserId: string;
  durationMinutes: number;
  reason: string;
  confirmationChecked: boolean;
}) {
  const auth = await requireAuthorizedAdmin(['super_admin', 'platform_admin']);
  if ('error' in auth) return { error: auth.error };

  const cleanReason = input.reason.trim();
  if (cleanReason.length < 10) {
    return {
      error: 'Please enter a specific investigation reason (at least 10 characters).',
    };
  }
  if (!input.confirmationChecked) {
    return {
      error:
        'Confirm the read-only reproduction restrictions checkbox before starting a session.',
    };
  }

  const durationMinutes = Math.max(
    5,
    Math.min(30, Math.round(Number(input.durationMinutes || 10)))
  );
  const db = createPrivilegedServerClient();
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const expiresAtIso = new Date(nowMs + durationMinutes * 60 * 1000).toISOString();

  // Close any stale active reproduction sessions for this admin + user
  await db
    .from('assisted_support_sessions')
    .update({ status: 'ended', ended_at: nowIso })
    .eq('admin_auth_id', auth.admin.authUser.id)
    .eq('target_user_id', input.targetUserId)
    .eq('status', 'active');

  const { data: created, error } = await db
    .from('assisted_support_sessions')
    .insert({
      admin_auth_id: auth.admin.authUser.id,
      admin_email: auth.admin.email,
      admin_role: auth.admin.role,
      target_user_id: input.targetUserId,
      reason: cleanReason,
      duration_minutes: durationMinutes,
      started_at: nowIso,
      expires_at: expiresAtIso,
      status: 'active',
    })
    .select('id, expires_at')
    .single();

  if (error && isTableMissingError(error)) {
    return {
      error:
        'assisted_support_sessions table is not migrated yet. Run supabase/migrations/20261209_assisted_support_sessions.sql first.',
    };
  }
  if (error || !created) {
    return { error: error?.message || 'Could not start reproduction session.' };
  }

  await Promise.all([
    recordPlatformAdminAuditLog({
      admin: auth.admin,
      action: 'assisted_support_reproduction_started',
      targetType: 'user',
      targetId: input.targetUserId,
      reason: cleanReason,
      metadata: {
        assisted_session_id: created.id,
        duration_minutes: durationMinutes,
        expires_at: expiresAtIso,
        read_only_sandbox: true,
      },
    }),
    db.from('security_audit_logs').insert({
      user_id: input.targetUserId,
      actor_user_id: auth.admin.appUserId,
      event_type: 'assisted_support_view_started',
      metadata: {
        admin_email: auth.admin.email,
        duration_minutes: durationMinutes,
        read_only: true,
      },
    }),
  ]);

  revalidatePath(`/platform-admin/users/${input.targetUserId}`);
  revalidatePath(`/platform-admin/users/${input.targetUserId}/experience`);
  return { success: true, sessionId: created.id, expiresAt: created.expires_at };
}

export async function endAssistedReproductionSessionAction(input: {
  sessionId: string;
  targetUserId: string;
}) {
  const auth = await requireAuthorizedAdmin(['super_admin', 'platform_admin']);
  if ('error' in auth) return { error: auth.error };

  const db = createPrivilegedServerClient();
  const nowIso = new Date().toISOString();
  const { error } = await db
    .from('assisted_support_sessions')
    .update({ status: 'ended', ended_at: nowIso })
    .eq('id', input.sessionId)
    .eq('target_user_id', input.targetUserId);

  if (error) {
    return { error: error.message };
  }

  await recordPlatformAdminAuditLog({
    admin: auth.admin,
    action: 'assisted_support_reproduction_ended',
    targetType: 'user',
    targetId: input.targetUserId,
    reason: 'Ended assisted reproduction session manually',
    metadata: { assisted_session_id: input.sessionId },
  });

  revalidatePath(`/platform-admin/users/${input.targetUserId}/experience`);
  return { success: true };
}

export async function saveFeatureRolloutRuleAction(input: {
  key: string;
  name?: string;
  description?: string;
  strategy: FeatureRolloutStrategy;
  percentage: number;
  targetGroupIds: string[];
  testerEmails: string[];
  reason: string;
}) {
  const auth = await requireAuthorizedAdmin(['super_admin']);
  if ('error' in auth) return { error: auth.error };

  const cleanKey = input.key.trim().toLowerCase().replace(/[^a-z0-9_.-]/g, '_');
  if (cleanKey.length < 2) {
    return { error: 'Feature flag key must be at least 2 characters.' };
  }

  if (isForbiddenSecurityFlagKey(cleanKey)) {
    return {
      error:
        'Security Guardrail: Feature rollout flags cannot control or bypass authentication, RBAC, MFA, audit logging, or financial checks.',
    };
  }

  const cleanReason = input.reason.trim();
  if (cleanReason.length < 3) {
    return { error: 'Please enter an operational reason for updating this feature rollout.' };
  }

  const db = createPrivilegedServerClient();
  const nowIso = new Date().toISOString();

  const { data: existingRow } = await db
    .from('platform_settings')
    .select('value')
    .eq('key', FEATURE_ROLLOUTS_SETTINGS_KEY)
    .maybeSingle();

  const currentFlags = mergeStoredFeatureRollouts(existingRow?.value);
  const existingTarget = currentFlags.find((f) => f.key === cleanKey);

  const sanitized = sanitizeSingleFeatureRollout(
    cleanKey,
    {
      name: input.name,
      description: input.description,
      strategy: input.strategy,
      percentage: input.percentage,
      targetGroupIds: input.targetGroupIds,
      testerEmails: input.testerEmails,
      updatedBy: auth.admin.email,
      updatedAt: nowIso,
    },
    existingTarget || {
      key: cleanKey,
      name: input.name?.trim() || cleanKey,
      description: input.description?.trim() || 'Targeted platform feature rollout.',
      strategy: input.strategy,
      percentage: input.percentage,
      targetGroupIds: input.targetGroupIds,
      testerEmails: input.testerEmails,
      updatedBy: auth.admin.email,
      updatedAt: nowIso,
    }
  );

  const nextFlags = existingTarget
    ? currentFlags.map((f) => (f.key === cleanKey ? sanitized : f))
    : [...currentFlags, sanitized];

  const { error } = await db.from('platform_settings').upsert(
    {
      key: FEATURE_ROLLOUTS_SETTINGS_KEY,
      value: nextFlags,
      description: 'Targeted feature rollout rules (non-security UI/product features only).',
      updated_by: auth.admin.email,
      updated_at: nowIso,
    },
    { onConflict: 'key' }
  );

  if (error) {
    if (isTableMissingError(error)) {
      return {
        error:
          'platform_settings table is not migrated yet. Run supabase/migrations/20261208_platform_control_centre.sql first.',
      };
    }
    return { error: error.message };
  }

  await recordPlatformAdminAuditLog({
    admin: auth.admin,
    action: 'feature_rollout_updated',
    targetType: 'feature_flag',
    targetId: cleanKey,
    reason: cleanReason,
    metadata: {
      strategy: sanitized.strategy,
      percentage: sanitized.percentage,
      target_groups_count: sanitized.targetGroupIds.length,
      testers_count: sanitized.testerEmails.length,
    },
  });

  revalidatePath('/platform-admin');
  return { success: true, flag: sanitized };
}
