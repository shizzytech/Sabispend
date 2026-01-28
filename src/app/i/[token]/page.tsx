import { createClient } from '@/lib/supabase/server';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import Link from 'next/link';
import { InviteFlow } from '@/components/invite-flow';
import { JoinGroupForm } from '@/components/join-group-form';

export default async function UniversalInvitePage({ params }: { params: { token: string } }) {
  const supabase = createClient();
  const { token } = params;

  // --- Check for an invite in the invites table ---
  const { data: invite } = await supabase
    .from('invites')
    .select(`
        *,
        groups (id, name),
        users!invites_invited_by_fkey (display_name)
    `)
    .eq('token', token)
    .maybeSingle();

  if (!invite || !invite.groups) {
    return (
        <div className="flex min-h-screen flex-col items-center justify-center bg-background p-4 text-center">
            <Card className="w-full max-w-sm">
                <CardHeader>
                    <CardTitle>This link doesn’t look right</CardTitle>
                </CardHeader>
                <CardContent>
                    <p className="text-muted-foreground">
                        It may be broken or already used. Ask the person who invited you to resend it.
                    </p>
                    <Button asChild className="mt-6 w-full">
                        <Link href="/">Go to Homepage</Link>
                    </Button>
                </CardContent>
            </Card>
        </div>
      );
  }

  // Handle expired invites
  if (invite.expires_at && new Date(invite.expires_at) < new Date()) {
      await supabase.from('invites').update({ status: 'expired' }).eq('id', invite.id);
      return (
        <div className="flex min-h-screen flex-col items-center justify-center bg-background p-4 text-center">
            <Card className="w-full max-w-sm">
                <CardHeader>
                    <CardTitle>This invite has expired</CardTitle>
                </CardHeader>
                <CardContent>
                    <p className="text-muted-foreground">
                        The invite link for {invite.groups.name} is no longer active.
                    </p>
                    <p className="text-sm mt-4">Ask the group admin to resend a new invite.</p>
                </CardContent>
            </Card>
        </div>
      );
    }
  
  // Handle already used invites
  if (invite.status !== 'active') {
      return (
        <div className="flex min-h-screen flex-col items-center justify-center bg-background p-4 text-center">
            <Card className="w-full max-w-sm">
                <CardHeader>
                    <CardTitle>This invite has already been used</CardTitle>
                </CardHeader>
                <CardContent>
                    <p className="text-muted-foreground">
                        This invitation has already been {invite.status}.
                    </p>
                    <Button asChild className="mt-6 w-full">
                        <Link href="/dashboard">Go to Dashboard</Link>
                    </Button>
                </CardContent>
            </Card>
        </div>
      );
    }

  // --- Direct Invite Flow ---
  if (invite.invite_type === 'direct') {
    const group = invite.groups;
    const inviter = invite.users;
    return (
        <InviteFlow 
            token={token}
            groupName={group.name}
            inviterName={inviter?.display_name || 'A friend'}
        />
    );
  }

  // --- Group Invite Flow ---
  if (invite.invite_type === 'group') {
     const { data: ownerData } = await supabase
      .from('groups')
      .select('users (display_name)')
      .eq('id', invite.group_id)
      .single();

    const { count: memberCount } = await supabase
      .from('group_members')
      .select('*', { count: 'exact', head: true })
      .eq('group_id', invite.group_id);

    const groupInfo = {
        id: invite.group_id,
        name: invite.groups.name,
        creatorName: (ownerData?.users as any)?.display_name || 'A user',
        memberCount: memberCount || 0,
        token: token,
    };

    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-background p-4">
        <JoinGroupForm group={groupInfo} />
      </div>
    );
  }

  // Fallback for invalid invite type
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background p-4 text-center">
        <Card className="w-full max-w-sm">
            <CardHeader>
                <CardTitle>Invalid Invite Type</CardTitle>
            </CardHeader>
            <CardContent>
                <p className="text-muted-foreground">This invite link is not configured correctly.</p>
            </CardContent>
        </Card>
    </div>
  );
}
