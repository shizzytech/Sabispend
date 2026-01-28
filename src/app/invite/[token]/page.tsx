import { createClient } from '@/lib/supabase/server';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import Link from 'next/link';
import { InviteFlow } from '@/components/invite-flow';


export default async function InvitePage({ params }: { params: { token: string } }) {
  const supabase = createClient();

  const { data: invite, error } = await supabase
    .from('group_members')
    .select(`
        status,
        invite_expires_at,
        groups (id, name, icon_url),
        participants!group_members_invited_by_fkey (display_name)
    `)
    .eq('invite_token', params.token)
    .single();

  if (error || !invite || !invite.groups) {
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

  if (invite.invite_expires_at && new Date(invite.invite_expires_at) < new Date()) {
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
  
  if (invite.status !== 'pending') {
      if (invite.status === 'joined') {
        return (
            <div className="flex min-h-screen flex-col items-center justify-center bg-background p-4 text-center">
                <Card className="w-full max-w-sm">
                    <CardHeader>
                        <CardTitle>You’re already part of this group</CardTitle>
                    </CardHeader>
                    <CardContent>
                        <p className="text-muted-foreground">
                            You’ve already joined {invite.groups.name}.
                        </p>
                        <Button asChild className="mt-6 w-full">
                            <Link href={`/groups/${invite.groups.id}`}>Go to Group</Link>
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

  const group = invite.groups;
  const inviter = invite.participants;


  return (
    <InviteFlow 
        token={params.token}
        groupName={group.name}
        inviterName={inviter?.display_name || 'A friend'}
    />
  );
}
