import { redirect } from 'next/navigation';

export default async function OldInvitePage({ params }: { params: { token: string } }) {
  redirect(`/i/${params.token}`);
}
