import { notFound, redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import Link from 'next/link';
import { acceptInvite } from '@/app/actions';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';


const getInitials = (name: string | null) => {
    return name?.split(' ').map(n => n[0]).join('') || 'U';
};


export default async function InvitePage({ params }: { params: { token: string } }) {
  const supabase = createClient();

  const { data: invite, error } = await supabase
    .from('group_members')
    .select(`
        status,
        groups (id, name, icon_url),
        participants!group_members_invited_by_fkey (display_name, avatar_url)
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
                        This invite link isn’t valid or has expired. Ask the group owner to send a new one.
                    </p>
                    <Button asChild className="mt-6 w-full">
                        <Link href="/">Go to Homepage</Link>
                    </Button>
                </CardContent>
            </Card>
        </div>
    );
  }
  
  if (invite.status === 'joined') {
      redirect(`/groups/${invite.groups.id}`);
  }

  const group = invite.groups;
  const inviter = invite.participants;


  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background p-4 text-center">
        <div className="w-full max-w-md space-y-6">
            <Avatar className='mx-auto h-16 w-16'>
                <AvatarImage src={inviter?.avatar_url || undefined} />
                <AvatarFallback>{getInitials(inviter?.display_name)}</AvatarFallback>
            </Avatar>
            <h1 className="text-3xl font-headline text-foreground">
                {inviter?.display_name || 'A friend'} invited you to join
            </h1>
            <Card className="text-left">
                <CardHeader className='flex-row items-center gap-4'>
                     <Avatar className='h-12 w-12'>
                        <AvatarImage src={group.icon_url || undefined} />
                        <AvatarFallback>{getInitials(group.name)}</AvatarFallback>
                    </Avatar>
                    <div>
                        <CardTitle>{group.name}</CardTitle>
                        <CardDescription>On SabiSpend</CardDescription>
                    </div>
                </CardHeader>
            </Card>
            <form action={acceptInvite.bind(null, params.token)}>
                <Button type="submit" size="lg" className="w-full">Accept Invitation</Button>
            </form>
             <p className="text-sm text-muted-foreground">
                No signup required. We’ll just add you to the group.
            </p>
        </div>
    </div>
  );
}
