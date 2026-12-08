'use server';

import { revalidatePath } from 'next/cache';
import { createPrivilegedServerClient } from '@/lib/supabase/admin';
import {
  getPlatformAdminSession,
  isTableMissingError,
  recordPlatformAdminAuditLog,
  type PlatformAdminRole,
} from '@/lib/platform-admin/auth';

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
  category: 'account_recovery' | 'contribution_dispute' | 'payout_issue' | 'invite_problem' | 'general';
  priority: 'low' | 'medium' | 'high' | 'urgent';
  description?: string;
  userId?: string;
  groupId?: string;
}) {
  const auth = await requireAuthorizedAdmin(['super_admin', 'support', 'finance_ops']);
  if ('error' in auth) return { error: auth.error };

  const subject = input.subject.trim();
  if (subject.length < 3) {
    return { error: 'Ticket subject must be at least 3 characters.' };
  }

  const db = createPrivilegedServerClient();
  const ticketNumber = `TKT-${Date.now().toString(36).toUpperCase()}`;

  const { error } = await db.from('support_tickets').insert({
    ticket_number: ticketNumber,
    user_id: input.userId?.trim() || null,
    group_id: input.groupId?.trim() || null,
    category: input.category,
    priority: input.priority,
    status: 'open',
    subject,
    description: input.description?.trim() || null,
    assigned_admin_email: auth.admin.email,
  });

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
    targetId: ticketNumber,
    metadata: { category: input.category, priority: input.priority },
  });

  revalidatePath('/platform-admin');
  return { success: true, ticketNumber };
}

export async function updateSupportTicketStatusAction(
  ticketId: string,
  status: 'open' | 'in_progress' | 'waiting_on_user' | 'resolved' | 'closed',
  resolutionNotes?: string
) {
  const auth = await requireAuthorizedAdmin(['super_admin', 'support', 'finance_ops']);
  if ('error' in auth) return { error: auth.error };

  const db = createPrivilegedServerClient();
  const now = new Date().toISOString();
  const { error } = await db
    .from('support_tickets')
    .update({
      status,
      resolution_notes: resolutionNotes?.trim() || null,
      updated_at: now,
      resolved_at: status === 'resolved' || status === 'closed' ? now : null,
    })
    .eq('id', ticketId);

  if (error) {
    return { error: error.message };
  }

  await recordPlatformAdminAuditLog({
    admin: auth.admin,
    action: `support_ticket_${status}`,
    targetType: 'support_ticket',
    targetId: ticketId,
    reason: resolutionNotes?.trim() || undefined,
  });

  revalidatePath('/platform-admin');
  return { success: true };
}

export async function updatePlatformSettingAction(
  key: string,
  valueRaw: string,
  reason: string
) {
  const auth = await requireAuthorizedAdmin(['super_admin']);
  if ('error' in auth) return { error: auth.error };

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
}) {
  const auth = await requireAuthorizedAdmin(['super_admin']);
  if ('error' in auth) return { error: auth.error };

  const email = input.email.trim().toLowerCase();
  if (!email || !email.includes('@')) {
    return { error: 'Enter a valid Supabase Auth email address.' };
  }

  const db = createPrivilegedServerClient();
  const { error } = await db.from('platform_admins').upsert(
    {
      email,
      display_name: input.displayName?.trim() || null,
      role: input.role,
      is_active: true,
      granted_by: auth.admin.email,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'email' }
  );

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
    action: 'platform_admin_granted',
    targetType: 'platform_admin',
    targetId: email,
    reason: `Assigned role ${input.role}`,
  });

  revalidatePath('/platform-admin');
  return { success: true };
}

export async function togglePlatformAdminActiveAction(adminId: string, nextActive: boolean) {
  const auth = await requireAuthorizedAdmin(['super_admin']);
  if ('error' in auth) return { error: auth.error };

  const db = createPrivilegedServerClient();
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
    reason: nextActive ? 'Reactivated admin access' : 'Suspended admin access',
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
