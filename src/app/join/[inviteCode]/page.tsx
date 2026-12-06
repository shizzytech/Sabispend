import { redirect } from 'next/navigation';

export default async function OldJoinPage({ params }: { params: { inviteCode: string } }) {
  redirect(`/i/${params.inviteCode}`);
}
