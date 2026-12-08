export type SupportCategoryId =
  | 'account'
  | 'groups'
  | 'contributions'
  | 'payouts'
  | 'technical';

export type SupportTicketStatus =
  | 'new'
  | 'assigned'
  | 'investigating'
  | 'awaiting_member'
  | 'resolved'
  | 'closed';

export type SupportTicketPriority = 'low' | 'medium' | 'high' | 'urgent';

export const SUPPORT_CATEGORY_GROUPS: Array<{
  id: SupportCategoryId;
  label: string;
  subcategories: string[];
}> = [
  {
    id: 'account',
    label: 'Account',
    subcategories: [
      'Cannot access account',
      'Lost recovery link',
      'Guest account disappeared',
      'Duplicate account',
      'Account linking problem',
    ],
  },
  {
    id: 'groups',
    label: 'Groups',
    subcategories: [
      'Cannot join a group',
      'Invitation not working',
      'Wrong group membership',
      'Group administrator problem',
    ],
  },
  {
    id: 'contributions',
    label: 'Contributions',
    subcategories: [
      'Payment not reflecting',
      'Wrong contribution amount',
      'Contribution marked unpaid',
      'Partial payment issue',
    ],
  },
  {
    id: 'payouts',
    label: 'Payouts',
    subcategories: [
      'Payout not received',
      'Incorrect recipient information',
      'Payout dispute',
      'Missing payout confirmation',
    ],
  },
  {
    id: 'technical',
    label: 'Technical',
    subcategories: [
      'Application not loading',
      'Page error',
      'Unexpected logout',
      'Broken functionality',
    ],
  },
];

export const SUPPORT_STATUS_FLOW: Array<{
  id: SupportTicketStatus;
  label: string;
}> = [
  { id: 'new', label: 'New' },
  { id: 'assigned', label: 'Assigned' },
  { id: 'investigating', label: 'Investigating' },
  { id: 'awaiting_member', label: 'Awaiting Member' },
  { id: 'resolved', label: 'Resolved' },
  { id: 'closed', label: 'Closed' },
];

export function normalizeTicketStatus(raw: string | null | undefined): SupportTicketStatus {
  const s = (raw || 'new').toLowerCase();
  if (s === 'open' || s === 'new') return 'new';
  if (s === 'assigned') return 'assigned';
  if (s === 'in_progress' || s === 'investigating' || s === 'escalated') return 'investigating';
  if (s === 'waiting_on_user' || s === 'awaiting_member') return 'awaiting_member';
  if (s === 'resolved') return 'resolved';
  if (s === 'closed') return 'closed';
  return 'new';
}

export function formatTicketStatusLabel(raw: string | null | undefined): string {
  const normalized = normalizeTicketStatus(raw);
  return SUPPORT_STATUS_FLOW.find((item) => item.id === normalized)?.label || 'New';
}

export function formatTicketCategoryLabel(
  category: string | null | undefined,
  subcategory?: string | null
): string {
  const c = (category || 'general').toLowerCase();
  const mapped =
    c === 'account_recovery' || c === 'account'
      ? 'Account'
      : c === 'invite_problem' || c === 'groups'
      ? 'Groups'
      : c === 'contribution_dispute' || c === 'contributions'
      ? 'Contributions'
      : c === 'payout_issue' || c === 'payouts'
      ? 'Payouts'
      : c === 'technical'
      ? 'Technical'
      : 'General';

  return subcategory ? `${mapped} • ${subcategory}` : mapped;
}
