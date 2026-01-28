import { notFound } from 'next/navigation';
import { JoinGroupForm } from '@/components/join-group-form';
import { createClient } from '@/lib/supabase/server';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import Link from 'next/link';

export default async function JoinPage({ params }: { params: { inviteCode: string } }) {
  const supabase = createClient();
  const { data: groupData, error } = await supabase
    .from('groups')
    .select('id, name, created_by')
    .eq('invite_code', params.inviteCode.toUpperCase())
    .single();

  if (error || !groupData) {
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

  // Query for creator's display_name
  const { data: creatorData } = await supabase
    .from('participants')
    .select('display_name')
    .eq('user_id', groupData.created_by)
    .single();

  // Query for member count
  const { count: memberCount, error: countError } = await supabase
    .from('group_members')
    .select('*', { count: 'exact', head: true })
    .eq('group_id', groupData.id);

  const group = {
      id: groupData.id,
      name: groupData.name,
      creatorName: creatorData?.display_name || 'A user',
      memberCount: memberCount || 0,
      inviteCode: params.inviteCode.toUpperCase(),
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background p-4">
      <JoinGroupForm group={group} />
    </div>
  );
}
