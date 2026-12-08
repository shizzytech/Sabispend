import type { Metadata } from 'next';
import { createClient } from '@/lib/supabase/server';
import { RedeemRecoveryLinkPanel } from '@/components/redeem-recovery-link-panel';

export const metadata: Metadata = {
  title: 'Recover Account | SabiSpend',
  robots: { index: false, follow: false },
};

export default async function RecoverAccountPage({
  params,
}: {
  params: Promise<{ token: string }> | { token: string };
}) {
  const resolvedParams = await params;
  const supabase = createClient();
  const {
    data: { user: authUser },
  } = await supabase.auth.getUser();

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background p-4">
      <RedeemRecoveryLinkPanel
        token={decodeURIComponent(resolvedParams.token || '')}
        isSignedIn={Boolean(authUser)}
      />
    </div>
  );
}
