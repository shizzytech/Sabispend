import { createPrivilegedServerClient } from '@/lib/supabase/admin';
import { isTableMissingError } from '@/lib/platform-admin/auth';
import { maskPhoneNumber } from '@/lib/platform-admin/format';
import {
  normalizeTicketStatus,
  type SupportTicketPriority,
  type SupportTicketStatus,
} from '@/lib/platform-admin/support-taxonomy';

export interface SupportTicketAttachment {
  name: string;
  url: string;
}

export interface SupportTicketMessageItem {
  id: string;
  authorType: 'admin' | 'member' | 'system';
  authorEmail: string | null;
  authorName: string | null;
  visibility: 'internal' | 'member_visible';
  message: string;
  attachmentUrls: SupportTicketAttachment[];
  createdAt: string;
}

export interface SupportDeskTicketDetail {
  id: string;
  ticketNumber: string;
  category: string;
  subcategory: string | null;
  priority: SupportTicketPriority;
  status: SupportTicketStatus;
  rawStatus: string;
  subject: string;
  description: string | null;
  attachments: SupportTicketAttachment[];
  assignedAdminEmail: string | null;
  resolutionSummary: string | null;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
  member: {
    id: string;
    displayName: string;
    maskedPhone: string | null;
    accountType: 'Registered' | 'Guest';
  } | null;
  group: {
    id: string;
    name: string;
    groupKind: string;
  } | null;
  messagesTableReady: boolean;
  messages: SupportTicketMessageItem[];
  availableAdmins: Array<{
    email: string;
    displayName: string | null;
    role: string;
  }>;
}

function parseAttachments(raw: unknown): SupportTicketAttachment[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => {
      if (typeof item === 'string' && item.trim()) {
        return { name: item.trim(), url: item.trim() };
      }
      if (item && typeof item === 'object' && 'url' in item) {
        const obj = item as { name?: unknown; url?: unknown };
        const url = typeof obj.url === 'string' ? obj.url.trim() : '';
        if (!url) return null;
        return {
          name: typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim() : url,
          url,
        };
      }
      return null;
    })
    .filter((x): x is SupportTicketAttachment => x !== null);
}

export async function fetchSupportDeskTicketDetail(
  ticketId: string
): Promise<SupportDeskTicketDetail | null> {
  const db = createPrivilegedServerClient();

  const { data: ticket, error } = await db
    .from('support_tickets')
    .select('*')
    .eq('id', ticketId)
    .maybeSingle();

  if (error || !ticket) return null;

  const [memberRes, groupRes, messagesRes, adminsRes] = await Promise.all([
    ticket.user_id
      ? db
          .from('users')
          .select('id, display_name, phone_number, auth_id')
          .eq('id', ticket.user_id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    ticket.group_id
      ? db
          .from('groups')
          .select('id, name, group_kind')
          .eq('id', ticket.group_id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    db
      .from('support_ticket_messages')
      .select('*')
      .eq('ticket_id', ticket.id)
      .order('created_at', { ascending: true }),
    db
      .from('platform_admins')
      .select('email, display_name, role, is_active')
      .eq('is_active', true),
  ]);

  const messagesTableReady = !isTableMissingError(messagesRes.error);
  const adminsReady = !isTableMissingError(adminsRes.error);

  return {
    id: ticket.id,
    ticketNumber: ticket.ticket_number,
    category: ticket.category || 'general',
    subcategory: (ticket as { subcategory?: string | null }).subcategory ?? null,
    priority: (ticket.priority as SupportTicketPriority) || 'medium',
    status: normalizeTicketStatus(ticket.status),
    rawStatus: ticket.status,
    subject: ticket.subject,
    description: ticket.description ?? null,
    attachments: parseAttachments((ticket as { attachments?: unknown }).attachments),
    assignedAdminEmail: ticket.assigned_admin_email ?? null,
    resolutionSummary:
      (ticket as { resolution_summary?: string | null }).resolution_summary ??
      ticket.resolution_notes ??
      null,
    createdAt: ticket.created_at,
    updatedAt: ticket.updated_at || ticket.created_at,
    resolvedAt: ticket.resolved_at ?? null,
    member: memberRes.data
      ? {
          id: memberRes.data.id,
          displayName: memberRes.data.display_name || 'Member',
          maskedPhone: maskPhoneNumber(memberRes.data.phone_number),
          accountType: memberRes.data.auth_id ? 'Registered' : 'Guest',
        }
      : null,
    group: groupRes.data
      ? {
          id: groupRes.data.id,
          name: groupRes.data.name,
          groupKind: groupRes.data.group_kind || 'shared_expense',
        }
      : null,
    messagesTableReady,
    messages: messagesTableReady
      ? (messagesRes.data || []).map((m) => ({
          id: m.id,
          authorType: (m.author_type as 'admin' | 'member' | 'system') || 'admin',
          authorEmail: m.author_email ?? null,
          authorName: m.author_name ?? null,
          visibility: m.visibility === 'member_visible' ? 'member_visible' : 'internal',
          message: m.message,
          attachmentUrls: parseAttachments(m.attachment_urls),
          createdAt: m.created_at,
        }))
      : [],
    availableAdmins: adminsReady
      ? (adminsRes.data || []).map((a) => ({
          email: a.email,
          displayName: a.display_name,
          role: a.role,
        }))
      : [],
  };
}
