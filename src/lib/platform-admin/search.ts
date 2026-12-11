import { createPrivilegedServerClient } from '@/lib/supabase/admin';
import {
  isTableMissingError,
  type PlatformAdminSession,
} from '@/lib/platform-admin/auth';
import { maskPhoneNumber } from '@/lib/platform-admin/format';
import { adminUsers } from '@/lib/platform-admin/service-layer';

export interface PlatformSearchResultItem {
  id: string;
  category: 'member' | 'group' | 'cycle' | 'transaction' | 'invite' | 'ticket';
  title: string;
  subtitle: string;
  badge?: string;
  href: string;
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function runPlatformGlobalSearch(
  rawQuery: string,
  allowedCategories?: Array<PlatformSearchResultItem['category']>,
  admin?: PlatformAdminSession
): Promise<PlatformSearchResultItem[]> {
  const query = rawQuery.trim();
  if (query.length < 2) return [];
  const allowSet = allowedCategories ? new Set(allowedCategories) : null;

  const db = createPrivilegedServerClient();
  const isUuid = UUID_REGEX.test(query);
  const escaped = query.replace(/[,%()]/g, ' ').trim();
  if (!escaped) return [];

  const results: PlatformSearchResultItem[] = [];

  const allowMembers = !allowSet || allowSet.has('member');

  const [usersList, groupsRes, cyclesRes, claimsRes, payoutsRes, paymentsRes, invitesRes, ticketsRes] =
    await Promise.all([
      allowMembers
        ? adminUsers.search({ query, limit: 8 }, admin ? { admin } : undefined)
        : Promise.resolve([]),
      isUuid
        ? db
            .from('groups')
            .select('id, name, group_kind, owner_id, created_at')
            .eq('id', query)
            .limit(8)
        : db
            .from('groups')
            .select('id, name, group_kind, owner_id, created_at')
            .ilike('name', `%${escaped}%`)
            .limit(8),
      isUuid
        ? db
            .from('rotational_cycles')
            .select('id, group_id, status, contribution_amount, description')
            .eq('id', query)
            .limit(6)
        : db
            .from('rotational_cycles')
            .select('id, group_id, status, contribution_amount, description')
            .ilike('description', `%${escaped}%`)
            .limit(6),
      db
        .from('rotational_payment_claims')
        .select('id, group_id, amount, reference, status, created_at')
        .ilike('reference', `%${escaped}%`)
        .limit(6),
      isUuid
        ? db
            .from('rotational_payouts')
            .select('id, group_id, amount, reference, status, paid_at')
            .eq('id', query)
            .limit(6)
        : db
            .from('rotational_payouts')
            .select('id, group_id, amount, reference, status, paid_at')
            .ilike('reference', `%${escaped}%`)
            .limit(6),
      db
        .from('expense_payments')
        .select('id, group_id, amount, reference, payment_date')
        .ilike('reference', `%${escaped}%`)
        .limit(6),
      db
        .from('invites')
        .select('id, token, group_id, group_name, inviter_name, invite_type, status, invited_phone_number')
        .or(
          `token.ilike.%${escaped}%,group_name.ilike.%${escaped}%,inviter_name.ilike.%${escaped}%,invited_phone_number.ilike.%${escaped}%`
        )
        .limit(6),
      db
        .from('support_tickets')
        .select('id, ticket_number, subject, status, priority')
        .or(`ticket_number.ilike.%${escaped}%,subject.ilike.%${escaped}%`)
        .limit(6),
    ]);

  usersList.forEach((u) => {
    results.push({
      id: `member-${u.id}`,
      category: 'member',
      title: u.displayName,
      subtitle: `${u.maskedPhone || 'No phone'} • ID: ${u.id.slice(0, 8)}...`,
      badge: u.accountType,
      href: `/platform-admin/users/${u.id}`,
    });
  });

  (groupsRes.data || []).forEach((g) => {
    results.push({
      id: `group-${g.id}`,
      category: 'group',
      title: g.name,
      subtitle: `Group ID: ${g.id}`,
      badge: g.group_kind || 'shared_expense',
      href: `/platform-admin/groups/${g.id}`,
    });
  });

  (cyclesRes.data || []).forEach((c) => {
    results.push({
      id: `cycle-${c.id}`,
      category: 'cycle',
      title: c.description || `Rotational Cycle ${c.id.slice(0, 8)}`,
      subtitle: `Cycle ID: ${c.id} • ₦${Number(c.contribution_amount || 0).toLocaleString()}`,
      badge: c.status,
      href: `/platform-admin?section=contributions&q=${encodeURIComponent(c.id)}`,
    });
  });

  (claimsRes.data || []).forEach((c) => {
    results.push({
      id: `claim-${c.id}`,
      category: 'transaction',
      title: `Claim Ref: ${c.reference || c.id.slice(0, 8)}`,
      subtitle: `₦${Number(c.amount || 0).toLocaleString()} • Rotational Payment Claim`,
      badge: c.status,
      href: `/platform-admin?section=contributions&q=${encodeURIComponent(c.reference || c.id)}`,
    });
  });

  (payoutsRes.data || []).forEach((p) => {
    results.push({
      id: `payout-${p.id}`,
      category: 'transaction',
      title: `Payout Ref: ${p.reference || p.id.slice(0, 8)}`,
      subtitle: `₦${Number(p.amount || 0).toLocaleString()} • Rotational Payout`,
      badge: p.status,
      href: `/platform-admin?section=contributions&filter=payouts&q=${encodeURIComponent(p.reference || p.id)}`,
    });
  });

  (paymentsRes.data || []).forEach((p) => {
    results.push({
      id: `expense-payment-${p.id}`,
      category: 'transaction',
      title: `Payment Ref: ${p.reference || p.id.slice(0, 8)}`,
      subtitle: `₦${Number(p.amount || 0).toLocaleString()} • Expense Payment`,
      badge: 'paid',
      href: `/platform-admin?section=contributions&q=${encodeURIComponent(p.reference || p.id)}`,
    });
  });

  (invitesRes.data || []).forEach((inv) => {
    const masked = maskPhoneNumber(inv.invited_phone_number);
    results.push({
      id: `invite-${inv.id}`,
      category: 'invite',
      title: `${inv.group_name || 'Group Invite'} (${inv.token})`,
      subtitle: `${inv.invite_type === 'group' ? 'Reusable group' : 'Direct'} invite${masked ? ` • ${masked}` : ''}`,
      badge: inv.status,
      href: `/platform-admin/invitations/${inv.id}`,
    });
  });

  if (!ticketsRes.error || !isTableMissingError(ticketsRes.error)) {
    (ticketsRes.data || []).forEach((t) => {
      results.push({
        id: `ticket-${t.id}`,
        category: 'ticket',
        title: `${t.ticket_number}: ${t.subject}`,
        subtitle: `Priority: ${t.priority}`,
        badge: t.status,
        href: `/platform-admin/support/${t.id}`,
      });
    });
  }

  const filtered = allowSet ? results.filter((r) => allowSet.has(r.category)) : results;
  return filtered.slice(0, 25);
}
