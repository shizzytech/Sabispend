import { requireAuthUser } from '@/lib/auth/require-user';
import React from 'react';

export default async function ProtectedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireAuthUser();

  return <>{children}</>;
}
