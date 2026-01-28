import { requireParticipant } from '@/lib/auth/require-user';
import React from 'react';

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireParticipant();

  return <>{children}</>;
}
