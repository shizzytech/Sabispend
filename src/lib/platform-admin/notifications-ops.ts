import { createPrivilegedServerClient } from '@/lib/supabase/admin';
import { isTableMissingError } from '@/lib/platform-admin/auth';
import { maskPhoneNumber } from '@/lib/platform-admin/format';
import {
  extractTemplateVariables,
  renderNotificationTemplate,
} from '@/lib/platform-admin/notification-templates';

export { extractTemplateVariables, renderNotificationTemplate };

export type NotificationChannel = 'in_app' | 'email' | 'sms' | 'whatsapp';
export type DeliveryMonitorStatus =
  | 'sent'
  | 'delivered'
  | 'failed'
  | 'pending'
  | 'retried';

export type BroadcastAudienceType =
  | 'all_users'
  | 'registered_users'
  | 'guest_users'
  | 'selected_groups'
  | 'affected_users';

export type BroadcastCategory =
  | 'scheduled_maintenance'
  | 'feature_announcement'
  | 'security_notification'
  | 'policy_update'
  | 'operational_notice';

export type AffectedCriteriaOption =
  | 'recovery_problems'
  | 'pending_verification'
  | 'suspended_or_restricted'
  | 'open_disputes'
  | 'failed_invitations';

export interface NotificationTemplateItem {
  key: string;
  name: string;
  description: string;
  channel: NotificationChannel;
  subject: string;
  body: string;
  variables: string[];
  sampleVariables: Record<string, string>;
  isActive: boolean;
  updatedBy: string | null;
  updatedAt: string | null;
}

export interface NotificationDeliveryItem {
  id: string;
  source: 'delivery_log' | 'verification_code';
  userId: string | null;
  recipientName: string;
  maskedContact: string | null;
  templateKey: string;
  channel: string;
  providerName: string;
  providerMessageId: string | null;
  status: DeliveryMonitorStatus;
  rawStatus: string;
  renderedPreview: string;
  retryCount: number;
  errorMessage: string | null;
  createdAt: string;
  lastAttemptAt: string | null;
  deliveredAt: string | null;
  // For verification_code source compatibility
  otpCodeId?: string;
  otpRawStatus?: string;
}

export interface BroadcastAnnouncementItem {
  id: string;
  title: string;
  category: BroadcastCategory;
  audienceType: BroadcastAudienceType;
  targetFilter: Record<string, unknown>;
  channel: NotificationChannel;
  messageBody: string;
  estimatedRecipientCount: number;
  confirmedRecipientCount: number | null;
  status: string;
  createdByEmail: string;
  approvedByEmail: string | null;
  approvedAt: string | null;
  dispatchedAt: string | null;
  createdAt: string;
}

export interface NotificationsDashboardData {
  deliveriesTableReady: boolean;
  broadcastsTableReady: boolean;
  templates: NotificationTemplateItem[];
  deliveryStats: {
    total: number;
    sent: number;
    delivered: number;
    failed: number;
    pending: number;
    retried: number;
  };
  deliveries: NotificationDeliveryItem[];
  broadcasts: BroadcastAnnouncementItem[];
}

export const NOTIFICATION_TEMPLATES_SETTINGS_KEY = 'notifications.templates';

export const DEFAULT_NOTIFICATION_TEMPLATES: NotificationTemplateItem[] = [
  {
    key: 'welcome_message',
    name: 'Welcome message',
    description: 'Sent when a new registered or guest member finishes onboarding.',
    channel: 'in_app',
    subject: 'Welcome to SabiSpend, {{member_name}}',
    body: 'Hello {{member_name}},\n\nWelcome to SabiSpend! Your {{account_type}} profile is ready for tracking shared contributions, expenses, and payouts clearly.\n\nOpen your dashboard: {{app_url}}',
    variables: ['member_name', 'account_type', 'app_url'],
    sampleVariables: {
      member_name: 'Chidi Okafor',
      account_type: 'Registered',
      app_url: 'https://sabisspend.app/dashboard',
    },
    isActive: true,
    updatedBy: null,
    updatedAt: null,
  },
  {
    key: 'invitation_message',
    name: 'Invitation message',
    description: 'Sent when inviting a friend or group member to join a SabiSpend group.',
    channel: 'whatsapp',
    subject: '{{inviter_name}} invited you to {{group_name}}',
    body: 'Hello {{recipient_name}},\n\n{{inviter_name}} has invited you to join {{group_name}} on SabiSpend.\n\nAccept before {{expiry_date}}: {{invite_link}}',
    variables: ['recipient_name', 'inviter_name', 'group_name', 'expiry_date', 'invite_link'],
    sampleVariables: {
      recipient_name: 'Amina Bello',
      inviter_name: 'Sarah James',
      group_name: 'Family Ajo',
      expiry_date: '15 Dec 2026',
      invite_link: 'https://sabisspend.app/i/a8f9c2d1',
    },
    isActive: true,
    updatedBy: null,
    updatedAt: null,
  },
  {
    key: 'contribution_reminder',
    name: 'Contribution reminder',
    description: 'Upcoming or overdue contribution cycle reminder.',
    channel: 'whatsapp',
    subject: 'Contribution reminder for {{group_name}}',
    body: 'Hello {{member_name}},\n\nFriendly reminder that your Round {{round_number}} contribution of {{amount}} for {{group_name}} is due on {{due_date}}.',
    variables: ['member_name', 'round_number', 'amount', 'group_name', 'due_date'],
    sampleVariables: {
      member_name: 'John Doe',
      round_number: '3',
      amount: '₦5,000',
      group_name: 'Family Ajo',
      due_date: '12 Dec 2026',
    },
    isActive: true,
    updatedBy: null,
    updatedAt: null,
  },
  {
    key: 'payment_confirmation',
    name: 'Payment confirmation',
    description: 'Confirmation sent once a contribution payment has been verified and recorded.',
    channel: 'in_app',
    subject: 'Contribution recorded for {{group_name}}',
    body: 'Hello {{member_name}},\n\nYour contribution of {{amount}} for\n{{group_name}} has been recorded.\n\nReference: {{transaction_reference}}',
    variables: ['member_name', 'amount', 'group_name', 'transaction_reference'],
    sampleVariables: {
      member_name: 'John Doe',
      amount: '₦5,000',
      group_name: 'Family Ajo',
      transaction_reference: 'TRX-89412-SAB',
    },
    isActive: true,
    updatedBy: null,
    updatedAt: null,
  },
  {
    key: 'payout_notification',
    name: 'Payout notification',
    description: 'Sent when a rotational payout is ready, processed, or awaiting recipient confirmation.',
    channel: 'sms',
    subject: 'Payout update for {{group_name}} (Round {{round_number}})',
    body: 'Hello {{member_name}},\n\nYour Round {{round_number}} payout of {{amount}} from {{group_name}} has been processed (Ref: {{payout_reference}}). Please confirm receipt in SabiSpend.',
    variables: ['member_name', 'round_number', 'amount', 'group_name', 'payout_reference'],
    sampleVariables: {
      member_name: 'Michael Adams',
      round_number: '4',
      amount: '₦50,000',
      group_name: 'Friends Savings',
      payout_reference: 'PAY-44901',
    },
    isActive: true,
    updatedBy: null,
    updatedAt: null,
  },
  {
    key: 'account_recovery_instructions',
    name: 'Account recovery instructions',
    description: 'Guidance sent to help a guest member recover access safely via recovery credential.',
    channel: 'email',
    subject: 'Your SabiSpend account recovery link',
    body: 'Hello {{member_name}},\n\nUse your private Guest Recovery Credential to restore your SabiSpend groups on this device:\n{{recovery_link}}\n\nNote: This credential expires in {{expiry_window}}. Never share it with anyone.',
    variables: ['member_name', 'recovery_link', 'expiry_window'],
    sampleVariables: {
      member_name: 'John Doe',
      recovery_link: 'https://sabisspend.app/recover/••••••••',
      expiry_window: '24 hours',
    },
    isActive: true,
    updatedBy: null,
    updatedAt: null,
  },
  {
    key: 'support_ticket_acknowledgement',
    name: 'Support ticket acknowledgement',
    description: 'Automatic acknowledgement sent when a support case is opened.',
    channel: 'email',
    subject: 'Support Ticket {{ticket_number}} received',
    body: 'Hello {{member_name}},\n\nWe have logged your {{category}} support request ({{ticket_number}}, Priority: {{priority}}). Our team will follow up shortly.',
    variables: ['member_name', 'ticket_number', 'category', 'priority'],
    sampleVariables: {
      member_name: 'Sarah James',
      ticket_number: '#1004',
      category: 'Contributions',
      priority: 'High',
    },
    isActive: true,
    updatedBy: null,
    updatedAt: null,
  },
];

export function mergeStoredNotificationTemplates(rawStored: unknown): NotificationTemplateItem[] {
  const storedMap = new Map<string, Record<string, unknown>>();
  if (Array.isArray(rawStored)) {
    rawStored.forEach((entry) => {
      if (entry && typeof entry === 'object' && typeof (entry as { key?: unknown }).key === 'string') {
        storedMap.set((entry as { key: string }).key, entry as Record<string, unknown>);
      }
    });
  } else if (rawStored && typeof rawStored === 'object') {
    Object.entries(rawStored as Record<string, unknown>).forEach(([k, v]) => {
      if (v && typeof v === 'object') {
        storedMap.set(k, v as Record<string, unknown>);
      }
    });
  }

  return DEFAULT_NOTIFICATION_TEMPLATES.map((def) => {
    const ov = storedMap.get(def.key);
    if (!ov) return def;
    const body = typeof ov.body === 'string' && ov.body.trim() ? ov.body : def.body;
    const subject = typeof ov.subject === 'string' && ov.subject.trim() ? ov.subject : def.subject;
    const channel =
      ov.channel === 'in_app' ||
      ov.channel === 'email' ||
      ov.channel === 'sms' ||
      ov.channel === 'whatsapp'
        ? ov.channel
        : def.channel;
    const combinedVars = Array.from(
      new Set([
        ...def.variables,
        ...extractTemplateVariables(subject),
        ...extractTemplateVariables(body),
      ])
    );

    return {
      ...def,
      name: typeof ov.name === 'string' && ov.name.trim() ? ov.name.trim() : def.name,
      channel,
      subject,
      body,
      variables: combinedVars,
      isActive: typeof ov.isActive === 'boolean' ? ov.isActive : def.isActive,
      updatedBy: typeof ov.updatedBy === 'string' ? ov.updatedBy : def.updatedBy,
      updatedAt: typeof ov.updatedAt === 'string' ? ov.updatedAt : def.updatedAt,
    };
  });
}

function mapOtpStatusToMonitorStatus(status: string): DeliveryMonitorStatus {
  const s = (status || '').toLowerCase();
  if (s === 'verified') return 'delivered';
  if (s === 'sent') return 'sent';
  if (s === 'locked' || s === 'expired' || s === 'superseded') return 'failed';
  return 'pending';
}

export async function resolveBroadcastAudience(input: {
  audienceType: BroadcastAudienceType;
  groupIds?: string[];
  affectedCriteria?: AffectedCriteriaOption[];
}): Promise<{
  totalCount: number;
  registeredCount: number;
  guestCount: number;
  recipientIds: string[];
  sampleRecipients: Array<{
    id: string;
    displayName: string;
    accountType: 'Registered' | 'Guest';
    maskedPhone: string | null;
  }>;
}> {
  const db = createPrivilegedServerClient();

  const [usersRes, groupMembersRes, modStatesRes, credsRes, defaultsRes, declinedInvRes] =
    await Promise.all([
      db
        .from('users')
        .select('id, auth_id, display_name, phone_number, phone_verified')
        .limit(2000),
      input.audienceType === 'selected_groups' && input.groupIds && input.groupIds.length > 0
        ? db
            .from('group_members')
            .select('user_id, group_id')
            .in('group_id', input.groupIds)
        : Promise.resolve({ data: [] }),
      input.audienceType === 'affected_users'
        ? db.from('user_moderation_states').select('user_id, account_status')
        : Promise.resolve({ data: [] }),
      input.audienceType === 'affected_users'
        ? db.from('guest_recovery_credentials').select('user_id, failed_attempts, revoked_at')
        : Promise.resolve({ data: [] }),
      input.audienceType === 'affected_users'
        ? db
            .from('rotational_defaults')
            .select('user_id, status')
            .neq('status', 'resolved')
        : Promise.resolve({ data: [] }),
      input.audienceType === 'affected_users'
        ? db
            .from('invites')
            .select('target_user_id, status')
            .in('status', ['declined', 'expired'])
        : Promise.resolve({ data: [] }),
    ]);

  const users = usersRes.data || [];
  let matched = users;

  if (input.audienceType === 'registered_users') {
    matched = users.filter((u) => Boolean(u.auth_id));
  } else if (input.audienceType === 'guest_users') {
    matched = users.filter((u) => !u.auth_id);
  } else if (input.audienceType === 'selected_groups') {
    const memberSet = new Set((groupMembersRes.data || []).map((m) => m.user_id));
    matched = users.filter((u) => memberSet.has(u.id));
  } else if (input.audienceType === 'affected_users') {
    const criteria = new Set(
      input.affectedCriteria && input.affectedCriteria.length > 0
        ? input.affectedCriteria
        : (['recovery_problems', 'open_disputes'] as AffectedCriteriaOption[])
    );

    const affectedIds = new Set<string>();
    if (criteria.has('suspended_or_restricted')) {
      (modStatesRes.data || []).forEach((s) => {
        if (s.account_status === 'suspended' || s.account_status === 'restricted') {
          affectedIds.add(s.user_id);
        }
      });
    }
    if (criteria.has('recovery_problems')) {
      (credsRes.data || []).forEach((c) => {
        if (Number(c.failed_attempts || 0) > 0 || c.revoked_at) {
          affectedIds.add(c.user_id);
        }
      });
    }
    if (criteria.has('open_disputes')) {
      (defaultsRes.data || []).forEach((d) => affectedIds.add(d.user_id));
    }
    if (criteria.has('failed_invitations')) {
      (declinedInvRes.data || []).forEach((i) => {
        if (i.target_user_id) affectedIds.add(i.target_user_id);
      });
    }
    if (criteria.has('pending_verification')) {
      users.forEach((u) => {
        if (u.phone_number && !u.phone_verified) {
          affectedIds.add(u.id);
        }
      });
    }

    matched = users.filter((u) => affectedIds.has(u.id));
  }

  const registeredCount = matched.filter((u) => Boolean(u.auth_id)).length;
  const guestCount = matched.length - registeredCount;

  return {
    totalCount: matched.length,
    registeredCount,
    guestCount,
    recipientIds: matched.map((u) => u.id),
    sampleRecipients: matched.slice(0, 6).map((u) => ({
      id: u.id,
      displayName: u.display_name || 'Member',
      accountType: u.auth_id ? 'Registered' : 'Guest',
      maskedPhone: maskPhoneNumber(u.phone_number),
    })),
  };
}

export async function fetchNotificationsDashboardData(): Promise<NotificationsDashboardData> {
  const db = createPrivilegedServerClient();

  const [templatesSettingRes, deliveriesRes, broadcastsRes, verifCodesRes, usersRes] =
    await Promise.all([
      db
        .from('platform_settings')
        .select('value')
        .eq('key', NOTIFICATION_TEMPLATES_SETTINGS_KEY)
        .maybeSingle(),
      db
        .from('notification_deliveries')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(200),
      db
        .from('broadcast_announcements')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100),
      db
        .from('member_verification_codes')
        .select('id, user_id, purpose, delivery_channel, status, attempts, created_at, expires_at')
        .order('created_at', { ascending: false })
        .limit(100),
      db.from('users').select('id, display_name, phone_number').limit(1500),
    ]);

  const userMap = new Map(
    (usersRes.data || []).map((u) => [
      u.id,
      { displayName: u.display_name || 'Member', maskedPhone: maskPhoneNumber(u.phone_number) },
    ])
  );

  const templates = mergeStoredNotificationTemplates(
    isTableMissingError(templatesSettingRes.error) ? null : templatesSettingRes.data?.value
  );

  const deliveriesTableReady = !isTableMissingError(deliveriesRes.error);
  const broadcastsTableReady = !isTableMissingError(broadcastsRes.error);

  const deliveries: NotificationDeliveryItem[] = [];

  if (deliveriesTableReady) {
    (deliveriesRes.data || []).forEach((d) => {
      const st = (d.delivery_status || 'pending') as DeliveryMonitorStatus;
      const user = d.user_id ? userMap.get(d.user_id) : null;
      deliveries.push({
        id: d.id,
        source: 'delivery_log',
        userId: d.user_id || null,
        recipientName: d.recipient_label || user?.displayName || 'Member',
        maskedContact: user?.maskedPhone || null,
        templateKey: d.template_key,
        channel: d.channel,
        providerName: d.provider_name || 'internal_dispatcher',
        providerMessageId: d.provider_message_id || null,
        status: st,
        rawStatus: d.delivery_status,
        renderedPreview: d.rendered_subject
          ? `${d.rendered_subject} — ${d.rendered_body}`
          : d.rendered_body,
        retryCount: Number(d.retry_count || 0),
        errorMessage: d.error_message || null,
        createdAt: d.created_at,
        lastAttemptAt: d.last_attempt_at || null,
        deliveredAt: d.delivered_at || null,
      });
    });
  }

  (verifCodesRes.data || []).forEach((v) => {
    const user = userMap.get(v.user_id);
    deliveries.push({
      id: `otp-${v.id}`,
      source: 'verification_code',
      userId: v.user_id,
      recipientName: user?.displayName || 'Member',
      maskedContact: user?.maskedPhone || null,
      templateKey: `otp:${v.purpose}`,
      channel: v.delivery_channel || 'sms',
      providerName: 'verification_gateway',
      providerMessageId: null,
      status: mapOtpStatusToMonitorStatus(v.status),
      rawStatus: v.status,
      renderedPreview: `Verification code (${v.purpose}) via ${v.delivery_channel}`,
      retryCount: Math.max(0, Number(v.attempts || 0) - 1),
      errorMessage: v.status === 'locked' ? 'Verification challenge locked after failed attempts' : null,
      createdAt: v.created_at,
      lastAttemptAt: v.created_at,
      deliveredAt: v.status === 'verified' ? v.created_at : null,
      otpCodeId: v.id,
      otpRawStatus: v.status,
    });
  });

  deliveries.sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );

  let sent = 0;
  let delivered = 0;
  let failed = 0;
  let pending = 0;
  let retried = 0;

  deliveries.forEach((d) => {
    if (d.status === 'sent') sent += 1;
    else if (d.status === 'delivered') delivered += 1;
    else if (d.status === 'failed') failed += 1;
    else if (d.status === 'pending') pending += 1;
    else if (d.status === 'retried') retried += 1;
  });

  const broadcasts: BroadcastAnnouncementItem[] = broadcastsTableReady
    ? (broadcastsRes.data || []).map((b) => ({
        id: b.id,
        title: b.title,
        category: b.category as BroadcastCategory,
        audienceType: b.audience_type as BroadcastAudienceType,
        targetFilter: (b.target_filter || {}) as Record<string, unknown>,
        channel: (b.channel || 'in_app') as NotificationChannel,
        messageBody: b.message_body,
        estimatedRecipientCount: Number(b.estimated_recipient_count || 0),
        confirmedRecipientCount:
          b.confirmed_recipient_count === null || b.confirmed_recipient_count === undefined
            ? null
            : Number(b.confirmed_recipient_count),
        status: b.status,
        createdByEmail: b.created_by_email,
        approvedByEmail: b.approved_by_email || null,
        approvedAt: b.approved_at || null,
        dispatchedAt: b.dispatched_at || null,
        createdAt: b.created_at,
      }))
    : [];

  return {
    deliveriesTableReady,
    broadcastsTableReady,
    templates,
    deliveryStats: {
      total: deliveries.length,
      sent,
      delivered,
      failed,
      pending,
      retried,
    },
    deliveries,
    broadcasts,
  };
}
