import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import Link from 'next/link';
import { acceptInvite } from '@/app/actions';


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
      // Handles both 'joined' and 'declined' statuses.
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
    <div className="flex min-h-screen flex-col items-center justify-center bg-background p-4 text-center">
        <div className="w-full max-w-md space-y-6">
            <h1 className="text-3xl font-headline text-foreground">
                You've been invited to join a group
            </h1>
            
            <Card className="text-left w-full">
                <CardHeader>
                    <CardTitle>{group.name}</CardTitle>
                    <CardDescription>Shared expenses group</CardDescription>
                </CardHeader>
                <CardContent>
                    <p className="text-sm font-medium">Invited by: {inviter?.display_name || 'A friend'}</p>
                </CardContent>
            </Card>

            <p className="text-muted-foreground max-w-xs mx-auto">
                Track shared expenses together so everyone knows who paid and who's owing — no awkward talk.
            </p>

            <div className="w-full space-y-2 pt-4">
                <form action={acceptInvite.bind(null, params.token)}>
                    <Button type="submit" size="lg" className="w-full">
                        Join Group
                    </Button>
                </form>
                <Button asChild variant="link" className="text-muted-foreground font-normal">
                    <Link href={`/decline/${params.token}`}>No thanks</Link>
                </Button>
            </div>
            
             <p className="text-xs text-muted-foreground !mt-8">
                No signup required. <br/>You can create an account later if you want.
            </p>
        </div>
    </div>
  );
}
