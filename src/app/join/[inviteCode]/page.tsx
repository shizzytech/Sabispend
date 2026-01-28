import { notFound } from 'next/navigation';
import { JoinGroupForm } from '@/components/join-group-form';
import { createClient } from '@/lib/supabase/server';

export default async function JoinPage({ params }: { params: { inviteCode: string } }) {
  const supabase = createClient();
  const { data: group, error } = await supabase
    .from('groups')
    .select('id, name')
    .eq('invite_code', params.inviteCode.toUpperCase())
    .single();

  if (error || !group) {
    notFound();
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background p-4">
      <JoinGroupForm group={group} />
    </div>
  );
}
