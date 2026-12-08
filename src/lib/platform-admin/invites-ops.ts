import { createPrivilegedServerClient } from '@/lib/supabase/admin';
import { isTableMissingError } from '@/lib/platform-admin/auth';
import { maskPhoneNumber } from '@/lib/platform-admin/format';

export type InvitationMechanismCategory =
  | 'direct_invitation'
  | 'reusable_group_invitation';

export type InvitationEffectiveStatus =
  | 'pending'
  | 'accepted'
  | 'declined'
  | 'expired'
  | 'revoked';

export interface InvitationDashboardItem {
  id: string;
  token: string;
  groupId: string;
  groupName: string;
  inviterId: string | null;
  inviterName: string;
  targetUserId: string | null;
  recipientName: string | null;
  maskedPhone: string | null;
  inviteType: 'direct' | 'group';
  mechanismCategory: InvitationMechanismCategory;
  role: string;
  rawStatus: string;
  effectiveStatus: InvitationEffectiveStatus;
  isStaleExpired: boolean;
  usedCount: number;
  maxUses: number | null;
  expiresAt: string | null;
  createdAt: string;
  hasFailedSignal: boolean;
  failedSignalLabel: string | null;
}

export interface InvitationDashboardStats {
  total: number;
  pending: number;
  accepted: number;
  expired: number;
  revoked: number;
  failedAttempts: number;
  failedBreakdown: {
    declinedInvites: number;
    staleOrUnusedExpired: number;
    supportTickets: number;
  };
}

export interface InvitationDetail {
  invite: InvitationDashboardItem;
  group: {
    id: string;
    name: string;
    groupKind: string;
    ownerId: string | null;
    ownerName: string;
    memberCount: number;
  } | null;
  inviter: {
    id: string;
    displayName: string;
    maskedPhone: string | null;
    accountType: 'Registered' | 'Guest';
  } | null;
  recipient: {
    id: string;
    displayName: string;
    maskedPhone: string | null;
    accountType: 'Registered' | 'Guest';
    isGroupMember: boolean;
    hasRecoveryCredential: boolean;
  } | null;
  diagnosisHints: string[];
  relatedTickets: Array<{
    id: string;
    ticketNumber: string;
    subject: string;
    category: string;
    subcategory: string | null;
    priority: string;
    status: string;
    createdAt: string;
  }>;
  auditLogs: Array<{
    id: string;
    adminEmail: string;
    adminRole: string;
    action: string;
    reason: string | null;
    createdAt: string;
  }>;
  siblingGroupInvites: Array<{
    id: string;
    token: string;
    inviteType: string;
    effectiveStatus: InvitationEffectiveStatus;
    usedCount: number;
    maxUses: number | null;
    createdAt: string;
  }>;
}

function classifyInviteStatus(
  rawStatus: string,
  expiresAt: string | null,
  nowMs: number
): { effectiveStatus: InvitationEffectiveStatus; isStaleExpired: boolean } {
  const normalized = (rawStatus || '').toLowerCase();
  if (normalized === 'revoked') {
    return { effectiveStatus: 'revoked', isStaleExpired: false };
  }
  if (normalized === 'accepted') {
    return { effectiveStatus: 'accepted', isStaleExpired: false };
  }
  if (normalized === 'declined') {
    return { effectiveStatus: 'declined', isStaleExpired: false };
  }
  if (normalized === 'expired') {
    return { effectiveStatus: 'expired', isStaleExpired: false };
  }
  if (expiresAt && new Date(expiresAt).getTime() < nowMs) {
    return { effectiveStatus: 'expired', isStaleExpired: true };
  }
  return { effectiveStatus: 'pending', isStaleExpired: false };
}

function isInviteSupportTicket(ticket: {
  category?: string | null;
  subcategory?: string | null;
  subject?: string | null;
  description?: string | null;
}): boolean {
  const sub = (ticket.subcategory || '').toLowerCase();
  const subj = (ticket.subject || '').toLowerCase();
  const desc = (ticket.description || '').toLowerCase();
  if (desc.includes('[invite:')) return true;
  if (sub.includes('invitation') || sub.includes('cannot join')) return true;
  if (ticket.category === 'groups' && (subj.includes('invite') || subj.includes('join'))) {
    return true;
  }
  return false;
}

export async function fetchInvitationDashboardData(): Promise<{
  stats: InvitationDashboardStats;
  items: InvitationDashboardItem[];
}> {
  const db = createPrivilegedServerClient();
  const nowMs = Date.now();

  const [invitesRes, usersRes, groupsRes, ticketsRes] = await Promise.all([
    db
      .from('invites')
      .select(
        'id, token, group_id, group_name, invited_by, inviter_name, invite_type, max_uses, used_count, target_user_id, invited_phone_number, role, status, expires_at, created_at'
      )
      .order('created_at', { ascending: false })
      .limit(500),
    db.from('users').select('id, display_name, phone_number').limit(1500),
    db.from('groups').select('id, name').limit(1000),
    db
      .from('support_tickets')
      .select('id, user_id, group_id, category, subcategory, subject, description, status')
      .order('created_at', { ascending: false })
      .limit(300),
  ]);

  const userMap = new Map(
    (usersRes.data || []).map((u) => [
      u.id,
      { displayName: u.display_name || 'Member', phone: u.phone_number || null },
    ])
  );
  const groupMap = new Map((groupsRes.data || []).map((g) => [g.id, g.name]));
  const inviteTickets = isTableMissingError(ticketsRes.error)
    ? []
    : (ticketsRes.data || []).filter((t) => isInviteSupportTicket(t));

  const openTicketByInviteId = new Map<string, number>();
  const ticketByGroupId = new Map<string, number>();
  inviteTickets.forEach((t) => {
    const match = (t.description || '').match(/\[invite:([^\]]+)\]/i);
    if (match?.[1]) {
      openTicketByInviteId.set(
        match[1],
        (openTicketByInviteId.get(match[1]) || 0) + 1
      );
    }
    if (t.group_id) {
      ticketByGroupId.set(t.group_id, (ticketByGroupId.get(t.group_id) || 0) + 1);
    }
  });

  let pending = 0;
  let accepted = 0;
  let expired = 0;
  let revoked = 0;
  let declinedInvites = 0;
  let staleOrUnusedExpired = 0;

  const rawInvites = invitesRes.data || [];
  const items: InvitationDashboardItem[] = rawInvites.map((inv) => {
    const { effectiveStatus, isStaleExpired } = classifyInviteStatus(
      inv.status,
      inv.expires_at,
      nowMs
    );

    if (effectiveStatus === 'pending') pending += 1;
    else if (effectiveStatus === 'accepted') accepted += 1;
    else if (effectiveStatus === 'expired') expired += 1;
    else if (effectiveStatus === 'revoked') revoked += 1;
    else if (effectiveStatus === 'declined') declinedInvites += 1;

    const usedCount = Number(inv.used_count || 0);
    const maxUses = inv.max_uses === null || inv.max_uses === undefined ? null : Number(inv.max_uses);
    const expiredUnused = effectiveStatus === 'expired' && usedCount === 0;
    if (expiredUnused) {
      staleOrUnusedExpired += 1;
    }

    const inviterUser = inv.invited_by ? userMap.get(inv.invited_by) : null;
    const recipientUser = inv.target_user_id ? userMap.get(inv.target_user_id) : null;
    const rawPhone = inv.invited_phone_number || recipientUser?.phone || null;

    const directTicketHits = openTicketByInviteId.get(inv.id) || 0;
    const hasFailedSignal =
      effectiveStatus === 'declined' ||
      isStaleExpired ||
      expiredUnused ||
      directTicketHits > 0;

    let failedSignalLabel: string | null = null;
    if (directTicketHits > 0) {
      failedSignalLabel = `${directTicketHits} invite ticket(s)`;
    } else if (effectiveStatus === 'declined') {
      failedSignalLabel = 'Declined by invitee';
    } else if (isStaleExpired) {
      failedSignalLabel = 'Stale active token past expiry';
    } else if (expiredUnused) {
      failedSignalLabel = 'Expired before acceptance';
    }

    const inviteType: 'direct' | 'group' =
      inv.invite_type === 'group' ? 'group' : 'direct';

    return {
      id: inv.id,
      token: inv.token,
      groupId: inv.group_id,
      groupName: inv.group_name || groupMap.get(inv.group_id) || 'Group',
      inviterId: inv.invited_by || null,
      inviterName: inv.inviter_name || inviterUser?.displayName || 'Group Admin',
      targetUserId: inv.target_user_id || null,
      recipientName: recipientUser?.displayName || null,
      maskedPhone: maskPhoneNumber(rawPhone),
      inviteType,
      mechanismCategory:
        inviteType === 'group' ? 'reusable_group_invitation' : 'direct_invitation',
      role: inv.role || 'member',
      rawStatus: inv.status,
      effectiveStatus,
      isStaleExpired,
      usedCount,
      maxUses,
      expiresAt: inv.expires_at || null,
      createdAt: inv.created_at,
      hasFailedSignal,
      failedSignalLabel,
    };
  });

  const stats: InvitationDashboardStats = {
    total: rawInvites.length,
    pending,
    accepted,
    expired,
    revoked,
    failedAttempts: declinedInvites + staleOrUnusedExpired + inviteTickets.length,
    failedBreakdown: {
      declinedInvites,
      staleOrUnusedExpired,
      supportTickets: inviteTickets.length,
    },
  };

  return { stats, items };
}

export async function fetchInvitationDetail(
  inviteId: string
): Promise<InvitationDetail | null> {
  const db = createPrivilegedServerClient();
  const { data: inv } = await db
    .from('invites')
    .select(
      'id, token, group_id, group_name, invited_by, inviter_name, invite_type, max_uses, used_count, target_user_id, invited_phone_number, role, status, expires_at, created_at'
    )
    .eq('id', inviteId)
    .maybeSingle();

  if (!inv) return null;

  const nowMs = Date.now();
  const { effectiveStatus, isStaleExpired } = classifyInviteStatus(
    inv.status,
    inv.expires_at,
    nowMs
  );

  const [
    groupRes,
    groupMembersRes,
    inviterRes,
    recipientRes,
    recipientCredsRes,
    ticketsRes,
    auditRes,
    siblingsRes,
  ] = await Promise.all([
    db
      .from('groups')
      .select('id, name, group_kind, owner_id')
      .eq('id', inv.group_id)
      .maybeSingle(),
    db.from('group_members').select('user_id').eq('group_id', inv.group_id),
    inv.invited_by
      ? db
          .from('users')
          .select('id, display_name, phone_number, is_anonymous')
          .eq('id', inv.invited_by)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    inv.target_user_id
      ? db
          .from('users')
          .select('id, display_name, phone_number, is_anonymous')
          .eq('id', inv.target_user_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    inv.target_user_id
      ? db
          .from('guest_recovery_credentials')
          .select('id, revoked_at')
          .eq('user_id', inv.target_user_id)
          .is('revoked_at', null)
          .limit(1)
      : Promise.resolve({ data: [] }),
    db
      .from('support_tickets')
      .select('id, ticket_number, user_id, group_id, category, subcategory, priority, status, subject, description, created_at')
      .order('created_at', { ascending: false })
      .limit(150),
    db
      .from('platform_admin_audit_logs')
      .select('id, admin_email, admin_role, action, target_type, target_id, reason, metadata, created_at')
      .order('created_at', { ascending: false })
      .limit(120),
    db
      .from('invites')
      .select('id, token, invite_type, status, used_count, max_uses, expires_at, created_at')
      .eq('group_id', inv.group_id)
      .neq('id', inv.id)
      .order('created_at', { ascending: false })
      .limit(10),
  ]);

  const groupRow = groupRes.data;
  const memberIds = new Set((groupMembersRes.data || []).map((m) => m.user_id));

  let ownerName = 'Group Admin';
  if (groupRow?.owner_id) {
    if (groupRow.owner_id === inv.invited_by && inviterRes.data) {
      ownerName = inviterRes.data.display_name || 'Group Admin';
    } else {
      const { data: ownerRow } = await db
        .from('users')
        .select('display_name')
        .eq('id', groupRow.owner_id)
        .maybeSingle();
      ownerName = ownerRow?.display_name || 'Group Admin';
    }
  }

  const rawTickets = isTableMissingError(ticketsRes.error) ? [] : ticketsRes.data || [];
  const relatedTickets = rawTickets
    .filter((t) => {
      const desc = t.description || '';
      if (desc.includes(`[invite:${inv.id}]`) || desc.includes(inv.token)) return true;
      if (t.group_id === inv.group_id && isInviteSupportTicket(t)) return true;
      if (inv.target_user_id && t.user_id === inv.target_user_id && isInviteSupportTicket(t)) {
        return true;
      }
      return false;
    })
    .slice(0, 12)
    .map((t) => ({
      id: t.id,
      ticketNumber: t.ticket_number,
      subject: t.subject,
      category: t.category,
      subcategory: t.subcategory || null,
      priority: t.priority,
      status: t.status,
      createdAt: t.created_at,
    }));

  const rawAudit = isTableMissingError(auditRes.error) ? [] : auditRes.data || [];
  const auditLogs = rawAudit
    .filter((a) => {
      if (a.target_id === inv.id) return true;
      const meta = (a.metadata || {}) as Record<string, unknown>;
      return meta.invite_id === inv.id || meta.token === inv.token || meta.replaced_invite_id === inv.id;
    })
    .slice(0, 15)
    .map((a) => ({
      id: a.id,
      adminEmail: a.admin_email,
      adminRole: a.admin_role,
      action: a.action,
      reason: a.reason,
      createdAt: a.created_at,
    }));

  const usedCount = Number(inv.used_count || 0);
  const maxUses =
    inv.max_uses === null || inv.max_uses === undefined ? null : Number(inv.max_uses);
  const inviteType: 'direct' | 'group' =
    inv.invite_type === 'group' ? 'group' : 'direct';
  const isGroupMember = Boolean(
    inv.target_user_id && memberIds.has(inv.target_user_id)
  );
  const hasRecoveryCredential = ((recipientCredsRes.data || []).length > 0);

  const diagnosisHints: string[] = [];
  if (isStaleExpired) {
    diagnosisHints.push(
      'Database status is still "active" while expires_at has passed. Visitors opening this link hit the expired screen; extend expiry or generate a replacement invitation.'
    );
  } else if (effectiveStatus === 'expired') {
    diagnosisHints.push(
      'Invitation reached its expiry deadline. Direct invitations cannot be accepted once expired unless extended or replaced.'
    );
  }
  if (effectiveStatus === 'revoked') {
    diagnosisHints.push(
      'Invitation was explicitly revoked and can no longer accept members. Issue a replacement invitation if access is still intended.'
    );
  }
  if (effectiveStatus === 'declined') {
    diagnosisHints.push(
      'The intended recipient declined this direct invitation. Confirm with the inviter before issuing a replacement.'
    );
  }
  if (maxUses !== null && usedCount >= maxUses && effectiveStatus !== 'accepted') {
    diagnosisHints.push(
      `Usage cap reached (${usedCount}/${maxUses}) while status is "${inv.status}". Replace the invitation to allow joining.`
    );
  }
  if (inviteType === 'direct' && isGroupMember && effectiveStatus === 'pending') {
    diagnosisHints.push(
      'Intended recipient is already a member of this group, so they can open the group directly without re-accepting.'
    );
  }
  if (inviteType === 'direct' && !inv.invited_phone_number && !recipientRes.data?.phone_number) {
    diagnosisHints.push(
      'No phone number is attached to this direct invitation record, which can prevent phone-based profile matching.'
    );
  }
  if (inviteType === 'group') {
    diagnosisHints.push(
      'This is a Reusable Group Invitation (community join link). Returning guests who lost access on a new device should use their Guest Recovery Credential instead of creating duplicate accounts via a group link.'
    );
  } else if (recipientRes.data?.is_anonymous && !hasRecoveryCredential) {
    diagnosisHints.push(
      'Intended recipient is a Guest member without an active Guest Recovery Credential; after joining, recommend generating a recovery credential so device changes do not strand their groups.'
    );
  }

  const inviterRow = inviterRes.data;
  const recipientRow = recipientRes.data;
  const rawPhone = inv.invited_phone_number || recipientRow?.phone_number || null;

  const item: InvitationDashboardItem = {
    id: inv.id,
    token: inv.token,
    groupId: inv.group_id,
    groupName: inv.group_name || groupRow?.name || 'Group',
    inviterId: inv.invited_by || null,
    inviterName: inv.inviter_name || inviterRow?.display_name || 'Group Admin',
    targetUserId: inv.target_user_id || null,
    recipientName: recipientRow?.display_name || null,
    maskedPhone: maskPhoneNumber(rawPhone),
    inviteType,
    mechanismCategory:
      inviteType === 'group' ? 'reusable_group_invitation' : 'direct_invitation',
    role: inv.role || 'member',
    rawStatus: inv.status,
    effectiveStatus,
    isStaleExpired,
    usedCount,
    maxUses,
    expiresAt: inv.expires_at || null,
    createdAt: inv.created_at,
    hasFailedSignal:
      effectiveStatus === 'declined' ||
      isStaleExpired ||
      (effectiveStatus === 'expired' && usedCount === 0) ||
      relatedTickets.length > 0,
    failedSignalLabel:
      relatedTickets.length > 0
        ? `${relatedTickets.length} related ticket(s)`
        : effectiveStatus === 'declined'
          ? 'Declined by invitee'
          : isStaleExpired
            ? 'Stale active token past expiry'
            : effectiveStatus === 'expired' && usedCount === 0
              ? 'Expired before acceptance'
              : null,
  };

  return {
    invite: item,
    group: groupRow
      ? {
          id: groupRow.id,
          name: groupRow.name,
          groupKind: groupRow.group_kind || 'standard',
          ownerId: groupRow.owner_id || null,
          ownerName,
          memberCount: memberIds.size,
        }
      : null,
    inviter: inviterRow
      ? {
          id: inviterRow.id,
          displayName: inviterRow.display_name || 'Member',
          maskedPhone: maskPhoneNumber(inviterRow.phone_number),
          accountType: inviterRow.is_anonymous ? 'Guest' : 'Registered',
        }
      : null,
    recipient: recipientRow
      ? {
          id: recipientRow.id,
          displayName: recipientRow.display_name || 'Member',
          maskedPhone: maskPhoneNumber(recipientRow.phone_number),
          accountType: recipientRow.is_anonymous ? 'Guest' : 'Registered',
          isGroupMember,
          hasRecoveryCredential,
        }
      : null,
    diagnosisHints,
    relatedTickets,
    auditLogs,
    siblingGroupInvites: (siblingsRes.data || []).map((s) => {
      const classified = classifyInviteStatus(s.status, s.expires_at, nowMs);
      return {
        id: s.id,
        token: s.token,
        inviteType: s.invite_type,
        effectiveStatus: classified.effectiveStatus,
        usedCount: Number(s.used_count || 0),
        maxUses:
          s.max_uses === null || s.max_uses === undefined ? null : Number(s.max_uses),
        createdAt: s.created_at,
      };
    }),
  };
}
