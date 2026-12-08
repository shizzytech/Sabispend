import Header from '@/components/header';
import { Button } from '@/components/ui/button';
import {
  GuestProfileView,
  type GuestJoinedGroupItem,
} from '@/components/guest-profile-view';
import { getCurrentSessionContext, requireUser } from '@/lib/auth/require-user';
import { createPrivilegedServerClient } from '@/lib/supabase/admin';
import Link from 'next/link';
import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

type GroupRowData = {
  id: string;
  name: string;
  group_kind?: string | null;
  group_members?: Array<{ count?: number | null }>;
};

export default async function ProfilePage() {
  const user = await requireUser();
  const sessionCtx = await getCurrentSessionContext();

  if (sessionCtx?.authMethod === 'supabase_auth') {
    redirect('/settings');
  }

  const db = createPrivilegedServerClient();

  const [membershipsRes, recoveryRes, sessionsRes, defaultsRes, unpaidContribsRes] =
    await Promise.all([
      db
        .from('group_members')
        .select(
          `
          role,
          joined_at,
          groups (
            id,
            name,
            group_kind,
            group_members ( count )
          )
        `
        )
        .eq('user_id', user.id),
      db
        .from('guest_recovery_credentials')
        .select('token_prefix')
        .eq('user_id', user.id)
        .is('revoked_at', null)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
      db
        .from('guest_sessions')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', user.id)
        .is('revoked_at', null)
        .gt('expires_at', new Date().toISOString()),
      db
        .from('rotational_defaults')
        .select('group_id')
        .eq('user_id', user.id)
        .neq('status', 'resolved'),
      db
        .from('rotational_contributions')
        .select('group_id, amount_due, amount_paid, rotational_cycles!inner(status)')
        .eq('user_id', user.id)
        .in('rotational_cycles.status', ['active', 'completed']),
    ]);

  const blockedGroupIds = new Set<string>();
  (defaultsRes.data || []).forEach((row: { group_id?: string | null }) => {
    if (row.group_id) blockedGroupIds.add(row.group_id);
  });
  (unpaidContribsRes.data || []).forEach(
    (row: { group_id?: string | null; amount_due?: number | null; amount_paid?: number | null }) => {
      const remaining = Math.max(0, Number(row.amount_due || 0) - Number(row.amount_paid || 0));
      if (row.group_id && remaining > 0.01) {
        blockedGroupIds.add(row.group_id);
      }
    }
  );

  const joinedGroups: GuestJoinedGroupItem[] = (membershipsRes.data || [])
    .map((gm) => {
      const groupData = gm.groups as unknown as GroupRowData | null;
      if (!groupData || Array.isArray(groupData)) return null;
      const memberCount = Number(groupData.group_members?.[0]?.count || 0);
      return {
        id: groupData.id,
        name: groupData.name,
        groupKind: groupData.group_kind || 'shared_expense',
        memberCount,
        role: (gm as { role?: string | null }).role || 'member',
        joinedAt: (gm as { joined_at?: string | null }).joined_at ?? null,
        hasBlockingObligation: blockedGroupIds.has(groupData.id),
      };
    })
    .filter((item): item is GuestJoinedGroupItem => item !== null);

  return (
    <div className="flex min-h-screen w-full flex-col">
      <Header />
      <main className="flex min-h-[calc(100vh-4rem)] flex-1 flex-col gap-4 bg-background p-4 md:gap-8 md:p-10">
        <div className="container mx-auto max-w-3xl">
          <div className="mb-8">
            <Button asChild variant="link" className="p-0 text-muted-foreground mb-2">
              <Link href="/dashboard?continue_as_guest=true">
                &larr; Back to Dashboard
              </Link>
            </Button>
            <h1 className="font-headline text-3xl md:text-4xl">Guest Profile</h1>
            <p className="text-muted-foreground">
              View your guest membership details, manage the groups you joined, or set up a full account.
            </p>
          </div>

          <GuestProfileView
            user={{
              id: user.id,
              displayName: user.display_name || 'Guest Member',
              phoneNumber: user.phone_number,
              avatarUrl: user.avatar_url,
            }}
            joinedGroups={joinedGroups}
            hasRecoveryKey={Boolean(recoveryRes.data?.token_prefix)}
            recoveryTokenPrefix={recoveryRes.data?.token_prefix ?? null}
            activeSessionCount={Math.max(1, sessionsRes.count || 1)}
          />
        </div>
      </main>
    </div>
  );
}
