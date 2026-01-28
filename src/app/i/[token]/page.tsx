import { createClient } from '@/lib/supabase/server';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import Link from 'next/link';
import { InviteFlow } from '@/components/invite-flow';
import { JoinGroupForm } from '@/components/join-group-form';

export default async function UniversalInvitePage({ params }: { params: { token: string } }) {
  const supabase = createClient();
  const { token } = params;

  // --- 1. Check for a direct, single-person invite ---
  const { data: directInvite } = await supabase
    .from('group_members')
    .select(`
        status,
        invite_expires_at,
        groups (id, name),
        participants!group_members_invited_by_fkey (display_name)
    `)
    .eq('invite_token', token)
    .maybeSingle();

  if (directInvite && directInvite.groups) {
    // Logic from original /invite/[token] page
    if (directInvite.invite_expires_at && new Date(directInvite.invite_expires_at) < new Date()) {
      return (
        <div className="flex min-h-screen flex-col items-center justify-center bg-background p-4 text-center">
            <Card className="w-full max-w-sm">
                <CardHeader>
                    <CardTitle>This invite has expired</CardTitle>
                </CardHeader>
                <CardContent>
                    <p className="text-muted-foreground">
                        The invite link for {directInvite.groups.name} is no longer active.
                    </p>
                    <p className="text-sm mt-4">Ask the group admin to resend a new invite.</p>
                </CardContent>
            </Card>
        </div>
      );
    }
    
    if (directInvite.status !== 'pending') {
      if (directInvite.status === 'joined') {
        return (
            <div className="flex min-h-screen flex-col items-center justify-center bg-background p-4 text-center">
                <Card className="w-full max-w-sm">
                    <CardHeader>
                        <CardTitle>You’re already part of this group</CardTitle>
                    </CardHeader>
                    <CardContent>
                        <p className="text-muted-foreground">
                            You’ve already joined {directInvite.groups.name}.
                        </p>
                        <Button asChild className="mt-6 w-full">
                            <Link href={`/groups/${directInvite.groups.id}`}>Go to Group</Link>
                        </Button>
                    </CardContent>
                </Card>
            </div>
        );
      }
      
      return (
        <div className="flex min-h-screen flex-col items-center justify-center bg-background p-4 text-center">
            <Card className="w-full max-w-sm">
                <CardHeader>
                    <CardTitle>This invite has already been used</CardTitle>
                </CardHeader>
                <CardContent>
                    <p className="text-muted-foreground">
                        This invitation has already been accepted or declined.
                    </p>
                    <Button asChild className="mt-6 w-full">
                        <Link href="/">Go to Homepage</Link>
                    </Button>
                </CardContent>
            </Card>
        </div>
      );
    }
    
    const group = directInvite.groups;
    const inviter = directInvite.participants;

    return (
        <InviteFlow 
            token={token}
            groupName={group.name}
            inviterName={inviter?.display_name || 'A friend'}
        />
    );
  }

  // --- 2. Check for a group broadcast invite ---
  const { data: groupData } = await supabase
    .from('groups')
    .select('id, name, created_by')
    .eq('invite_code', token.toUpperCase())
    .maybeSingle();
  
  if (groupData) {
    const { data: creatorData } = await supabase
      .from('participants')
      .select('display_name')
      .eq('user_id', groupData.created_by)
      .single();

    const { count: memberCount } = await supabase
      .from('group_members')
      .select('*', { count: 'exact', head: true })
      .eq('group_id', groupData.id);

    const group = {
        id: groupData.id,
        name: groupData.name,
        creatorName: creatorData?.display_name || 'A user',
        memberCount: memberCount || 0,
        inviteCode: token.toUpperCase(),
    };

    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-background p-4">
        <JoinGroupForm group={group} />
      </div>
    );
  }

  // --- 3. If neither, it's an invalid link ---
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
