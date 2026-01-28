import { notFound } from 'next/navigation';
import { JoinGroupForm } from '@/components/join-group-form';
import { createClient } from '@/lib/supabase/server';

export default async function JoinPage({ params }: { params: { inviteCode: string } }) {
  const supabase = createClient();
  const { data: groupData, error } = await supabase
    .from('groups')
    .select('id, name, created_by')
    .eq('invite_code', params.inviteCode.toUpperCase())
    .single();

  if (error || !groupData) {
    notFound();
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
