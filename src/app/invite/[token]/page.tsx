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
                    <CardTitle>Invalid Invite Link</CardTitle>
                </CardHeader>
                <CardContent>
                    <p className="text-muted-foreground">
                        This invite link isn’t valid anymore. Ask the group owner to send a new one.
                    </p>
                    <Button asChild className="mt-6 w-full">
                        <Link href="/">Go to Homepage</Link>
                    </Button>
                </CardContent>
            </Card>
        </div>
    );
  }
  
  if (invite.status !== 'pending') {
      return (
        <div className="flex min-h-screen flex-col items-center justify-center bg-background p-4 text-center">
            <Card className="w-full max-w-sm">
                <CardHeader>
                    <CardTitle>Invite Already Used</CardTitle>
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
