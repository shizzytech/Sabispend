import { notFound } from 'next/navigation';
import { getGroupByInviteCode } from '@/lib/data';
import { JoinGroupForm } from '@/components/join-group-form';

export default async function JoinPage({ params }: { params: { inviteCode: string } }) {
  const group = getGroupByInviteCode(params.inviteCode);

  if (!group) {
    notFound();
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background p-4">
      <JoinGroupForm group={group} />
    </div>
  );
}
